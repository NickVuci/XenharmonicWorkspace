import type { ToneCollection, Tone } from '../core/tuning';

export interface PointerControllerOpts {
  canvas: HTMLCanvasElement;
  getColl(): ToneCollection | null;
  pick(clientX:number, clientY:number): Tone | null;
  onNoteOn(id: string, freqHz: number): void;
  onNoteOff(id: string): void;
}

// Attach unified pointer + sustain behavior to a canvas renderer.
// Mirrors legacy semantics: single active note while dragging unless sustain pedal engaged.
// Sustain pedal flag lives on (window as any).sustainPedal (boolean).
// Period shift lives on (window as any).periodShift (integer steps) affecting frequency multiplier.
export function attachPointerController(opts: PointerControllerOpts){
  const { canvas, getColl, pick, onNoteOn, onNoteOff } = opts;
  let pointerDown = false;
  const pointerIds = new Set<string>(); // notes started during current pointer drag
  const pedalMouse: Set<string> = (window as any).__pedalMouseIds ?? ((window as any).__pedalMouseIds = new Set());

  function releaseId(id: string){
    if(pointerIds.has(id)) pointerIds.delete(id);
    onNoteOff(id);
    pedalMouse.delete(id);
  }

  function triggerAt(clientX:number, clientY:number){
    const coll = getColl(); if(!coll) return false;
    const t = pick(clientX, clientY); if(!t) return false;
    const id = t.id;
    const sustain = !!(window as any).sustainPedal;
    // If sustain not active, release any different currently held ids
    if(!sustain){
      for(const old of [...pointerIds]) if(old!==id) releaseId(old);
      pointerIds.clear();
    }
    const shift = (window as any).periodShift || 0;
    const mult = coll ? Math.pow(2, (shift * coll.periodCents)/1200) : 1;
    if(!pedalMouse.has(id) && !pointerIds.has(id)){
      onNoteOn(id, t.freqHz * mult);
      if(sustain) pedalMouse.add(id);
    }
    pointerIds.add(id);
    return true;
  }

  function handlePointerMove(e: PointerEvent){
    if(!pointerDown) return;
    if(e.buttons === 0){ pointerDown=false; return; }
    const before = new Set(pointerIds);
    const hit = triggerAt(e.clientX, e.clientY);
    const sustain = !!(window as any).sustainPedal;
    if(!sustain){
      if(!hit){ for(const id of [...before]) releaseId(id); }
      else { for(const id of [...before]) if(!pointerIds.has(id)) releaseId(id); }
    }
  }

  function handlePointerLeave(){
    if(!pointerDown) return;
    const sustain = !!(window as any).sustainPedal;
    if(!sustain){ for(const id of [...pointerIds]) releaseId(id); pointerIds.clear(); }
  }

  function handlePointerUp(){
    if(!pointerDown) return;
    pointerDown = false;
    const sustain = !!(window as any).sustainPedal;
    if(!sustain){ for(const id of [...pointerIds]) releaseId(id); pointerIds.clear(); }
    else { for(const id of pointerIds) pedalMouse.add(id); pointerIds.clear(); }
  }

  function handlePointerDown(e: PointerEvent){
    if(e.button !== 0) return;
    pointerDown = true;
    pointerIds.clear();
    triggerAt(e.clientX, e.clientY);
  }

  function preventContext(e: Event){ e.preventDefault(); }

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerleave', handlePointerLeave);
  window.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('contextmenu', preventContext);

  return ()=>{
    canvas.removeEventListener('pointerdown', handlePointerDown);
    canvas.removeEventListener('pointermove', handlePointerMove);
    canvas.removeEventListener('pointerleave', handlePointerLeave);
    window.removeEventListener('pointerup', handlePointerUp);
    canvas.removeEventListener('contextmenu', preventContext);
  };
}
