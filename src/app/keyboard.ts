import type { ToneCollection, Tone } from '../core/tuning';
import {
  KEYBOARD_KEY_SEQUENCE,
  KEYBOARD_CONTROL_KEYS,
  INPUT_BLOCKING_ELEMENTS,
  INPUT_BLOCKING_ATTRIBUTES,
  AUDIO_CONSTANTS,
  TONE_IDS,
  EVENT_TYPES,
  WINDOW_PROPERTIES,
} from '../config';

export interface KeyboardDeps {
  getColl(): ToneCollection | null;
  emit(type: string, payload: any): void;
  activeIds: Set<string>;
  onSelectionChanged(): void;
  getPeriodMultiplier(): number; // provided by periodShift module
  onIncrementShift(): void;      // invoke to adjust shift
  onDecrementShift(): void;
}

export interface KeyboardController { panic(): void; dispose(): void; }

export function createKeyboard(deps: KeyboardDeps): KeyboardController {
  const keySequence = KEYBOARD_KEY_SEQUENCE;
  const keyToIndex: Record<string, number> = {}; keySequence.split('').forEach((k,i)=> keyToIndex[k]=i);
  const downKeys = new Set<string>();
  const keyActiveIndex = new Map<string, string>();
  // period shift delegated
  let sustainPedal = false; (window as any)[WINDOW_PROPERTIES.SUSTAIN_PEDAL] = sustainPedal;
  (window as any)[WINDOW_PROPERTIES.PEDAL_MOUSE_IDS] ||= new Set<string>();

  function periodMultiplier(){ return deps.getPeriodMultiplier(); }

  function getRootTone(coll: ToneCollection): Tone | undefined {
  return coll.tones.find(t=> t.id===TONE_IDS.ROOT) || coll.tones.find(t=> Math.abs(t.posCents) < AUDIO_CONSTANTS.CENT_TOLERANCE) || coll.tones.find(t=> t.index===0) || coll.tones[0];
  }

  function noteOnFromKey(k: string){
    const coll = deps.getColl(); if(!coll) return; if(!(k in keyToIndex)) return;
    const pos = keyToIndex[k];
    // Only allow playing tones from the selected scale, not EDO overlay nodes
    const playable = coll.tones.filter(t=> !t.id.startsWith('ed-'));
    if(pos < playable.length){
      const tone = playable[pos]; if(!tone) return;
      deps.emit(EVENT_TYPES.TONE_SELECT, { id: tone.id });
      deps.emit(EVENT_TYPES.TONE_NOTE_ON, { id: tone.id, freqHz: tone.freqHz * periodMultiplier() });
      keyActiveIndex.set(k, tone.id);
      deps.activeIds.add(tone.id);
      deps.onSelectionChanged();
    } else if (pos === playable.length){
      const rootTone = getRootTone(coll); if(!rootTone) return;
      const periodFreq = rootTone.freqHz * Math.pow(2, coll.periodCents/AUDIO_CONSTANTS.CENTS_PER_OCTAVE);
      deps.emit(EVENT_TYPES.TONE_SELECT, { id: TONE_IDS.PERIOD });
      deps.emit(EVENT_TYPES.TONE_NOTE_ON, { id: TONE_IDS.PERIOD, freqHz: periodFreq * periodMultiplier() });
      keyActiveIndex.set(k, TONE_IDS.PERIOD);
      deps.activeIds.add(TONE_IDS.PERIOD);
      deps.onSelectionChanged();
    }
  }
  function noteOffFromKey(k: string){
    const coll = deps.getColl(); if(!coll) return; if(!(k in keyToIndex)) return;
    const pos = keyToIndex[k];
    const playable = coll.tones.filter(t=> !t.id.startsWith('ed-'));
    if(pos < playable.length){
      const tone = playable[pos]; if(!tone) return;
      deps.emit(EVENT_TYPES.TONE_NOTE_OFF, { id: tone.id });
      keyActiveIndex.delete(k);
      deps.activeIds.delete(tone.id);
      deps.onSelectionChanged();
    } else if (pos === playable.length){
      deps.emit(EVENT_TYPES.TONE_NOTE_OFF, { id: TONE_IDS.PERIOD });
      keyActiveIndex.delete(k);
      deps.activeIds.delete(TONE_IDS.PERIOD);
      deps.onSelectionChanged();
    }
  }

  function panic(){
    for(const id of [...deps.activeIds]) deps.emit(EVENT_TYPES.TONE_NOTE_OFF, { id });
    deps.activeIds.clear();
    keyActiveIndex.clear();
    downKeys.clear();
    sustainPedal = false; (window as any)[WINDOW_PROPERTIES.SUSTAIN_PEDAL] = sustainPedal;
    deps.onSelectionChanged();
  }

  function keydown(e: KeyboardEvent){
    const k = e.key;
    const activeEl = document.activeElement as HTMLElement | null;
    const disallow = activeEl && (activeEl.tagName===INPUT_BLOCKING_ELEMENTS.INPUT || activeEl.tagName===INPUT_BLOCKING_ELEMENTS.SELECT || activeEl.getAttribute(INPUT_BLOCKING_ATTRIBUTES.CONTENTEDITABLE)===INPUT_BLOCKING_ATTRIBUTES.CONTENTEDITABLE_VALUE);
    if (disallow && (k===KEYBOARD_CONTROL_KEYS.PERIOD_SHIFT_UP || k===KEYBOARD_CONTROL_KEYS.PERIOD_SHIFT_DOWN)) return;
    if(k===KEYBOARD_CONTROL_KEYS.PANIC){ panic(); return; }
    if(k===KEYBOARD_CONTROL_KEYS.SUSTAIN_PEDAL){ sustainPedal = true; (window as any)[WINDOW_PROPERTIES.SUSTAIN_PEDAL] = sustainPedal; return; }
  if(k===KEYBOARD_CONTROL_KEYS.PERIOD_SHIFT_UP){ deps.onIncrementShift(); retuneActives(); return; }
  if(k===KEYBOARD_CONTROL_KEYS.PERIOD_SHIFT_DOWN){ deps.onDecrementShift(); retuneActives(); return; }
    const low = k.toLowerCase(); if(!(low in keyToIndex)) return; if(downKeys.has(low)) return;
    downKeys.add(low); noteOnFromKey(low);
  }
  function keyup(e: KeyboardEvent){
    const k = e.key;
    if(k===KEYBOARD_CONTROL_KEYS.SUSTAIN_PEDAL){
      sustainPedal = false; (window as any)[WINDOW_PROPERTIES.SUSTAIN_PEDAL] = sustainPedal;
      for(const [key,id] of [...keyActiveIndex.entries()]) if(!downKeys.has(key)){ deps.emit(EVENT_TYPES.TONE_NOTE_OFF, { id }); keyActiveIndex.delete(key); deps.activeIds.delete(id); }
      const pedalMouse: Set<string> = (window as any)[WINDOW_PROPERTIES.PEDAL_MOUSE_IDS]; for(const id of [...pedalMouse]){ deps.emit(EVENT_TYPES.TONE_NOTE_OFF, { id }); pedalMouse.delete(id); deps.activeIds.delete(id); }
      deps.onSelectionChanged();
      return;
    }
    const low = k.toLowerCase(); if(!downKeys.has(low)) return; downKeys.delete(low); if(!(low in keyToIndex)) return; if(!sustainPedal) noteOffFromKey(low);
  }

  function retuneActives(){
    const coll = deps.getColl(); if(!coll) return; const mult = periodMultiplier();
    for(const id of deps.activeIds){
      if(id===TONE_IDS.PERIOD){
        const rootTone = getRootTone(coll); if(rootTone){ const pf = rootTone.freqHz * Math.pow(2, coll.periodCents/AUDIO_CONSTANTS.CENTS_PER_OCTAVE) * mult; deps.emit(EVENT_TYPES.TONE_UPDATE_FREQ, { id:TONE_IDS.PERIOD, freqHz: pf }); }
        continue;
      }
  const t = coll.tones.find(t=> t.id===id);
  if(t) deps.emit(EVENT_TYPES.TONE_UPDATE_FREQ, { id, freqHz: t.freqHz * mult });
    }
  }

  window.addEventListener('keydown', keydown);
  window.addEventListener('keyup', keyup);

  return { panic, dispose(){ window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); } };
}
