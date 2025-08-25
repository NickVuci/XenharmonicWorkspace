import type { ToneCollection, Tone } from '../../core/tuning';
import { getRootsMeta, isMultiGen } from '../shared';

export interface PreparedToneData {
  roots: Record<string, number>;
  multi: boolean;
  generatorPrefixes: string[]; // sorted g1, g2, ...
  perGenerator: Map<string, Map<number, Tone>>; // prefix -> (relative step -> tone)
  hasG2: boolean;
}

export interface ExtrapNode {
  gx: number; gy: number;
  tone: Tone;          // actual or synthetic
  isActual: boolean;   // true if tone comes from collection
  interval?: { posCents: number; ratio?: { n:number; d:number } }; // for label strategies later
}

export interface EdNode { gx:number; gy:number; tone: Tone; posCents: number; wrappedIndex: number; }

// Simple caches (invalidate by key string)
let extrapCacheKey = ''; let extrapCache: ExtrapNode[] = [];
let singleGenCacheKey = ''; let singleGenCache: ExtrapNode[] = [];
let edCacheKey = ''; let edCacheNodes: EdNode[] = [];

// Cache prepared data keyed by a simple collection identity (length + first/last id)
let lastSig = '';
let lastPrepared: PreparedToneData | null = null;

export function prepareToneData(coll: ToneCollection | null): PreparedToneData | null {
  if(!coll) return null;
  const meta: any = (coll as any).__genMeta;
  const rootsMeta: Record<string, number> = meta?.roots || {};
  const intervalsMeta: Record<string, { cents:number }> = meta?.intervals || {};
  // Build a stable signature that changes when root rotations change even if first/last tone ids stay the same.
  const rootsSig = Object.keys(rootsMeta).sort().map(k=> k+':'+rootsMeta[k]).join(',');
  const intervalsSig = Object.keys(intervalsMeta).sort().map(k=> k+':'+intervalsMeta[k].cents.toFixed(5)).join(',');
  const sig = [
    coll.tones.length,
    (coll.tones[0]?.id||''),
    (coll.tones[coll.tones.length-1]?.id||''),
  rootsSig,
  intervalsSig
  ].join('|');
  if(lastPrepared && sig === lastSig){ return lastPrepared; }
  const roots = getRootsMeta(coll);
  const multi = isMultiGen(coll);
  const perGenerator = new Map<string, Map<number, Tone>>();
  const prefixes = new Set<string>();
  for(const t of coll.tones){
    if(t.id==='0') continue;
    const [pref, stepStr] = t.id.split('-');
    if(!/^g\d+$/.test(pref)) continue;
    prefixes.add(pref);
    const rootShift = roots[pref] || 0;
    const relStep = (parseInt(stepStr||'0',10)||0) - rootShift;
    let mp = perGenerator.get(pref);
    if(!mp){ mp = new Map(); perGenerator.set(pref, mp); }
    mp.set(relStep, t);
  }
  const generatorPrefixes = Array.from(prefixes).sort((a,b)=> parseInt(a.slice(1),10)-parseInt(b.slice(1),10));
  const hasG2 = generatorPrefixes.includes('g2');
  lastSig = sig;
  lastPrepared = { roots, multi, perGenerator, generatorPrefixes, hasG2 };
  return lastPrepared;
}

// Equal-division base tone cache: key by rootFreq rounded + divisions
const edCache = new Map<string, Tone[]>();
export function getEdBaseTones(rootFreq: number, divisions: number): Tone[] {
  const k = Math.round(rootFreq)+'|'+divisions;
  const existing = edCache.get(k); if(existing) return existing;
  const period = 1200; // octave
  const stepCents = period / divisions;
  const arr: Tone[] = [];
  for(let i=0;i<divisions;i++){
    const pos = i * stepCents;
    const freqHz = rootFreq * Math.pow(2, pos/1200);
    arr.push({ id:`ed-${i}`, index:i, posCents:pos, cents:pos, freqHz });
  }
  edCache.set(k, arr);
  return arr;
}

// Build extrapolated grid (pair selection / auto multi-gen case)
export function buildExtrapGrid(args: {
  coll: ToneCollection;
  prepared: PreparedToneData;
  pairGX: string; pairGY: string;
  usePairSelection: boolean;
  showExtrap: boolean;
  Nx: number; Ny: number;
  rootFreq: number;
  extrapolateInterval: (coll: ToneCollection, gx:number, gy:number, pairGX:string, pairGY:string)=> { posCents:number; ratio?: { n: number | bigint; d: number | bigint } } | null;
}): ExtrapNode[] {
  const { coll, prepared, pairGX, pairGY, usePairSelection, showExtrap, Nx, Ny, rootFreq, extrapolateInterval } = args;
  // Include generator roots + interval cents signatures so cache invalidates when generator values change.
  const meta: any = (coll as any).__genMeta || {};
  const roots: Record<string, number> = meta.roots || {};
  const intervals: Record<string, { cents:number }> = meta.intervals || {};
  const ordered = Object.keys(intervals).sort((a,b)=> a.localeCompare(b));
  const rootsSig = Object.keys(roots).sort().map(k=> k+':'+roots[k]).join(',');
  const ivSig = ordered.map(k=> k+':'+intervals[k].cents.toFixed(5)).join(',');
  const key = [coll.tones.length, pairGX, pairGY, usePairSelection?'1':'0', showExtrap?'1':'0', Nx, Ny, rootFreq.toFixed(3), rootsSig, ivSig].join('|');
  if(extrapCacheKey===key) return extrapCache;
  const mapX = prepared.perGenerator.get(pairGX) || new Map<number,Tone>();
  const mapY = prepared.perGenerator.get(pairGY) || new Map<number,Tone>();
  const unison = coll.tones.find(t=> t.id==='0');
  const out: ExtrapNode[] = [];
  for(let gy=-Ny; gy<=Ny; gy++){
    for(let gx=-Nx; gx<=Nx; gx++){
  const raw = showExtrap ? extrapolateInterval(coll, gx, gy, pairGX, pairGY) : null;
  const intervalInfo = raw ? { posCents: raw.posCents, ratio: raw.ratio ? { n: Number(raw.ratio.n), d: Number(raw.ratio.d) } : undefined } : null;
  if(!intervalInfo && showExtrap) continue;
      let tone: Tone | undefined;
      let isActual = false;
      if(gx===0 && gy===0 && unison){ tone = unison; isActual = true; }
      else if(gy===0){ const t = mapX.get(gx); if(t){ tone=t; isActual=true; } }
      else if(gx===0){ const t = mapY.get(gy); if(t){ tone=t; isActual=true; } }
      if(!tone){
        if(!showExtrap) continue; // not drawing extrap nodes in non-extrap mode
        if(!intervalInfo) continue;
        const centsAbs = intervalInfo.posCents;
        const freqHz = rootFreq * Math.pow(2, centsAbs/1200);
        tone = { id:`x-${gx}_${gy}`, index:0, posCents:centsAbs, cents:centsAbs, freqHz };
      }
      out.push({ gx, gy, tone, isActual, interval: intervalInfo|| undefined });
    }
  }
  extrapCacheKey = key; extrapCache = out; return out;
}

// Build single generator lattice (single-gen or implicit auto with only one generator)
export function buildSingleGen(args:{
  targetGen: string;
  prepared: PreparedToneData;
  coll: ToneCollection;
  offsetSteps: number;
  Nx:number; Ny:number;
}): ExtrapNode[] {
  const { targetGen, prepared, coll, offsetSteps, Nx, Ny } = args;
  const key = [coll.tones.length, 'single', targetGen, offsetSteps, Nx, Ny].join('|');
  if(singleGenCacheKey===key) return singleGenCache;
  const rootShift = prepared.roots[targetGen] || 0;
  const per = prepared.perGenerator.get(targetGen) || new Map<number,Tone>();
  const out: ExtrapNode[] = [];
  for(let gy=-Ny; gy<=Ny; gy++){
    for(let gx=-Nx; gx<=Nx; gx++){
      const gxMapped = gx + gy*offsetSteps;
      const t = per.get(gxMapped);
      if(!t) continue;
      out.push({ gx, gy, tone: t, isActual: true });
    }
  }
  singleGenCacheKey = key; singleGenCache = out; return out;
}

// Build equal-division lattice
export function buildEqualDivision(args:{
  coll: ToneCollection | null;
  divisions: number; xStep: number; yStep: number;
  Nx:number; Ny:number; rootFreq:number;
}): EdNode[] {
  const { coll, divisions, xStep, yStep, Nx, Ny, rootFreq } = args;
  const key = [divisions, xStep, yStep, Nx, Ny, Math.round(rootFreq)].join('|');
  if(edCacheKey===key) return edCacheNodes;
  const base = getEdBaseTones(rootFreq, divisions);
  const stepCents = 1200 / divisions;
  const map = new Map<number,Tone>(); base.forEach(t=> map.set(t.index,t));
  const out: EdNode[] = [];
  for(let gy=-Ny; gy<=Ny; gy++){
    for(let gx=-Nx; gx<=Nx; gx++){
  // linear combination mapping: gx * xStep + gy * yStep
  const totalSteps = gx * xStep + gy * yStep;
      const posWrapped = ((totalSteps % divisions)+divisions)%divisions;
      const posCents = posWrapped * stepCents;
      const tone = map.get(posWrapped) || base[0];
      out.push({ gx, gy, tone, posCents, wrappedIndex: posWrapped });
    }
  }
  edCacheKey = key; edCacheNodes = out; return out;
}
