import type { ToneCollection, Ratio } from '../core/tuning';
import { ratioDiv, ratioMul, ratioPow, toRatio, ratioCompare } from '../core/tuning';

/** Mapping describing one generator's per-step interval in cents (and ratio when exact). */
export interface GeneratorIntervalInfo { cents: number; ratio?: Ratio; }

/**
 * Derive generator per-step intervals (cents + optional ratio) from an existing collection.
 * Works after rotations: uses smallest positive index difference among tones of each prefix.
 */
export function getGeneratorIntervals(coll: ToneCollection): Record<string, GeneratorIntervalInfo> {
  const map: Record<string, GeneratorIntervalInfo> = {};
  const meta: any = (coll as any).__genMeta;
  if(meta && meta.intervals){
    for(const k of Object.keys(meta.intervals)){
      const info = meta.intervals[k];
      map[k] = { cents: info.cents, ...(info.ratio? { ratio: info.ratio }: {}) };
    }
  }
  // Fallback inference if metadata incomplete
  const missing: string[] = [];
  for(const pref of Object.keys(map)) if(map[pref].cents === undefined) missing.push(pref);
  const byPrefix: Record<string, { idx: number; cents: number; ratio?: Ratio }[]> = {};
  for(const t of coll.tones){
    const [pref, stepStr] = t.id.split('-');
    if(!/^g\d+$/.test(pref)) continue;
    const idx = parseInt(stepStr||'0',10) || 0;
    (byPrefix[pref] ||= []).push({ idx, cents: t.cents, ratio: t.ratio });
  }
  for(const pref of Object.keys(byPrefix)){
    // always attempt to enrich with ratio if missing
    const arr = byPrefix[pref];
    if(arr.length < 2) continue;
    arr.sort((a,b)=> a.idx - b.idx);
    const first = arr[0]; const second = arr[1];
    const di = second.idx - first.idx;
    if(di>0){
      const centsStep = (second.cents - first.cents)/di;
      let stepRatio: Ratio | undefined;
      if(first.ratio && second.ratio && di===1){
        try { stepRatio = ratioDiv(second.ratio, first.ratio); } catch {}
      }
      if(!map[pref]) map[pref] = { cents: centsStep };
      if(stepRatio) map[pref].ratio = stepRatio;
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
  const meta: any = (coll as any).__genMeta;
  const periodRatio: Ratio | undefined = meta?.periodRatio;
  if(gX.ratio && (gy===0 || gY?.ratio)){
    try {
      const r1 = ratioPowSigned(gX.ratio, gx);
      const r2 = gy===0? toRatio(1n,1n) : ratioPowSigned(gY!.ratio!, gy);
      let combined = ratioMul(r1, r2);
      // wrap under period ratio if available
      if(periodRatio){
        const one = toRatio(1n,1n);
        // divide out period while >= period
        while(ratioCompare(combined, periodRatio) >= 0){ combined = ratioDiv(combined, periodRatio); }
        // ensure >= 1/1
        while(ratioCompare(combined, one) < 0){ combined = ratioMul(combined, periodRatio); }
      }
      ratio = combined;
    } catch { ratio = undefined; }
  }
  return { cents: totalCents, posCents, ...(ratio? { ratio } : {}) };
}
