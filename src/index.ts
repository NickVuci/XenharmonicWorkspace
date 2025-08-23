import { toRatio, ratioDiv, ratioMul, ratioCompare, type Interval, type ToneCollection, stackGenerator, type Tone } from './core/tuning';
import { approxRatioFromCents, flushApproxRatioCache, approxRatioStats, attachApproxRatioDebugToWindow } from './ratioApprox';
import { renderPitchTable as paRenderTable, updatePitchTableHz as paUpdateHz, renderSelectionSummary as paRenderSelection, highlightActive } from './pitchAnalysis';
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
const generator2Root = document.querySelector<HTMLInputElement>("#generator2Root")!;
const steps = document.querySelector<HTMLInputElement>("#steps")!;
const generatorRoot = document.querySelector<HTMLInputElement>("#generatorRoot")!;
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
  const rootTone = coll.tones.find(t=> Math.abs(t.posCents) < 1e-6) || coll.tones.find(t=> t.index===0) || coll.tones[0];
  if(!rootTone) return;
  const periodFreq = rootTone.freqHz * Math.pow(2, coll.periodCents/1200);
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
  // If a generator-related control focused, disable period shift (ArrowUp/Down repurposed)
  const genWrap = document.getElementById('generator1-wrap');
  const genFocus = ([generatorSlider, generatorInput, generator2Slider, generator2Input, steps, generatorRoot, steps2].includes(document.activeElement as any)) ||
    (genWrap && genWrap.contains(document.activeElement));
  if (genFocus && (k === 'ArrowUp' || k === 'ArrowDown')) return;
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

[chkLine, chkCircle].forEach(el => el.addEventListener('change', mountOrUnmount));
// Defer rebuild for period/generator until Enter or blur; live for steps/refHz
[steps, refHz, generatorRoot, steps2, generator2Root].forEach(el => el.addEventListener('input', rebuild));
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
// First click just focuses slider without jumping thumb position
generatorSlider.addEventListener('pointerdown', (e)=>{
  if(document.activeElement !== generatorSlider){
    e.preventDefault();
    generatorSlider.focus();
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
      // Snap last two decimals to 00 when using keyboard arrows
      const snapped = Math.round(next * 1000) / 1000; // keep 0.001 grid first
      const s = snapped.toFixed(3);
      // zero out last two decimals
      const parts = s.split('.');
      if(parts.length===2){
        const first = parts[1][0] || '0';
        generatorSlider.value = parts[0]+'.'+first+'00';
      } else {
        generatorSlider.value = s;
      }
      generatorSlider.dispatchEvent(new Event('input'));
    }
  }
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
  const ref = { refHz: P.refHz, refNoteCents: 0 };
  // Primary generator collection
  const coll1 = stackGenerator(P.periodInterval, P.generatorInterval, { steps: P.steps, includeUnison: P.includeUnison }, ref, 'g1');
  // Rotate primary if requested
  const rootIdx1 = Number(generatorRoot.value) || 0;
  if(rootIdx1 > 0 && rootIdx1 <= P.steps){
    const targetId = 'g1-'+rootIdx1;
    const rootTone = coll1.tones.find(t=> t.id === targetId);
    if(rootTone){
      // Re-base: shift so chosen root becomes 0c @ refHz. Frequencies should reflect wrapped in-period positions.
      const rootAbs = rootTone.cents;
  // NOTE (collapsed-rotation): We intentionally compute frequency from WRAPPED in-period position (posCents)
  // rather than unwrapped relative cents. This collapses all tones into a single period so every rotation
  // presents a self-contained scale from 1/1 up to (but not including) the period. Unwrapped cents are kept
  // in t.cents (relative to the chosen root) for possible future multi-octave features.
  for(const t of coll1.tones){
        const rel = t.cents - rootAbs; // unwrapped relative
        const wrapped = ((rel % coll1.periodCents) + coll1.periodCents) % coll1.periodCents; // position inside period
        t.cents = rel;            // keep unwrapped relative cents for potential external uses
        t.posCents = wrapped;     // visual / ratio comparison uses wrapped
        t.freqHz = P.refHz * Math.pow(2, wrapped/1200); // IMPORTANT: use wrapped so audible scale matches displayed posCents
      }
      // Root tone canonical
      rootTone.cents = 0; rootTone.posCents = 0; rootTone.freqHz = P.refHz;
      coll1.tones.sort((a,b)=> a.posCents - b.posCents);
      // Recompute and wrap ratios relative to new root so that 1/1 <= r < periodRatio (if available)
      if(rootTone.ratio){
  const rootR = rootTone.ratio;
  const one = { n:1n, d:1n } as const;
        const periodR = P.periodInterval.kind==='ratio' ? P.periodInterval.ratio : undefined;
        for(const t of coll1.tones){
          if(t===rootTone){ t.ratio = one; continue; }
          if(!t.ratio){ delete (t as any).ratio; continue; }
          try {
            let r = ratioDiv(t.ratio, rootR); // g^(k-root)
            if(periodR){
              // bring into [1, periodR)
              while(ratioCompare(r, periodR) >= 0) r = ratioDiv(r, periodR);
              while(ratioCompare(r, one) < 0) r = ratioMul(r, periodR);
            } else {
              // ensure >=1 (single inversion if <1) when no exact period ratio
              if(r.n * 1n < r.d * 1n) r = ratioDiv(one as any, r);
            }
            t.ratio = r;
          } catch { delete (t as any).ratio; }
        }
      } else { for(const t of coll1.tones) delete (t as any).ratio; }
      // Debug consistency check (dev only)
      if((window as any).__debugRotation){
        for(const t of coll1.tones){
          const ideal = P.refHz * Math.pow(2, t.posCents/1200);
          if(Math.abs(ideal - t.freqHz) > 0.01){ console.warn('[rotation mismatch freq]', t.id, t.posCents, t.freqHz, 'ideal', ideal); }
          if(t.ratio){
            const cents = 1200 * (Math.log(Number(t.ratio.n)) - Math.log(Number(t.ratio.d))) / Math.log(2);
            if(Math.abs(cents - t.posCents) > 0.6){ console.warn('[rotation mismatch ratio]', t.id, 'ratioCents', cents.toFixed(3), 'posCents', t.posCents.toFixed(3)); }
          }
        }
      }
    }
  }
  if(P.generator2Interval){
  const coll2 = stackGenerator(P.periodInterval, P.generator2Interval, { steps: P.steps2 ?? P.steps, includeUnison: false }, ref, 'g2');
    // Rotate secondary if requested
    const rootIdx2 = Number((document.querySelector('#generator2Root') as HTMLInputElement)?.value || '0') || 0;
    const steps2Max = P.steps2 ?? P.steps;
    if(rootIdx2 > 0 && rootIdx2 <= steps2Max){
      const targetId2 = 'g2-'+rootIdx2;
      const rootTone2 = coll2.tones.find(t=> t.id === targetId2);
      if(rootTone2){
          const rootAbs2 = rootTone2.cents;
    // Same collapsed-rotation semantics for second generator collection.
    for(const t of coll2.tones){
            const rel2 = t.cents - rootAbs2;
            const wrapped2 = ((rel2 % coll2.periodCents)+coll2.periodCents)%coll2.periodCents;
            t.cents = rel2;
            t.posCents = wrapped2;
            t.freqHz = P.refHz * Math.pow(2, wrapped2/1200);
          }
          rootTone2.cents=0; rootTone2.posCents=0; rootTone2.freqHz=P.refHz;
          coll2.tones.sort((a,b)=> a.posCents-b.posCents);
          if(rootTone2.ratio){
            const rootR2 = rootTone2.ratio;
            const one2 = { n:1n, d:1n } as const;
            const periodR2 = P.periodInterval.kind==='ratio' ? P.periodInterval.ratio : undefined;
            for(const t of coll2.tones){
              if(t===rootTone2){ t.ratio = one2; continue; }
              if(!t.ratio){ delete (t as any).ratio; continue; }
              try {
                let r2 = ratioDiv(t.ratio, rootR2);
                if(periodR2){
                  while(ratioCompare(r2, periodR2) >= 0) r2 = ratioDiv(r2, periodR2);
                  while(ratioCompare(r2, one2) < 0) r2 = ratioMul(r2, periodR2);
                } else {
                  if(r2.n * 1n < r2.d * 1n) r2 = ratioDiv(one2 as any, r2);
                }
                t.ratio = r2;
              } catch { delete (t as any).ratio; }
            }
          } else { for(const t of coll2.tones) delete (t as any).ratio; }
          if((window as any).__debugRotation){
            for(const t of coll2.tones){
              const ideal = P.refHz * Math.pow(2, t.posCents/1200);
              if(Math.abs(ideal - t.freqHz) > 0.01){ console.warn('[rotation2 mismatch freq]', t.id); }
              if(t.ratio){
                const cents = 1200 * (Math.log(Number(t.ratio.n)) - Math.log(Number(t.ratio.d))) / Math.log(2);
                if(Math.abs(cents - t.posCents) > 0.6){ console.warn('[rotation2 mismatch ratio]', t.id); }
              }
            }
          }
      }
    }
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
generator2Slider.addEventListener('input', ()=>{
  const val = Number(generator2Slider.value);
  generator2Input.value = val.toFixed(3)+'c';
});
generator2Slider.addEventListener('pointerdown', (e)=>{
  if(document.activeElement !== generator2Slider){
    e.preventDefault();
    generator2Slider.focus();
  }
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
      const snapped = Math.round(next * 1000) / 1000;
      const s = snapped.toFixed(3);
      const parts = s.split('.');
      if(parts.length===2){
        const first = parts[1][0] || '0';
        generator2Slider.value = parts[0]+'.'+first+'00';
      } else {
        generator2Slider.value = s;
      }
      generator2Slider.dispatchEvent(new Event('input'));
    }
  }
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
        // Retune active held notes for new period shift
        for(const id of activeIds){
          if(id==='period'){
            const rootTone = coll.tones.find(tt=> Math.abs(tt.posCents) < 1e-6) || coll.tones.find(tt=> tt.index===0) || coll.tones[0];
            if(rootTone){ const pf = rootTone.freqHz * Math.pow(2, coll.periodCents/1200) * mult; emit('tone/updateFreq', { id: 'period', freqHz: pf }); }
            continue;
          }
          const tone = coll.tones.find(tt=> tt.id===id);
          if(tone) emit('tone/updateFreq', { id, freqHz: tone.freqHz * mult });
        }
      }
    }
  }
});