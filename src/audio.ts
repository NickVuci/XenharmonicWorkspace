// Central audio shim that listens to bus 'play/tone'
import { on } from './bus';

let audioCtx: AudioContext | null = null;
function getCtx(){ return audioCtx ??= new (window.AudioContext || (window as any).webkitAudioContext)(); }
let toneReady = false as boolean; let synth: any = null;

export async function initToneIfAvailable(){
  try{
    const Tone = (window as any).Tone;
    if (Tone){
      await Tone.start();
      synth = new Tone.Synth({ oscillator: { type: "sine" }, envelope: { attack: 0.005, decay: 0.03, sustain: 0.0, release: 0.06 } }).toDestination();
      toneReady = true;
    }
  }catch{ toneReady=false; }
}

export function attachAudio(){
  const off = on('play/tone', ({ freqHz, dur=0.35 }) => {
    if (toneReady && synth){ synth.triggerAttackRelease(freqHz, dur); return; }
    const ctx = getCtx();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(freqHz, ctx.currentTime);
    const now = ctx.currentTime; const a=0.004, r=0.06, peak=0.18;
    g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(peak, now + a);
    g.gain.linearRampToValueAtTime(0.0001, now + dur);
    o.connect(g).connect(ctx.destination); o.start(now); o.stop(now + dur + r + 0.02);
  });
  return off; // caller may dispose
}