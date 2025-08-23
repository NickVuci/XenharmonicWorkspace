import type { ToneCollection } from '../core/tuning';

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
  let shift = 0; (window as any).periodShift = shift;
  function getMultiplier(){ const coll = deps.getColl(); if(!coll) return 1; return Math.pow(2, (shift * coll.periodCents)/1200); }
  function refresh(){ deps.updateIndicator(shift, getMultiplier()); deps.onRetune(getMultiplier()); }
  function setShift(n: number){ shift = n; (window as any).periodShift = shift; refresh(); }
  function increment(){ setShift(shift + 1); }
  function decrement(){ setShift(shift - 1); }
  refresh();
  return { getShift: ()=> shift, getMultiplier, increment, decrement, setShift };
}
