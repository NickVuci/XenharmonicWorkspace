import type { Interval } from '../core/tuning';
import { parseInterval, intervalToCents } from '../domain/intervals';
import { toRatio } from '../core/tuning';
import {
  SLIDER_TIMING,
  SLIDER_PRECISION,
  SLIDER_KEYS,
  SLIDER_ATTRIBUTES,
  SLIDER_STRINGS,
  SLIDER_REGEX,
  DOM_EVENTS,
} from '../config/constants';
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
  const periodIntervalGetter = deps.getPeriodInterval;
  deps.bindings.forEach((b, idx)=>{
  if((b.slider as any).dataset[SLIDER_ATTRIBUTES.GEN_BOUND]){ return; }
  (b.slider as any).dataset[SLIDER_ATTRIBUTES.GEN_BOUND] = SLIDER_ATTRIBUTES.GEN_BOUND_VALUE;
    let sliderActive = false;
    let lastRebuild = 0;
    const isPrimary = idx===0;
    const commit = ()=> b.onCommit();
    let typingTimer: number | undefined;
    b.slider.addEventListener(DOM_EVENTS.INPUT, ()=>{
      sliderActive = true;
      const val = Number(b.slider.value);
      b.input.value = val.toFixed(SLIDER_PRECISION.CENTS_DECIMAL_PLACES)+SLIDER_STRINGS.CENTS_SUFFIX;
      const now = performance.now();
      if(now - lastRebuild >= SLIDER_TIMING.PRIMARY_REBUILD_THROTTLE_MS){ lastRebuild = now; commit(); }
    });
    b.slider.addEventListener('pointerdown', e=>{ if(document.activeElement !== b.slider){ e.preventDefault(); b.slider.focus(); } });
    b.slider.addEventListener('change', ()=>{ sliderActive=false; commit(); });
    b.slider.addEventListener('pointerup', ()=>{ if(sliderActive){ sliderActive=false; commit(); } });
    b.slider.addEventListener('keydown', e=>{
      if(!e.key.startsWith('Arrow')) return; e.preventDefault();
      const maxPeriod = intervalToCents(periodIntervalGetter());
      let delta = 0;
      if(e.key===SLIDER_KEYS.ARROW_LEFT) delta=-SLIDER_PRECISION.COARSE_STEP; 
      else if(e.key===SLIDER_KEYS.ARROW_RIGHT) delta=SLIDER_PRECISION.COARSE_STEP; 
      else if(e.key===SLIDER_KEYS.ARROW_UP) delta=SLIDER_PRECISION.FINE_STEP; 
      else if(e.key===SLIDER_KEYS.ARROW_DOWN) delta=-SLIDER_PRECISION.FINE_STEP;
      if(delta!==0){
        const cur = Number(b.slider.value);
        const next = Math.min(Math.max(cur + delta, 0), maxPeriod);
        const snapped = Math.round(next*1000)/1000; const s=snapped.toFixed(SLIDER_PRECISION.CENTS_DECIMAL_PLACES); const parts=s.split(SLIDER_STRINGS.DECIMAL_POINT);
        if(parts.length===2){ const first=parts[1][0]||'0'; b.slider.value=parts[0]+SLIDER_STRINGS.DECIMAL_POINT+first+'00'; } else b.slider.value=s;
        b.slider.dispatchEvent(new Event(DOM_EVENTS.INPUT));
      }
    });
    // Input field arrow micro nudges (±0.001c)
    b.input.addEventListener(DOM_EVENTS.KEYDOWN, e=>{
      if(e.key===SLIDER_KEYS.ENTER){ e.preventDefault(); commit(); (e.target as HTMLElement).blur(); return; }
      if(e.key===SLIDER_KEYS.ARROW_UP||e.key===SLIDER_KEYS.ARROW_DOWN){
        e.preventDefault();
        let cents = 0; const raw=b.input.value.trim();
        if(raw.endsWith(SLIDER_STRINGS.CENTS_SUFFIX)) cents = parseFloat(raw.slice(0,-1))||0; else {
          try { const iv = parseInterval(raw, { kind:'ratio', ratio: toRatio(3n,2n) }); cents = intervalToCents(iv); } catch{}
        }
        cents += (e.key===SLIDER_KEYS.ARROW_UP?SLIDER_PRECISION.MICRO_NUDGE_STEP:-SLIDER_PRECISION.MICRO_NUDGE_STEP); if(cents<0) cents=0; b.input.value=cents.toFixed(SLIDER_PRECISION.CENTS_DECIMAL_PLACES)+SLIDER_STRINGS.CENTS_SUFFIX;
        b.slider.value = cents.toFixed(SLIDER_PRECISION.CENTS_DECIMAL_PLACES);
  // Fire synthetic input so any listeners (e.g. MOS panel auto-detect) respond to micro adjust
  b.input.dispatchEvent(new Event(DOM_EVENTS.INPUT, { bubbles:true }));
  commit();
      }
    });
    // Live sync while typing (update slider only; do NOT reformat user text until Enter/blur)
    b.input.addEventListener(DOM_EVENTS.INPUT, ()=>{
      const raw = b.input.value.trim(); if(!raw) return;
      let cents: number | null = null;
      if(raw.endsWith(SLIDER_STRINGS.CENTS_SUFFIX)){ const num = parseFloat(raw.slice(0,-1)); if(isFinite(num) && num>=0) cents = num; }
      else if(SLIDER_REGEX.NUMERIC_PATTERN.test(raw)){ const num = parseFloat(raw); if(isFinite(num) && num>=0) cents = num; }
      else if(raw.includes(SLIDER_STRINGS.RATIO_SEPARATOR)){ try { const iv = parseInterval(raw, { kind:'ratio', ratio: toRatio(3n,2n) }); cents = intervalToCents(iv); } catch{} }
      if(cents!=null){
        const max = Number(b.slider.getAttribute(SLIDER_ATTRIBUTES.MAX))||cents; if(cents>max) cents = max; b.slider.value = cents.toFixed(SLIDER_PRECISION.CENTS_DECIMAL_PLACES);
        if(b.commitWhileTyping !== false){
          if(typingTimer) window.clearTimeout(typingTimer);
          typingTimer = window.setTimeout(()=>{ commit(); }, SLIDER_TIMING.TYPING_DEBOUNCE_MS);
        }
      }
    });
    b.input.addEventListener(DOM_EVENTS.BLUR, ()=>{
      // Normalize only on blur: if plain number, append 'c'; if parsable ratio produce canonical ratio display (leave as given for now)
      const raw = b.input.value.trim();
      if(raw && SLIDER_REGEX.NUMERIC_PATTERN.test(raw)){
        const num = parseFloat(raw); if(isFinite(num) && num>=0) b.input.value = num.toFixed(SLIDER_PRECISION.CENTS_DECIMAL_PLACES)+SLIDER_STRINGS.CENTS_SUFFIX;
      }
      commit();
    });
  });
}
