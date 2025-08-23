import type { ToneCollection, Tone } from '../core/tuning';

/** Return the root (unison) tone, falling back gracefully. */
export function getRootTone(coll: ToneCollection | null): Tone | null {
  if(!coll) return null;
  return coll.tones.find(t=> t.id === '0')
      || coll.tones.find(t=> Math.abs(t.posCents) < 1e-6)
      || coll.tones.find(t=> t.index === 0)
      || coll.tones[0]
      || null;
}

/** Compute the (synthetic) period frequency derived from the root tone. */
export function computePeriodFreq(root: Tone, coll: ToneCollection, periodMultiplier: number){
  return root.freqHz * Math.pow(2, coll.periodCents/1200) * periodMultiplier;
}
