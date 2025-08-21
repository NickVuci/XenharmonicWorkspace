// Ratio approximation & caching utilities extracted from index.ts
export interface ApproxRatio { n:number; d:number; ratio:string }

// Quantize cents to 0.1c and normalize to pitch class (mod 1200)
const _cache = new Map<string, ApproxRatio>();
const _stats = { calls:0, hits:0, misses:0 };

export function approxRatioFromCents(cents: number, maxDen = 64): ApproxRatio {
  const norm = ((cents % 1200) + 1200) % 1200;
  const quant = Math.round(norm * 10); // 0.1 cent bins
  const key = maxDen + '|' + quant;
  _stats.calls++;
  const hit = _cache.get(key);
  if(hit){ _stats.hits++; return hit; }
  _stats.misses++;
  const target = Math.pow(2, norm/1200);
  let bestN=1, bestD=1, bestErr=Infinity;
  for(let d=1; d<=maxDen; d++){
    const n = Math.round(target*d);
    if(n<1) continue;
    const val = n/d;
    const err = Math.abs(Math.log(val/target));
    if(err < bestErr){ bestErr=err; bestN=n; bestD=d; }
  }
  const res: ApproxRatio = { n: bestN, d: bestD, ratio: bestN + '/' + bestD };
  _cache.set(key, res);
  return res;
}

export function flushApproxRatioCache(){ _cache.clear(); }
export function approxRatioStats(){ return { ..._stats, hitRate: _stats.calls? (_stats.hits/_stats.calls):0 }; }

// Optional: debug exposure helper
export function attachApproxRatioDebugToWindow(){
  (window as any).flushApproxRatioCache = flushApproxRatioCache;
  (window as any).approxRatioStats = approxRatioStats;
}
