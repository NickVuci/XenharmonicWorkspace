import type { Interval } from '../core/tuning';
import { parseInterval, intervalToCents } from '../domain/intervals';
import { toRatio } from '../core/tuning';
export interface GenSliderBinding {
  input: HTMLInputElement;
  slider: HTMLInputElement;
  onCommit(): void;
  /** If false, don't trigger commits while typing (only on Enter/blur/explicit). Defaults to true. */
  commitWhileTyping?: boolean;
}
export interface SliderDeps {
  bindings: GenSliderBinding[]; // first is primary
  getPeriodInterval(): Interval;
}

export function initGeneratorSliders(deps: SliderDeps){
  if(!deps.bindings.length) return;
  const PRIMARY_REBUILD_THROTTLE_MS = 75;
  const periodIntervalGetter = deps.getPeriodInterval;
  deps.bindings.forEach((b, idx)=>{
  if((b.slider as any).dataset.genBound){ return; }
  (b.slider as any).dataset.genBound = '1';
    let sliderActive = false;
    let lastRebuild = 0;
    const isPrimary = idx===0;
    const commit = ()=> b.onCommit();
  const TYPING_DEBOUNCE_MS = 120;
  let typingTimer: number | undefined;
    b.slider.addEventListener('input', ()=>{
      sliderActive = true;
      const val = Number(b.slider.value);
      b.input.value = val.toFixed(3)+'c';
      const now = performance.now();
      if(now - lastRebuild >= PRIMARY_REBUILD_THROTTLE_MS){ lastRebuild = now; commit(); }
    });
    b.slider.addEventListener('pointerdown', e=>{ if(document.activeElement !== b.slider){ e.preventDefault(); b.slider.focus(); } });
    b.slider.addEventListener('change', ()=>{ sliderActive=false; commit(); });
    b.slider.addEventListener('pointerup', ()=>{ if(sliderActive){ sliderActive=false; commit(); } });
    b.slider.addEventListener('keydown', e=>{
      if(!e.key.startsWith('Arrow')) return; e.preventDefault();
      const maxPeriod = intervalToCents(periodIntervalGetter());
      let delta = 0;
      if(e.key==='ArrowLeft') delta=-1; else if(e.key==='ArrowRight') delta=1; else if(e.key==='ArrowUp') delta=0.1; else if(e.key==='ArrowDown') delta=-0.1;
      if(delta!==0){
        const cur = Number(b.slider.value);
        const next = Math.min(Math.max(cur + delta, 0), maxPeriod);
        const snapped = Math.round(next*1000)/1000; const s=snapped.toFixed(3); const parts=s.split('.');
        if(parts.length===2){ const first=parts[1][0]||'0'; b.slider.value=parts[0]+'.'+first+'00'; } else b.slider.value=s;
        b.slider.dispatchEvent(new Event('input'));
      }
    });
    // Input field arrow micro nudges (±0.001c)
    b.input.addEventListener('keydown', e=>{
      if(e.key==='Enter'){ e.preventDefault(); commit(); (e.target as HTMLElement).blur(); return; }
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault();
        let cents = 0; const raw=b.input.value.trim();
        if(raw.endsWith('c')) cents = parseFloat(raw.slice(0,-1))||0; else {
          try { const iv = parseInterval(raw, { kind:'ratio', ratio: toRatio(3n,2n) }); cents = intervalToCents(iv); } catch{}
        }
        cents += (e.key==='ArrowUp'?0.001:-0.001); if(cents<0) cents=0; b.input.value=cents.toFixed(3)+'c';
        b.slider.value = cents.toFixed(3);
  // Fire synthetic input so any listeners (e.g. MOS panel auto-detect) respond to micro adjust
  b.input.dispatchEvent(new Event('input', { bubbles:true }));
  commit();
      }
    });
    // Live sync while typing (update slider only; do NOT reformat user text until Enter/blur)
    b.input.addEventListener('input', ()=>{
      const raw = b.input.value.trim(); if(!raw) return;
      let cents: number | null = null;
      if(raw.endsWith('c')){ const num = parseFloat(raw.slice(0,-1)); if(isFinite(num) && num>=0) cents = num; }
      else if(/^[0-9]*\.?[0-9]+$/.test(raw)){ const num = parseFloat(raw); if(isFinite(num) && num>=0) cents = num; }
      else if(raw.includes('/')){ try { const iv = parseInterval(raw, { kind:'ratio', ratio: toRatio(3n,2n) }); cents = intervalToCents(iv); } catch{} }
      if(cents!=null){
        const max = Number(b.slider.max)||cents; if(cents>max) cents = max; b.slider.value = cents.toFixed(3);
        if(b.commitWhileTyping !== false){
          if(typingTimer) window.clearTimeout(typingTimer);
          typingTimer = window.setTimeout(()=>{ commit(); }, TYPING_DEBOUNCE_MS);
        }
      }
    });
    b.input.addEventListener('blur', ()=>{
      // Normalize only on blur: if plain number, append 'c'; if parsable ratio produce canonical ratio display (leave as given for now)
      const raw = b.input.value.trim();
      if(raw && /^[0-9]*\.?[0-9]+$/.test(raw)){
        const num = parseFloat(raw); if(isFinite(num) && num>=0) b.input.value = num.toFixed(3)+'c';
      }
      commit();
    });
  });
}
