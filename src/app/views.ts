import { mountLine } from '../renderers/line';
import { mountCircle } from '../renderers/circle';
import type { ToneCollection } from '../core/tuning';

export interface ViewsController {
  applyVisibility(): void;
  destroy(): void;
}

interface CreateViewsOpts {
  chkLine: HTMLInputElement;
  chkCircle: HTMLInputElement;
  stageLineWrap: HTMLElement;
  stageCircWrap: HTMLElement;
  canvasLine: HTMLCanvasElement;
  canvasCirc: HTMLCanvasElement;
  getCurrentScale: () => ToneCollection | null;
  getCurrentParams: () => any; // params shape opaque to this module
  emit: (type: string, payload: any) => void;
}

export function createViews(opts: CreateViewsOpts): ViewsController {
  const { chkLine, chkCircle, stageLineWrap, stageCircWrap, canvasLine, canvasCirc, getCurrentScale, getCurrentParams, emit } = opts;
  let unmountLine: (()=>void) | null = null;
  let unmountCircle: (()=>void) | null = null;

  function applyVisibility(){
    // Line
    if(chkLine.checked){
      stageLineWrap.style.display = '';
      if(!unmountLine) unmountLine = mountLine(canvasLine);
    } else {
      stageLineWrap.style.display = 'none';
      if(unmountLine){ unmountLine(); unmountLine = null; }
    }
    // Circle
    if(chkCircle.checked){
      stageCircWrap.style.display = '';
      if(!unmountCircle) unmountCircle = mountCircle(canvasCirc);
    } else {
      stageCircWrap.style.display = 'none';
      if(unmountCircle){ unmountCircle(); unmountCircle = null; }
    }
    const coll = getCurrentScale();
    if(coll){
      emit('scale/update', { coll, params: getCurrentParams() });
    }
  }

  [chkLine, chkCircle].forEach(el => el.addEventListener('change', applyVisibility));

  return {
    applyVisibility,
    destroy(){
      [chkLine, chkCircle].forEach(el => el.removeEventListener('change', applyVisibility));
      if(unmountLine) { unmountLine(); unmountLine = null; }
      if(unmountCircle) { unmountCircle(); unmountCircle = null; }
    }
  };
}
