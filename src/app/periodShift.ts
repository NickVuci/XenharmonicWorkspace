import type { ToneCollection } from '../core/tuning';
import { AUDIO_CONSTANTS, PERIOD_SHIFT_CONSTANTS, WINDOW_PROPERTIES } from '../config/constants';

export interface PeriodShiftDeps {
  getColl(): ToneCollection | null;
  onRetune(mult: number): void; // retune active notes externally
  updateIndicator(shift: number, mult: number): void;
}

export interface PeriodShiftController {
  getShift(): number;
  getMultiplier(): number;
  increment(): void;
  decrement(): void;
  setShift(n: number): void;
}

export function createPeriodShift(deps: PeriodShiftDeps): PeriodShiftController {
  let shift = 0; (window as any)[WINDOW_PROPERTIES.PERIOD_SHIFT] = shift;
  function getMultiplier(){
    const coll = deps.getColl(); if(!coll) return 1;
    return Math.pow(PERIOD_SHIFT_CONSTANTS.EXP_BASE, (shift * coll.periodCents)/AUDIO_CONSTANTS.CENTS_PER_OCTAVE);
  }
  function refresh(){ const mult = getMultiplier(); deps.updateIndicator(shift, mult); deps.onRetune(mult); }
  function setShift(n: number){ shift = n; (window as any)[WINDOW_PROPERTIES.PERIOD_SHIFT] = shift; refresh(); }
  function increment(){ setShift(shift + 1); }
  function decrement(){ setShift(shift - 1); }
  refresh();
  return { getShift: ()=> shift, getMultiplier, increment, decrement, setShift };
}
