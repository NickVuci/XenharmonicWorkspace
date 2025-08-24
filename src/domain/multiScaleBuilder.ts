import { stackGenerator, type Interval, type ToneCollection, ratioDiv, ratioMul, ratioCompare, type Tone, intervalToCents } from '../core/tuning';

export interface MultiGenSpec {
  interval: Interval;
  steps: number;
  rootIndex: number; // rotation index
  includeUnison: boolean; // only true for first
  idPrefix: string; // g1, g2, g3 ...
}

export interface MultiBuildParams {
  periodInterval: Interval;
  generators: MultiGenSpec[]; // first is primary
  refHz: number;
  mergeToleranceCents?: number; // default 0.5
  preserveCrossPrefixDuplicates?: boolean; // when true, keep near-duplicate tones from different generators (no collapsing)
}

export interface MultiBuildResult {
  coll: ToneCollection;
  lastParams: { periodInterval: Interval; generatorInterval: Interval; generator2Interval?: Interval };
}

/** Generalized multi-generator scale builder (collapsed rotation semantics). */
export function buildMultiScale(p: MultiBuildParams): MultiBuildResult {
  if(p.generators.length === 0) throw new Error('No generators provided');
  const ref = { refHz: p.refHz, refNoteCents: 0 };
  const stacks: ToneCollection[] = [];
  for(const g of p.generators){
    const coll = stackGenerator(p.periodInterval, g.interval, { steps: g.steps, includeUnison: g.includeUnison }, ref, g.idPrefix);
    if(g.rootIndex > 0 && g.rootIndex <= g.steps){
      rotateCollection(coll, g.rootIndex, p, g.idPrefix);
    }
    stacks.push(coll);
  }
  // Merge all stacks with tolerance
  const tol = p.mergeToleranceCents ?? 0.5;
  let merged = stacks[0];
  for(let i=1;i<stacks.length;i++){
    merged = mergeCollections(merged, stacks[i], tol, !!p.preserveCrossPrefixDuplicates);
  }
  // Inject universal unison before normalization
  merged = injectUniversalUnison(merged, p.refHz, p.periodInterval);
  // Attach generator metadata for signed label computation
  const roots: Record<string, number> = {}; const steps: Record<string, number> = {}; const intervals: Record<string, { cents:number; ratio?: any }> = {};
  for(const g of p.generators){
    roots[g.idPrefix] = g.rootIndex; steps[g.idPrefix] = g.steps;
    const cents = intervalToCents(g.interval);
    intervals[g.idPrefix] = { cents, ...(g.interval.kind==='ratio' ? { ratio: g.interval.ratio } : {}) };
  }
  const periodRatio = p.periodInterval.kind==='ratio' ? p.periodInterval.ratio : undefined;
  (merged as any).__genMeta = { roots, steps, intervals, periodRatio };
  // Normalize ratios using universal unison
  const rootTone = merged.tones.find(t=> t.id==='0') || merged.tones[0];
  normalizeRatios(merged, rootTone, p.periodInterval);
  const lastParams = { periodInterval: p.periodInterval, generatorInterval: p.generators[0].interval, generator2Interval: p.generators[1]?.interval };
  return { coll: merged, lastParams };
}

function rotateCollection(coll: ToneCollection, rootIdx: number, p: MultiBuildParams, prefix: string){
  const targetId = prefix + '-' + rootIdx;
  const rootTone = coll.tones.find(t=> t.id === targetId);
  if(!rootTone) return;
  const rootAbs = rootTone.cents;
  for(const t of coll.tones){
    const rel = t.cents - rootAbs;
    const wrapped = ((rel % coll.periodCents) + coll.periodCents) % coll.periodCents;
    t.cents = rel;
    t.posCents = wrapped;
    t.freqHz = p.refHz * Math.pow(2, wrapped/1200);
  }
  rootTone.cents = 0; rootTone.posCents = 0; rootTone.freqHz = p.refHz;
  coll.tones.sort((a,b)=> a.posCents - b.posCents);
  // IMPORTANT: normalize ratios relative to the new rotated root so pitch analysis reflects rotation
  // (single-generator builder already did this inside its rotate; multi-generator path lacked it).
  normalizeRatios(coll, rootTone, p.periodInterval);
}

function normalizeRatios(coll: ToneCollection, rootTone: Tone, periodInterval: Interval){
  if(!rootTone.ratio){ for(const t of coll.tones) delete (t as any).ratio; return; }
  const rootR = rootTone.ratio;
  const one = { n:1n, d:1n } as const;
  const periodR = periodInterval.kind==='ratio' ? periodInterval.ratio : undefined;
  for(const t of coll.tones){
    if(t===rootTone){ t.ratio = one; continue; }
    if(!t.ratio){ delete (t as any).ratio; continue; }
    try {
      let r = ratioDiv(t.ratio, rootR);
      if(periodR){
        while(ratioCompare(r, periodR) >= 0) r = ratioDiv(r, periodR);
        while(ratioCompare(r, one) < 0) r = ratioMul(r, periodR);
      } else {
        if(r.n * 1n < r.d * 1n) r = ratioDiv(one as any, r);
      }
      t.ratio = r;
    } catch { delete (t as any).ratio; }
  }
}

function mergeCollections(a: ToneCollection, b: ToneCollection, tol: number, preserveCrossPrefix: boolean): ToneCollection {
  const merged: ToneCollection = { periodCents: a.periodCents, tones: [] };
  const pushUnique = (tones: ToneCollection['tones'])=>{
    for(const t of tones){
      // Preserve overlapping tones from different generator prefixes so rotations don't drop notes.
      const tPrefix = t.id.split('-')[0];
      const dup = merged.tones.find(x=> Math.abs(x.posCents - t.posCents) < tol);
      if(!dup){
        merged.tones.push(t);
      } else {
        if(preserveCrossPrefix){
          // When preserving, keep if different prefix.
          const dupPrefix = dup.id.split('-')[0];
          if(dupPrefix !== tPrefix){ merged.tones.push(t); }
        } else {
          // Collapsing: record merged id for label stacking visualization.
          const mi = (dup as any).mergedIds as string[] | undefined;
          if(mi){ if(!mi.includes(t.id)) mi.push(t.id); }
          else { (dup as any).mergedIds = [ t.id ]; }
        }
      }
    }
  };
  pushUnique(a.tones);
  pushUnique(b.tones.map(t=> ({ ...t })));
  // Sort; duplicates (same posCents) from different generators will appear adjacent.
  merged.tones.sort((x,y)=> x.posCents - y.posCents || x.id.localeCompare(y.id));
  return merged;
}

/** Insert a universal unison tone id '0'. Remove existing near-zero tones (g1-0 etc.). */
function injectUniversalUnison(coll: ToneCollection, refHz: number, periodInterval: Interval): ToneCollection {
  const ONE_CENT = 1e-6;
  coll.tones = coll.tones.filter(t=> t.id==='0' || Math.abs(t.posCents) >= ONE_CENT);
  if(!coll.tones.find(t=> t.id==='0')){
    coll.tones.push({ id:'0', index:0, posCents:0, cents:0, freqHz: refHz, ratio:{ n:1n, d:1n } });
  }
  coll.tones.sort((a,b)=> a.posCents - b.posCents || a.id.localeCompare(b.id));
  return coll;
}
