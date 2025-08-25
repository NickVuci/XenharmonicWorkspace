import type { Tone } from '../../core/tuning';
import { computeLabel } from '../shared';
import type { LabelSelection } from './constants';

export interface LabelContextBase {
  inputMode: string; // 'auto' | 'single-gen' | 'pair-gen' | 'equal-division'
  hasG2: boolean;
  showExtrap: boolean;
}

export interface IntervalInfo { posCents: number; ratio?: { n:number; d:number }; }

export interface EdNodeInfo { posCents: number; gx:number; gy:number; wrappedIndex: number; }

// (Removed previous DerivedLabelState definition; consolidated below)
export interface DerivedLabelState {
  labelMode: 'ratio' | 'cents';
  extrapLabelMode: 'ratio' | 'cents' | 'coords' | 'steps';
  edLabelSteps: boolean; // for equal-division steps toggle
  showSteps: boolean;    // for generator (non-ED) steps
}

const ED_OPTIONS: { value: LabelSelection; title: string }[] = [
  { value: 'ed-cents', title: 'Cents' },
  { value: 'ed-steps', title: 'Steps' },
  { value: 'ed-coords', title: 'Coords' }
];
const BASE_OPTIONS: { value: LabelSelection; title: string }[] = [
  { value: 'ratio', title: 'Ratio' },
  { value: 'cents', title: 'Cents' },
  { value: 'coords', title: 'Coords' },
  { value: 'steps', title: 'Steps' }
];
// (Removed obsolete option sets from previous design)

export function availableLabelOptions(ctx: LabelContextBase): { value: LabelSelection; title: string }[] {
  if(ctx.inputMode === 'equal-division') return ED_OPTIONS;
  // Remove 'steps' when extrapolated grid is shown for multi-gen (since extrap labels already expose coords)
  if(ctx.showExtrap && ctx.hasG2){
    return BASE_OPTIONS.filter(o=> o.value !== 'steps');
  }
  return BASE_OPTIONS;
}

export function deriveLabelState(selection: LabelSelection, inputMode: string): DerivedLabelState {
  if(inputMode === 'equal-division'){
    if(selection === 'ed-steps') return { labelMode:'ratio', extrapLabelMode:'cents', edLabelSteps:true, showSteps:false };
    if(selection === 'ed-cents') return { labelMode:'cents', extrapLabelMode:'cents', edLabelSteps:false, showSteps:false };
    if(selection === 'ed-coords') return { labelMode:'ratio', extrapLabelMode:'coords', edLabelSteps:false, showSteps:false };
    return { labelMode:'cents', extrapLabelMode:'cents', edLabelSteps:false, showSteps:false };
  }
  switch(selection){
    case 'ratio': return { labelMode:'ratio', extrapLabelMode:'ratio', edLabelSteps:false, showSteps:false };
    case 'cents': return { labelMode:'cents', extrapLabelMode:'cents', edLabelSteps:false, showSteps:false };
    case 'coords': return { labelMode:'cents', extrapLabelMode:'coords', edLabelSteps:false, showSteps:false };
    case 'steps': return { labelMode:'ratio', extrapLabelMode:'steps', edLabelSteps:false, showSteps:true };
    // ED variants leakage fallback
    case 'ed-cents': return { labelMode:'cents', extrapLabelMode:'cents', edLabelSteps:false, showSteps:false };
    case 'ed-steps': return { labelMode:'ratio', extrapLabelMode:'cents', edLabelSteps:true, showSteps:false };
    case 'ed-coords': return { labelMode:'ratio', extrapLabelMode:'coords', edLabelSteps:false, showSteps:false };
  }
}

export function formatExtrapLabel(selection: LabelSelection, info: IntervalInfo, gx:number, gy:number): string {
  switch(selection){
    case 'ratio': return info.ratio? `${info.ratio.n}/${info.ratio.d}` : roundCents(info.posCents)+'c';
    case 'cents': return roundCents(info.posCents)+'c';
    case 'coords': return `${gx},${gy}`;
  case 'steps': return `${gx},${gy}`; // reuse coords for now for extrap steps context (could adapt)
    // ED variants should not appear here but fallback to cents
    case 'ed-cents': return roundCents(info.posCents)+'c';
    case 'ed-steps': return roundCents(info.posCents)+'c';
    case 'ed-coords': return `${gx},${gy}`;
  }
}

export function formatEdLabel(selection: LabelSelection, node: EdNodeInfo, showSteps: boolean): string {
  if(showSteps) return String(node.wrappedIndex); // ED steps
  switch(selection){
    case 'ed-cents': return roundCents(node.posCents)+'c';
    case 'ed-coords': return `${node.gx},${node.gy}`;
    // Map non-ED selections to closest meaning
    case 'ratio':
    case 'cents':
    case 'steps': return roundCents(node.posCents)+'c';
    case 'coords': return `${node.gx},${node.gy}`;
    case 'ed-steps': return String(node.wrappedIndex);
  }
}

export function formatActualLabel(selectionPrimary: 'ratio' | 'cents', tone: Tone, roots: Record<string, number>, multi: boolean): string {
  if(selectionPrimary==='ratio'){
    if(tone.ratio){ return `${tone.ratio.n}/${tone.ratio.d}`; }
    return computeLabel(tone, roots, multi);
  }
  return roundCents(tone.posCents)+'c';
}

function roundCents(v:number){ return (Math.round(v*100)/100); }
