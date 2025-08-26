// MOS (Moment of Symmetry) core detection
// MVP detector producing candidates with two step sizes (large/small)

export interface MosDetectOptions {
  generator: string | number; // '3/2', '702c', 702 (implied cents)
  period?: string | number;   // default 1200c
  maxSteps: number;           // search k=2..maxSteps
  toleranceCents?: number;    // clustering tolerance (default 0.5c)
}

export interface MosCandidate {
  length: number;              // k
  pattern: string;             // canonical rotation pattern of 'L'/'s'
  largeSize: number;
  smallSize: number;
  lCount: number;
  sCount: number;
  stepSequence: number[];      // steps in discovered (canonical) order
  cumulative: number[];        // sorted pitch positions (0 first) within [0, period)
  generatorCents: number;
  periodCents: number;
  deviationSummary: { max: number; rms: number };
  rotationIndex: number;       // index in original step array where canonical rotation starts
  id: string;                  // stable key
}

const EPS = 1e-9;

export function parsePitchInput(v: string | number): number {
  if (typeof v === 'number') return v; // assume cents already
  const s = v.trim();
  if (/c$/i.test(s)) {
    const num = parseFloat(s.slice(0, -1));
    if (!isFinite(num)) throw new Error('Invalid cents value: ' + v);
    return num;
  }
  // ratio n/d or integer
  const m = s.match(/^([0-9]+)(?:\/([0-9]+))?$/);
  if (m) {
    const n = parseInt(m[1], 10);
    const d = m[2] ? parseInt(m[2], 10) : 1;
    if (!(n > 0 && d > 0)) throw new Error('Ratio parts must be positive: ' + v);
    const ratio = n / d;
    return 1200 * Math.log2(ratio);
  }
  const num = parseFloat(s);
  if (isFinite(num)) return num; // treat numeric w/o suffix as cents
  throw new Error('Unrecognized pitch input: ' + v);
}

function canonicalRotatePattern(pattern: string): { rotated: string; index: number } {
  // Choose lexicographically smallest rotation for stability
  const len = pattern.length;
  let best = pattern; let bestIdx = 0;
  for (let i = 1; i < len; i++) {
    const rot = pattern.slice(i) + pattern.slice(0, i);
    if (rot < best) { best = rot; bestIdx = i; }
  }
  return { rotated: best, index: bestIdx };
}

function clusterTwoSizes(steps: number[], tol: number): { large: number[]; small: number[] } | null {
  // Simple greedy clustering: first step defines cluster A; other sizes within tol join; else cluster B; else fail.
  const a: number[] = [steps[0]];
  let aMean = steps[0];
  const b: number[] = [];
  let bMean = 0;
  for (let i = 1; i < steps.length; i++) {
    const x = steps[i];
    if (Math.abs(x - aMean) <= tol) {
      a.push(x); aMean = a.reduce((p, c) => p + c, 0) / a.length; continue;
    }
    if (b.length === 0) { b.push(x); bMean = x; continue; }
    if (Math.abs(x - bMean) <= tol) { b.push(x); bMean = b.reduce((p, c) => p + c, 0) / b.length; continue; }
    return null; // third distinct size
  }
  if (b.length === 0) return null; // only one size -> equal division; not MOS
  // Determine large vs small by mean
  const aMeanFinal = a.reduce((p, c) => p + c, 0) / a.length;
  const bMeanFinal = b.reduce((p, c) => p + c, 0) / b.length;
  if (aMeanFinal > bMeanFinal) return { large: a, small: b }; else return { large: b, small: a };
}

export function detectMOS(opts: MosDetectOptions): MosCandidate[] {
  const genCents = parsePitchInput(opts.generator);
  const periodCents = parsePitchInput(opts.period ?? '1200c');
  const maxSteps = Math.max(2, opts.maxSteps|0);
  const tol = opts.toleranceCents ?? 0.5;
  if (!(genCents > 0) || !(periodCents > 0)) throw new Error('Generator and period must be positive.');
  let gMod = ((genCents % periodCents) + periodCents) % periodCents;
  if (gMod < EPS) throw new Error('Generator too close to unison.');
  // Normalize generator to its interval class (always <= period/2) so that
  // MOS "levels" (the lengths that qualify) are invariant when the caller
  // supplies either g or its complement (period-g). Without this, using a
  // large generator ( > period/2 ) could yield different step orderings that
  // wobble around tolerance boundaries and produce / suppress marginal two-size
  // detections. By folding we ensure consistent enumeration.
  if (gMod > periodCents / 2) gMod = periodCents - gMod;
  const out: MosCandidate[] = [];

  for (let k = 2; k <= maxSteps; k++) {
    // Build positions
    const positions: number[] = [];
    for (let i = 0; i < k; i++) {
      const p = ((i * gMod) % periodCents + periodCents) % periodCents;
      positions.push(p);
    }
    positions.push(0); // ensure unison present
    // Normalize & dedupe
    const uniq = Array.from(new Set(positions.map(x => +x.toFixed(9)))).sort((a, b) => a - b);
    if (uniq[0] !== 0) uniq.unshift(0);
    if (uniq.length !== k) continue; // collision => not proper k distinct tones, skip

    // Steps
    const steps: number[] = [];
    for (let i = 0; i < uniq.length; i++) {
      const a = uniq[i]; const b = (i === uniq.length - 1) ? periodCents : uniq[i + 1];
      steps.push(b - a);
    }

    const clustered = clusterTwoSizes(steps, tol);
    if (!clustered) continue;
    const largeMean = clustered.large.reduce((p, c) => p + c, 0) / clustered.large.length;
    const smallMean = clustered.small.reduce((p, c) => p + c, 0) / clustered.small.length;

    // Build pattern & deviation metrics
    let maxDev = 0; let sumSq = 0;
    const rawPattern = steps.map(s => {
      const devLarge = Math.abs(s - largeMean);
      const devSmall = Math.abs(s - smallMean);
      const isLarge = devLarge <= devSmall;
      const dev = isLarge ? devLarge : devSmall;
      if (dev > maxDev) maxDev = dev;
      sumSq += dev * dev;
      return isLarge ? 'L' : 's';
    }).join('');

    const { rotated, index } = canonicalRotatePattern(rawPattern);
    // Rotate steps accordingly
    const rotSteps: number[] = [];
    for (let i = 0; i < steps.length; i++) rotSteps.push(steps[(i + index) % steps.length]);
    const lCount = [...rotated].filter(c => c === 'L').length;
    const sCount = rotated.length - lCount;

    const candidate: MosCandidate = {
      length: k,
      pattern: rotated,
      largeSize: largeMean,
      smallSize: smallMean,
      lCount, sCount,
      stepSequence: rotSteps,
      cumulative: uniq,
      generatorCents: genCents,
      periodCents,
      deviationSummary: { max: maxDev, rms: Math.sqrt(sumSq / steps.length) },
      rotationIndex: index,
      id: `mos-${k}-${rotated}-${index}`
    };
    out.push(candidate);
  }

  // Sort: by length asc, then |L-s| minimal, then maxDev asc
  out.sort((a, b) => a.length - b.length || Math.abs(a.lCount - a.sCount) - Math.abs(b.lCount - b.sCount) || a.deviationSummary.max - b.deviationSummary.max);
  return out;
}

// Simple manual test harness (no test runner). Call window.__mosTest() after build.
export function mosSelfTest(): string {
  const cases: Array<{ gen: string|number; per?: string|number; max: number; expectLengths: number[] }> = [
    { gen: '3/2', per: '1200c', max: 16, expectLengths: [7, 12] },
    // Invariance: generator complement (498c) should yield identical lengths to 702c (approx 3/2)
    { gen: '702c', per: '1200c', max: 16, expectLengths: [7, 12] },
    { gen: '498c', per: '1200c', max: 16, expectLengths: [7, 12] },
  ];
  const logs: string[] = [];
  for (const c of cases) {
    const res = detectMOS({ generator: c.gen, period: c.per, maxSteps: c.max, toleranceCents: 0.8 });
    const lengths = res.map(r => r.length);
    const ok = c.expectLengths.every(L => lengths.includes(L));
    logs.push(`[MOS TEST] gen=${c.gen} ok=${ok} lengths=${lengths.join(',')}`);
    if (!ok) logs.push('  Expected to find: ' + c.expectLengths.join(','));
  }
  return logs.join('\n');
}

// Expose for browser debugging
if (typeof window !== 'undefined') {
  (window as any).__mos = { detectMOS, mosSelfTest };
}
