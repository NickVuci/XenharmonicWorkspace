import type { Tone, ToneCollection, Interval } from './core/tuning';
import { getRootsMeta } from './renderers/shared';
import { approxRatioFromCents } from './ratioApprox';

export interface LastParams {
  periodInterval: Interval;
  generatorInterval: Interval;
  generator2Interval?: Interval;
}

export interface PitchAnalysisDeps {
  table: HTMLTableElement;
  selectionEl: HTMLElement;
  getPeriodMultiplier(): number;
  getLastParams(): LastParams | null;
  getColl(): ToneCollection | null;
  emit: (type: string, payload: any)=> void;
  isActive: (id: string)=> boolean;
}

export function renderPitchTable(deps: PitchAnalysisDeps){
  const coll = deps.getColl();
  if(!coll) return;
  const lastParams = deps.getLastParams();
  const tbody = deps.table.querySelector('tbody')!;
  tbody.innerHTML='';
  const multiGen = !!lastParams?.generator2Interval;
  const roots = coll ? getRootsMeta(coll) : {};
  let ordinal = 0;
  // Identify new root (posCents==0 after rotation) if present
  const root = coll.tones.find(t=> Math.abs(t.posCents) < 1e-6) || coll.tones[0];
  for(const t of coll.tones){
    const tr = document.createElement('tr');
    tr.setAttribute('data-tone-id', t.id);
    // If both root and this tone have exact ratios (after rotation we normalized), use them; else approximate relative cents.
    let ratioStr: string;
    if(t === root){
      ratioStr = '1/1';
    } else if(t.ratio && root.ratio){
      // Ensure n>d form (greater than unison). If <=1, attempt to raise by period ratio from last params.
      let n = t.ratio.n, d = t.ratio.d;
      if(n * 1n <= d * 1n){
        const lp = deps.getLastParams();
        if(lp && lp.periodInterval.kind==='ratio'){
          // multiply by period until >1 or once (avoid runaway)
          n = n * lp.periodInterval.ratio.n;
          d = d * lp.periodInterval.ratio.d;
        } else {
          // fallback: invert to keep n>d convention if still not >1
          if(n < d){ const tn = n; n = d; d = tn; }
        }
      }
      ratioStr = `${n}/${d}`;
    } else {
      const delta = ((t.posCents - root.posCents) % coll.periodCents + coll.periodCents) % coll.periodCents;
      ratioStr = '~'+approxRatioFromCents(delta).ratio;
    }
    // Derive signed generator label matching diagram notation: g + signed offset (multi-gen) or just signed offset (single gen)
    let displayId: string;
    if(t.id==='0'){
      displayId = '0';
    } else if((t as any).__edInfo){
      const edInfo: any = (t as any).__edInfo;
      const kindLetter = edInfo.kind === 'log' ? 'e' : (edInfo.kind === 'otonal' ? 'o' : 'u');
      // Future: collection index when multiple ED overlays exist; for now 1
      const collectionIdx = 1;
      displayId = `${kindLetter}${collectionIdx}.${t.index}`;
    } else {
      // Generator tone: gN+/-offset relative to its root
      const parts = t.id.split('-');
      if(parts.length===2){
        const genPrefix = parts[0];
        const stepIdx = parseInt(parts[1],10);
        const rootIdx = roots[genPrefix] ?? 0;
        const signed = stepIdx - rootIdx;
        const genNumMatch = genPrefix.match(/^g(\d+)$/); const genNum = genNumMatch? genNumMatch[1]:genPrefix.replace('g','');
        const signStr = signed>=0? `+${signed}` : `${signed}`;
        displayId = `g${genNum}${signStr}`;
      } else {
        displayId = t.id;
      }
    }
    tr.innerHTML = `<td style="padding:2px 4px;">${ordinal}</td>`+
                   `<td>${displayId}</td>`+
                   `<td>${t.posCents.toFixed(1)}</td>`+
                   `<td>${ratioStr}</td>`+
                   `<td data-hz="1" data-basehz="${t.freqHz}">${(t.freqHz * deps.getPeriodMultiplier()).toFixed(1)}</td>`;
    tbody.appendChild(tr);
    ordinal++;
  }
  // Period row
  const periodRow = document.createElement('tr');
  periodRow.setAttribute('data-tone-id','period');
  const periodRatioStr = lastParams?.periodInterval.kind==='ratio'
    ? `${lastParams.periodInterval.ratio.n}/${lastParams.periodInterval.ratio.d}`
    : ('~'+approxRatioFromCents(coll.periodCents).ratio);
  const rootTone = coll.tones.find(t=> Math.abs(t.posCents) < 1e-6) || coll.tones.find(t=> t.index===0) || coll.tones[0];
  const periodBaseHz = rootTone ? rootTone.freqHz * Math.pow(2, coll.periodCents/1200) : 0;
  periodRow.innerHTML = `<td style="padding:2px 4px;">${ordinal}</td>`+
                        `<td>P</td>`+
                        `<td>${coll.periodCents.toFixed(1)}</td>`+
                        `<td>${periodRatioStr}</td>`+
                        `<td data-hz="1" data-basehz="${periodBaseHz}">${(periodBaseHz * deps.getPeriodMultiplier()).toFixed(1)}</td>`;
  tbody.appendChild(periodRow);
  // Attach delegated click handler once
  if(!(deps.table as any)._paClickBound){
    deps.table.addEventListener('click', e=>{
      const tr = (e.target as HTMLElement).closest('tr');
      if(!tr) return;
      if(!deps.table.contains(tr)) return; // safety
      const id = tr.getAttribute('data-tone-id'); if(!id) return;
      const collNow = deps.getColl(); if(!collNow) return;
      if(deps.isActive(id)){
        deps.emit('tone/noteOff', { id });
      } else {
        if(id==='period'){
          const rootTone2 = collNow.tones.find(t=> Math.abs(t.posCents) < 1e-6) || collNow.tones.find(t=> t.index===0) || collNow.tones[0];
          if(!rootTone2) return;
          const freq = rootTone2.freqHz * Math.pow(2, collNow.periodCents/1200) * deps.getPeriodMultiplier();
          deps.emit('tone/select', { id });
          deps.emit('tone/noteOn', { id, freqHz: freq });
        } else {
          const tone = collNow.tones.find(t=> t.id===id); if(!tone) return;
            const freq = tone.freqHz * deps.getPeriodMultiplier();
            deps.emit('tone/select', { id });
            deps.emit('tone/noteOn', { id, freqHz: freq });
        }
      }
    });
    (deps.table as any)._paClickBound = true;
  }
}

export function updatePitchTableHz(deps: PitchAnalysisDeps){
  const coll = deps.getColl(); if(!coll) return;
  const mult = deps.getPeriodMultiplier();
  const rows = deps.table.querySelectorAll('tbody tr');
  rows.forEach(row=>{
    const cell = row.querySelector('[data-hz]') as HTMLElement | null;
    if(!cell) return;
    const base = Number(cell.getAttribute('data-basehz'));
    if(!isFinite(base)) return;
    cell.textContent = (base * mult).toFixed(1);
  });
}

export function renderSelectionSummary(
  deps: PitchAnalysisDeps,
  activeIds: Set<string>
){
  const coll = deps.getColl();
  const el = deps.selectionEl;
  if(!coll || activeIds.size===0){ el.textContent=''; highlightActive(deps, activeIds); return; }
  const ids = [...activeIds];
  const idMap = new Map(coll.tones.map(t=>[t.id,t] as const));
  const tones: Tone[] = [];
  for(const id of ids){
    if(id==='period'){
  const rootTone3 = coll.tones.find(t=> Math.abs(t.posCents) < 1e-6) || coll.tones.find(t=> t.index===0) || coll.tones[0];
  const baseHz = rootTone3 ? rootTone3.freqHz : 0;
  const periodHz = baseHz * Math.pow(2, coll.periodCents/1200);
      const lp = deps.getLastParams();
      const periodTone: Tone & { ratio?: { n: bigint; d: bigint } } = {
        id:'period', index: coll.tones.length, posCents: coll.periodCents, cents: coll.periodCents, freqHz: periodHz,
        ratio: (lp && lp.periodInterval.kind==='ratio') ? lp.periodInterval.ratio : undefined
      } as any;
      tones.push(periodTone);
    } else {
      const t = idMap.get(id); if(t) tones.push(t);
    }
  }
  if(tones.length<=1){ el.textContent=''; highlightActive(deps, activeIds); return; }
  tones.sort((a,b)=>a.posCents-b.posCents);
  const base = tones[0];
  const periodC = coll.periodCents;
  function normDelta(c:number){ let d = c - base.posCents; if(d<0) d += periodC; if(d>periodC) d%=periodC; return d; }
  function gcdBig(a: bigint, b: bigint): bigint { while(b!==0n){ const t=a%b; a=b; b=t; } return a<0n? -a:a; }
  function intervalRatio(tone: Tone){
    if(!tone.ratio || !base.ratio) return null;
    const n = (tone.ratio.n * base.ratio.d);
    const d = (tone.ratio.d * base.ratio.n);
    const gn = gcdBig(n,d); return { n: n/gn, d: d/gn };
  }
  const intervals = tones.slice(1).map(t=>{
    const cents = normDelta(t.posCents);
    let centsAdj = cents;
    if(centsAdj>periodC/2) centsAdj = centsAdj - periodC;
    const rExact = intervalRatio(t);
    const rStr = rExact? `${rExact.n}/${rExact.d}` : ('~'+approxRatioFromCents(((t.posCents%periodC)+periodC)%periodC).ratio);
    return { cents: centsAdj, ratio: rStr };
  });
  el.textContent = intervals.map(i=> `${i.cents.toFixed(1)}c(${i.ratio})`).join('  ');
  highlightActive(deps, activeIds);
}

export function highlightActive(deps: PitchAnalysisDeps, activeIds: Set<string>){
  const rows = deps.table.querySelectorAll('tbody tr');
  rows.forEach(r=> r.classList.remove('pa-row-active'));
  activeIds.forEach(id=>{
    const r = deps.table.querySelector(`tbody tr[data-tone-id="${id}"]`);
    if(r) r.classList.add('pa-row-active');
  });
}
