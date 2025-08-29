// Central audio shim handling sustained poly noteOn/noteOff using sw-synth
import { on } from './bus';
import { Synth, defaultParams } from 'sw-synth';
import { WAVEFORMS, isWaveformName } from './waveforms';

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let synth: Synth | null = null;
let currentWaveform: string = 'semisine'; // SW3 default for xenharmonic work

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

export async function resumeCtx(){ 
  try { 
    const ctx = getCtx(); 
    if(ctx.state==='suspended'){ 
      await ctx.resume(); 
      if((window as any)._audioDebug) console.log('[audio] resumed'); 
    } 
  } catch{} 
}

function initSynth() {
  const ctx = getCtx();
  if (!synth && masterGain) {
    synth = new Synth(ctx, masterGain);
    synth.maxPolyphony = 8; // Reasonable polyphony limit
    updateSynthParams();
  }
  return synth;
}

function updateSynthParams() {
  if (!synth) return;
  const params = defaultParams();
  // Use currentWaveform directly if it's a valid SW3 waveform, else fallback to semisine
  let waveType = isWaveformName(currentWaveform) ? currentWaveform : 'semisine';
  // sw-synth params.type expects a standard OscillatorType; map non-standard to nearest
  const oscType: OscillatorType = (['sine','square','triangle','sawtooth'] as const).includes(waveType as any)
    ? (waveType as OscillatorType)
    : 'sine';
  (params as any).type = oscType; // cast because sw-synth may allow extended set at runtime
  params.attackTime = 0.005;    // Quick attack for immediate response
  params.releaseTime = 0.3;     // Smooth release
  params.sustainLevel = 0.8;    // High sustain for held notes
  params.decayTime = 0.1;       // Short decay
  synth.voiceParams = params;
}

export function setWaveform(w: string){
  currentWaveform = w;
  updateSynthParams();
}

// Track active notes for proper cleanup
const activeNotes = new Map<string, () => void>();

export function panicAllNotes(){
  // Stop all active notes
  for (const [id, noteOff] of activeNotes.entries()) {
    try {
      noteOff();
    } catch {}
  }
  activeNotes.clear();
}

export function attachAudio(){
  const offs: Array<()=>void> = [];
  
  // Initialize synth on first use
  initSynth();
  
  // Sustained poly note on
  offs.push(on('tone/noteOn', ({ id, freqHz }) => {
    const s = initSynth();
    if (!s) return;
    
    // Stop existing note with same ID if any
    const existing = activeNotes.get(id);
    if (existing) {
      existing();
    }
    
    // Resume context if needed
    resumeCtx();
    
    // Start new note
    const noteOff = s.noteOn(freqHz, 0.22); // Match previous peak volume
    activeNotes.set(id, noteOff);
    
    if((window as any)._audioDebug) console.log('[noteOn]', id, freqHz.toFixed(3));
  }));
  
  // Sustained poly note off
  offs.push(on('tone/noteOff', ({ id }) => {
    const noteOff = activeNotes.get(id);
    if (noteOff) {
      noteOff();
      activeNotes.delete(id);
      if((window as any)._audioDebug) console.log('[noteOff]', id);
    }
  }));
  
  // Real-time retune for sustained tones
  offs.push(on('tone/updateFreq', ({ id, freqHz }) => {
    // sw-synth doesn't support live frequency updates
    // Restart the note with new frequency
    const existing = activeNotes.get(id);
    if (existing && synth) {
      existing(); // Stop old note
      const noteOff = synth.noteOn(freqHz, 0.22); // Start new note
      activeNotes.set(id, noteOff);
      if((window as any)._audioDebug) console.log('[retune]', id, freqHz.toFixed(3));
    }
  }));
  
  return () => {
    panicAllNotes();
    offs.forEach(o=>o());
  };
}

// Manual test helper for debugging
(window as any)._testBeep = (freq = 440) => {
  const s = initSynth();
  if (!s) return;
  resumeCtx();
  const noteOff = s.noteOn(freq, 0.3);
  setTimeout(() => noteOff(), 250);
};