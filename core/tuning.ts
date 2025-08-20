// core/tuning.ts
// Minimal core for generator/period-driven tone collections
// No framework assumptions; import into any UI/view layer.

export type BigNum = number | bigint;

export type Ratio = {
  n: bigint; // always reduced, n > 0
  d: bigint; // always reduced, d > 0
};

export type Interval =
  | { kind: "ratio"; ratio: Ratio }
  | { kind: "cents"; cents: number }; // for tempered/generic use

export type Period = Interval; // typically ratio 2/1 or cents 1200

export interface Tone {
  index: number;          // generator step index
  posCents: number;       // wrapped to [0, periodCents)
  ratio?: Ratio;          // when JI info is exact
  cents: number;          // absolute cents from 1/1
  freqHz: number;         // given ref
  pv?: Map<number, bigint>; // optional prime vector (JI mode)
  label?: string;         // UI label hook
}

export interface ToneCollection {
  periodCents: number;
  tones: Tone[];          // sorted by posCents
}

export interface RefPitch {
  refHz: number;     // e.g., 392 or 440
  refNoteCents: number; // cents position of ref note within current system (0 for 1/1)
}

// ---------- Math helpers (exact where possible) ----------
export function toRatio(n: BigNum, d: BigNum = 1n): Ratio {
  const N = BigInt(n);
  const D = BigInt(d);
  if (N <= 0n || D <= 0n) throw new Error("Ratio parts must be positive");
  const g = bgcd(N, D);
  return { n: N / g, d: D / g };
}
export function bgcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) { const t = b; b = a % b; a = t; } return a;
}
export const ratioMul = (a: Ratio, b: Ratio): Ratio => toRatio(a.n * b.n, a.d * b.d);
export const ratioDiv = (a: Ratio, b: Ratio): Ratio => toRatio(a.n * b.d, a.d * b.n);

export function ratioToCents(r: Ratio): number {
  // 1200 * log2(n/d) = 1200 * ln(n/d) / ln(2)
  return 1200 * (Math.log(Number(r.n)) - Math.log(Number(r.d))) / Math.log(2);
}

// Use for general intervals (ratio preferred when exact)
export function intervalToCents(i: Interval): number {
  return i.kind === "ratio" ? ratioToCents(i.ratio) : i.cents;
}

// Prime utilities (simple + fast enough for limits we hit)
export function isPrime(n: number): boolean {
  if (n < 2) return false;
  if (n % 2 === 0) return n === 2;
  const r = Math.floor(Math.sqrt(n));
  for (let k = 3; k <= r; k += 2) if (n % k === 0) return false;
  return true;
}
export function spf(n: number): number {
  if (n % 2 === 0) return 2;
  const r = Math.floor(Math.sqrt(n));
  for (let k = 3; k <= r; k += 2) if (n % k === 0) return k;
  return n;
}

// ---------- Generator stacking ----------
export interface StackOptions {
  steps: number;            // how many stacked points to generate (>=1)
  includeUnison?: boolean;  // include 0 step (1/1) or not
}

export function stackGenerator(
  period: Period,
  generator: Interval,
  opts: StackOptions,
  ref: RefPitch
): ToneCollection {
  const periodCents = modPositive(intervalToCents(period), 1200 * 16); // guard
  const genCents = intervalToCents(generator);

  const tones: Tone[] = [];
  const start = opts.includeUnison === false ? 1 : 0;

  for (let k = start; k < opts.steps; k++) {
    const centsAbs = k * genCents;
    const posCents = wrap(centsAbs, periodCents); // position within period
    const freqHz = centsToHz(posCents - ref.refNoteCents, ref.refHz, periodCents);

    tones.push({
      index: k,
      posCents,
      cents: centsAbs,
      freqHz,
    });
  }

  // sort by position within the period (for drawing)
  tones.sort((a, b) => a.posCents - b.posCents);
  return { periodCents, tones };
}

// ---------- Cent/Hz conversion ----------
export function centsToHz(deltaCentsFromRef: number, refHz: number, periodCents = 1200): number {
  // 2^(delta/1200) scaling; periodCents lets us generalize for non-octave periods if needed
  return refHz * Math.pow(2, deltaCentsFromRef / 1200);
}

// ---------- Utilities ----------
function wrap(x: number, m: number): number {
  // return [0, m)
  return ((x % m) + m) % m;
}
function modPositive(x: number, m: number): number {
  return wrap(x, m);
}
