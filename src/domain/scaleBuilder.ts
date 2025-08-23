import { stackGenerator, type Interval, type ToneCollection, ratioDiv, ratioMul, ratioCompare, type Tone } from '../core/tuning';

export interface BuildParams {
  periodInterval: Interval;
  generatorInterval: Interval;
  generator2Interval?: Interval;
  steps: number;
  steps2?: number;
  includeUnison: boolean;
  refHz: number;
  primaryRootIndex: number; // selected rotation index for primary generator
  secondaryRootIndex?: number; // rotation index for second generator
  mergeToleranceCents?: number; // default 0.5
}

export interface BuildResult {
  coll: ToneCollection;
  lastParams: { periodInterval: Interval; generatorInterval: Interval; generator2Interval?: Interval };
}

/** Build (and rotate) one or two generator stacks, merge, normalize ratios, and apply collapsed rotation semantics. */
export function buildScale(p: BuildParams): BuildResult {
  const ref = { refHz: p.refHz, refNoteCents: 0 };
  const coll1 = stackGenerator(p.periodInterval, p.generatorInterval, { steps: p.steps, includeUnison: p.includeUnison }, ref, 'g1');
  // Rotate primary
  if(p.primaryRootIndex > 0 && p.primaryRootIndex <= p.steps){
    rotateCollection(coll1, p.primaryRootIndex, p);
  }
  let coll: ToneCollection;
  if(p.generator2Interval){
    const coll2 = stackGenerator(p.periodInterval, p.generator2Interval, { steps: p.steps2 ?? p.steps, includeUnison: false }, ref, 'g2');
    if(p.secondaryRootIndex && p.secondaryRootIndex > 0 && p.secondaryRootIndex <= (p.steps2 ?? p.steps)){
      rotateCollection(coll2, p.secondaryRootIndex, p, true);
    }
    coll = mergeCollections(coll1, coll2, p.mergeToleranceCents ?? 0.5);
  } else {
    coll = coll1;
  }
  const lastParams = { periodInterval: p.periodInterval, generatorInterval: p.generatorInterval, generator2Interval: p.generator2Interval };
  // Inject universal unison (id '0') as a constant reference, replacing any generator-specific unison tone.
  coll = injectUniversalUnison(coll, p.refHz, p.periodInterval);
  // Attach generator meta for labeling consistency with multi builder
  (coll as any).__genMeta = { roots: { g1: p.primaryRootIndex, ...(p.generator2Interval? { g2: p.secondaryRootIndex||0 }: {}) }, steps: { g1: p.steps, ...(p.generator2Interval? { g2: (p.steps2 ?? p.steps) }: {}) } };
  return { coll, lastParams };
}

function rotateCollection(coll: ToneCollection, rootIdx: number, p: BuildParams, isSecondary = false){
  const targetId = (isSecondary? 'g2':'g1') + '-' + rootIdx;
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
  normalizeRatios(coll, rootTone, p);
  if((window as any).__debugRotation){
    for(const t of coll.tones){
      const ideal = p.refHz * Math.pow(2, t.posCents/1200);
      if(Math.abs(ideal - t.freqHz) > 0.01){ console.warn('[rotation mismatch freq]', t.id, t.posCents, t.freqHz, 'ideal', ideal); }
      if(t.ratio){
        const cents = 1200 * (Math.log(Number(t.ratio.n)) - Math.log(Number(t.ratio.d))) / Math.log(2);
        if(Math.abs(cents - t.posCents) > 0.6){ console.warn('[rotation mismatch ratio]', t.id, 'ratioCents', cents.toFixed(3), 'posCents', t.posCents.toFixed(3)); }
      }
    }
  }
}

function normalizeRatios(coll: ToneCollection, rootTone: Tone, p: BuildParams){
  if(!rootTone.ratio){ for(const t of coll.tones) delete (t as any).ratio; return; }
  const rootR = rootTone.ratio;
  const one = { n:1n, d:1n } as const;
  const periodR = p.periodInterval.kind==='ratio' ? p.periodInterval.ratio : undefined;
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

function mergeCollections(a: ToneCollection, b: ToneCollection, tol: number): ToneCollection {
  const merged: ToneCollection = { periodCents: a.periodCents, tones: [] };
  const pushUnique = (tones: ToneCollection['tones'])=>{
    for(const t of tones){ if(!merged.tones.some(x=> Math.abs(x.posCents - t.posCents) < tol)) merged.tones.push(t); }
  };
  pushUnique(a.tones);
  pushUnique(b.tones.map(t=> ({ ...t }))); // shallow copy second set
  merged.tones.sort((x,y)=> x.posCents - y.posCents);
  return merged;
}

/** Ensure a single universal unison tone with id '0' exists (ratio 1/1, freq refHz) and remove other ~0c duplicates. */
function injectUniversalUnison(coll: ToneCollection, refHz: number, periodInterval: Interval): ToneCollection {
  const ONE_CENT = 1e-6;
  // Remove any existing near-zero tones (generator-specific unisons) except already injected '0'
  coll.tones = coll.tones.filter(t=> t.id==='0' || Math.abs(t.posCents) >= ONE_CENT);
  if(!coll.tones.find(t=> t.id==='0')){
    const unison: Tone = { id: '0', index: 0, posCents: 0, cents: 0, freqHz: refHz, ratio: { n:1n, d:1n } };
    coll.tones.push(unison);
  }
  coll.tones.sort((a,b)=> a.posCents - b.posCents || a.id.localeCompare(b.id));
  return coll;
}
