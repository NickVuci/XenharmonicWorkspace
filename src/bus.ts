// Lightweight typed event bus using CustomEvent
import type { ToneCollection, Tone, Interval } from "./core/tuning";

export type ViewMode = 'line' | 'circle' | 'lattice2d';
export interface Params { periodCents: number; generator: Interval; steps: number; includeUnison: boolean; refHz: number; }

export interface AppEventMap {
  'view/change': { mode: ViewMode };
  'scale/update': { coll: ToneCollection; params: Params };
  'tone/select': { index: number }; // single selection for info panel
  'tone/noteOn': { index: number; freqHz: number }; // sustained poly note on
  'tone/noteOff': { index: number }; // sustained poly note off
}

const target = new EventTarget();

export function on<K extends keyof AppEventMap>(type: K, handler: (detail: AppEventMap[K]) => void): () => void {
  const h = (e: Event) => handler((e as CustomEvent<AppEventMap[K]>).detail);
  target.addEventListener(type, h as EventListener);
  return () => target.removeEventListener(type, h as EventListener);
}
export function emit<K extends keyof AppEventMap>(type: K, detail: AppEventMap[K]){
  target.dispatchEvent(new CustomEvent(type, { detail }));
}