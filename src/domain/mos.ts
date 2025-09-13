// MOS (Moment of Symmetry) core detection
// MVP detector producing candidates with two step sizes (large/small)

export interface MosDetectOptions {
  generator: string | number; // '3/2', '702c', 702 (implied cents)
  period?: string | number;   // default 1200c
  maxSteps: number;           // search k=2..maxSteps
  // toleranceCents (deprecated): previously used to allow approximate two-size clustering.
  // Now ignored; detection requires EXACTLY two distinct step sizes (after rounding) per user spec.
  toleranceCents?: number;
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
  isEqualDivision?: boolean;   // true when all steps equal (EDO)
}

const EPS = 1e-9;
const MIN_DIST = 1e-5; // minimum cents separation to treat two step sizes as distinct

export function parsePitchInput(v: string | number): number {
  if (typeof v === 'number') return v; // assume cents already
  const s = v.trim();
  // Support EDO step syntax: n\N -> n*(1200/N) cents
  const edoMatch = s.match(/^([+-]?[0-9]+)\\\s*([0-9]+)$/);
  if (edoMatch) {
    const n = parseFloat(edoMatch[1]);
    const N = parseFloat(edoMatch[2]);
    if (isFinite(n) && isFinite(N) && N > 0) return (n * 1200) / N;
  }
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

// Internal numeric safeguards (NOT user tolerance)
const QUANT_FACTOR = 1e10; // 1e-10 cent grid
function quantize(x: number): number { return Math.round(x * QUANT_FACTOR) / QUANT_FACTOR; }
function uniqueWithTol(vals: number[], tol: number): number[] {
  if (!vals.length) return [];
  const sorted = [...vals].sort((a,b)=> a-b);
  const out = [sorted[0]];
  let last = sorted[0];
  for (let i=1;i<sorted.length;i++){
    const v = sorted[i];
    if (Math.abs(v - last) > tol) { out.push(v); last = v; }
  }
  return out;
}
function extractTwoExactSizes(steps: number[], periodCents: number): { large: number; small: number } | null {
  const INTERNAL_TOL = Math.max(1e-8, periodCents * 1e-11); // absolute vs relative safeguard
  const qSteps = steps.map(quantize);
  const uniq = uniqueWithTol(qSteps, INTERNAL_TOL);
  if (uniq.length === 1) {
    // Check raw (unquantized) spread to see if we artificially merged two genuinely distinct sizes
    const rawMin = Math.min(...steps); const rawMax = Math.max(...steps);
    if (rawMax - rawMin >= MIN_DIST) {
      // Reconstruct two sizes from raw extremes
      return { large: rawMax, small: rawMin };
    }
    return null; // equal division case handled separately outside
  }
  if (uniq.length !== 2) return null;
  const small = Math.min(uniq[0], uniq[1]);
  const large = Math.max(uniq[0], uniq[1]);
  return { large, small };
}

export function detectMOS(opts: MosDetectOptions): MosCandidate[] {
  const genCents = parsePitchInput(opts.generator);
  const periodCents = parsePitchInput(opts.period ?? '1200c');
  const maxSteps = Math.max(2, opts.maxSteps|0);
  // tolerance ignored (exact two-size requirement)
  if (!(genCents > 0) || !(periodCents > 0)) throw new Error('Generator and period must be positive.');
  let gMod = ((genCents % periodCents) + periodCents) % periodCents;
  if (gMod < EPS) throw new Error('Generator too close to unison.');
  // No folding to interval class: preserve monotonic visual evolution past half-period.
  const out: MosCandidate[] = [];

  for (let k = 2; k <= maxSteps; k++) {
    // Build quantized positions (multiples of generator) and unify with tiny internal tol
    const INTERNAL_POS_TOL = Math.max(1e-8, periodCents * 1e-11);
    const positions: number[] = [];
    for (let i = 0; i < k; i++) {
      const p = ((i * gMod) % periodCents + periodCents) % periodCents;
      positions.push(quantize(p));
    }
    positions.push(0);
    const uniq = uniqueWithTol(positions, INTERNAL_POS_TOL).sort((a,b)=> a-b);
    if (uniq[0] !== 0) uniq.unshift(0);
    if (uniq.length !== k) continue; // collision after merge -> skip

    // Steps (quantized)
    const steps: number[] = [];
    for (let i = 0; i < uniq.length; i++) {
      const a = uniq[i]; const b = (i === uniq.length - 1) ? periodCents : uniq[i + 1];
      steps.push(quantize(b - a));
    }

    const sizes = extractTwoExactSizes(steps, periodCents);
    let isEqualDivision = false;
    let largeMean: number; let smallMean: number;
    if (!sizes) {
      // If all steps equal (within MIN_DIST), treat as equal division candidate.
      const rawMin = Math.min(...steps); const rawMax = Math.max(...steps);
      if (Math.abs(rawMax - rawMin) < MIN_DIST/2) {
        isEqualDivision = true;
        largeMean = smallMean = steps[0];
      } else {
        continue; // neither two-size nor equal division
      }
    } else {
      largeMean = sizes.large; smallMean = sizes.small;
    }

    // Build pattern & deviation metrics
    let maxDev = 0; let sumSq = 0;
    const rawPattern = isEqualDivision
      ? '='.repeat(steps.length)
      : steps.map(s => {
          const isLarge = Math.abs(s - largeMean) < Math.abs(s - smallMean);
          const dev = Math.min(Math.abs(s - largeMean), Math.abs(s - smallMean));
          if (dev > maxDev) maxDev = dev;
          sumSq += dev * dev;
          return isLarge ? 'L' : 's';
        }).join('');

    const { rotated, index } = canonicalRotatePattern(rawPattern);
    // Rotate steps accordingly
    const rotSteps: number[] = [];
    for (let i = 0; i < steps.length; i++) rotSteps.push(steps[(i + index) % steps.length]);
  const lCount = isEqualDivision ? 0 : [...rotated].filter(c => c === 'L').length;
  const sCount = isEqualDivision ? 0 : rotated.length - lCount;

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
  id: `mos-${k}-${rotated}-${index}${isEqualDivision?'-ED':''}`,
  isEqualDivision
    };
    out.push(candidate);
  }

  // Sort: by length asc, then |L-s| minimal, then maxDev asc
  out.sort((a, b) => a.length - b.length || Math.abs(a.lCount - a.sCount) - Math.abs(b.lCount - b.sCount) || a.deviationSummary.max - b.deviationSummary.max);
  return out;
}

// Continued-fraction based fast enumeration of MOS candidate lengths.
// For an irrational rotation α = g/period (no folding; allows visual to extend past half period), the k that yield exactly two gap sizes
// are the denominators q_n of convergents of α and the mediants q_n + q_{n-1}. We generate those up to maxLength.
export function detectMOSViaCF(opts: MosDetectOptions & { maxLength: number; }): MosCandidate[] {
  const genCents = parsePitchInput(opts.generator);
  const periodCents = parsePitchInput(opts.period ?? '1200c');
  let gMod = ((genCents % periodCents) + periodCents) % periodCents;
  if (gMod < EPS) throw new Error('Generator too close to unison.');
  const alpha = gMod / periodCents; // in (0, 1)
  const maxLength = Math.max(2, opts.maxLength|0);
  // Build continued fraction for alpha
  const a: number[] = [];
  let x = alpha; const MAX_TERMS = 64;
  for (let i=0;i<MAX_TERMS && a.length < MAX_TERMS; i++) {
    const ai = Math.floor(1 / x);
    a.push(ai);
    const next = 1/x - ai;
    if (next < 1e-12) break;
    x = next;
    if (a.reduce((p,c)=> p * (c+1),1) > maxLength*10) break; // crude stop
  }
  // Generate denominators q_n
  const q: number[] = []; // denominators
  let qPrev = 0; let qCurr = 1;
  for (let i=0;i<a.length;i++) {
    const qNext = a[i]*qCurr + qPrev;
    if (qNext > maxLength) break;
    q.push(qNext);
    qPrev = qCurr; qCurr = qNext;
  }
  // Candidate lengths are q_n and q_n + q_{n-1}
  const lengthsSet = new Set<number>();
  for (let i=0;i<q.length;i++) {
    const qi = q[i]; lengthsSet.add(qi);
    if (i>0){ const sum = qi + q[i-1]; if (sum <= maxLength) lengthsSet.add(sum); }
  }
  const lengths = Array.from(lengthsSet).filter(k=> k>=2).sort((a,b)=> a-b);
  // For each predicted length, reuse core enumeration logic by calling detectMOS with maxSteps=k and filtering for that k.
  // This avoids duplicating internal quantization logic.
  const out: MosCandidate[] = [];
  for (const k of lengths) {
    const candidates = detectMOS({ generator: genCents, period: periodCents, maxSteps: k });
    const hit = candidates.find(c=> c.length === k);
    if (hit) out.push(hit);
  }
  // Ensure ordering by length
  out.sort((a,b)=> a.length - b.length);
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
