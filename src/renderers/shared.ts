import type { ToneCollection, Tone } from '../core/tuning';
import { formatRatio, formatSmartDecimal, isApproximatelyEqual } from '../utils';

// Shared color palette reused by renderers (Phase 1 extraction)
export const GEN_COLORS = [
  { base:'#7aa2ff', stroke:'#243b7a', halo:'rgba(122,162,255,0.12)', label:'#cfe0ff' },
  { base:'#ffb37a', stroke:'#7a4b24', halo:'rgba(255,170,122,0.12)', label:'#ffe7cf' },
  { base:'#b07aff', stroke:'#422b7a', halo:'rgba(176,122,255,0.12)', label:'#e7d4ff' },
  { base:'#54e6c1', stroke:'#2b6b7a', halo:'rgba(84,230,193,0.12)', label:'#d4fff2' },
  { base:'#ff91c6', stroke:'#7a2b5a', halo:'rgba(255,145,198,0.12)', label:'#ffdcee' },
  { base:'#a6ff7a', stroke:'#4a7a2b', halo:'rgba(166,255,122,0.12)', label:'#ecffd9' },
  { base:'#7ad1ff', stroke:'#24527a', halo:'rgba(122,209,255,0.12)', label:'#d6f2ff' },
  { base:'#ffd37a', stroke:'#7a6124', halo:'rgba(255,211,122,0.12)', label:'#fff1d6' }
];

export function isMultiGen(coll: ToneCollection){
  // Treat any equal-division collection prefixes as non-generator: ed, edo, efo, efu
  const ED_PREFIXES = new Set(['ed','edo','efo','efu']);
  const prefixes = new Set(coll.tones.map(t=> t.id.split('-')[0]).filter(p=> !ED_PREFIXES.has(p)));
  return prefixes.size > 1;
}

// Access generator meta roots mapping if attached by builders
export function getRootsMeta(coll: ToneCollection): Record<string, number>{
  const genMeta: any = (coll as any).__genMeta || { roots:{}, steps:{} };
  return genMeta.roots || {};
}

// Compute the user-visible label for a tone (signed steps relative to generator root)
export function computeLabel(tone: Tone, roots: Record<string, number>, multiGen: boolean){
  if(tone.id === '0') return '0';
  // Equal division tones (single or synthetic).
  // We attach __edInfo = { kind: 'log'|'otonal'|'utonal', divisions: N }
  const edInfo: any = (tone as any).__edInfo;
  if(edInfo){
    const code = edInfo.kind === 'log' ? 'ed' : (edInfo.kind === 'otonal' ? 'od' : 'ud');
    const N = edInfo.divisions;
    const step = tone.index;
    let pStr: string;
    if(edInfo.periodRatio){
      const r = edInfo.periodRatio;
      pStr = (r.d === 1n) ? `${r.n}` : formatRatio(r.n, r.d);
    } else if(typeof edInfo.periodCents === 'number'){
      const pc = edInfo.periodCents; 
      const rounded = Math.round(pc*10)/10; 
      const asInt = Math.round(rounded);
      pStr = isApproximatelyEqual(rounded, asInt, 1e-6) ? `${asInt}c` : `${formatSmartDecimal(rounded, 1)}c`;
    } else {
      pStr = 'p';
    }
    return `${step}\\${N}${code}${pStr}`;
  }
  // Fallback legacy ed-* prefix (before metadata injection)
  if(/^ed(o|u)?-/.test(tone.id) || tone.id.startsWith('edo-') || tone.id.startsWith('efo-') || tone.id.startsWith('efu-')){
    const parts = tone.id.split('-');
    const stepStr = parts[parts.length-1];
    return `${stepStr}\\?edp`; // legacy fallback; unknown N
  }
  let genLabel = 'g1'; let stepRaw = tone.index;
  const parts = tone.id.split('-');
  if(parts.length===2){ genLabel = parts[0]; const s=parseInt(parts[1],10); if(!isNaN(s)) stepRaw = s; }
  const genNumMatch = genLabel.match(/^g(\d+)$/); const genNum = genNumMatch? parseInt(genNumMatch[1],10):1;
  const rootIdx = roots[genLabel] ?? 0;
  const signed = stepRaw - rootIdx;
  if(multiGen){
    return `${genNum}${signed>0? '+'+signed : String(signed)}`;
  }
  return signed>0? '+'+signed : String(signed);
}

// Build overlap groups for stacking labels. Adds pseudo-tones for merged IDs.
export function buildGroups(coll: ToneCollection){
  const groupMap = new Map<string, Tone[]>();
  const key = (t:Tone)=> (Math.round(t.posCents*1000)).toString();
  for(const t of coll.tones){
    const k = key(t);
    let arr = groupMap.get(k); if(!arr){ arr=[]; groupMap.set(k, arr); }
    arr.push(t);
    const merged: string[] | undefined = (t as any).mergedIds;
    if(merged && merged.length){
      for(const mid of merged){ arr.push({ ...t, id: mid } as any); }
    }
  }
  const groupIndex = new Map<string, { idx:number; size:number; base:number }>();
  for(const arr of groupMap.values()){
    if(arr.length>1){
      arr.sort((a,b)=>{
        const [ag,as] = a.id.split('-'); const [bg,bs] = b.id.split('-');
        if(ag!==bg) return ag.localeCompare(bg);
        return parseInt(as,10)-parseInt(bs,10);
      });
    }
    let baselineIdx = 0;
    for(let i=0;i<arr.length;i++){
      const parts = arr[i].id.split('-');
      if(parts.length===2){ const s=parseInt(parts[1],10); if(s===0){ baselineIdx = i; break; } }
    }
    arr.forEach((t,i)=> groupIndex.set(t.id, { idx:i, size:arr.length, base:baselineIdx }));
  }
  return { groupIndex };
}
