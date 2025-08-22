// Lightweight typed event bus using CustomEvent
import type { ToneCollection, Interval } from "./core/tuning";

export type ViewMode = 'line' | 'circle' | 'lattice2d';
export interface Params { periodCents: number; generator: Interval; steps: number; refHz: number; }

export interface AppEventMap {
  'view/change': { mode: ViewMode };
  'scale/update': { coll: ToneCollection; params: Params };
  // Stable-id based tone events
  'tone/select': { id: string };
  'tone/noteOn': { id: string; freqHz: number };
  'tone/noteOff': { id: string };
  // Real-time retuning of an already sounding tone (glides to new freq)
  'tone/updateFreq': { id: string; freqHz: number };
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