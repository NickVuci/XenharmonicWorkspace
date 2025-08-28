// core/tuning.ts
// Generator/Period-driven tone collections (exact ratios when possible)

import { AUDIO_CONSTANTS, TUNING_CONSTANTS, TUNING_DEFAULTS, TUNING_MATH } from '../config';

export type BigNum = number | bigint;

export type Ratio = {
  n: bigint; // reduced, >0
  d: bigint; // reduced, >0
};

export type Interval =
  | { kind: "ratio"; ratio: Ratio }
  | { kind: "cents"; cents: number };

export type Period = Interval; // usually 2/1 or 1200c

export interface Tone {
  /** Stable identity string (independent of ordering in the tones[] array). */
  id: string;
  index: number;          // generator step index
  posCents: number;       // wrapped to [0, periodCents)
  ratio?: Ratio;          // when JI info is exact
  cents: number;          // absolute cents from 1/1
  freqHz: number;         // given ref
  label?: string;
}

export interface ToneCollection {
  periodCents: number;
  tones: Tone[];          // sorted by posCents
}

export interface RefPitch {
  refHz: number;          // e.g., 392 or 440
  refNoteCents: number;   // cents position of ref note within current system (0 for 1/1)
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

/** Compare two ratios (a ? b). Returns -1,0,1 */
export function ratioCompare(a: Ratio, b: Ratio): number {
  const left = a.n * b.d;
  const right = b.n * a.d;
  return left === right ? 0 : (left > right ? 1 : -1);
}

/** r^k (k >=0) via fast exponentiation */
export function ratioPow(r: Ratio, k: number): Ratio {
  if (k < 0) throw new Error('ratioPow: negative exponent not supported');
  let result = toRatio(TUNING_MATH.UNITY_NUMERATOR, TUNING_MATH.UNITY_DENOMINATOR);
  if (k === 0) return result;
  let base = r;
  let exp = BigInt(k);
  while (exp > 0n){
    if (exp & TUNING_MATH.BIT_MASK) result = ratioMul(result, base);
    exp >>= TUNING_MATH.BIT_SHIFT;
    if (exp) base = ratioMul(base, base);
  }
  return result;
}

/** Wrap ratio within period by dividing out period while >= period (simple loop adequate for small k). */
export function wrapRatioUnderPeriod(r: Ratio, period?: Ratio): Ratio {
  if (!period) return r;
  // Safety against pathological infinite loop: break if r equals 1/1 or period==1/1
  if (period.n === period.d) return r; // degenerate period
  while (ratioCompare(r, period) >= 0){
    r = ratioDiv(r, period);
  }
  return r;
}

// Cents cache for ratios to avoid repeated log calls
const _ratioCentsCache = new Map<string, number>();
export function ratioCentsCached(r: Ratio): number {
  const key = r.n + '/' + r.d;
  let v = _ratioCentsCache.get(key);
  if (v === undefined){
    v = ratioToCents(r);
    _ratioCentsCache.set(key, v);
  }
  return v;
}

/** Format ratio as string n/d */
export function formatRatio(r: Ratio): string { return `${r.n}/${r.d}`; }

export function ratioToCents(r: Ratio): number {
  // CENTS_PER_OCTAVE * log2(n/d) = CENTS_PER_OCTAVE * ln(n/d) / ln(2)
  return AUDIO_CONSTANTS.CENTS_PER_OCTAVE * (Math.log(Number(r.n)) - Math.log(Number(r.d))) / Math.log(TUNING_CONSTANTS.LOG_BASE_2);
}

export function intervalToCents(i: Interval): number {
  return i.kind === "ratio" ? ratioToCents(i.ratio) : i.cents;
}

// ---------- Generator stacking ----------
export interface StackOptions {
  /**
   * steps now interpreted as (max generator index + 1) so that:
   *  steps = 0 => generate only unison (if includeUnison !== false)
   *  steps = 1 => indices 0..1   (two tones: unison + 1 step)
   *  steps = N => indices 0..N   (N+1 tones when includeUnison true)
   * Implementation keeps loop < opts.steps+1 when includeUnison and start=0.
   */
  steps: number;            // >=0 (0 means only unison when includeUnison true)
  includeUnison?: boolean;  // include 0 step (1/1) or not
}

export function stackGenerator(
  period: Period,
  generator: Interval,
  opts: StackOptions,
  ref: RefPitch,
  idPrefix: string = TUNING_DEFAULTS.ID_PREFIX
): ToneCollection {
  const periodCents = modPositive(intervalToCents(period), AUDIO_CONSTANTS.CENTS_PER_OCTAVE * TUNING_CONSTANTS.PERIOD_GUARD_MULTIPLIER); // guard
  const genCents = intervalToCents(generator);
  const periodRatio = period.kind === 'ratio' ? period.ratio : undefined;
  const genRatio = generator.kind === 'ratio' ? generator.ratio : undefined;

  const USE_RATIO = !!genRatio; // exact path only if generator is ratio; period ratio optional for wrapping
  const EXP_LIMIT = TUNING_CONSTANTS.EXPONENT_LIMIT; // safeguard against huge bigint growth

  const tones: Tone[] = [];
  const start = opts.includeUnison === false ? 1 : 0;
  // With new semantics, if includeUnison true and steps==0, we still want k=0 only;
  // so we iterate while k <= opts.steps when unison included, else k < opts.steps+1 covers same.
  const endInclusive = opts.includeUnison === false ? opts.steps : opts.steps; // opts.steps is max index
  for (let k = start; k <= endInclusive; k++) {
    const centsAbs = k * genCents;
    let posCents: number;
    let wrappedRatio: Ratio | undefined;
    if (USE_RATIO && k <= EXP_LIMIT){
      // derive generator^k exactly
      const pow = k === 0 ? toRatio(TUNING_MATH.UNITY_NUMERATOR, TUNING_MATH.UNITY_DENOMINATOR) : ratioPow(genRatio!, k);
      if (periodRatio){
        // Period is also a ratio: can wrap exactly and expose reduced ratio
        wrappedRatio = wrapRatioUnderPeriod(pow, periodRatio);
        posCents = ratioCentsCached(wrappedRatio);
      } else {
        // Period expressed only in cents: can't reduce pow under an exact period ratio.
        // Compute cents then wrap numerically so position stays within [0, periodCents).
        // Do NOT expose the (unwrapped) pow ratio because its cents would not match posCents.
        posCents = wrap(ratioCentsCached(pow), periodCents); // FIX: previously left unwrapped -> spiral glitch
      }
    } else {
      posCents = wrap(centsAbs, periodCents);
    }
    const freqHz = centsToHz(posCents - ref.refNoteCents, ref.refHz);
    const id = `${idPrefix}-${k}`;
    tones.push({ id, index: k, posCents, cents: centsAbs, freqHz, ...(wrappedRatio? { ratio: wrappedRatio }: {}) });
  }

  // sort by position within the period (for drawing)
  tones.sort((a, b) => a.posCents - b.posCents);
  return { periodCents, tones };
}

// ---------- Cent/Hz conversion ----------
export function centsToHz(deltaCentsFromRef: number, refHz: number): number {
  return refHz * Math.pow(TUNING_CONSTANTS.LOG_BASE_2, deltaCentsFromRef / AUDIO_CONSTANTS.CENTS_PER_OCTAVE);
}

// ---------- Utilities ----------
export function wrap(x: number, m: number): number {
  return ((x % m) + m) % m; // [0, m)
}
export function modPositive(x: number, m: number): number { return wrap(x, m); }

// Optional small-prime helpers (kept for future prime-coloring, etc.)
export function isPrime(n: number): boolean {
  if (n < TUNING_CONSTANTS.PRIME_MIN_CANDIDATE) return false;
  if (n % TUNING_CONSTANTS.LOG_BASE_2 === 0) return n === TUNING_CONSTANTS.LOG_BASE_2;
  const r = Math.floor(Math.sqrt(n));
  for (let k = TUNING_CONSTANTS.PRIME_CHECK_START; k <= r; k += TUNING_CONSTANTS.PRIME_CHECK_STEP) if (n % k === 0) return false;
  return true;
}
export function spf(n: number): number {
  if (n % TUNING_CONSTANTS.LOG_BASE_2 === 0) return TUNING_CONSTANTS.LOG_BASE_2;
  const r = Math.floor(Math.sqrt(n));
  for (let k = TUNING_CONSTANTS.PRIME_CHECK_START; k <= r; k += TUNING_CONSTANTS.PRIME_CHECK_STEP) if (n % k === 0) return k;
  return n;
}