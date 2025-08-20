import {
  stackGenerator,
  toRatio,
  type Interval,
  type ToneCollection,
  type Tone
} from "./core/tuning";

// ---- DOM refs ----
const viewRadios = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="view"]'));
const periodKind = document.querySelector<HTMLSelectElement>("#periodKind")!;
const periodCents = document.querySelector<HTMLInputElement>("#periodCents")!;
const genKind = document.querySelector<HTMLSelectElement>("#genKind")!;
const genN = document.querySelector<HTMLInputElement>("#genN")!;
const genD = document.querySelector<HTMLInputElement>("#genD")!;
const genCents = document.querySelector<HTMLInputElement>("#genCents")!;
const steps = document.querySelector<HTMLInputElement>("#steps")!;
const includeUnison = document.querySelector<HTMLInputElement>("#includeUnison")!;
const refHz = document.querySelector<HTMLInputElement>("#refHz")!;
const rebuildBtn = document.querySelector<HTMLButtonElement>("#rebuild")!;
const canvas = document.querySelector<HTMLCanvasElement>("#stage")!;

const kv = {
  idx: document.querySelector("#kv-index")!,
  pos: document.querySelector("#kv-pos")!,
  cents: document.querySelector("#kv-cents")!,
  freq: document.querySelector("#kv-freq")!,
};

// ---- Audio: Tone.js if present; otherwise WebAudio fallback ----
let audioCtx: AudioContext | null = null;
function getCtx(){ return audioCtx ??= new (window.AudioContext || (window as any).webkitAudioContext)(); }
let toneReady = false as boolean; let synth: any = null;
async function initToneIfAvailable(){
  try{
    const Tone = (window as any).Tone;
    if (Tone){
      await Tone.start();
      synth = new Tone.Synth({ oscillator: { type: "sine" }, envelope: { attack: 0.005, decay: 0.03, sustain: 0.0, release: 0.06 } }).toDestination();
      toneReady = true;
    }
  }catch{ toneReady = false; }
}
function playTone(freq:number, dur=0.35){
  if (toneReady && synth){ synth.triggerAttackRelease(freq, dur); return; }
  const ctx = getCtx(); const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = "sine"; o.frequency.setValueAtTime(freq, ctx.currentTime);
  const now = ctx.currentTime; const a=0.004, r=0.06, peak=0.18;
  g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(peak, now + a);
  g.gain.linearRampToValueAtTime(0.0001, now + dur);
  o.connect(g).connect(ctx.destination); o.start(now); o.stop(now + dur + r + 0.02);
}

// ---- State + drawing ----
let mode: 'line' | 'circle' = 'line';
let coll: ToneCollection | null = null;
let dotGeom: Array<{ x:number; y:number; r:number; tone: Tone }>=[];
let selected: Tone | null = null;
const paddingX = 24;

function resizeCanvas(){
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.floor(rect.width * dpr);
  canvas.height = Math.floor(rect.height * dpr);
  draw();
}
window.addEventListener("resize", resizeCanvas, { passive:true });

function draw(){
  if(!coll) return;
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0,0,w,h);
  ctx.fillStyle = "#0d1428"; ctx.fillRect(0,0,w,h);
  dotGeom = [];
  if (mode === 'line') drawLine(ctx, w, h);
  else drawCircle(ctx, w, h);
}

function drawLine(ctx:CanvasRenderingContext2D, w:number, h:number){
  const mid = Math.round(h*0.5); const innerW = w - paddingX*2; const y = mid;
  // base line
  ctx.strokeStyle = "#263864"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(8, mid); ctx.lineTo(w-8, mid); ctx.stroke();
  // ticks
  ctx.fillStyle = "#567"; ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.font = "12px system-ui, sans-serif";
  const perc = [0,0.25,0.5,0.75,1];
  for(const p of perc){ const x = Math.round(p*innerW + paddingX); ctx.strokeStyle="#1a284b"; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(x, y-28); ctx.lineTo(x, y+28); ctx.stroke(); ctx.fillText(Math.round(p*100)+"%", x, y+30); }
  // dots
  const r=7; const grad = ctx.createLinearGradient(0,0,0,h); grad.addColorStop(0,"#7aa2ff"); grad.addColorStop(1,"#7fff9a");
  for(const tone of coll!.tones){ const x = paddingX + (tone.posCents / coll!.periodCents) * innerW;
    // glow
    ctx.beginPath(); ctx.arc(x, y, r*2.2, 0, Math.PI*2); ctx.fillStyle = "rgba(122,162,255,0.08)"; ctx.fill();
    // dot
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI*2); ctx.fillStyle = grad; ctx.fill(); ctx.strokeStyle="#243b7a"; ctx.lineWidth=1.5; ctx.stroke();
    // label
    ctx.fillStyle = "#cfe0ff"; ctx.textAlign="center"; ctx.textBaseline="bottom"; ctx.font = "12px system-ui, sans-serif"; ctx.fillText(String(tone.index), x, y-10);
    dotGeom.push({ x, y, r:r+2, tone });
  }
  if (selected){ const x = paddingX + (selected.posCents / coll!.periodCents) * innerW; ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI*2); ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth=2; ctx.stroke(); }
}

function drawCircle(ctx:CanvasRenderingContext2D, w:number, h:number){
  const cx=w/2, cy=h/2; const R = Math.max(40, Math.min(w,h)*0.36);
  // rim
  ctx.beginPath(); ctx.arc(cx,cy,R,0,Math.PI*2); ctx.strokeStyle="#263864"; ctx.lineWidth=2; ctx.stroke();
  // ticks
  const perc=[0,0.25,0.5,0.75,1]; ctx.font="12px system-ui, sans-serif"; ctx.fillStyle="#567"; ctx.textAlign="center"; ctx.textBaseline="middle";
  for(const p of perc){ const a=-Math.PI/2 + Math.PI*2*p; const x1=cx+Math.cos(a)*(R-14), y1=cy+Math.sin(a)*(R-14); const x2=cx+Math.cos(a)*(R+10), y2=cy+Math.sin(a)*(R+10);
    ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.strokeStyle="#1a284b"; ctx.lineWidth=1; ctx.stroke();
    const lx=cx+Math.cos(a)*(R+24), ly=cy+Math.sin(a)*(R+24); ctx.fillText(Math.round(p*100)+"%", lx, ly); }
  // dots
  const r=7; const grad = ctx.createLinearGradient(0,0,0,h); grad.addColorStop(0,"#7aa2ff"); grad.addColorStop(1,"#7fff9a");
  for(const tone of coll!.tones){ const p = tone.posCents / coll!.periodCents; const a=-Math.PI/2 + Math.PI*2*p; const x=cx+Math.cos(a)*R; const y=cy+Math.sin(a)*R;
    ctx.beginPath(); ctx.arc(x,y,r*2.2,0,Math.PI*2); ctx.fillStyle="rgba(122,162,255,0.08)"; ctx.fill();
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle=grad; ctx.fill(); ctx.strokeStyle="#243b7a"; ctx.lineWidth=1.5; ctx.stroke();
    const lx=cx+Math.cos(a)*(R-16), ly=cy+Math.sin(a)*(R-16); ctx.fillStyle="#cfe0ff"; ctx.textAlign="center"; ctx.textBaseline="middle"; ctx.font="12px system-ui, sans-serif"; ctx.fillText(String(tone.index), lx, ly);
    dotGeom.push({ x, y, r:r+2, tone });
  }
  if (selected){ const p = selected.posCents / coll!.periodCents; const a=-Math.PI/2 + Math.PI*2*p; const x=cx+Math.cos(a)*R; const y=cy+Math.sin(a)*R; ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI*2); ctx.strokeStyle="rgba(255,255,255,0.35)"; ctx.lineWidth=2; ctx.stroke(); }
}

function pickToneAt(clientX:number, clientY:number){
  const rect = canvas.getBoundingClientRect(); const dpr = Math.max(1, window.devicePixelRatio || 1);
  const x = (clientX - rect.left) * dpr; const y = (clientY - rect.top) * dpr;
  let best: Tone | null = null; let bestD = Infinity;
  for (const g of dotGeom){ const dx=x-g.x, dy=y-g.y; const d2=dx*dx+dy*dy; const r2 = (g.r*Math.max(1,dpr))**2; if(d2<=r2 && d2<bestD){ best=g.tone; bestD=d2; } }
  return best;
}

canvas.addEventListener("pointerdown", (e)=>{
  const t = pickToneAt(e.clientX, e.clientY); if(!t) return; selected = t; updateKV(t); playTone(t.freqHz, 0.35); draw();
});

function updateKV(t: Tone){
  kv.idx.textContent = String(t.index);
  kv.pos.textContent = t.posCents.toFixed(3) + " c";
  kv.cents.textContent = t.cents.toFixed(3) + " c";
  kv.freq.textContent = t.freqHz.toFixed(3);
}

// ---- UI wiring ----
function updatePeriodUI(){ const k = periodKind.value; if(k==="octave"){ periodCents.value = "1200"; } else if(k==="tritave"){ periodCents.value = (1200*Math.log2(3)).toFixed(3); } }
function updateGenUI(){ const k = genKind.value; genN.disabled = genD.disabled = (k!=="ratio"); genCents.disabled = (k!=="cents") ? true : false; }
viewRadios.forEach(r => r.addEventListener('change', ()=>{ mode = (document.querySelector('input[name="view"]:checked') as HTMLInputElement).value as any; draw(); }));
[periodKind, genKind].forEach(el => el.addEventListener("change", ()=>{ (el===periodKind?updatePeriodUI:updateGenUI)(); rebuild(); }));
[periodCents, genN, genD, genCents, steps, includeUnison, refHz].forEach(el => el.addEventListener("change", rebuild));
rebuildBtn.addEventListener("click", rebuild);

function rebuild(){
  const pCents = Number(periodCents.value || 1200) || 1200;
  const period: Interval = { kind:"cents", cents: pCents };
  let generator: Interval;
  if (genKind.value === "ratio"){
    const n = BigInt(genN.value || "3"); const d = BigInt(genD.value || "2");
    generator = { kind:"ratio", ratio: toRatio(n,d) };
  } else { generator = { kind:"cents", cents: Number(genCents.value || 0) }; }
  const ref = { refHz: Number(refHz.value||392), refNoteCents: 0 };
  const s = Math.max(1, Number(steps.value || 1));
  coll = stackGenerator(period, generator, { steps:s, includeUnison: includeUnison.checked }, ref);
  selected = null; resizeCanvas();
}

updatePeriodUI(); updateGenUI();
window.addEventListener("load", async ()=>{ await initToneIfAvailable(); rebuild(); });