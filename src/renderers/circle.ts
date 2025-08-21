import type { ToneCollection, Tone } from '../core/tuning';
import { on, emit } from '../bus';

export function mountCircle(canvas: HTMLCanvasElement){
  let coll: ToneCollection | null = null;
  let active: Set<string> = new Set();
  // No persistent selection when silent
  let dotGeom: Array<{ x:number; y:number; r:number; tone: Tone }>=[];

  // Fixed drawing / layout height (keeps circle view height stable even when views are toggled)
  const FIXED_HEIGHT_PX = 500; // match line view for consistency
  const resize = ()=>{
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.style.height = FIXED_HEIGHT_PX + 'px';
    const rect = canvas.getBoundingClientRect(); // width may change with layout
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(FIXED_HEIGHT_PX * dpr);
    draw();
  };
  const draw = ()=>{
    const ctx = canvas.getContext('2d')!; const w=canvas.width, h=canvas.height; ctx.clearRect(0,0,w,h); ctx.fillStyle='#0d1428'; ctx.fillRect(0,0,w,h);
  if(!coll) return; dotGeom=[]; const cx=w/2, cy=h/2;
  // Radius: fill more of canvas while reserving margin for tick labels & highlights
  const margin = 30; // px reserved from edge for labels/outer glow
  const R = Math.max(40, (Math.min(w,h)/2) - margin);
    ctx.beginPath(); ctx.arc(cx,cy,R,0,Math.PI*2); ctx.strokeStyle='#263864'; ctx.lineWidth=2; ctx.stroke();
    ctx.font='12px system-ui, sans-serif'; ctx.fillStyle='#567'; ctx.textAlign='center'; ctx.textBaseline='middle';
    for (const p of [0,0.25,0.5,0.75,1]){ const a=-Math.PI/2 + Math.PI*2*p; const x1=cx+Math.cos(a)*(R-14), y1=cy+Math.sin(a)*(R-14); const x2=cx+Math.cos(a)*(R+10), y2=cy+Math.sin(a)*(R+10); ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.strokeStyle='#1a284b'; ctx.lineWidth=1; ctx.stroke(); const lx=cx+Math.cos(a)*(R+24), ly=cy+Math.sin(a)*(R+24); ctx.fillText(Math.round(p*100)+'%', lx, ly); }
    const r=7; const grad = ctx.createLinearGradient(0,0,0,h); grad.addColorStop(0,'#7aa2ff'); grad.addColorStop(1,'#7fff9a');
  const prefixes = new Set(coll.tones.map(t=> t.id.split('-')[0]));
  const multiGen = prefixes.size > 1;
  for (const tone of coll.tones){
    const p = tone.posCents / coll.periodCents; const a=-Math.PI/2 + Math.PI*2*p; const x=cx+Math.cos(a)*R; const y=cy+Math.sin(a)*R;
    let genLabel = 'g1'; let stepRaw = tone.index;
    const parts = tone.id.split('-'); if(parts.length===2){ genLabel=parts[0]; const s=parseInt(parts[1],10); if(!isNaN(s)) stepRaw=s; }
    const genNumMatch = genLabel.match(/^g(\d+)$/); const genNum = genNumMatch? parseInt(genNumMatch[1],10):1;
    const isUnison = stepRaw === 0;
    const label = isUnison ? '0' : (multiGen ? `${genNum}-${stepRaw}` : String(stepRaw));
    const isPrimary = isUnison || genNum===1;
    ctx.beginPath(); ctx.arc(x,y,r*2.2,0,Math.PI*2); ctx.fillStyle = isPrimary ? 'rgba(122,162,255,0.08)' : 'rgba(255,170,122,0.08)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);
    if(isPrimary){ ctx.fillStyle=grad; ctx.strokeStyle='#243b7a'; }
    else { const grad2 = ctx.createLinearGradient(0,0,0,h); grad2.addColorStop(0,'#ffb37a'); grad2.addColorStop(1,'#ffde7f'); ctx.fillStyle=grad2; ctx.strokeStyle='#7a4b24'; }
    ctx.fill(); ctx.lineWidth=1.5; ctx.stroke();
    const lx=cx+Math.cos(a)*(R-16), ly=cy+Math.sin(a)*(R-16);
    ctx.fillStyle=isPrimary?'#cfe0ff':'#ffe7cf'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font='12px system-ui, sans-serif';
    ctx.fillText(label, lx, ly);
    dotGeom.push({ x, y, r:r+2, tone });
  }
    if (coll){
      for (const id of active){ const t = coll.tones.find(tt=>tt.id===id); if(!t) continue; const p = t.posCents / coll.periodCents; const a=-Math.PI/2 + Math.PI*2*p; const x=cx+Math.cos(a)*R; const y=cy+Math.sin(a)*R; ctx.beginPath(); ctx.arc(x,y,18,0,Math.PI*2); ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=2; ctx.stroke(); }
    }
  };

  const pick = (clientX:number, clientY:number)=>{ const rect=canvas.getBoundingClientRect(); const dpr=Math.max(1,window.devicePixelRatio||1); const x=(clientX-rect.left)*dpr; const y=(clientY-rect.top)*dpr; let best: Tone|null=null, bestD=Infinity; for (const g of dotGeom){ const dx=x-g.x, dy=y-g.y; const d2=dx*dx+dy*dy; const r2=(g.r*Math.max(1,dpr))**2; if(d2<=r2 && d2<bestD){ best=g.tone; bestD=d2; } } return best; };

  const offScale = on('scale/update', ({ coll: c })=>{ coll=c; active.clear(); resize(); });
  const offSel   = on('tone/select', ({ id })=>{ /* ignore persistent selection */ draw(); });
  const offOn = on('tone/noteOn', ({ id })=>{ active.add(id); draw(); });
  const offOff = on('tone/noteOff', ({ id })=>{ active.delete(id); draw(); });
  let pointerDown=false; let pointerIds = new Set<string>();
  const pedalMouse: Set<string> = (window as any).__pedalMouseIds ?? new Set();
  const noteOnAt = (clientX:number, clientY:number)=>{ const t = pick(clientX, clientY); if(!t||!coll) return false; const id=t.id; const toneIndex=coll.tones.indexOf(t); const sustain = !!(window as any).sustainPedal; if(!sustain){ for (const old of [...pointerIds]){ if(old!==id) releaseId(old); } pointerIds.clear(); }
    const shift = (window as any).periodShift||0; const mult = Math.pow(2, (shift * coll.periodCents)/1200);
  if(!active.has(id)){ active.add(id); emit('tone/select', { id }); emit('tone/noteOn', { id, freqHz: t.freqHz * mult }); if(sustain) pedalMouse.add(id); }
    pointerIds.add(id); draw(); return true; };
  const releaseId = (id:string)=>{ if(active.has(id)){ active.delete(id); emit('tone/noteOff', { id }); pedalMouse.delete(id); pointerIds.delete(id); } };
  canvas.addEventListener('pointerdown', (e)=>{ if(e.button!==0) return; pointerDown=true; pointerIds.clear(); noteOnAt(e.clientX,e.clientY); });
  canvas.addEventListener('pointermove', (e)=>{ if(!pointerDown) return; if(e.buttons===0){ pointerDown=false; return; }
  const before = new Set(pointerIds);
    const hit = noteOnAt(e.clientX,e.clientY);
    const sustain = !!(window as any).sustainPedal;
    if(!sustain){
    if(!hit){ for(const id of [...before]) releaseId(id); }
    else { for(const id of [...before]) if(!pointerIds.has(id)) releaseId(id); }
    }
  });
  canvas.addEventListener('pointerleave', ()=>{ if(!pointerDown) return; const sustain = !!(window as any).sustainPedal; if(!sustain){ for(const id of [...pointerIds]) releaseId(id); pointerIds.clear(); draw(); } });
  window.addEventListener('pointerup', ()=>{ if(!pointerDown) return; pointerDown=false; const sustain = !!(window as any).sustainPedal; if(!sustain){ for(const id of [...pointerIds]) releaseId(id); pointerIds.clear(); draw(); } else { for(const id of pointerIds) pedalMouse.add(id); pointerIds.clear(); } });
  canvas.addEventListener('contextmenu', e=>{ e.preventDefault(); });
  window.addEventListener('resize', resize, { passive:true });
  resize();
  return ()=>{ offScale(); offSel(); offOn(); offOff(); };
}