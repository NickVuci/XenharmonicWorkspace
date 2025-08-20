import { stackGenerator, type Interval } from './core/tuning';
import { emit } from './bus';
import { mountLine } from './renderers/line';
import { mountCircle } from './renderers/circle';
import { initToneIfAvailable, attachAudio } from './audio';

const cvsLine = document.querySelector<HTMLCanvasElement>('#line')!;
const cvsCirc = document.querySelector<HTMLCanvasElement>('#circle')!;
const periodCents = document.querySelector<HTMLInputElement>('#periodCents')!;
const genCents = document.querySelector<HTMLInputElement>('#genCents')!;
const steps = document.querySelector<HTMLInputElement>('#steps')!;
const includeUnison = document.querySelector<HTMLInputElement>('#includeUnison')!;
const refHz = document.querySelector<HTMLInputElement>('#refHz')!;
const rebuildBtn = document.querySelector<HTMLButtonElement>('#rebuild')!;

mountLine(cvsLine);
mountCircle(cvsCirc);
attachAudio();

function rebuild(){
  const P = {
    periodCents: Number(periodCents.value||1200),
    generator: { kind:'cents', cents: Number(genCents.value||0) } as Interval,
    steps: Math.max(1, Number(steps.value||1)),
    includeUnison: includeUnison.checked,
    refHz: Number(refHz.value||392),
  };
  const coll = stackGenerator({ kind:'cents', cents:P.periodCents }, P.generator, { steps:P.steps, includeUnison:P.includeUnison }, { refHz:P.refHz, refNoteCents:0 });
  emit('scale/update', { coll, params: P });
}

window.addEventListener('load', async ()=>{ await initToneIfAvailable(); rebuild(); });
rebuildBtn.addEventListener('click', rebuild);