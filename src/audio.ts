// Central audio shim handling sustained poly noteOn/noteOff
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

interface LiveVoice { osc: OscillatorNode; gain: GainNode; }
const live: Map<number, LiveVoice> = new Map();

export function panicAllNotes(){
  // Stop all WebAudio voices
  const ctx = audioCtx || null;
  const now = ctx ? ctx.currentTime : 0;
  for (const [idx, v] of live.entries()){
    try {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setValueAtTime(0, now);
      v.osc.stop(now + 0.01);
    } catch {}
    live.delete(idx);
  }
  try {
    if (toneReady && synth){
      if (typeof synth.triggerRelease === 'function') synth.triggerRelease();
    }
  } catch {}
}

export function attachAudio(){
  const offs: Array<()=>void> = [];
  // Sustained poly note on
  offs.push(on('tone/noteOn', ({ index, freqHz }) => {
    if (live.has(index)) return; // already sounding
    if (toneReady && synth){ synth.triggerAttack(freqHz, undefined, 0.85); (synth as any)._polyTracking ??= new Set(); (synth as any)._polyTracking.add(index); return; }
    const ctx = getCtx();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type='sine'; o.frequency.setValueAtTime(freqHz, ctx.currentTime);
    const now=ctx.currentTime; const a=0.01; const peak=0.22;
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(peak, now+a);
    o.connect(g).connect(ctx.destination); o.start();
    live.set(index,{ osc:o, gain:g });
  }));
  // Sustained poly note off
  offs.push(on('tone/noteOff', ({ index }) => {
    if (toneReady && synth){ (synth as any)._polyTracking?.delete(index); synth.triggerRelease(); }
    const v = live.get(index); if(!v) return; live.delete(index);
    const ctx = getCtx(); const now=ctx.currentTime; const r=0.18;
    v.gain.gain.cancelScheduledValues(now); v.gain.gain.setTargetAtTime(0.0001, now, r/5);
    v.osc.stop(now + r);
  }));
  return () => offs.forEach(o=>o());
}