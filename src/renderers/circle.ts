import type { ToneCollection, Tone } from '../core/tuning';
import { on, emit } from '../bus';

export function mountCircle(canvas: HTMLCanvasElement){
  let coll: ToneCollection | null = null;
  let selected: Tone | null = null;
  let dotGeom: Array<{ x:number; y:number; r:number; tone: Tone }>=[];

  const resize = ()=>{ const dpr=Math.max(1,window.devicePixelRatio||1); const rect=canvas.getBoundingClientRect(); canvas.width=Math.floor(rect.width*dpr); canvas.height=Math.floor(rect.height*dpr); draw(); };
  const draw = ()=>{
    const ctx = canvas.getContext('2d')!; const w=canvas.width, h=canvas.height; ctx.clearRect(0,0,w,h); ctx.fillStyle='#0d1428'; ctx.fillRect(0,0,w,h);
    if(!coll) return; dotGeom=[]; const cx=w/2, cy=h/2; const R=Math.max(40, Math.min(w,h)*0.36);
    ctx.beginPath(); ctx.arc(cx,cy,R,0,Math.PI*2); ctx.strokeStyle='#263864'; ctx.lineWidth=2; ctx.stroke();
    ctx.font='12px system-ui, sans-serif'; ctx.fillStyle='#567'; ctx.textAlign='center'; ctx.textBaseline='middle';
    for (const p of [0,0.25,0.5,0.75,1]){ const a=-Math.PI/2 + Math.PI*2*p; const x1=cx+Math.cos(a)*(R-14), y1=cy+Math.sin(a)*(R-14); const x2=cx+Math.cos(a)*(R+10), y2=cy+Math.sin(a)*(R+10); ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.strokeStyle='#1a284b'; ctx.lineWidth=1; ctx.stroke(); const lx=cx+Math.cos(a)*(R+24), ly=cy+Math.sin(a)*(R+24); ctx.fillText(Math.round(p*100)+'%', lx, ly); }
    const r=7; const grad = ctx.createLinearGradient(0,0,0,h); grad.addColorStop(0,'#7aa2ff'); grad.addColorStop(1,'#7fff9a');
    for (const tone of coll.tones){ const p = tone.posCents / coll.periodCents; const a=-Math.PI/2 + Math.PI*2*p; const x=cx+Math.cos(a)*R; const y=cy+Math.sin(a)*R; ctx.beginPath(); ctx.arc(x,y,r*2.2,0,Math.PI*2); ctx.fillStyle='rgba(122,162,255,0.08)'; ctx.fill(); ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle=grad; ctx.fill(); ctx.strokeStyle='#243b7a'; ctx.lineWidth=1.5; ctx.stroke(); const lx=cx+Math.cos(a)*(R-16), ly=cy+Math.sin(a)*(R-16); ctx.fillStyle='#cfe0ff'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font='12px system-ui, sans-serif'; ctx.fillText(String(tone.index), lx, ly); dotGeom.push({ x, y, r:r+2, tone }); }
    if (selected){ const p = selected.posCents / coll.periodCents; const a=-Math.PI/2 + Math.PI*2*p; const x=cx+Math.cos(a)*R; const y=cy+Math.sin(a)*R; ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI*2); ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=2; ctx.stroke(); }
  };

  const pick = (clientX:number, clientY:number)=>{ const rect=canvas.getBoundingClientRect(); const dpr=Math.max(1,window.devicePixelRatio||1); const x=(clientX-rect.left)*dpr; const y=(clientY-rect.top)*dpr; let best: Tone|null=null, bestD=Infinity; for (const g of dotGeom){ const dx=x-g.x, dy=y-g.y; const d2=dx*dx+dy*dy; const r2=(g.r*Math.max(1,dpr))**2; if(d2<=r2 && d2<bestD){ best=g.tone; bestD=d2; } } return best; };

  const offScale = on('scale/update', ({ coll: c })=>{ coll=c; selected=null; resize(); });
  const offSel   = on('tone/select', ({ index })=>{ if(!coll) return; selected = coll.tones[index] ?? null; draw(); });
  canvas.addEventListener('pointerdown', (e)=>{ const t = pick(e.clientX, e.clientY); if(!t) return; if(!coll) return; const idx = coll.tones.findIndex(x=>x===t); emit('tone/select', { index: idx }); emit('play/tone', { freqHz: t.freqHz, dur: 0.35 }); });
  window.addEventListener('resize', resize, { passive:true });
  resize();
  return ()=>{ offScale(); offSel(); };
}