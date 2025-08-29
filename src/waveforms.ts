// Minimal SW3 waveform list and guard.
// Keep synchronized with any spec updates (sw3-waveforms.md).
export const WAVEFORMS = [
  'sine',
  'triangle',
  'square',
  'sawtooth',
  'semisine',
] as const;

export type WaveformName = typeof WAVEFORMS[number];

export function isWaveformName(v: string): v is WaveformName {
  return (WAVEFORMS as readonly string[]).includes(v);
}