// Central audio shim handling sustained poly noteOn/noteOff
import { on } from './bus';

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
function getCtx(){
  if(!audioCtx){
    audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(0, audioCtx.currentTime); // start muted until user moves slider
    masterGain.connect(audioCtx.destination);
    (window as any).__setMasterVolume = (v:number)=>{ try{ if(!masterGain||!audioCtx) return; const now=audioCtx.currentTime; masterGain.gain.cancelScheduledValues(now); masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1,v)), now, 0.01);}catch{} };
  }
  return audioCtx;
}
export async function resumeCtx(){ try { const ctx = getCtx(); if(ctx.state==='suspended'){ await ctx.resume(); if((window as any)._audioDebug) console.log('[audio] resumed'); } } catch{} }
let toneReady = false as boolean; let synth: any = null;
let waveform: string = 'sine';

export function setWaveform(w: string){
  waveform = w;
  // Rebuild Tone.js synth if using Tone variants
  try{
    if(toneReady){
      const Tone = (window as any).Tone;
      if(!Tone) return;
      if(w==='fm'){
        synth?.dispose?.();
        synth = new Tone.FMSynth({ modulationIndex: 6, envelope:{ attack:0.01, decay:0.04, sustain:0, release:0.08 } }).toDestination();
      } else if(w==='am'){
        synth?.dispose?.();
        synth = new Tone.AMSynth({ envelope:{ attack:0.01, decay:0.04, sustain:0, release:0.08 } }).toDestination();
      } else {
        // Standard oscillator type for basic synth
        synth?.dispose?.();
        synth = new Tone.Synth({ oscillator:{ type: w }, envelope:{ attack:0.005, decay:0.03, sustain:0.0, release:0.06 } }).toDestination();
      }
    }
  }catch{}
}

export async function initToneIfAvailable(){
  try{
    const Tone = (window as any).Tone;
    if (Tone){
      await Tone.start();
  // Create initial synth respecting selected waveform
  if(waveform==='fm') synth = new Tone.FMSynth({ modulationIndex:6, envelope:{ attack:0.01, decay:0.04, sustain:0, release:0.08 } }).toDestination();
  else if(waveform==='am') synth = new Tone.AMSynth({ envelope:{ attack:0.01, decay:0.04, sustain:0, release:0.08 } }).toDestination();
  else synth = new Tone.Synth({ oscillator: { type: waveform }, envelope: { attack: 0.005, decay: 0.03, sustain: 0.0, release: 0.06 } }).toDestination();
      toneReady = true;
    }
  }catch{ toneReady=false; }
}

interface LiveVoice { osc: OscillatorNode; gain: GainNode; }
const live: Map<string, LiveVoice> = new Map();

export function panicAllNotes(){
  // Stop all WebAudio voices
  const ctx = audioCtx || null;
  const now = ctx ? ctx.currentTime : 0;
  for (const [id, v] of live.entries()){
    try {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setValueAtTime(0, now);
      v.osc.stop(now + 0.01);
    } catch {}
    live.delete(id);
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
  offs.push(on('tone/noteOn', ({ id, freqHz }) => {
    if (live.has(id)) return; // already sounding
    if (toneReady && synth){ synth.triggerAttack(freqHz, undefined, 0.85); (synth as any)._polyTracking ??= new Set(); (synth as any)._polyTracking.add(id); return; }
    const ctx = getCtx();
    if (ctx.state === 'suspended') { ctx.resume().catch(()=>{}); }
  const o = ctx.createOscillator(); const g = ctx.createGain();
  // Only basic OscillatorNode waveforms supported here
  o.type = (['sine','square','sawtooth','triangle'] as any).includes(waveform) ? waveform as OscillatorType : 'sine';
  o.frequency.setValueAtTime(freqHz, ctx.currentTime);
    const now=ctx.currentTime; const a=0.01; const peak=0.22;
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(peak, now+a);
  // route through masterGain
  if(!masterGain) masterGain = ctx.createGain(), masterGain.connect(ctx.destination);
  o.connect(g).connect(masterGain); o.start();
    if((window as any)._audioDebug) console.log('[noteOn]', id, freqHz.toFixed(3));
    live.set(id,{ osc:o, gain:g });
  }));
  // Sustained poly note off
  offs.push(on('tone/noteOff', ({ id }) => {
    if (toneReady && synth){ (synth as any)._polyTracking?.delete(id); synth.triggerRelease(); }
    const v = live.get(id); if(!v) return; live.delete(id);
    const ctx = getCtx(); const now=ctx.currentTime; const r=0.18;
    v.gain.gain.cancelScheduledValues(now); v.gain.gain.setTargetAtTime(0.0001, now, r/5);
    v.osc.stop(now + r);
    if((window as any)._audioDebug) console.log('[noteOff]', id);
  }));
  // Real-time retune for sustained tones
  offs.push(on('tone/updateFreq', ({ id, freqHz }) => {
    try {
      if (toneReady && synth){
        // For Tone.js synth fallback to release+retrigger (simple approach) or detune if poly management present
        if ((synth as any)._polyTracking?.has(id)){
          // Retrigger with new frequency using minor attack for smoothness
          synth.triggerAttack(freqHz, undefined, 0.85);
          return;
        }
      }
      const v = live.get(id); if(!v) return;
      const ctx = getCtx();
      const now = ctx.currentTime;
      // Smooth glide over 30 ms
      v.osc.frequency.cancelScheduledValues(now);
      v.osc.frequency.setTargetAtTime(freqHz, now, 0.03);
      if((window as any)._audioDebug) console.log('[retune]', id, freqHz.toFixed(3));
    } catch{}
  }));
  return () => offs.forEach(o=>o());
}

// Manual test helper for debugging
(window as any)._testBeep = (freq=440)=>{ const ctx = getCtx(); if(ctx.state==='suspended') ctx.resume(); if(!masterGain){ masterGain = ctx.createGain(); masterGain.connect(ctx.destination); } const o=ctx.createOscillator(); const g=ctx.createGain(); o.frequency.value=freq; g.gain.value=0.2; o.connect(g).connect(masterGain!); o.start(); o.stop(ctx.currentTime+0.25); };