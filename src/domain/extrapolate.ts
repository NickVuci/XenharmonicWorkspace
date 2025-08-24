import type { ToneCollection, Ratio } from '../core/tuning';
import { ratioDiv, ratioMul, ratioPow, toRatio } from '../core/tuning';

/** Mapping describing one generator's per-step interval in cents (and ratio when exact). */
export interface GeneratorIntervalInfo { cents: number; ratio?: Ratio; }

/**
 * Derive generator per-step intervals (cents + optional ratio) from an existing collection.
 * Works after rotations: uses smallest positive index difference among tones of each prefix.
 */
export function getGeneratorIntervals(coll: ToneCollection): Record<string, GeneratorIntervalInfo> {
  const map: Record<string, GeneratorIntervalInfo> = {};
  const byPrefix: Record<string, { idx: number; cents: number; ratio?: Ratio }[]> = {};
  for(const t of coll.tones){
    const [pref, stepStr] = t.id.split('-');
    if(!/^g\d+$/.test(pref)) continue;
    const idx = parseInt(stepStr||'0',10) || 0;
    (byPrefix[pref] ||= []).push({ idx, cents: t.cents, ratio: t.ratio });
  }
  for(const pref of Object.keys(byPrefix)){
    const arr = byPrefix[pref];
    if(arr.length < 2) continue;
    arr.sort((a,b)=> a.idx - b.idx);
    let bestStep: number | null = null;
    let bestCents = 0;
    let bestRatio: Ratio | undefined;
    // Examine pairs to find smallest positive index difference
    for(let i=0;i<arr.length;i++){
      for(let j=i+1;j<arr.length;j++){
        const di = arr[j].idx - arr[i].idx;
        if(di <= 0) continue;
        const centsDiff = arr[j].cents - arr[i].cents; // linear stacking ⇒ diff proportional to di
        const stepCents = centsDiff / di;
        if(bestStep === null || di < bestStep){
          bestStep = di;
          bestCents = stepCents;
          // For ratio, only if both have ratios and di===1 (to avoid needing roots)
          if(di === 1 && arr[i].ratio && arr[j].ratio){
            try { bestRatio = ratioDiv(arr[j].ratio!, arr[i].ratio!); } catch { bestRatio = undefined; }
          } else { bestRatio = undefined; }
        }
      }
    }
    if(bestStep !== null){
      map[pref] = { cents: bestCents, ...(bestRatio? { ratio: bestRatio } : {}) };
    }
  }
  return map;
}

function wrap(c: number, period: number){ return ((c % period) + period) % period; }

function ratioPowSigned(r: Ratio, k: number): Ratio {
  if(k === 0) return toRatio(1n,1n);
  if(k > 0) return ratioPow(r, k);
  // negative: invert
  const pos = ratioPow(r, -k);
  return { n: pos.d, d: pos.n } as Ratio;
}

export interface ExtrapolatedInterval { cents: number; posCents: number; ratio?: Ratio; }

/**
 * Extrapolate an interval at lattice coordinates (gx, gy) given two generator axes.
 * gx, gy are signed generator step counts along axisX and axisY respectively.
 * If gy is 0 (single generator usage) this reduces to 1-D stacking.
 */
export function extrapolateInterval(
  coll: ToneCollection,
  gx: number,
  gy: number,
  axisX: string = 'g1',
  axisY: string = 'g2'
): ExtrapolatedInterval | null {
  const gens = getGeneratorIntervals(coll);
  const gX = gens[axisX];
  const gY = gens[axisY];
  if(!gX || (gy !== 0 && !gY)) return null;
  const totalCents = gx * gX.cents + gy * (gY? gY.cents : 0);
  const posCents = wrap(totalCents, coll.periodCents);
  let ratio: Ratio | undefined;
  if(gX.ratio && (gy === 0 || gY?.ratio)){
    try {
      const r1 = ratioPowSigned(gX.ratio, gx);
      const r2 = gy === 0 ? toRatio(1n,1n) : ratioPowSigned(gY!.ratio!, gy);
      ratio = ratioMul(r1, r2);
    } catch { ratio = undefined; }
  }
  return { cents: totalCents, posCents, ...(ratio? { ratio } : {}) };
}
