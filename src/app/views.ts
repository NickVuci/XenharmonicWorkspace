import { mountLine } from '../renderers/line';
import { mountCircle } from '../renderers/circle';
import { mountLattice } from '../renderers/lattice';
import type { ToneCollection } from '../core/tuning';
import { EVENT_TYPES, DOM_EVENTS, UI_DISPLAY } from '../config';

export interface ViewsController {
  applyVisibility(): void;
  destroy(): void;
}

interface CreateViewsOpts {
  chkLine: HTMLButtonElement;
  chkCircle: HTMLButtonElement;
  chkLattice: HTMLButtonElement;
  chkMos: HTMLButtonElement;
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

  // Helper function to check if a button is active
  function isActive(btn: HTMLButtonElement): boolean {
    return btn.classList.contains('active');
  }

  // Helper function to toggle button state
  function toggleButton(btn: HTMLButtonElement) {
    btn.classList.toggle('active');
  }

  function applyVisibility(){
    // Line
    if(isActive(chkLine)){
      stageLineWrap.style.display = UI_DISPLAY.DEFAULT;
      if(!unmountLine) unmountLine = mountLine(canvasLine);
    } else {
      stageLineWrap.style.display = UI_DISPLAY.NONE;
      if(unmountLine){ unmountLine(); unmountLine = null; }
    }
    // Circle
    if(isActive(chkCircle)){
      stageCircWrap.style.display = UI_DISPLAY.DEFAULT;
      if(!unmountCircle) unmountCircle = mountCircle(canvasCirc);
    } else {
      stageCircWrap.style.display = UI_DISPLAY.NONE;
      if(unmountCircle){ unmountCircle(); unmountCircle = null; }
    }
    // Lattice
    if(isActive(chkLattice)){
      stageLatticeWrap.style.display = UI_DISPLAY.DEFAULT;
      if(!unmountLattice) unmountLattice = mountLattice(canvasLattice);
    } else {
      stageLatticeWrap.style.display = UI_DISPLAY.NONE;
      if(unmountLattice){ unmountLattice(); unmountLattice = null; }
    }
  // MOS stage visibility
  stageMosWrap.style.display = isActive(chkMos) ? UI_DISPLAY.DEFAULT : UI_DISPLAY.NONE;
    const coll = getCurrentScale();
    if(coll){
    emit(EVENT_TYPES.SCALE_UPDATE, { coll, params: getCurrentParams() });
    }
  }

  // Add click handlers to toggle buttons and apply visibility
  function handleButtonClick(btn: HTMLButtonElement) {
    return () => {
      toggleButton(btn);
      applyVisibility();
    };
  }

  // Store handlers for cleanup
  const lineHandler = handleButtonClick(chkLine);
  const circleHandler = handleButtonClick(chkCircle);
  const latticeHandler = handleButtonClick(chkLattice);
  const mosHandler = handleButtonClick(chkMos);

  chkLine.addEventListener(DOM_EVENTS.CLICK, lineHandler);
  chkCircle.addEventListener(DOM_EVENTS.CLICK, circleHandler);
  chkLattice.addEventListener(DOM_EVENTS.CLICK, latticeHandler);
  chkMos.addEventListener(DOM_EVENTS.CLICK, mosHandler);

  return {
    applyVisibility,
    destroy(){
      chkLine.removeEventListener(DOM_EVENTS.CLICK, lineHandler);
      chkCircle.removeEventListener(DOM_EVENTS.CLICK, circleHandler);
      chkLattice.removeEventListener(DOM_EVENTS.CLICK, latticeHandler);
      chkMos.removeEventListener(DOM_EVENTS.CLICK, mosHandler);
      if(unmountLine) { unmountLine(); unmountLine = null; }
      if(unmountCircle) { unmountCircle(); unmountCircle = null; }
  if(unmountLattice) { unmountLattice(); unmountLattice = null; }
    }
  };
}
