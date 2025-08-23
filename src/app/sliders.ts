import type { Interval } from '../core/tuning';
import { parseInterval, intervalToCents } from '../domain/intervals';
import { toRatio } from '../core/tuning';

export interface SliderDeps {
  generatorSlider: HTMLInputElement;
  generatorInput: HTMLInputElement;
  getPeriodInterval(): Interval; // latest period interval (from lastParams or live parse)
  commitGenerator(): void;       // triggers rebuild after generator change
  // Optional second generator
  generator2Slider?: HTMLInputElement;
  generator2Input?: HTMLInputElement;
  commitGenerator2?(): void;
}

export function initGeneratorSliders(deps: SliderDeps){
  const { generatorSlider, generatorInput } = deps;
  let sliderActive = false;
  let lastSliderRebuild = 0;
  const SLIDER_REBUILD_INTERVAL_MS = 75;

  // Primary generator slider
  generatorSlider.addEventListener('input', ()=>{
    sliderActive = true;
    const val = Number(generatorSlider.value);
    generatorInput.value = val.toFixed(3)+'c';
    const now = performance.now();
    if(now - lastSliderRebuild >= SLIDER_REBUILD_INTERVAL_MS){
      lastSliderRebuild = now;
      deps.commitGenerator();
    }
  });
  generatorSlider.addEventListener('pointerdown', e=>{
    if(document.activeElement !== generatorSlider){ e.preventDefault(); generatorSlider.focus(); }
  });
  generatorSlider.addEventListener('change', ()=>{ sliderActive=false; deps.commitGenerator(); });
  generatorSlider.addEventListener('pointerup', ()=>{ if(sliderActive){ sliderActive=false; deps.commitGenerator(); } });
  generatorSlider.addEventListener('keydown', e=>{
    if(!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    const periodInterval = deps.getPeriodInterval();
    const maxPeriod = intervalToCents(periodInterval);
    let delta = 0;
    if(e.key==='ArrowLeft') delta = -1;
    else if(e.key==='ArrowRight') delta = 1;
    else if(e.key==='ArrowUp') delta = 0.1;
    else if(e.key==='ArrowDown') delta = -0.1;
    if(delta!==0){
      const cur = Number(generatorSlider.value);
      const next = Math.min(Math.max(cur + delta, 0), maxPeriod);
      const snapped = Math.round(next * 1000) / 1000;
      const s = snapped.toFixed(3);
      const parts = s.split('.');
      if(parts.length===2){
        const first = parts[1][0] || '0';
        generatorSlider.value = parts[0]+'.'+first+'00';
      } else {
        generatorSlider.value = s;
      }
      generatorSlider.dispatchEvent(new Event('input'));
    }
  });

  // Second generator slider (optional)
  if(deps.generator2Slider && deps.generator2Input && deps.commitGenerator2){
    const s2 = deps.generator2Slider; const i2 = deps.generator2Input;
    s2.addEventListener('input', ()=>{ const val = Number(s2.value); i2.value = val.toFixed(3)+'c'; });
    s2.addEventListener('pointerdown', e=>{ if(document.activeElement !== s2){ e.preventDefault(); s2.focus(); } });
    const commit2 = ()=> deps.commitGenerator2 && deps.commitGenerator2();
    s2.addEventListener('change', commit2);
    s2.addEventListener('pointerup', commit2);
    s2.addEventListener('keydown', e=>{
      if(!e.key.startsWith('Arrow')) return; e.preventDefault();
      const periodInterval = deps.getPeriodInterval();
      const maxPeriod = intervalToCents(periodInterval);
      let delta = 0;
      if(e.key==='ArrowLeft') delta = -1;
      else if(e.key==='ArrowRight') delta = 1;
      else if(e.key==='ArrowUp') delta = 0.1;
      else if(e.key==='ArrowDown') delta = -0.1;
      if(delta!==0){
        const cur = Number(s2.value);
        const next = Math.min(Math.max(cur + delta, 0), maxPeriod);
        const snapped = Math.round(next * 1000) / 1000;
        const s = snapped.toFixed(3);
        const parts = s.split('.');
        if(parts.length===2){
          const first = parts[1][0] || '0';
          s2.value = parts[0]+'.'+first+'00';
        } else { s2.value = s; }
        s2.dispatchEvent(new Event('input'));
      }
    });
  }
}
