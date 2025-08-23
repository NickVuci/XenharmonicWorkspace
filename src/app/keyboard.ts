import type { ToneCollection, Tone } from '../core/tuning';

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
  const keySequence = 'zxcvbnm,./asdfghjkl;qwertyuiop[]';
  const keyToIndex: Record<string, number> = {}; keySequence.split('').forEach((k,i)=> keyToIndex[k]=i);
  const downKeys = new Set<string>();
  const keyActiveIndex = new Map<string, string>();
  // period shift delegated
  let sustainPedal = false; (window as any).sustainPedal = sustainPedal;
  (window as any).__pedalMouseIds ||= new Set<string>();

  function periodMultiplier(){ return deps.getPeriodMultiplier(); }

  function getRootTone(coll: ToneCollection): Tone | undefined {
  return coll.tones.find(t=> t.id==='0') || coll.tones.find(t=> Math.abs(t.posCents) < 1e-6) || coll.tones.find(t=> t.index===0) || coll.tones[0];
  }

  function noteOnFromKey(k: string){
    const coll = deps.getColl(); if(!coll) return; if(!(k in keyToIndex)) return;
    const pos = keyToIndex[k];
    if(pos < coll.tones.length){
      const tone = coll.tones[pos]; if(!tone) return;
      deps.emit('tone/select', { id: tone.id });
      deps.emit('tone/noteOn', { id: tone.id, freqHz: tone.freqHz * periodMultiplier() });
      keyActiveIndex.set(k, tone.id);
      deps.activeIds.add(tone.id);
      deps.onSelectionChanged();
    } else if (pos === coll.tones.length){
      const rootTone = getRootTone(coll); if(!rootTone) return;
      const periodFreq = rootTone.freqHz * Math.pow(2, coll.periodCents/1200);
      deps.emit('tone/select', { id: 'period' });
      deps.emit('tone/noteOn', { id: 'period', freqHz: periodFreq * periodMultiplier() });
      keyActiveIndex.set(k, 'period');
      deps.activeIds.add('period');
      deps.onSelectionChanged();
    }
  }
  function noteOffFromKey(k: string){
    const coll = deps.getColl(); if(!coll) return; if(!(k in keyToIndex)) return;
    const pos = keyToIndex[k];
    if(pos < coll.tones.length){
      const tone = coll.tones[pos]; if(!tone) return;
      deps.emit('tone/noteOff', { id: tone.id });
      keyActiveIndex.delete(k);
      deps.activeIds.delete(tone.id);
      deps.onSelectionChanged();
    } else if (pos === coll.tones.length){
      deps.emit('tone/noteOff', { id: 'period' });
      keyActiveIndex.delete(k);
      deps.activeIds.delete('period');
      deps.onSelectionChanged();
    }
  }

  function panic(){
    for(const id of [...deps.activeIds]) deps.emit('tone/noteOff', { id });
    deps.activeIds.clear();
    keyActiveIndex.clear();
    downKeys.clear();
    sustainPedal = false; (window as any).sustainPedal = sustainPedal;
    deps.onSelectionChanged();
  }

  function keydown(e: KeyboardEvent){
    const k = e.key;
    const activeEl = document.activeElement as HTMLElement | null;
    const disallow = activeEl && (activeEl.tagName==='INPUT' || activeEl.tagName==='SELECT' || activeEl.getAttribute('contenteditable')==='true');
    if (disallow && (k==='ArrowUp' || k==='ArrowDown')) return;
    if(k==='`'){ panic(); return; }
    if(k==='Shift'){ sustainPedal = true; (window as any).sustainPedal = sustainPedal; return; }
  if(k==='ArrowUp'){ deps.onIncrementShift(); retuneActives(); return; }
  if(k==='ArrowDown'){ deps.onDecrementShift(); retuneActives(); return; }
    const low = k.toLowerCase(); if(!(low in keyToIndex)) return; if(downKeys.has(low)) return;
    downKeys.add(low); noteOnFromKey(low);
  }
  function keyup(e: KeyboardEvent){
    const k = e.key;
    if(k==='Shift'){
      sustainPedal = false; (window as any).sustainPedal = sustainPedal;
      for(const [key,id] of [...keyActiveIndex.entries()]) if(!downKeys.has(key)){ deps.emit('tone/noteOff', { id }); keyActiveIndex.delete(key); deps.activeIds.delete(id); }
      const pedalMouse: Set<string> = (window as any).__pedalMouseIds; for(const id of [...pedalMouse]){ deps.emit('tone/noteOff', { id }); pedalMouse.delete(id); deps.activeIds.delete(id); }
      deps.onSelectionChanged();
      return;
    }
    const low = k.toLowerCase(); if(!downKeys.has(low)) return; downKeys.delete(low); if(!(low in keyToIndex)) return; if(!sustainPedal) noteOffFromKey(low);
  }

  function retuneActives(){
    const coll = deps.getColl(); if(!coll) return; const mult = periodMultiplier();
    for(const id of deps.activeIds){
      if(id==='period'){
        const rootTone = getRootTone(coll); if(rootTone){ const pf = rootTone.freqHz * Math.pow(2, coll.periodCents/1200) * mult; deps.emit('tone/updateFreq', { id:'period', freqHz: pf }); }
        continue;
      }
      const t = coll.tones.find(t=> t.id===id); if(t) deps.emit('tone/updateFreq', { id, freqHz: t.freqHz * mult });
    }
  }

  window.addEventListener('keydown', keydown);
  window.addEventListener('keyup', keyup);

  return { panic, dispose(){ window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); } };
}
