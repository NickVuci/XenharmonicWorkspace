// core/equalDivisions.ts
// Build tone collections by dividing a period into N equal parts under
// different interpolation models:
//  - 'log'      : classic equal temperament (logarithmic in frequency)
//  - 'otonal'   : arithmetic in frequency (linear Hz steps)  (aka O-tonal)
//  - 'utonal'   : arithmetic in reciprocal frequency (linear 1/Hz steps) (aka U-tonal)
//
// Each produces a ToneCollection containing N tones spanning [0, period)
// excluding the duplicated period end-point (like standard ED scales).

import { Interval, ToneCollection, Tone, intervalToCents, centsToHz } from './tuning';

export type EqualDivisionKind = 'log' | 'otonal' | 'utonal';

export interface EqualDivisionOptions {
  period: Interval;          // Period interval (e.g. 2/1 or 1200c)
  divisions: number;         // N >= 1
  kind: EqualDivisionKind;   // interpolation type
  refHz: number;             // reference frequency for 1/1 (root)
  refNoteCents?: number;     // cents offset of ref note within system (default 0)
  idPrefix?: string;         // optional id prefix (default 'ed')
  labelGenerator?: (k: number, N: number) => string | undefined; // optional label fn
}

export function buildEqualDivisions(opts: EqualDivisionOptions): ToneCollection {
  const { period, divisions, kind, refHz, refNoteCents = 0, idPrefix = 'ed', labelGenerator } = opts;
  const N = Math.max(1, Math.floor(divisions));
  const periodCents = intervalToCents(period);

  // Root (unison) frequency; if refNoteCents != 0, adjust so that tone at 0 cents
  // maps to freqRoot and refHz corresponds to refNoteCents inside system.
  const freqRoot = centsToHz(-refNoteCents, refHz);
  const periodFreq = freqRoot * Math.pow(2, periodCents / 1200);

  const tones: Tone[] = [];

  if (kind === 'log') {
    // Classic equal temperament: constant cents step
    const step = periodCents / N;
    for (let k = 0; k < N; k++) {
      if(k===0) continue; // skip unison; we'll inject universal '0'
      const posCents = k * step; // < periodCents
      const centsAbs = posCents; // relative to root
      const freqHz = centsToHz(posCents - refNoteCents, refHz);
      tones.push({ id: `${idPrefix}-${k}`, index: k, posCents, cents: centsAbs, freqHz, label: labelGenerator?.(k, N) });
    }
  } else if (kind === 'otonal') {
    // Arithmetic in frequency space: linear interpolation between root & period
    const delta = (periodFreq - freqRoot) / N; // size of one arithmetic slice
    for (let k = 0; k < N; k++) {
      if(k===0) continue;
      const f = freqRoot + k * delta;
      const ratio = f / freqRoot; // >0
      let posCents = 1200 * (Math.log(ratio) / Math.log(2));
      // Guard against possible floating rounding just reaching period
      if (posCents >= periodCents) posCents -= periodCents;
      const centsAbs = posCents; // relative root spiral not extended beyond 1 period here
      tones.push({ id: `${idPrefix}-${k}`, index: k, posCents, cents: centsAbs, freqHz: f, label: labelGenerator?.(k, N) });
    }
  } else { // 'utonal'
    // Arithmetic in reciprocal frequency: linear in 1/f between 1/root and 1/period
    const invRoot = 1 / freqRoot;
    const invPeriod = 1 / periodFreq; // smaller than invRoot
    const deltaInv = (invPeriod - invRoot) / N;
    for (let k = 0; k < N; k++) {
      if(k===0) continue;
      const inv = invRoot + k * deltaInv; // 1/f
      const f = 1 / inv;
      const ratio = f / freqRoot;
      let posCents = 1200 * (Math.log(ratio) / Math.log(2));
      if (posCents >= periodCents) posCents -= periodCents;
      const centsAbs = posCents;
      tones.push({ id: `${idPrefix}-${k}`, index: k, posCents, cents: centsAbs, freqHz: f, label: labelGenerator?.(k, N) });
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
export function buildLogEDO(period: Interval, divisions: number, refHz: number, refNoteCents = 0): ToneCollection {
  return buildEqualDivisions({ period, divisions, kind: 'log', refHz, refNoteCents, idPrefix: 'edo' });
}
export function buildOtonalED(period: Interval, divisions: number, refHz: number, refNoteCents = 0): ToneCollection {
  return buildEqualDivisions({ period, divisions, kind: 'otonal', refHz, refNoteCents, idPrefix: 'efo' });
}
export function buildUtonalED(period: Interval, divisions: number, refHz: number, refNoteCents = 0): ToneCollection {
  return buildEqualDivisions({ period, divisions, kind: 'utonal', refHz, refNoteCents, idPrefix: 'efu' });
}
