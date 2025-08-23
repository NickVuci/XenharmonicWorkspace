import { toRatio, ratioDiv, ratioMul, ratioCompare, type Interval, type ToneCollection, stackGenerator, type Tone } from './core/tuning';
import { parseInterval, intervalToDisplay, intervalToCents } from './domain/intervals';
import { buildScale } from './domain/scaleBuilder';
import { createKeyboard, type KeyboardController } from './app/keyboard';
import { createPeriodShift, type PeriodShiftController } from './app/periodShift';
import { initGeneratorSliders } from './app/sliders';
import { approxRatioFromCents, flushApproxRatioCache, approxRatioStats, attachApproxRatioDebugToWindow } from './ratioApprox';
import { renderPitchTable as paRenderTable, updatePitchTableHz as paUpdateHz, renderSelectionSummary as paRenderSelection, highlightActive } from './pitchAnalysis';
import { emit, on } from './bus';
import { initToneIfAvailable, attachAudio, panicAllNotes } from './audio';
import { createViews, type ViewsController } from './app/views';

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
const generator2Root = document.querySelector<HTMLInputElement>("#generator2Root")!;
const steps = document.querySelector<HTMLInputElement>("#steps")!;
const generatorRoot = document.querySelector<HTMLInputElement>("#generatorRoot")!;
const refHz = document.querySelector<HTMLInputElement>("#refHz")!;
const volumeSlider = document.querySelector<HTMLInputElement>("#volume")!;

// Pitch Analysis panel elements
const paSel = document.querySelector<HTMLElement>('#pa-selection');
// Period summary removed (redundant with header shift indicator)
const paTable = document.querySelector<HTMLTableElement>('#pa-table');
const elPeriodShift = document.querySelector<HTMLElement>('#periodShiftIndicator')!;
let lastParams: { periodInterval: Interval; generatorInterval: Interval; generator2Interval?: Interval } | null = null;

let coll: ToneCollection | null = null;
// Views controller (line / circle)
let views: ViewsController | null = null;
// Track active (sounding) notes by stable tone id
const activeIds = new Set<string>();

// Keyboard controller
let keyboard: KeyboardController | null = null;
let periodShift: PeriodShiftController | null = null;
function periodMultiplier(){ return periodShift ? periodShift.getMultiplier() : 1; }
function updatePeriodShiftUI(){ if(!periodShift){ elPeriodShift.textContent = '0 (×1.000)'; } else { elPeriodShift.textContent = `${periodShift.getShift()} (×${periodMultiplier().toFixed(3)})`; } }
function panic(){ keyboard?.panic(); renderSelectionSummary(activeIds, coll); }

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
  steps: Math.max(0, Number(steps.value||0)), // max index (0 => only unison)
  steps2: hasSecond ? Math.max(0, Number(steps2.value||0)) : undefined,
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
  // Clamp root index within steps
  const maxRoot = Math.max(0, P.steps); // can choose any generated index up to max
  generatorRoot.max = String(maxRoot);
  let rootVal = Number(generatorRoot.value);
  if(!isFinite(rootVal) || rootVal < 0) rootVal = 0;
  if(rootVal > maxRoot) rootVal = maxRoot;
  generatorRoot.value = String(rootVal);
  // Second generator root clamp (parity; rotation not yet applied)
  if(steps2){
    const maxRoot2 = Math.max(0, P.steps2 ?? 0);
    generator2Root.max = String(maxRoot2);
    let root2Val = Number(generator2Root.value);
    if(!isFinite(root2Val) || root2Val < 0) root2Val = 0;
    if(root2Val > maxRoot2) root2Val = maxRoot2;
    generator2Root.value = String(root2Val);
  }
  // slider readout removed; value reflected only in input box now
  return P;
}

// Removed mountOrUnmount in favor of views controller

// --- Pitch Analysis integration (delegated) ---
const paDepsBase = () => ({
  table: paTable!,
  selectionEl: paSel!,
  getPeriodMultiplier: ()=> periodMultiplier(),
  getLastParams: ()=> lastParams,
  getColl: ()=> coll,
  emit: (type: string, payload: any)=> emit(type as any, payload),
  isActive: (id: string)=> activeIds.has(id)
});
function renderPitchTable(coll: ToneCollection){ if(!paTable) return; paRenderTable(paDepsBase()); }
function updatePitchTableHz(coll: ToneCollection){ if(!paTable) return; paUpdateHz(paDepsBase()); }
function renderSelectionSummary(active: Set<string>, _coll: ToneCollection | null){ if(!paSel) return; paRenderSelection(paDepsBase(), active); }
function updateActiveRowHighlights(_coll: ToneCollection | null){ if(!paTable) return; highlightActive(paDepsBase(), activeIds); }

function updatePeriodBlock(_coll: ToneCollection | null){ /* removed */ }

function updatePeriodUI(){ /* no-op: single input now */ }
function updateGenUI(){ /* no-op: single input now */ }

// view checkbox events handled inside createViews
// Defer rebuild for period/generator until Enter or blur; live for steps/refHz
[steps, refHz, generatorRoot, steps2, generator2Root].forEach(el => el.addEventListener('input', rebuild));
function commitPeriod(){ rebuild(); }
function commitGenerator(){ rebuild(); }
// Initialize generator sliders (primary + optional second)
initGeneratorSliders({
  generatorSlider,
  generatorInput,
  generator2Slider,
  generator2Input,
  getPeriodInterval: ()=> lastParams?.periodInterval || parseInterval(periodInput.value, { kind:'ratio', ratio: toRatio(2n,1n) }),
  commitGenerator: commitGenerator,
  commitGenerator2: ()=> rebuild(),
});
periodInput.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); commitPeriod(); (e.target as HTMLElement).blur(); } });
generatorInput.addEventListener('keydown', e=>{
  if(e.key==='Enter'){
    e.preventDefault();
    commitGenerator();
    (e.target as HTMLElement).blur();
    return;
  }
  if(e.key==='ArrowUp' || e.key==='ArrowDown'){
    e.preventDefault();
    // Parse current interval; convert to cents, adjust ±0.001, update display, rebuild
    const curI = parseInterval(generatorInput.value, { kind:'ratio', ratio: toRatio(3n,2n) });
    let cents: number;
    if(curI.kind==='ratio'){
      cents = 1200 * (Math.log(Number(curI.ratio.n)) - Math.log(Number(curI.ratio.d))) / Math.log(2);
    } else cents = curI.cents;
    const delta = (e.key==='ArrowUp') ? 0.001 : -0.001;
    cents += delta;
    // Clamp to >= 0, leave upper bound to period later during rebuild normalization
    if(cents < 0) cents = 0;
    generatorInput.value = cents.toFixed(3) + 'c';
    // Lightweight immediate rebuild
    commitGenerator();
  }
});
periodInput.addEventListener('blur', ()=> commitPeriod());
generatorInput.addEventListener('blur', ()=> commitGenerator());
volumeSlider.addEventListener('input', async ()=>{ try { const v = Number(volumeSlider.value)||0; (window as any).__setMasterVolume?.(v); } catch{} });
volumeSlider.addEventListener('change', async ()=>{ /* ensure ctx resumed after explicit user action */ try { const ctx = (window as any).AudioContextInstance; } catch{} });

function rebuild(){
  const P = getParams();
  const { coll: newColl, lastParams: lp } = buildScale({
    periodInterval: P.periodInterval,
    generatorInterval: P.generatorInterval,
    generator2Interval: P.generator2Interval,
    steps: P.steps,
    steps2: P.steps2,
    includeUnison: P.includeUnison,
    refHz: P.refHz,
    primaryRootIndex: Number(generatorRoot.value) || 0,
    secondaryRootIndex: Number(generator2Root.value) || 0,
  });
  coll = newColl;
  lastParams = lp;
  emit('scale/update', { coll, params: P });
  // steps2 live update triggers rebuild (ensure listener attached once)
  if(!(rebuild as any)._steps2Bound){ [steps2].forEach(el => el.addEventListener('input', rebuild)); (rebuild as any)._steps2Bound = true; }
  updatePeriodShiftUI();
  // Pitch analysis updates
  renderPitchTable(coll);
  renderSelectionSummary(activeIds, coll);
  updatePeriodBlock(coll);
  // Live retune any sustained active tones (keyboard or mouse held + sustain)
  if(coll){
    const mult = periodMultiplier();
    for(const id of activeIds){
      // Find tone (skip synthetic period handled separately)
      if(id === 'period'){
  const rootTone = coll.tones.find(t=> Math.abs(t.posCents) < 1e-6) || coll.tones.find(t=> t.index===0) || coll.tones[0];
  if(rootTone){ const pf = rootTone.freqHz * Math.pow(2, coll.periodCents/1200) * mult; emit('tone/updateFreq', { id: 'period', freqHz: pf }); }
        continue;
      }
      const t = coll.tones.find(t=> t.id===id);
      if(t){ emit('tone/updateFreq', { id, freqHz: t.freqHz * mult }); }
    }
  }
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
generator2Input.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); rebuild(); (e.target as HTMLElement).blur(); } });
generator2Input.addEventListener('blur', ()=> rebuild());

(async function main(){
  await initToneIfAvailable();
  const offSel = on('tone/select', ({ id }) => { /* selection event triggers highlight via renderSelectionSummary already */ });
  const offOn = on('tone/noteOn', ({ id }) => { activeIds.add(id); renderSelectionSummary(activeIds, coll); updateActiveRowHighlights(coll); });
  const offOff = on('tone/noteOff', ({ id }) => { activeIds.delete(id); renderSelectionSummary(activeIds, coll); updateActiveRowHighlights(coll); });
  attachAudio();
  updatePeriodUI(); updateGenUI();
  // Initialize views controller (mounts selected views)
  views = createViews({
    chkLine,
    chkCircle,
    stageLineWrap,
    stageCircWrap,
    canvasLine,
    canvasCirc,
    getCurrentScale: ()=> coll,
    getCurrentParams: ()=> getParams(),
    emit: (type,payload)=> emit(type as any, payload)
  });
  views.applyVisibility();
  // Dispose views (unmount renderers & listeners) on page unload
  window.addEventListener('beforeunload', () => { try { views?.destroy(); } catch{} });
  rebuild();
  // Setup period shift controller first
  periodShift = createPeriodShift({
    getColl: ()=> coll,
    updateIndicator: (shift,mult)=>{ elPeriodShift.textContent = `${shift} (×${mult.toFixed(3)})`; },
    onRetune: (mult)=>{
      if(!coll) return;
      for(const id of activeIds){
        if(id==='period'){
          const rootTone = coll.tones.find(t=> Math.abs(t.posCents) < 1e-6) || coll.tones.find(t=> t.index===0) || coll.tones[0];
          if(rootTone){ const pf = rootTone.freqHz * Math.pow(2, coll.periodCents/1200) * mult; emit('tone/updateFreq', { id:'period', freqHz: pf }); }
          continue;
        }
        const t = coll.tones.find(t=> t.id===id); if(t) emit('tone/updateFreq', { id, freqHz: t.freqHz * mult });
      }
      updatePitchTableHz(coll);
    }
  });
  keyboard = createKeyboard({
    getColl: ()=> coll,
    emit: (type,payload)=> emit(type as any, payload),
    activeIds,
    onSelectionChanged: ()=> renderSelectionSummary(activeIds, coll),
    getPeriodMultiplier: ()=> periodMultiplier(),
    onIncrementShift: ()=> { periodShift?.increment(); },
    onDecrementShift: ()=> { periodShift?.decrement(); },
  });
  updatePeriodShiftUI();
  updatePeriodBlock(coll);
})();