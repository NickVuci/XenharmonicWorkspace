import { toRatio, type Interval, type ToneCollection, stackGenerator, type Tone } from './core/tuning';
import { emit, on } from './bus';
import { initToneIfAvailable, attachAudio, panicAllNotes } from './audio';
import { mountLine } from './renderers/line';
import { mountCircle } from './renderers/circle';

// ---- DOM refs ----
const chkLine   = document.querySelector<HTMLInputElement>('#view-line')!;
const chkCircle = document.querySelector<HTMLInputElement>('#view-circle')!;
const stageLineWrap = document.querySelector<HTMLDivElement>('#stage-line-wrap')!;
const stageCircWrap = document.querySelector<HTMLDivElement>('#stage-circle-wrap')!;
const canvasLine = document.querySelector<HTMLCanvasElement>('#stage-line')!;
const canvasCirc = document.querySelector<HTMLCanvasElement>('#stage-circle')!;

const periodInput = document.querySelector<HTMLInputElement>("#periodInput")!;
const generatorInput = document.querySelector<HTMLInputElement>("#generatorInput")!;
const generatorSlider = document.querySelector<HTMLInputElement>("#generatorSlider")!;
const addSecondGenBtn = document.querySelector<HTMLButtonElement>("#addSecondGenBtn")!;
const generator2Wrap = document.querySelector<HTMLDivElement>("#gen2-wrap")!;
const generator2Input = document.querySelector<HTMLInputElement>("#generator2Input")!;
const generator2Slider = document.querySelector<HTMLInputElement>("#generator2Slider")!;
const steps2 = document.querySelector<HTMLInputElement>("#steps2")!;
const steps = document.querySelector<HTMLInputElement>("#steps")!;
const refHz = document.querySelector<HTMLInputElement>("#refHz")!;
const volumeSlider = document.querySelector<HTMLInputElement>("#volume")!;

// Legacy KV panel removed
// Pitch Analysis panel elements
const paSel = document.querySelector<HTMLElement>('#pa-selection');
// Period summary removed (redundant with header shift indicator)
const paTable = document.querySelector<HTMLTableElement>('#pa-table');
const elPeriodShift = document.querySelector<HTMLElement>('#periodShiftIndicator')!;
let lastParams: { periodInterval: Interval; generatorInterval: Interval; generator2Interval?: Interval } | null = null;

let coll: ToneCollection | null = null;
let unmountLine: (()=>void) | null = null;
let unmountCircle: (()=>void) | null = null;
// Track active (sounding) notes by stable tone id
const activeIds = new Set<string>();

// --- Keyboard Controls ---
// Keyboard mapping order (bottom row first): z x c v b n m , . / then home row, then top row.
// Period point (synthetic) occupies the index immediately after the last scale tone.
const keySequence = 'zxcvbnm,./asdfghjkl;qwertyuiop[]';
const keyToIndex: Record<string, number> = {}; keySequence.split('').forEach((k,i)=> keyToIndex[k]=i);
const downKeys = new Set<string>();
let octaveShift = 0; // number of periods transposed (uses current period cents)
(window as any).periodShift = octaveShift;
let sustainPedal = false; // Shift key acts as pedal
// Track which scale index each keyboard key currently holds sounding
const keyActiveIndex = new Map<string, string>();
// Track mouse notes being held only by sustain (not by keyboard)
(window as any).__pedalMouseIds ||= new Set<string>();

function panic(){
  // Emit noteOff for all active ids so renderers clear highlights
  for (const id of [...activeIds]) emit('tone/noteOff', { id });
  activeIds.clear();
  keyActiveIndex.clear();
  downKeys.clear();
  sustainPedal = false;
  (window as any).sustainPedal = sustainPedal;
  panicAllNotes();
  renderSelectionSummary(activeIds, coll);
}

function periodMultiplier(){ if(!coll) return 1; return Math.pow(2, (octaveShift * coll.periodCents)/1200); }
function updatePeriodShiftUI(){ const mult = periodMultiplier(); elPeriodShift.textContent = `${octaveShift} (×${mult.toFixed(3)})`; }
function noteOnFromKey(k: string){
  if(!coll) return; if(!(k in keyToIndex)) return;
  const pos = keyToIndex[k];
  if(pos < coll.tones.length){
    const tone = coll.tones[pos]; if(!tone) return;
    emit('tone/select', { id: tone.id });
    emit('tone/noteOn', { id: tone.id, freqHz: tone.freqHz * periodMultiplier() });
    keyActiveIndex.set(k, tone.id);
  } else if (pos === coll.tones.length){
    // Synthetic period tone (next after last scale tone)
    const uni = coll.tones.find(t=> t.index===0);
    if(!uni) return;
    const periodFreq = uni.freqHz * Math.pow(2, coll.periodCents/1200);
    emit('tone/select', { id: 'period' });
    emit('tone/noteOn', { id: 'period', freqHz: periodFreq * periodMultiplier() });
    keyActiveIndex.set(k, 'period');
  }
}
function noteOffFromKey(k: string){
  if(!coll) return; if(!(k in keyToIndex)) return;
  const pos = keyToIndex[k];
  if(pos < coll.tones.length){
    const tone = coll.tones[pos]; if(!tone) return; emit('tone/noteOff', { id: tone.id }); keyActiveIndex.delete(k);
  } else if (pos === coll.tones.length){
    emit('tone/noteOff', { id: 'period' }); keyActiveIndex.delete(k);
  }
}

window.addEventListener('keydown', e => {
  const k = e.key;
  // If generator slider focused, disable period shift (ArrowUp/Down reserved for fine slider moves)
  if (document.activeElement === generatorSlider && (k === 'ArrowUp' || k === 'ArrowDown')) return;
  // Panic (` or ~ key - typically ` key code is '`')
  if (k === '`'){ panic(); return; }
  if (k === 'Shift'){ sustainPedal = true; (window as any).sustainPedal = sustainPedal; return; }
  (window as any).sustainPedal = sustainPedal; // keep window state in sync
  if (k === 'ArrowUp'){ octaveShift += 1; (window as any).periodShift = octaveShift; updatePeriodShiftUI(); return; }
  if (k === 'ArrowDown'){ octaveShift -= 1; (window as any).periodShift = octaveShift; updatePeriodShiftUI(); return; }
  const low = k.toLowerCase();
  if(!(low in keyToIndex)) return;
  if(downKeys.has(low)) return; // ignore repeats
  downKeys.add(low);
  noteOnFromKey(low);
});
window.addEventListener('keyup', e => {
  const k = e.key;
  if (k === 'Shift'){ sustainPedal = false; (window as any).sustainPedal = sustainPedal;
    // Release any notes whose keyboard key is no longer physically held
    for (const [key, id] of [...keyActiveIndex.entries()]){
      if (!downKeys.has(key)){
        emit('tone/noteOff', { id });
        keyActiveIndex.delete(key);
      }
    }
    const pedalMouse: Set<string> = (window as any).__pedalMouseIds;
    for (const id of [...pedalMouse]){ emit('tone/noteOff', { id }); pedalMouse.delete(id); }
    renderSelectionSummary(activeIds, coll);
    return; }
  const low = k.toLowerCase();
  if(!downKeys.has(low)) return; downKeys.delete(low);
  if(!(low in keyToIndex)) return;
  if(!sustainPedal) noteOffFromKey(low);
});

function parseInterval(str: string, fallback: Interval): Interval {
  if(!str){ return fallback; }
  const s = str.trim();
  // cents pattern: number ending with c or plain number + 'c'
  const centsMatch = s.match(/^([+-]?[0-9]+(?:\.[0-9]+)?)c$/i);
  if(centsMatch){ const v = Number(centsMatch[1]); if(isFinite(v)) return { kind:'cents', cents: v }; }
  // ratio pattern: n/d
  const ratioMatch = s.match(/^([0-9]+)\s*\/\s*([0-9]+)$/);
  if(ratioMatch){ try { return { kind:'ratio', ratio: toRatio(BigInt(ratioMatch[1]), BigInt(ratioMatch[2])) }; } catch{/*ignore*/} }
  // plain number treat as cents
  const num = Number(s);
  if(isFinite(num)) return { kind:'cents', cents: num };
  return fallback;
}

function intervalToDisplay(i: Interval): string {
  if(i.kind==='ratio') return `${i.ratio.n}/${i.ratio.d}`;
  return i.cents.toFixed(3)+'c';
}

function intervalToCents(i: Interval): number {
  if(i.kind==='ratio') return 1200 * (Math.log(Number(i.ratio.n)) - Math.log(Number(i.ratio.d))) / Math.log(2);
  return i.cents;
}

function getParams(){
  const periodI = parseInterval(periodInput.value, { kind:'ratio', ratio: toRatio(2n,1n) });
  const genI = parseInterval(generatorInput.value, { kind:'ratio', ratio: toRatio(3n,2n) });
  const hasSecond = generator2Wrap.style.display !== 'none';
  const gen2I = hasSecond ? parseInterval(generator2Input.value, genI) : undefined;
  const P = {
    periodInterval: periodI,
    generatorInterval: genI,
    generator2Interval: gen2I,
    periodCents: periodI.kind==='ratio' ? ( // convert for display convenience
      1200 * (Math.log(Number(periodI.ratio.n)) - Math.log(Number(periodI.ratio.d))) / Math.log(2)
    ) : periodI.cents,
    generator: genI,
  steps: Math.max(1, Number(steps.value||1)),
  steps2: hasSecond ? Math.max(1, Number(steps2.value||1)) : undefined,
  includeUnison: true,
    refHz: Number(refHz.value||392),
  };
  // normalize inputs to canonical display
  periodInput.value = intervalToDisplay(periodI);
  generatorInput.value = intervalToDisplay(genI);
  if(gen2I) generator2Input.value = intervalToDisplay(gen2I);
  // sync slider: clamp within period
  const genC = ((intervalToCents(genI) % P.periodCents) + P.periodCents) % P.periodCents;
  generatorSlider.max = P.periodCents.toString();
  generatorSlider.value = genC.toFixed(3);
  if(gen2I){ const g2C = ((intervalToCents(gen2I) % P.periodCents)+P.periodCents)%P.periodCents; generator2Slider.max=P.periodCents.toString(); generator2Slider.value=g2C.toFixed(3); }
  // slider readout removed; value reflected only in input box now
  return P;
}

function mountOrUnmount(){
  // Line
  if (chkLine.checked){
    stageLineWrap.style.display = '';
    if (!unmountLine) unmountLine = mountLine(canvasLine);
  } else {
    stageLineWrap.style.display = 'none';
    if (unmountLine){ unmountLine(); unmountLine = null; }
  }
  // Circle
  if (chkCircle.checked){
    stageCircWrap.style.display = '';
    if (!unmountCircle) unmountCircle = mountCircle(canvasCirc);
  } else {
    stageCircWrap.style.display = 'none';
    if (unmountCircle){ unmountCircle(); unmountCircle = null; }
  }
  // Push current scale to any (new) listeners
  if (coll) emit('scale/update', { coll, params: getParams() });
}

// --- Ratio Approximation Cache ---
// Quantize cents to 0.1c resolution and normalize to pitch class (mod 1200) for cache key.
const _approxRatioCache = new Map<string, { n:number; d:number; ratio:string }>();
const _approxRatioStats = { calls:0, hits:0, misses:0 };
function approxRatioFromCents(cents: number, maxDen = 64){
  // Normalize to [0,1200) for pitch class equivalence
  const norm = ((cents % 1200) + 1200) % 1200;
  const quant = Math.round(norm * 10); // 0.1 cent bins
  const key = maxDen + '|' + quant;
  _approxRatioStats.calls++;
  const hit = _approxRatioCache.get(key);
  if(hit){ _approxRatioStats.hits++; return hit; }
  _approxRatioStats.misses++;
  const target = Math.pow(2, norm/1200);
  let bestN=1, bestD=1, bestErr=Infinity;
  for(let d=1; d<=maxDen; d++){
    const n = Math.round(target*d);
    if(n<1) continue;
    const val = n/d;
    const err = Math.abs(Math.log(val/target));
    if(err < bestErr){ bestErr=err; bestN=n; bestD=d; }
  }
  const res = { n: bestN, d: bestD, ratio: bestN + '/' + bestD };
  _approxRatioCache.set(key, res);
  return res;
}
// Debug helper (optional)
(window as any).flushApproxRatioCache = ()=> _approxRatioCache.clear();
(window as any).approxRatioStats = ()=> ({ ..._approxRatioStats, hitRate: _approxRatioStats.calls? (_approxRatioStats.hits/_approxRatioStats.calls):0 });
function updateKVById(_id: string){ /* legacy removed */ }

// ---------- Pitch Analysis Panel (WIP) ----------
function renderPitchTable(coll: ToneCollection){
  if(!paTable) return;
  const tbody = paTable.querySelector('tbody')!;
  tbody.innerHTML='';
  const multiGen = !!lastParams?.generator2Interval;
  let ordinal = 0;
  for(const t of coll.tones){
    const tr = document.createElement('tr');
    tr.setAttribute('data-tone-id', t.id);
    const ratioStr = t.ratio ? `${t.ratio.n}/${t.ratio.d}` : ('~'+approxRatioFromCents(t.posCents).ratio);
    let displayId = '';
    const m = t.id.match(/^g(\d+)-(\d+)$/);
    if(m){ const g=m[1]; const s=m[2]; displayId = multiGen ? `${g}-${s}` : s; }
    else displayId = t.id;
    tr.innerHTML = `<td style="padding:2px 4px;">${ordinal}</td>`+
                   `<td>${displayId}</td>`+
                   `<td>${t.posCents.toFixed(1)}</td>`+
                   `<td style=\"text-align:center;\">${ratioStr}</td>`+
                   `<td data-hz="1" data-basehz="${t.freqHz}">${(t.freqHz * periodMultiplier()).toFixed(1)}</td>`;
    tbody.appendChild(tr);
    ordinal++;
  }
  // Append period row
  const periodRow = document.createElement('tr');
  periodRow.setAttribute('data-tone-id','period');
  const periodRatioStr = lastParams?.periodInterval.kind==='ratio'
    ? `${lastParams.periodInterval.ratio.n}/${lastParams.periodInterval.ratio.d}`
    : ('~'+approxRatioFromCents(coll.periodCents).ratio);
  const uni = coll.tones.find(t=> t.index===0) || coll.tones[0];
  const periodBaseHz = uni ? uni.freqHz * Math.pow(2, coll.periodCents/1200) : 0;
  periodRow.innerHTML = `<td style="padding:2px 4px;">${ordinal}</td>`+
                        `<td>P</td>`+
                        `<td>${coll.periodCents.toFixed(1)}</td>`+
                        `<td style=\"text-align:center;\">${periodRatioStr}</td>`+
                        `<td data-hz="1" data-basehz="${periodBaseHz}">${(periodBaseHz * periodMultiplier()).toFixed(1)}</td>`;
  tbody.appendChild(periodRow);
  updateActiveRowHighlights(coll);
}

function updatePitchTableHz(coll: ToneCollection){
  if(!paTable) return; if(!coll) return;
  const tbody = paTable.querySelector('tbody'); if(!tbody) return;
  // Map tone ids to hz cells by row order
  const rows = Array.from(tbody.querySelectorAll('tr'));
  const mult = periodMultiplier();
  for(const row of rows){
    const cell = row.querySelector('[data-hz]') as HTMLElement | null;
    if(!cell) continue;
    const base = Number(cell.getAttribute('data-basehz'));
    if(!isFinite(base)) continue;
  cell.textContent = (base * mult).toFixed(1);
  }
}

function renderSelectionSummary(active: Set<string>, coll: ToneCollection | null){
  if(!paSel) return;
  if(!coll || active.size===0){ paSel.textContent=''; updateActiveRowHighlights(coll); return; }
  const ids = [...active];
  const idMap = new Map(coll.tones.map(t=>[t.id,t] as const));
  const tones: Tone[] = [];
  // Build tone list; include synthetic period if chosen
  for(const id of ids){
    if(id==='period'){
      const uni = coll.tones.find(t=> t.index===0) || coll.tones[0];
      const baseHz = uni ? uni.freqHz : 0;
      const periodHz = baseHz * Math.pow(2, coll.periodCents/1200);
      const periodTone: Tone & { ratio?: { n: bigint; d: bigint } } = {
        id:'period', index: coll.tones.length, posCents: coll.periodCents, cents: coll.periodCents, freqHz: periodHz, ratio: lastParams?.periodInterval.kind==='ratio'? lastParams.periodInterval.ratio: undefined
      } as any;
      tones.push(periodTone);
    } else {
      const t = idMap.get(id); if(t) tones.push(t);
    }
  }
  if(tones.length<=1){ paSel.textContent=''; updateActiveRowHighlights(coll); return; }
  // Sort by posCents
  tones.sort((a,b)=>a.posCents-b.posCents);
  const base = tones[0];
  const periodC = coll.periodCents;
  function normDelta(c:number){ let d = c - base.posCents; if(d<0) d += periodC; // keep 0..period
    if(d>periodC) d%=periodC; return d; }
  function gcdBig(a: bigint, b: bigint): bigint { while(b!==0n){ const t=a%b; a=b; b=t; } return a<0n? -a:a; }
  function intervalRatio(tone: Tone){
    if(!tone.ratio || !base.ratio) return null;
    const n = (tone.ratio.n * base.ratio.d);
    const d = (tone.ratio.d * base.ratio.n);
    let gn = gcdBig(n,d); return { n: n/gn, d: d/gn };
  }
  const intervals = tones.slice(1).map(t=>{
    const cents = normDelta(t.posCents);
    let centsAdj = cents; // choose shorter direction if > period/2
    if(centsAdj>periodC/2) centsAdj = centsAdj - periodC;
    const rExact = intervalRatio(t);
    const rStr = rExact? `${rExact.n}/${rExact.d}` : ('~'+approxRatioFromCents(((t.posCents%periodC)+periodC)%periodC).ratio);
    return { cents: centsAdj, ratio: rStr };
  });
  // Format
  const parts = intervals.map(i=> `${i.cents.toFixed(1)}c(${i.ratio})`);
  paSel.textContent = parts.join('  ');
  updateActiveRowHighlights(coll);
}

function updateActiveRowHighlights(coll: ToneCollection | null){
  if(!paTable) return;
  const rows = paTable.querySelectorAll('tbody tr');
  rows.forEach(r=> r.classList.remove('pa-row-active'));
  if(!coll) return;
  activeIds.forEach(id=>{
    const r = paTable.querySelector(`tbody tr[data-tone-id="${id}"]`);
    if(r) r.classList.add('pa-row-active');
  });
}

function updatePeriodBlock(_coll: ToneCollection | null){ /* removed */ }

function updatePeriodUI(){ /* no-op: single input now */ }
function updateGenUI(){ /* no-op: single input now */ }

[chkLine, chkCircle].forEach(el => el.addEventListener('change', mountOrUnmount));
// Defer rebuild for period/generator until Enter or blur; live for steps/refHz
[steps, refHz].forEach(el => el.addEventListener('input', rebuild));
function commitPeriod(){ rebuild(); }
function commitGenerator(){ rebuild(); }
// Slider interaction: updates generatorInput to cents and rebuilds when released / on Enter
let sliderActive = false;
let lastSliderRebuild = 0;
const SLIDER_REBUILD_INTERVAL_MS = 75; // throttle interval
generatorSlider.addEventListener('input', ()=>{
  sliderActive = true;
  const val = Number(generatorSlider.value);
  // set generator input to cents form (uncommitted until pointerup for performance)
  generatorInput.value = val.toFixed(3)+'c';
  const now = performance.now();
  if(now - lastSliderRebuild >= SLIDER_REBUILD_INTERVAL_MS){
    lastSliderRebuild = now;
    // lightweight rebuild to update tones while dragging
    commitGenerator();
  }
});
generatorSlider.addEventListener('change', ()=>{ sliderActive=false; commitGenerator(); });
generatorSlider.addEventListener('pointerup', ()=>{ if(sliderActive){ sliderActive=false; commitGenerator(); } });
generatorSlider.addEventListener('keydown', e=>{
  if(e.key.startsWith('Arrow')){
    e.preventDefault();
    // Determine current period in cents from last committed params or parse current input
    let periodInterval: Interval;
    if(lastParams){ periodInterval = lastParams.periodInterval; }
    else { periodInterval = parseInterval(periodInput.value, { kind:'ratio', ratio: toRatio(2n,1n) }); }
    const maxPeriod = intervalToCents(periodInterval);
    let delta = 0;
    if(e.key==='ArrowLeft') delta = -1;
    else if(e.key==='ArrowRight') delta = 1;
    else if(e.key==='ArrowUp') delta = 0.1;
    else if(e.key==='ArrowDown') delta = -0.1;
    if(delta!==0){
      const cur = Number(generatorSlider.value);
      const next = Math.min(Math.max(cur + delta, 0), maxPeriod);
      generatorSlider.value = next.toFixed(3);
      generatorSlider.dispatchEvent(new Event('input'));
    }
  }
});
periodInput.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); commitPeriod(); (e.target as HTMLElement).blur(); } });
generatorInput.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); commitGenerator(); (e.target as HTMLElement).blur(); } });
periodInput.addEventListener('blur', ()=> commitPeriod());
generatorInput.addEventListener('blur', ()=> commitGenerator());
volumeSlider.addEventListener('input', async ()=>{ try { const v = Number(volumeSlider.value)||0; (window as any).__setMasterVolume?.(v); } catch{} });
volumeSlider.addEventListener('change', async ()=>{ /* ensure ctx resumed after explicit user action */ try { const ctx = (window as any).AudioContextInstance; } catch{} });

function rebuild(){
  const P = getParams();
  const ref = { refHz: P.refHz, refNoteCents: 0 };
  // Primary generator collection
  const coll1 = stackGenerator(P.periodInterval, P.generatorInterval, { steps: P.steps, includeUnison: P.includeUnison }, ref, 'g1');
  if(P.generator2Interval){
    const coll2 = stackGenerator(P.periodInterval, P.generator2Interval, { steps: P.steps2 ?? P.steps, includeUnison: false }, ref, 'g2');
    // Merge tones (dedupe by posCents within ~0.5 cents)
    const merged: ToneCollection = { periodCents: coll1.periodCents, tones: [] };
    const pushUnique = (tones: ToneCollection['tones'])=>{
      for(const t of tones){
        if(!merged.tones.some(x=> Math.abs(x.posCents - t.posCents) < 0.5)) merged.tones.push(t);
      }
    };
    pushUnique(coll1.tones);
    // For second generator keep original step in t.index but display logic previously offset by +1000.
    // We retain underlying index but add display label semantics later; preserve id (already unique via prefix).
    pushUnique(coll2.tones.map(t=>({ ...t })));
    merged.tones.sort((a,b)=>a.posCents-b.posCents);
    coll = merged;
  } else {
    coll = coll1;
  }
// steps2 live update triggers rebuild
[steps2].forEach(el => el.addEventListener('input', rebuild));
  lastParams = { periodInterval: P.periodInterval, generatorInterval: P.generatorInterval, generator2Interval: P.generator2Interval };
  emit('scale/update', { coll, params: P });
  updatePeriodShiftUI();
  // Pitch analysis updates
  renderPitchTable(coll);
  renderSelectionSummary(activeIds, coll);
  updatePeriodBlock(coll);
}

// --- Second generator UI events ---
addSecondGenBtn.addEventListener('click', ()=>{
  const showing = generator2Wrap.style.display !== 'none';
  if(showing){
    generator2Wrap.style.display='none';
    addSecondGenBtn.classList.remove('active');
  } else {
    generator2Wrap.style.display='flex';
    addSecondGenBtn.classList.add('active');
  }
  rebuild();
});
generator2Slider.addEventListener('input', ()=>{
  const val = Number(generator2Slider.value);
  generator2Input.value = val.toFixed(3)+'c';
});
generator2Slider.addEventListener('change', ()=> rebuild());
generator2Slider.addEventListener('pointerup', ()=> rebuild());
generator2Slider.addEventListener('keydown', e=>{
  if(e.key.startsWith('Arrow')){
    e.preventDefault();
    let periodInterval: Interval;
    if(lastParams){ periodInterval = lastParams.periodInterval; }
    else { periodInterval = parseInterval(periodInput.value, { kind:'ratio', ratio: toRatio(2n,1n) }); }
    const maxPeriod = intervalToCents(periodInterval);
    let delta = 0;
    if(e.key==='ArrowLeft') delta = -1;
    else if(e.key==='ArrowRight') delta = 1;
    else if(e.key==='ArrowUp') delta = 0.1;
    else if(e.key==='ArrowDown') delta = -0.1;
    if(delta!==0){
      const cur = Number(generator2Slider.value);
      const next = Math.min(Math.max(cur + delta, 0), maxPeriod);
      generator2Slider.value = next.toFixed(3);
      generator2Slider.dispatchEvent(new Event('input'));
    }
  }
});
generator2Input.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); rebuild(); (e.target as HTMLElement).blur(); } });
generator2Input.addEventListener('blur', ()=> rebuild());

(async function main(){
  await initToneIfAvailable();
  const offSel = on('tone/select', ({ id }) => updateKVById(id));
  const offOn = on('tone/noteOn', ({ id }) => { activeIds.add(id); renderSelectionSummary(activeIds, coll); updateActiveRowHighlights(coll); });
  const offOff = on('tone/noteOff', ({ id }) => { activeIds.delete(id); renderSelectionSummary(activeIds, coll); updateActiveRowHighlights(coll); });
  attachAudio();
  updatePeriodUI(); updateGenUI();
  mountOrUnmount();
  rebuild();
  updatePeriodShiftUI();
  updatePeriodBlock(coll);
})();

// Period shift Hz live update hook: reuse existing keyboard arrow logic (periodMultiplier already changes)
window.addEventListener('keyup', e=>{
  if(e.key==='ArrowUp' || e.key==='ArrowDown'){
    if(coll){
      // Recompute Hz for each tone with new multiplier
      // Instead of re-stacking, adjust by multiplier ratio
      const mult = periodMultiplier();
      if(coll){
        for(const t of coll.tones){ /* freqHz recalculated originally on rebuild; here we only refresh table cells */ }
        updatePitchTableHz(coll);
        updatePeriodBlock(coll);
      }
    }
  }
});