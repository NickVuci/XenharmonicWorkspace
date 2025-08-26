import { toRatio, type Interval, type ToneCollection } from './core/tuning';
import { parseInterval, intervalToDisplay, intervalToCents } from './domain/intervals';
import { buildMultiScale } from './domain/multiScaleBuilder';
import { buildEqualDivisions, type EqualDivisionKind } from './core/equalDivisions';
import { createKeyboard, type KeyboardController } from './app/keyboard';
import { createPeriodShift, type PeriodShiftController } from './app/periodShift';
import { initGeneratorSliders } from './app/sliders';
// ratioApprox helpers removed (unused)
import { renderPitchTable as paRenderTable, updatePitchTableHz as paUpdateHz, renderSelectionSummary as paRenderSelection, highlightActive } from './pitchAnalysis';
import { emit, on } from './bus';
import { initToneIfAvailable, attachAudio } from './audio';
import { getRootTone, computePeriodFreq } from './domain/tones';
import { createViews, type ViewsController } from './app/views';
// Side-effect import to expose MOS detector on window.__mos for early manual testing
import './domain/mos';
import { initMosPanel } from './app/mosPanel';
import { shouldSnap as edShouldSnap, snapGenerator as edSnapGenerator, type EDSnapState } from './domain/equalDivision';

// ---- DOM refs ----
const chkLine   = document.querySelector<HTMLInputElement>('#view-line')!;
const chkCircle = document.querySelector<HTMLInputElement>('#view-circle')!;
const chkLattice = document.querySelector<HTMLInputElement>('#view-lattice')!;
const chkMos = document.querySelector<HTMLInputElement>('#view-mos')!;
const stageLineWrap = document.querySelector<HTMLDivElement>('#stage-line-wrap')!;
const stageCircWrap = document.querySelector<HTMLDivElement>('#stage-circle-wrap')!;
const stageLatticeWrap = document.querySelector<HTMLDivElement>('#stage-lattice-wrap')!;
const canvasLine = document.querySelector<HTMLCanvasElement>('#stage-line')!;
const canvasCirc = document.querySelector<HTMLCanvasElement>('#stage-circle')!;
const canvasLattice = document.querySelector<HTMLCanvasElement>('#stage-lattice')!;
const stageMosWrap = document.querySelector<HTMLDivElement>('#stage-mos-wrap')!;

const periodInput = document.querySelector<HTMLInputElement>("#periodInput")!;
const generatorInput = document.querySelector<HTMLInputElement>("#generatorInput")!;
const generatorSlider = document.querySelector<HTMLInputElement>("#generatorSlider")!;
const snapEDChk = document.querySelector<HTMLInputElement>("#snapED");
const snapEDStatus = document.querySelector<HTMLSpanElement>("#snapEDStatus");
// Equal divisions UI
const equalTypeSel = document.querySelector<HTMLSelectElement>("#equalType")!;
const equalDivisionsInput = document.querySelector<HTMLInputElement>("#equalDivisions")!;
const equalPointsChk = document.querySelector<HTMLInputElement>("#equalPoints")!;
const equalLinesChk = document.querySelector<HTMLInputElement>("#equalLines")!;
const addSecondGenBtn = document.querySelector<HTMLButtonElement>("#addSecondGenBtn")!; // repurposed: adds new generator each click
const generator2Wrap = document.querySelector<HTMLDivElement>("#gen2-wrap")!; // legacy second (id kept for backward compatibility)
const generator2Input = document.querySelector<HTMLInputElement>("#generator2Input")!;
const generator2Slider = document.querySelector<HTMLInputElement>("#generator2Slider")!;
const steps2 = document.querySelector<HTMLInputElement>("#steps2")!;
const generator2Root = document.querySelector<HTMLInputElement>("#generator2Root")!;
const extraGeneratorsWrap = document.querySelector<HTMLDivElement>("#extra-generators")!;
const steps = document.querySelector<HTMLInputElement>("#steps")!;
const generatorRoot = document.querySelector<HTMLInputElement>("#generatorRoot")!;
const refHz = document.querySelector<HTMLInputElement>("#refHz")!;
const volumeSlider = document.querySelector<HTMLInputElement>("#volume")!;
const collapseToggle = document.querySelector<HTMLInputElement>("#collapseToggle")!;
const collapseTolerance = document.querySelector<HTMLInputElement>("#collapseTolerance")!;

// Pitch Analysis panel elements
const paSel = document.querySelector<HTMLElement>('#pa-selection');
// Period summary removed (redundant with header shift indicator)
const paTable = document.querySelector<HTMLTableElement>('#pa-table');
const elPeriodShift = document.querySelector<HTMLElement>('#periodShiftIndicator')!;
// Extend params to generic list later; keep backward shape for now
let lastParams: { periodInterval: Interval; generatorInterval: Interval; generator2Interval?: Interval; equalMode?: { kind: EqualDivisionKind; divisions: number } } | null = null;
// Track dynamic generators (beyond legacy #2) for future multi-gen expansion
interface DynamicGen {
  index: number; // starting at 3 for display
  wrap: HTMLDivElement;
  input: HTMLInputElement;
  slider: HTMLInputElement;
  steps: HTMLInputElement;
  root: HTMLInputElement;
}
const dynamicGenerators: DynamicGen[] = [];

let coll: ToneCollection | null = null;
// Views controller (line / circle)
let views: ViewsController | null = null;
// Track active (sounding) notes by stable tone id
const activeIds = new Set<string>();

// Keyboard controller
let keyboard: KeyboardController | null = null;
let periodShift: PeriodShiftController | null = null;
// Equal division snapping state (primary generator only for now)
let edSnapState: EDSnapState = { snapped:false };
function periodMultiplier(){ return periodShift ? periodShift.getMultiplier() : 1; }
function updatePeriodShiftUI(){ if(!periodShift){ elPeriodShift.textContent = '0 (×1.000)'; } else { elPeriodShift.textContent = `${periodShift.getShift()} (×${periodMultiplier().toFixed(3)})`; } }
function panic(){ keyboard?.panic(); renderSelectionSummary(activeIds, coll); }

function getParams(){
  const periodI = parseInterval(periodInput.value, { kind:'ratio', ratio: toRatio(2n,1n) });
  const genI = parseInterval(generatorInput.value, { kind:'ratio', ratio: toRatio(3n,2n) });
  const hasSecond = generator2Wrap.style.display !== 'none';
  const gen2I = hasSecond ? parseInterval(generator2Input.value, genI) : undefined;
  const extraIntervals = dynamicGenerators.map(dg=>{
    const raw = dg.input.value.trim(); if(!raw) return null;
    try { return parseInterval(raw, genI); } catch { return null; }
  }).filter(Boolean) as Interval[];
  const P = {
    periodInterval: periodI,
    generatorInterval: genI,
    generator2Interval: gen2I,
    dynamicIntervals: extraIntervals,
    periodCents: periodI.kind==='ratio' ? ( // convert for display convenience
      1200 * (Math.log(Number(periodI.ratio.n)) - Math.log(Number(periodI.ratio.d))) / Math.log(2)
    ) : periodI.cents,
  // Keep generator for legacy Params shape expected by event bus
  generator: genI,
  steps: Math.max(0, Number(steps.value||0)), // max index (0 => only unison)
  steps2: hasSecond ? Math.max(0, Number(steps2.value||0)) : undefined,
    dynamicSteps: dynamicGenerators.map(dg=> Math.max(0, Number(dg.steps.value)||0)),
  includeUnison: true,
    refHz: Number(refHz.value||392),
    collapse: collapseToggle.checked,
  collapseTolerance: Math.max(0, Number(collapseTolerance.value)||0),
  equalDivisions: Math.max(1, Number(equalDivisionsInput.value)||1),
  equalKind: equalTypeSel.value as EqualDivisionKind,
  };
  // normalize inputs to canonical display
  periodInput.value = intervalToDisplay(periodI);
  generatorInput.value = intervalToDisplay(genI);
  if(gen2I) generator2Input.value = intervalToDisplay(gen2I);
  // sync slider: clamp within period
  const genC = ((intervalToCents(genI) % P.periodCents) + P.periodCents) % P.periodCents;
  generatorSlider.max = P.periodCents.toString();
  generatorSlider.value = genC.toFixed(3);
  // If ED snapping active, update status display (non-invasive; actual snapping occurs on live slider/input events)
  if(snapEDChk?.checked){
    // no change to input text here; handled during interactive events
  } else {
    edSnapState = { snapped:false };
    if(snapEDStatus) snapEDStatus.textContent = 'free';
  }
  if(gen2I){ const g2C = ((intervalToCents(gen2I) % P.periodCents)+P.periodCents)%P.periodCents; generator2Slider.max=P.periodCents.toString(); generator2Slider.value=g2C.toFixed(3); }
  // Sync dynamic generator sliders to new period and current input interval (mod period)
  for(const dg of dynamicGenerators){
    dg.slider.max = P.periodCents.toString();
    const raw = dg.input.value.trim();
    if(raw){
      try {
        // Parse relative to primary generator interval (mirrors earlier dynamic parsing)
        const iv = parseInterval(raw, genI);
        const c = ((intervalToCents(iv) % P.periodCents) + P.periodCents) % P.periodCents;
        dg.slider.value = c.toFixed(3);
      } catch { /* ignore parse errors; leave slider as-is */ }
    }
  }
  // Clamp root index within steps
  const maxRoot = Math.max(0, P.steps); // can choose any generated index up to max
  generatorRoot.max = String(maxRoot);
  let rootVal = Number(generatorRoot.value);
  if(!isFinite(rootVal) || rootVal < 0) rootVal = 0;
  if(rootVal > maxRoot) rootVal = maxRoot;
  generatorRoot.value = String(rootVal);
  // Second generator root clamp (parity; rotation not yet applied)
  if(hasSecond){
    const maxRoot2 = Math.max(0, P.steps2 ?? 0);
    generator2Root.max = String(maxRoot2);
    let root2Val = Number(generator2Root.value);
    if(!isFinite(root2Val) || root2Val < 0) root2Val = 0;
    if(root2Val > maxRoot2) root2Val = maxRoot2;
    generator2Root.value = String(root2Val);
  }
  // Clamp dynamic generator roots (future logic parallels above)
  for(const dg of dynamicGenerators){
    const maxSteps = Math.max(0, Number(dg.steps.value)||0);
    dg.root.max = String(maxSteps);
    let rv = Number(dg.root.value);
    if(!isFinite(rv) || rv < 0) rv = 0; if(rv > maxSteps) rv = maxSteps; dg.root.value = String(rv);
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

// removed legacy no-op UI update functions

// view checkbox events handled inside createViews
// Defer rebuild for period/generator until Enter or blur; live for steps/refHz
[steps, refHz, generatorRoot, generator2Root].forEach(el => el.addEventListener('input', rebuild));
// Equal divisions listeners (placeholder: currently just triggers rebuild when changed)
equalTypeSel.addEventListener('change', ()=>{ /* future: switch to equal division mode */ rebuild(); });
equalDivisionsInput.addEventListener('input', ()=>{ /* future: update equal division count */ rebuild(); });
equalPointsChk.addEventListener('change', ()=> rebuild());
equalLinesChk.addEventListener('change', ()=> { (window as any).__edLines = equalLinesChk.checked; rebuild(); });
// Activate equal mode when interacting with ED controls
// (Overlay model) No exclusive equal division mode; controls only configure optional overlay.
// steps2 (secondary steps) listener only when visible
steps2.addEventListener('input', ()=>{ if(generator2Wrap.style.display !== 'none') rebuild(); });
// Dynamic steps listeners
function attachDynamicListeners(dg: DynamicGen){
  // Steps and root still trigger rebuild; input+slider events handled globally by sliders module
  dg.steps.addEventListener('input', rebuild);
  dg.root.addEventListener('input', rebuild); // rotation for this generator
}
function commitPeriod(){ rebuild(); }
function commitGenerator(){ rebuild(); }
function refreshSliderBindings(){
  const bindings = [
  // Enable live (debounced) commits while typing primary generator so lattice labels update in real time
  { input: generatorInput, slider: generatorSlider, onCommit: ()=> commitGenerator(), commitWhileTyping:true },
  ];
  if(generator2Wrap.style.display !== 'none'){
  bindings.push({ input: generator2Input, slider: generator2Slider, onCommit: ()=> rebuild(), commitWhileTyping:false });
  }
  dynamicGenerators.forEach(dg=>{
    bindings.push({ input: dg.input, slider: dg.slider, onCommit: ()=> rebuild(), commitWhileTyping:true });
  });
  initGeneratorSliders({
    bindings,
    getPeriodInterval: ()=> lastParams?.periodInterval || parseInterval(periodInput.value, { kind:'ratio', ratio: toRatio(2n,1n) })
  });
}
refreshSliderBindings();
periodInput.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); commitPeriod(); (e.target as HTMLElement).blur(); } });
periodInput.addEventListener('blur', ()=> commitPeriod());
// ED snapping interactive logic
function applyGeneratorSnappingFromSlider(){
  if(!snapEDChk?.checked) return;
  try {
    const P = getParams();
    const genC = Number(generatorSlider.value);
    const targetK = Math.max(2, Number(steps.value)||2); // use current steps count as desired ED length proxy
    const period = P.periodCents;
    const stepSize = period / targetK;
    // We want nearest integer m so that m*stepSize approximates generator (0<m<k) and within 0.001c
    let mApprox = Math.round(genC / stepSize);
    if(mApprox <=0) mApprox = 1; if(mApprox >= targetK) mApprox = targetK-1;
    const ideal = mApprox * stepSize;
    const err = Math.abs(ideal - genC);
    if(err <= 0.001){
      // snap
      const snapped = ideal;
      generatorSlider.value = snapped.toFixed(3);
      generatorInput.value = `${mApprox}\\${targetK}`; // backslash notation for equal division steps
      edSnapState = { snapped:true, currentHit: { k: targetK, m: mApprox, fraction: `${mApprox}\\${targetK}`, generatorExact: snapped, stepSize, genError: err } } as any;
      if(snapEDStatus) snapEDStatus.textContent = `ED ${targetK} (${mApprox}\\${targetK})`;
    } else {
      edSnapState = { snapped:false };
      if(snapEDStatus) snapEDStatus.textContent = 'free';
    }
  } catch{}
}
if(snapEDChk){
  snapEDChk.addEventListener('change', ()=>{
    if(!snapEDChk.checked){ edSnapState = { snapped:false }; if(snapEDStatus) snapEDStatus.textContent='free'; }
    else { applyGeneratorSnappingFromSlider(); rebuild(); }
  });
}
generatorSlider.addEventListener('input', ()=>{ if(snapEDChk?.checked){ applyGeneratorSnappingFromSlider(); } rebuild(); });
generatorInput.addEventListener('input', ()=>{ if(snapEDChk?.checked){ /* text edits unsnapped until blur */ edSnapState = { snapped:false }; if(snapEDStatus) snapEDStatus.textContent='free'; } });
generatorInput.addEventListener('blur', ()=>{ if(snapEDChk?.checked){
  // Attempt to parse new generator and apply snapping once
  try { applyGeneratorSnappingFromSlider(); } catch{}
  rebuild();
} });
volumeSlider.addEventListener('input', async ()=>{ try { const v = Number(volumeSlider.value)||0; (window as any).__setMasterVolume?.(v); } catch{} });
volumeSlider.addEventListener('change', async ()=>{ /* ensure ctx resumed after explicit user action */ try { const ctx = (window as any).AudioContextInstance; } catch{} });
// Collapse controls: live rebuild on toggle or tolerance tweak
collapseToggle.addEventListener('change', rebuild);
collapseTolerance.addEventListener('input', rebuild);

function rebuild(){
  const P = getParams();
  let newColl: ToneCollection; let lp: any;

  // Mode selection: if equal division count >0 AND user likely intends ED mode when Generator steps == 0?
  // Simple rule: if equalDivisions input is focused or value explicitly set and steps==0 -> use ED
  // For now, add a heuristic toggle: if user sets steps to 0 and equalDivisions >=2 OR if alt key set? Keep simple.
  // Always build generator-based collection first
  const gens = [ { interval: P.generatorInterval, steps: P.steps, rootIndex: Number(generatorRoot.value)||0, includeUnison: true, idPrefix:'g1' } ];
  if(P.generator2Interval){ gens.push({ interval: P.generator2Interval, steps: P.steps2 ?? P.steps, rootIndex: Number(generator2Root.value)||0, includeUnison: true, idPrefix:'g2' }); }
  P.dynamicIntervals.forEach((iv: Interval, i: number)=>{ const dg = dynamicGenerators[i]; const rootIdx = dg ? (Number(dg.root.value)||0) : 0; gens.push({ interval: iv, steps: P.dynamicSteps[i] ?? P.steps, rootIndex: rootIdx, includeUnison: true, idPrefix: 'g'+(i+3) }); });
  const mergeTol = P.collapse ? P.collapseTolerance : 0.0000001;
  const r = buildMultiScale({ periodInterval: P.periodInterval, generators: gens, refHz: P.refHz, mergeToleranceCents: mergeTol, preserveCrossPrefixDuplicates: !P.collapse });
  newColl = r.coll; lp = r.lastParams;
  // Attach equal division config for potential overlay/lines rendering
  (newColl as any).__edConfig = { kind: P.equalKind, divisions: P.equalDivisions, refHz: P.refHz, periodCents: P.periodCents, periodRatio: P.periodInterval.kind==='ratio'? P.periodInterval.ratio : undefined };
  // Optional ED overlay
  if(equalPointsChk.checked){
    const ed = buildEqualDivisions({ period: P.periodInterval, divisions: P.equalDivisions, kind: P.equalKind, refHz: P.refHz, refNoteCents: 0, idPrefix: 'ed' });
    const existingKeys = new Set(newColl.tones.map(t=> Math.round(t.posCents*1000)));
    for(const t of ed.tones){ if(t.id==='0') continue; const key = Math.round(t.posCents*1000); if(!existingKeys.has(key)){ newColl.tones.push(t); } }
    newColl.tones.sort((a,b)=> a.posCents - b.posCents || a.id.localeCompare(b.id));
  (newColl as any).__edOverlay = { kind: P.equalKind, divisions: P.equalDivisions };
  }
  coll = newColl;
  lastParams = lp;
  emit('scale/update', { coll, params: P });
  updatePeriodShiftUI();
  // Pitch analysis updates
  renderPitchTable(coll);
  renderSelectionSummary(activeIds, coll);
  // Live retune any sustained active tones (keyboard or mouse held + sustain)
  if(coll){
    const mult = periodMultiplier();
    for(const id of activeIds){
      // Find tone (skip synthetic period handled separately)
      if(id === 'period'){
  const rootTone = getRootTone(coll);
  if(rootTone){ const pf = computePeriodFreq(rootTone, coll, mult); emit('tone/updateFreq', { id: 'period', freqHz: pf }); }
        continue;
      }
      const t = coll.tones.find(t=> t.id===id);
      if(t){ emit('tone/updateFreq', { id, freqHz: t.freqHz * mult }); }
    }
  }
}

// --- Second generator UI events ---
addSecondGenBtn.addEventListener('click', ()=>{
  const MAX_GENERATORS = 5; // TEMPORARY arbitrary cap (includes primary)
  const totalNow = 1 + (generator2Wrap.style.display !== 'none' ? 1 : 0) + dynamicGenerators.length;
  if(totalNow >= MAX_GENERATORS){
    // Already at limit; ensure button disabled.
    addSecondGenBtn.disabled = true;
    return;
  }
  // First click reveals second generator with defaults
  if(generator2Wrap.style.display === 'none'){
    generator2Wrap.style.display='flex';
    addSecondGenBtn.classList.add('active');
    // Apply defaults for generator 2
    generator2Input.value = '5/4';
    steps2.value = '1';
    generator2Root.value = '0';
    refreshSliderBindings();
    rebuild();
    return;
  }
  // Subsequent clicks add dynamic generators (3+)
  const idx = dynamicGenerators.length + 3; // display index
  // After computing idx, check if adding this would exceed cap
  const projectedTotal = 1 + 1 + dynamicGenerators.length + 1; // g1 + g2 + existing dynamic + new one
  if(projectedTotal > MAX_GENERATORS){ addSecondGenBtn.disabled = true; return; }
  const wrap = document.createElement('div'); wrap.className='gen-group';
  const label = document.createElement('label'); label.textContent = `Generator ${idx}`; label.htmlFor = `generator${idx}Input`;
  const input = document.createElement('input'); input.type='text'; input.id=`generator${idx}Input`; input.value=''; input.title=`Generator ${idx} ratio or cents`;
  const slider = document.createElement('input'); slider.type='range'; slider.min='0'; slider.max=generatorSlider.max; slider.step='0.001'; slider.value='0.000'; slider.className='generator-slider'; slider.title=`Generator ${idx} within period (cents)`;
  const sub = document.createElement('div'); sub.className='gen-subrow';
  const stepsInp = document.createElement('input'); stepsInp.type='number'; stepsInp.value='0'; stepsInp.min='0'; stepsInp.step='1'; stepsInp.title=`Max generator ${idx} step index`;
  const rootInp = document.createElement('input'); rootInp.type='number'; rootInp.value='0'; rootInp.min='0'; rootInp.step='1'; rootInp.title=`Root index for generator ${idx}`;
  // Apply defaults for generators 3-5 when created
  if(idx === 3){ input.value='7/4'; stepsInp.value='1'; }
  else if(idx === 4){ input.value='11/8'; stepsInp.value='1'; }
  else if(idx === 5){ input.value='13/8'; stepsInp.value='1'; }
  sub.appendChild(stepsInp); sub.appendChild(rootInp);
  wrap.appendChild(label); wrap.appendChild(input); wrap.appendChild(slider); wrap.appendChild(sub);
  extraGeneratorsWrap.appendChild(wrap);
  const dg: DynamicGen = { index: idx, wrap, input, slider, steps: stepsInp, root: rootInp };
  dynamicGenerators.push(dg);
  attachDynamicListeners(dg);
  // Pre-sync slider to its interval before initial rebuild to avoid flicker
  try {
    const genI = parseInterval(generatorInput.value, { kind:'ratio', ratio: toRatio(3n,2n) });
    const periodI = parseInterval(periodInput.value, { kind:'ratio', ratio: toRatio(2n,1n) });
    const periodCents = periodI.kind==='ratio' ? (1200 * (Math.log(Number(periodI.ratio.n)) - Math.log(Number(periodI.ratio.d))) / Math.log(2)) : periodI.cents;
    if(dg.input.value.trim()){
      const iv = parseInterval(dg.input.value.trim(), genI);
      const c = ((intervalToCents(iv) % periodCents) + periodCents) % periodCents;
      dg.slider.value = c.toFixed(3);
    }
  } catch { /* ignore sync errors */ }
  refreshSliderBindings();
  rebuild();
  // Disable button if we've reached the cap now
  const afterTotal = 1 + (generator2Wrap.style.display !== 'none' ? 1 : 0) + dynamicGenerators.length;
  if(afterTotal >= MAX_GENERATORS){ addSecondGenBtn.disabled = true; }
});
// Secondary and dynamic generator inputs/sliders managed uniformly by slider bindings

(async function main(){
  await initToneIfAvailable();
  const offSel = on('tone/select', ({ id }) => { /* selection event triggers highlight via renderSelectionSummary already */ });
  const offOn = on('tone/noteOn', ({ id }) => { activeIds.add(id); renderSelectionSummary(activeIds, coll); updateActiveRowHighlights(coll); });
  const offOff = on('tone/noteOff', ({ id }) => { activeIds.delete(id); renderSelectionSummary(activeIds, coll); updateActiveRowHighlights(coll); });
  attachAudio();
  // Primary generator defaults only (others added via button)
  try {
    generatorInput.value = '3/2';
    steps.value = '6';
    generatorRoot.value = '0';
  } catch{}
  // Initialize views controller (mounts selected views)
  views = createViews({
    chkLine,
    chkCircle,
    chkLattice,
    chkMos,
    stageLineWrap,
    stageCircWrap,
    stageLatticeWrap,
    stageMosWrap,
    canvasLine,
    canvasCirc,
    canvasLattice,
    getCurrentScale: ()=> coll,
    getCurrentParams: ()=> getParams(),
    emit: (type,payload)=> emit(type as any, payload)
  });
  views.applyVisibility();
  // Dispose views (unmount renderers & listeners) on page unload
  window.addEventListener('beforeunload', () => { try { views?.destroy(); } catch{} });
  rebuild();
  // Initialize MOS panel UI
  try { initMosPanel({ emit: (type,payload)=> emit(type as any,payload), getRefHz: ()=> Number(refHz.value)||392 }); } catch{}
  // Setup period shift controller first
  periodShift = createPeriodShift({
    getColl: ()=> coll,
    updateIndicator: (shift,mult)=>{ elPeriodShift.textContent = `${shift} (×${mult.toFixed(3)})`; },
    onRetune: (mult)=>{
      if(!coll) return;
      for(const id of activeIds){
        if(id==='period'){
          const rootTone = getRootTone(coll);
          if(rootTone){ const pf = computePeriodFreq(rootTone, coll, mult); emit('tone/updateFreq', { id:'period', freqHz: pf }); }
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
})();