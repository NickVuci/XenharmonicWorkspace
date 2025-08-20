import { toRatio, type Interval, type ToneCollection, stackGenerator } from './core/tuning';
import { emit, on, type ViewMode } from './bus';
import { initToneIfAvailable, attachAudio } from './audio';
import { mountLine } from './renderers/line';
import { mountCircle } from './renderers/circle';

// ---- DOM refs ----
const viewRadios = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="view"]'));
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
const canvas = document.querySelector<HTMLCanvasElement>("#stage")!;

const kv = {
  idx: document.querySelector("#kv-index")!,
  pos: document.querySelector("#kv-pos")!,
  cents: document.querySelector("#kv-cents")!,
  freq: document.querySelector("#kv-freq")!,
};

let coll: ToneCollection | null = null;
let mode: ViewMode = 'line';
let unmount: (()=>void) | null = null;

function mountCurrent(){
  if (unmount){ unmount(); unmount=null; }
  if (mode==='line') unmount = mountLine(canvas);
  else if (mode==='circle') unmount = mountCircle(canvas);
}

function updateKVByIndex(index: number){ if(!coll) return; const t = coll.tones[index]; if(!t) return; kv.idx.textContent = String(t.index); kv.pos.textContent = t.posCents.toFixed(3) + ' c'; kv.cents.textContent = t.cents.toFixed(3) + ' c'; kv.freq.textContent = t.freqHz.toFixed(3); }

function updatePeriodUI(){ const k = periodKind.value; if(k==='octave'){ periodCents.value='1200'; } else if(k==='tritave'){ periodCents.value=(1200*Math.log2(3)).toFixed(3); } }
function updateGenUI(){ const k = genKind.value; genN.disabled = genD.disabled = (k!=='ratio'); genCents.disabled = (k!=='cents') ? true : false; }

viewRadios.forEach(r => r.addEventListener('change', ()=>{ mode = (document.querySelector('input[name="view"]:checked') as HTMLInputElement).value as ViewMode; emit('view/change', { mode }); mountCurrent(); if (coll) emit('scale/update', { coll, params: getParams() }); }));
[periodKind, genKind].forEach(el => el.addEventListener('change', ()=>{ (el===periodKind?updatePeriodUI:updateGenUI)(); rebuild(); }));
[periodCents, genN, genD, genCents, steps, includeUnison, refHz].forEach(el => el.addEventListener('change', rebuild));
rebuildBtn.addEventListener('click', rebuild);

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

function rebuild(){
  const P = getParams();
  const period: Interval = { kind:'cents', cents: P.periodCents };
  const ref = { refHz: P.refHz, refNoteCents: 0 };
  coll = stackGenerator(period, P.generator, { steps: P.steps, includeUnison: P.includeUnison }, ref);
  emit('scale/update', { coll, params: P });
}

(async function main(){
  await initToneIfAvailable();
  const offPlayKV = on('tone/select', ({ index }) => updateKVByIndex(index));
  const offAudio = attachAudio();
  updatePeriodUI(); updateGenUI(); mountCurrent(); rebuild();
  // intentionally not disposing in this MVP
})();