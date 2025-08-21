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

const periodKind = document.querySelector<HTMLSelectElement>("#periodKind")!;
const periodCents = document.querySelector<HTMLInputElement>("#periodCents")!;
const genKind = document.querySelector<HTMLSelectElement>("#genKind")!;
const genN = document.querySelector<HTMLInputElement>("#genN")!;
const genD = document.querySelector<HTMLInputElement>("#genD")!;
const genCents = document.querySelector<HTMLInputElement>("#genCents")!;
const steps = document.querySelector<HTMLInputElement>("#steps")!;
const includeUnison = document.querySelector<HTMLInputElement>("#includeUnison")!;
const refHz = document.querySelector<HTMLInputElement>("#refHz")!;
const rebuildBtn = document.querySelector<HTMLButtonElement>("#rebuild")!;

const kv = {
  idx: document.querySelector("#kv-index")!,
  pos: document.querySelector("#kv-pos")!,
  cents: document.querySelector("#kv-cents")!,
  freq: document.querySelector("#kv-freq")!,
};
const elPeriodShift = document.querySelector<HTMLElement>('#periodShiftIndicator')!;

let coll: ToneCollection | null = null;
let unmountLine: (()=>void) | null = null;
let unmountCircle: (()=>void) | null = null;
// Track active (sounding) notes; no persistent selection when silent
const activeIndices = new Set<number>();

// --- Keyboard Controls ---
// Mapping rows; index into current scale, plus octave displacement
const _rows = ['qwertyuiop','asdfghjkl','zxcvbnm'];
const keyToIndex: Record<string, number> = {}; _rows.join('').split('').forEach((k,i)=> keyToIndex[k]=i);
const downKeys = new Set<string>();
let octaveShift = 0; // number of periods transposed (uses current period cents)
(window as any).periodShift = octaveShift;
let sustainPedal = false; // Shift key acts as pedal
// Track which scale index each keyboard key currently holds sounding
const keyActiveIndex = new Map<string, number>();
// Track mouse notes being held only by sustain (not by keyboard)
(window as any).__pedalMouseIndices ||= new Set<number>();

function panic(){
  // Emit noteOff for all active indices so renderers clear highlights
  for (const idx of [...activeIndices]) emit('tone/noteOff', { index: idx });
  activeIndices.clear();
  keyActiveIndex.clear();
  downKeys.clear();
  sustainPedal = false;
  (window as any).sustainPedal = sustainPedal;
  panicAllNotes();
  refreshKV();
}

function periodMultiplier(){ if(!coll) return 1; return Math.pow(2, (octaveShift * coll.periodCents)/1200); }
function updatePeriodShiftUI(){ const mult = periodMultiplier(); elPeriodShift.textContent = `${octaveShift} (×${mult.toFixed(3)})`; }
function noteOnFromKey(k: string){
  if(!coll) return; if(!(k in keyToIndex)) return;
  const idx = keyToIndex[k];
  const tone = coll.tones[idx]; if(!tone) return;
  emit('tone/select', { index: idx });
  emit('tone/noteOn', { index: idx, freqHz: tone.freqHz * periodMultiplier() });
  keyActiveIndex.set(k, idx);
}
function noteOffFromKey(k: string){
  if(!coll) return; if(!(k in keyToIndex)) return;
  const idx = keyToIndex[k];
  emit('tone/noteOff', { index: idx });
  keyActiveIndex.delete(k);
}

window.addEventListener('keydown', e => {
  const k = e.key;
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
    for (const [key, idx] of [...keyActiveIndex.entries()]){
      if (!downKeys.has(key)){
        emit('tone/noteOff', { index: idx });
        keyActiveIndex.delete(key);
      }
    }
    // Release mouse-sustained notes
    const pedalMouse: Set<number> = (window as any).__pedalMouseIndices;
    for (const idx of [...pedalMouse]){ emit('tone/noteOff', { index: idx }); pedalMouse.delete(idx); }
    refreshKV();
    return; }
  const low = k.toLowerCase();
  if(!downKeys.has(low)) return; downKeys.delete(low);
  if(!(low in keyToIndex)) return;
  if(!sustainPedal) noteOffFromKey(low);
});

function getParams(){
  return {
    periodCents: Number(periodCents.value || 1200) || 1200,
    generator: (genKind.value==='ratio') ? { kind:'ratio', ratio: toRatio(BigInt(genN.value||'3'), BigInt(genD.value||'2')) } as Interval
                                      : { kind:'cents', cents: Number(genCents.value||0) } as Interval,
    steps: Math.max(1, Number(steps.value||1)),
    includeUnison: includeUnison.checked,
    refHz: Number(refHz.value||392),
  };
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

function refreshKV(){
  if(!coll){ kv.idx.textContent = kv.pos.textContent = kv.cents.textContent = kv.freq.textContent = ''; return; }
  if(activeIndices.size === 0){
    kv.idx.textContent = kv.pos.textContent = kv.cents.textContent = kv.freq.textContent = ''; return;
  }
  if(activeIndices.size === 1){
    const index = [...activeIndices][0]; const t = coll.tones[index]; if(!t) return;
    kv.idx.textContent = String(t.index);
    kv.pos.textContent = t.posCents.toFixed(3) + ' c';
    kv.cents.textContent = t.cents.toFixed(3) + ' c';
    kv.freq.textContent = t.freqHz.toFixed(3);
    return;
  }
  const list = [...activeIndices].sort((a,b)=>a-b);
  kv.idx.textContent = list.join(',');
  kv.pos.textContent = kv.cents.textContent = kv.freq.textContent = '—';
}
function updateKVByIndex(_index: number){ /* selection ignored when silent */ refreshKV(); }

function updatePeriodUI(){ const k = periodKind.value; if(k==='octave'){ periodCents.value='1200'; } else if(k==='tritave'){ periodCents.value=(1200*Math.log2(3)).toFixed(3); } }
function updateGenUI(){ const k = genKind.value; genN.disabled = genD.disabled = (k!=='ratio'); genCents.disabled = (k!=='cents') ? true : false; }

[chkLine, chkCircle].forEach(el => el.addEventListener('change', mountOrUnmount));
[periodKind, genKind].forEach(el => el.addEventListener('change', ()=>{ (el===periodKind?updatePeriodUI:updateGenUI)(); rebuild(); }));
[periodCents, genN, genD, genCents, steps, includeUnison, refHz].forEach(el => el.addEventListener('change', rebuild));
rebuildBtn.addEventListener('click', rebuild);

function rebuild(){
  const P = getParams();
  const period: Interval = { kind:'cents', cents: P.periodCents };
  const ref = { refHz: P.refHz, refNoteCents: 0 };
  coll = stackGenerator(period, P.generator, { steps: P.steps, includeUnison: P.includeUnison }, ref);
  emit('scale/update', { coll, params: P });
  updatePeriodShiftUI();
}

(async function main(){
  await initToneIfAvailable();
  const offSel = on('tone/select', ({ index }) => updateKVByIndex(index));
  const offOn = on('tone/noteOn', ({ index }) => { activeIndices.add(index); refreshKV(); });
  const offOff = on('tone/noteOff', ({ index }) => { activeIndices.delete(index); refreshKV(); });
  attachAudio();
  updatePeriodUI(); updateGenUI();
  mountOrUnmount();
  rebuild();
  updatePeriodShiftUI();
})();