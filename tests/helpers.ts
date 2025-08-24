import type { Tone, ToneCollection } from '../src/core/tuning';

export function makeTone(id:string, index:number, posCents:number, periodCents:number, baseHz=440): Tone {
  return { id, index, posCents, cents: index*100, freqHz: baseHz * Math.pow(2, posCents/1200) };
}

export function makeCollection(tones: Tone[], periodCents=1200): ToneCollection {
  // ensure sorted
  tones.sort((a,b)=> a.posCents - b.posCents);
  return { periodCents, tones };
}

export function attachRootsMeta(coll: ToneCollection, roots: Record<string, number>){
  (coll as any).__genMeta = { roots };
  return coll;
}
