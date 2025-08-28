// core/equalDivisions.ts
// Build tone collections by dividing a period into N equal parts under
// different interpolation models:
//  - 'log'      : classic equal temperament (logarithmic in frequency)
//  - 'otonal'   : arithmetic in frequency (linear Hz steps)  (aka O-tonal)
//  - 'utonal'   : arithmetic in reciprocal frequency (linear 1/Hz steps) (aka U-tonal)
//
// Each produces a ToneCollection containing N tones spanning [0, period)
// excluding the duplicated period end-point (like standard ED scales).

import { Interval, ToneCollection, Tone, intervalToCents, centsToHz, toRatio, ratioCentsCached } from './tuning';
import { 
  EQUAL_DIVISION_KINDS,
  EQUAL_DIVISION_DEFAULTS,
  EQUAL_DIVISION_PREFIXES,
  EQUAL_DIVISION_LABELS,
  EQUAL_DIVISION_METADATA,
  AUDIO_CONSTANTS,
  TONE_IDS,
} from '../config';

export type EqualDivisionKind = typeof EQUAL_DIVISION_KINDS[keyof typeof EQUAL_DIVISION_KINDS];

export interface EqualDivisionOptions {
  period: Interval;          // Period interval (e.g. 2/1 or 1200c)
  divisions: number;         // N >= 1
  kind: EqualDivisionKind;   // interpolation type
  refHz: number;             // reference frequency for 1/1 (root)
  refNoteCents?: number;     // cents offset of ref note within system (default 0)
  idPrefix?: string;         // optional id prefix (default from EQUAL_DIVISION_DEFAULTS.ID_PREFIX)
  labelGenerator?: (k: number, N: number) => string | undefined; // optional label fn
}

export function buildEqualDivisions(opts: EqualDivisionOptions): ToneCollection {
  const { period, divisions, kind, refHz, refNoteCents = EQUAL_DIVISION_DEFAULTS.REF_NOTE_CENTS, idPrefix = EQUAL_DIVISION_DEFAULTS.ID_PREFIX, labelGenerator } = opts;
  const N = Math.max(EQUAL_DIVISION_DEFAULTS.MIN_DIVISIONS, Math.floor(divisions));
  const periodCents = intervalToCents(period);

  // Root (unison) frequency; if refNoteCents != 0, adjust so that tone at 0 cents
  // maps to freqRoot and refHz corresponds to refNoteCents inside system.
  const freqRoot = centsToHz(-refNoteCents, refHz);
  const periodFreq = freqRoot * Math.pow(2, periodCents / AUDIO_CONSTANTS.CENTS_PER_OCTAVE);

  const tones: Tone[] = [];

  function periodLabel(): string {
    if(period.kind==='ratio'){
      const r = period.ratio;
      if(r.d === 1n) return `${r.n}`; // n/1 -> show n only
      return `${r.n}/${r.d}`;
    }
    const rounded = Math.round(periodCents * EQUAL_DIVISION_DEFAULTS.LABEL_PRECISION)/EQUAL_DIVISION_DEFAULTS.LABEL_PRECISION;
    const asInt = Math.round(rounded);
    return Math.abs(rounded - asInt) < AUDIO_CONSTANTS.CENT_TOLERANCE ? `${asInt}${EQUAL_DIVISION_LABELS.CENTS_SUFFIX}` : `${rounded}${EQUAL_DIVISION_LABELS.CENTS_SUFFIX}`;
  }
  const pStr = periodLabel();

  if (kind === EQUAL_DIVISION_KINDS.LOG) {
    // Classic equal temperament: constant cents step
    const step = periodCents / N;
    for (let k = 0; k < N; k++) {
      if(k===0) continue; // skip unison; we'll inject universal '0'
      const posCents = k * step; // < periodCents
      const centsAbs = posCents; // relative to root
      const freqHz = centsToHz(posCents - refNoteCents, refHz);
  const label = `${k}${EQUAL_DIVISION_LABELS.STEP_SEPARATOR}${N}${EQUAL_DIVISION_LABELS.ED_SUFFIX}${pStr}`;
  tones.push({ id: `${idPrefix}-${k}`, index: k, posCents, cents: centsAbs, freqHz, label, ...( { [EQUAL_DIVISION_METADATA.ED_INFO_PROP]: { kind: EQUAL_DIVISION_KINDS.LOG, divisions: N, periodCents, periodRatio: period.kind==='ratio'? period.ratio: undefined } } as any) });
    }
  } else if (kind === EQUAL_DIVISION_KINDS.OTONAL) {
      // Arithmetic in frequency: f_k = f0 + (fP - f0) * k / N
      const delta = (periodFreq - freqRoot) / N;
      const periodIsRatio = period.kind === 'ratio';
      const pr = (period as any).ratio;
      const n: bigint = periodIsRatio ? pr.n : 0n;
      const d: bigint = periodIsRatio ? pr.d : 0n;
      const bigN = BigInt(N);
      for (let k = 1; k < N; k++) {
        let f = freqRoot + k * delta;
        let posCents: number; let centsAbs: number; let rRatio: any = undefined;
        if(periodIsRatio){
          // ratio_k = (d*N + (n-d)*k) / (d*N)  (reduced via toRatio)
          const num = d * bigN + (n - d) * BigInt(k);
          const den = d * bigN;
          const rr = toRatio(num, den);
          posCents = ratioCentsCached(rr);
          centsAbs = posCents;
          rRatio = rr;
          // derive f from root * ratio (ensure numerical consistency)
          f = freqRoot * Math.pow(2, posCents/AUDIO_CONSTANTS.CENTS_PER_OCTAVE);
        } else {
          const ratio = f / freqRoot;
          posCents = AUDIO_CONSTANTS.CENTS_PER_OCTAVE * Math.log2(ratio);
          if(posCents >= periodCents) posCents -= periodCents;
          centsAbs = posCents;
        }
  const label = `${k}${EQUAL_DIVISION_LABELS.STEP_SEPARATOR}${N}${EQUAL_DIVISION_LABELS.OTONAL_SUFFIX}${pStr}`;
  tones.push({ id: `${idPrefix}-otonal-${k}`, index: k, posCents, cents: centsAbs, freqHz: f, ...(rRatio? { ratio: rRatio }: {}), label, ...( { [EQUAL_DIVISION_METADATA.ED_INFO_PROP]: { kind: EQUAL_DIVISION_KINDS.OTONAL, divisions: N, periodCents, periodRatio: period.kind==='ratio'? period.ratio: undefined } } as any) });
      }
  } else { // UTONAL
    // Arithmetic in reciprocal frequency: 1/f_k = 1/f0 + (1/fP - 1/f0) * k / N
    const invRoot = 1 / freqRoot;
    const invPeriod = 1 / periodFreq; // smaller than invRoot (since fP > f0)
    const deltaInv = (invPeriod - invRoot) / N;
    const periodIsRatio = period.kind === 'ratio';
    const pr = (period as any).ratio;
    const n: bigint = periodIsRatio ? pr.n : 0n;
    const d: bigint = periodIsRatio ? pr.d : 0n;
    const bigN = BigInt(N);
    for (let k = 1; k < N; k++) {
      let inv = invRoot + k * deltaInv; // 1/f
      let f = 1 / inv;
      let posCents: number; let centsAbs: number; let rRatio: any = undefined;
      if(periodIsRatio){
        // ratio_k = (n*N) / (n*N + (d-n)*k)
        const num = n * bigN;
        const den = n * bigN + (d - n) * BigInt(k);
        const rr = toRatio(num, den);
        posCents = ratioCentsCached(rr);
        centsAbs = posCents;
        rRatio = rr;
        f = freqRoot * Math.pow(2, posCents/AUDIO_CONSTANTS.CENTS_PER_OCTAVE);
      } else {
        const ratio = f / freqRoot;
        posCents = AUDIO_CONSTANTS.CENTS_PER_OCTAVE * Math.log2(ratio);
        if (posCents >= periodCents) posCents -= periodCents;
        centsAbs = posCents;
      }
  const label = `${k}${EQUAL_DIVISION_LABELS.STEP_SEPARATOR}${N}${EQUAL_DIVISION_LABELS.UTONAL_SUFFIX}${pStr}`;
  tones.push({ id: `${idPrefix}-utonal-${k}`, index: k, posCents, cents: centsAbs, freqHz: f, ...(rRatio? { ratio: rRatio }: {}), label, ...( { [EQUAL_DIVISION_METADATA.ED_INFO_PROP]: { kind: EQUAL_DIVISION_KINDS.UTONAL, divisions: N, periodCents, periodRatio: period.kind==='ratio'? period.ratio: undefined } } as any) });
    }
  }

  // Inject universal unison tone id '0'
  tones.push({ id: '0', index: 0, posCents: 0, cents: 0, freqHz: freqRoot, ratio: { n:1n, d:1n } });

  // Ensure sorted by posCents
  tones.sort((a,b)=> a.posCents - b.posCents);
  const coll: ToneCollection = { periodCents, tones };
  (coll as any).__edMode = { kind, divisions: N };
  return coll;
}

// Convenience wrappers
export function buildLogEDO(period: Interval, divisions: number, refHz: number, refNoteCents = EQUAL_DIVISION_DEFAULTS.REF_NOTE_CENTS): ToneCollection {
  return buildEqualDivisions({ period, divisions, kind: EQUAL_DIVISION_KINDS.LOG, refHz, refNoteCents, idPrefix: EQUAL_DIVISION_PREFIXES.EDO });
}
export function buildOtonalED(period: Interval, divisions: number, refHz: number, refNoteCents = EQUAL_DIVISION_DEFAULTS.REF_NOTE_CENTS): ToneCollection {
  return buildEqualDivisions({ period, divisions, kind: EQUAL_DIVISION_KINDS.OTONAL, refHz, refNoteCents, idPrefix: EQUAL_DIVISION_PREFIXES.EFO });
}
export function buildUtonalED(period: Interval, divisions: number, refHz: number, refNoteCents = EQUAL_DIVISION_DEFAULTS.REF_NOTE_CENTS): ToneCollection {
  return buildEqualDivisions({ period, divisions, kind: EQUAL_DIVISION_KINDS.UTONAL, refHz, refNoteCents, idPrefix: EQUAL_DIVISION_PREFIXES.EFU });
}
