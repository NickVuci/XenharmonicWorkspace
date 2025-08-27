import { mountLine } from '../renderers/line';
import { mountCircle } from '../renderers/circle';
import { mountLattice } from '../renderers/lattice';
import type { ToneCollection } from '../core/tuning';
import { EVENT_TYPES, DOM_EVENTS, UI_DISPLAY } from '../config/constants';

export interface ViewsController {
  applyVisibility(): void;
  destroy(): void;
}

interface CreateViewsOpts {
  chkLine: HTMLInputElement;
  chkCircle: HTMLInputElement;
  chkLattice: HTMLInputElement;
  chkMos: HTMLInputElement;
  stageLineWrap: HTMLElement;
  stageCircWrap: HTMLElement;
  stageLatticeWrap: HTMLElement;
  stageMosWrap: HTMLElement; // MOS stage wrapper (non-canvas UI)
  canvasLine: HTMLCanvasElement;
  canvasCirc: HTMLCanvasElement;
  canvasLattice: HTMLCanvasElement;
  getCurrentScale: () => ToneCollection | null;
  getCurrentParams: () => any; // params shape opaque to this module
  emit: (type: string, payload: any) => void;
}

export function createViews(opts: CreateViewsOpts): ViewsController {
  const { chkLine, chkCircle, chkLattice, chkMos, stageLineWrap, stageCircWrap, stageLatticeWrap, stageMosWrap, canvasLine, canvasCirc, canvasLattice, getCurrentScale, getCurrentParams, emit } = opts;
  let unmountLine: (()=>void) | null = null;
  let unmountCircle: (()=>void) | null = null;
  let unmountLattice: (()=>void) | null = null;

  function applyVisibility(){
    // Line
    if(chkLine.checked){
      stageLineWrap.style.display = UI_DISPLAY.DEFAULT;
      if(!unmountLine) unmountLine = mountLine(canvasLine);
    } else {
      stageLineWrap.style.display = UI_DISPLAY.NONE;
      if(unmountLine){ unmountLine(); unmountLine = null; }
    }
    // Circle
    if(chkCircle.checked){
      stageCircWrap.style.display = UI_DISPLAY.DEFAULT;
      if(!unmountCircle) unmountCircle = mountCircle(canvasCirc);
    } else {
      stageCircWrap.style.display = UI_DISPLAY.NONE;
      if(unmountCircle){ unmountCircle(); unmountCircle = null; }
    }
    // Lattice
    if(chkLattice.checked){
      stageLatticeWrap.style.display = UI_DISPLAY.DEFAULT;
      if(!unmountLattice) unmountLattice = mountLattice(canvasLattice);
    } else {
      stageLatticeWrap.style.display = UI_DISPLAY.NONE;
      if(unmountLattice){ unmountLattice(); unmountLattice = null; }
    }
  // MOS stage visibility
  stageMosWrap.style.display = chkMos.checked ? UI_DISPLAY.DEFAULT : UI_DISPLAY.NONE;
    const coll = getCurrentScale();
    if(coll){
    emit(EVENT_TYPES.SCALE_UPDATE, { coll, params: getCurrentParams() });
    }
  }

  [chkLine, chkCircle, chkLattice, chkMos].forEach(el => el.addEventListener(DOM_EVENTS.CHANGE, applyVisibility));

  return {
    applyVisibility,
    destroy(){
  [chkLine, chkCircle, chkLattice, chkMos].forEach(el => el.removeEventListener(DOM_EVENTS.CHANGE, applyVisibility));
      if(unmountLine) { unmountLine(); unmountLine = null; }
      if(unmountCircle) { unmountCircle(); unmountCircle = null; }
  if(unmountLattice) { unmountLattice(); unmountLattice = null; }
    }
  };
}
