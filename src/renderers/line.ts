import type { ToneCollection, Tone } from '../core/tuning';
import { on, emit } from '../bus';

export function mountLine(canvas: HTMLCanvasElement){
  let coll: ToneCollection | null = null;
  let selected: Tone | null = null;
  let dotGeom: Array<{ x:number; y:number; r:number; tone: Tone }>=[];
  const paddingX = 24;

  const resize = ()=>{ const dpr=Math.max(1,window.devicePixelRatio||1); const rect=canvas.getBoundingClientRect(); canvas.width=Math.floor(rect.width*dpr); canvas.height=Math.floor(rect.height*dpr); draw(); };
  const draw = ()=>{
    const ctx = canvas.getContext('2d')!; const w=canvas.width, h=canvas.height; ctx.clearRect(0,0,w,h); ctx.fillStyle='#0d1428'; ctx.fillRect(0,0,w,h);
    if(!coll) return; dotGeom=[]; const mid=Math.round(h*0.5); const innerW = w - paddingX*2; const y=mid;
    ctx.strokeStyle='#263864'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(8, mid); ctx.lineTo(w-8, mid); ctx.stroke();
    ctx.fillStyle='#567'; ctx.textAlign='center'; ctx.textBaseline='top'; ctx.font='12px system-ui, sans-serif';
    for (const p of [0,0.25,0.5,0.75,1]){ const x=Math.round(p*innerW+paddingX); ctx.strokeStyle='#1a284b'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(x,y-28); ctx.lineTo(x,y+28); ctx.stroke(); ctx.fillText(Math.round(p*100)+'%', x, y+30); }
    const r=7; const grad = ctx.createLinearGradient(0,0,0,h); grad.addColorStop(0,'#7aa2ff'); grad.addColorStop(1,'#7fff9a');
    for (const tone of coll.tones){ const x = paddingX + (tone.posCents / coll.periodCents) * innerW; ctx.beginPath(); ctx.arc(x, y, r*2.2, 0, Math.PI*2); ctx.fillStyle='rgba(122,162,255,0.08)'; ctx.fill(); ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle=grad; ctx.fill(); ctx.strokeStyle='#243b7a'; ctx.lineWidth=1.5; ctx.stroke(); ctx.fillStyle='#cfe0ff'; ctx.textAlign='center'; ctx.textBaseline='bottom'; ctx.font='12px system-ui, sans-serif'; ctx.fillText(String(tone.index), x, y-10); dotGeom.push({ x, y, r:r+2, tone }); }
    if (selected){ const x = paddingX + (selected.posCents / coll.periodCents) * innerW; ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI*2); ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=2; ctx.stroke(); }
  };

  const pick = (clientX:number, clientY:number)=>{ const rect=canvas.getBoundingClientRect(); const dpr=Math.max(1,window.devicePixelRatio||1); const x=(clientX-rect.left)*dpr; const y=(clientY-rect.top)*dpr; let best: Tone|null=null, bestD=Infinity; for (const g of dotGeom){ const dx=x-g.x, dy=y-g.y; const d2=dx*dx+dy*dy; const r2=(g.r*Math.max(1,dpr))**2; if(d2<=r2 && d2<bestD){ best=g.tone; bestD=d2; } } return best; };

  const offScale = on('scale/update', ({ coll: c })=>{ coll=c; selected=null; resize(); });
  const offSel   = on('tone/select', ({ index })=>{ if(!coll) return; selected = coll.tones[index] ?? null; draw(); });
  canvas.addEventListener('pointerdown', (e)=>{ const t = pick(e.clientX, e.clientY); if(!t) return; if(!coll) return; const idx = coll.tones.findIndex(x=>x===t); emit('tone/select', { index: idx }); emit('play/tone', { freqHz: t.freqHz, dur: 0.35 }); });
  window.addEventListener('resize', resize, { passive:true });
  resize();
  return ()=>{ offScale(); offSel(); };
}