import type { ToneCollection, Tone } from '../core/tuning';
import { on, emit } from '../bus';
import { GEN_COLORS, isMultiGen, getRootsMeta, buildGroups, computeLabel } from './shared';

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
    if(!coll) return; dotGeom=[]; const cx=w/2;
    // Geometry layout: add extra top padding so the period point & its glow aren't clipped
    const margin = 30; // horizontal safety margin
    const PERIOD_OFFSET = 18; // radial expansion for period point (hoisted earlier for layout calc)
    const topExtra = 24; // extra pixels above the period point glow
    const R = Math.max(40, (Math.min(w,h)/2) - margin); // keep original circle radius heuristic
    // Center y chosen so that: topExtra + PERIOD_OFFSET + R + periodGlow <= cy and bottom fits in canvas
    let cy = topExtra + PERIOD_OFFSET + R; // shift circle downward without changing its size
    // Spiral layout
    const unisonAngle = -Math.PI/2; // top
    const periodX = cx + Math.cos(unisonAngle) * (R + PERIOD_OFFSET);
    const periodY = cy + Math.sin(unisonAngle) * (R + PERIOD_OFFSET);
    ctx.strokeStyle='#263864'; ctx.lineWidth=2;
    // Right arc
    ctx.beginPath(); ctx.arc(cx, cy, R, unisonAngle, unisonAngle + Math.PI, false); ctx.stroke();
    // Left spiral
    const angleStart = unisonAngle + Math.PI;
    const angleEnd = unisonAngle + Math.PI * 2;
    const SPIRAL_STEPS = 64;
    const smoothstep = (t:number)=> t*t*(3-2*t);
    ctx.beginPath();
    for(let i=0;i<=SPIRAL_STEPS;i++){
      const t = i / SPIRAL_STEPS;
      const ang = angleStart + (angleEnd - angleStart) * t;
      const rad = R + PERIOD_OFFSET * smoothstep(t);
      const x = cx + Math.cos(ang) * rad;
      const y = cy + Math.sin(ang) * rad;
      if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    }
    ctx.stroke();
    const r=7;

    const multiGen = isMultiGen(coll);
    const unisonTone: Tone | undefined = coll.tones.find(t=> t.id==='0');
    const roots = getRootsMeta(coll);
    const { groupIndex } = buildGroups(coll);

    const spiralCoord = (p:number)=>{
      if(p <= 0.5){ const t = p / 0.5; const a = unisonAngle + t * Math.PI; const rad = R; return { a, rad, x: cx + Math.cos(a)*rad, y: cy + Math.sin(a)*rad }; }
      const t2 = (p - 0.5) / 0.5; const a = angleStart + (angleEnd - angleStart)*t2; const rad = R + PERIOD_OFFSET * smoothstep(t2); return { a, rad, x: cx + Math.cos(a)*rad, y: cy + Math.sin(a)*rad };
    };

    // Draw non-unison tones
    for (const tone of coll.tones){
      if(unisonTone && tone.id===unisonTone.id) continue;
      const p = tone.posCents / coll.periodCents; const { a, rad, x, y } = spiralCoord(p);
      const label = computeLabel(tone, roots, multiGen);
      const genNumMatch = tone.id.split('-')[0].match(/^g(\d+)$/); const genNum = genNumMatch? parseInt(genNumMatch[1],10):1;
      const palette = GEN_COLORS[(genNum-1)%GEN_COLORS.length];
      ctx.beginPath(); ctx.arc(x,y,r*2.2,0,Math.PI*2); ctx.fillStyle=palette.halo; ctx.fill();
      ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle=palette.base; ctx.strokeStyle=palette.stroke; ctx.fill(); ctx.lineWidth=1.5; ctx.stroke();
      const gi = groupIndex.get(tone.id);
      const labelRadBase = rad - 16;
      let labelRad = labelRadBase;
      if(gi && gi.size>1){ const spacing = 12; const delta = gi.idx - gi.base; labelRad = labelRadBase - delta * spacing; if(labelRad < 10) labelRad = 10; }
      const lx=cx+Math.cos(a)*labelRad, ly=cy+Math.sin(a)*labelRad;
      ctx.fillStyle=palette.label; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font='12px system-ui, sans-serif';
      ctx.fillText(label, lx, ly);
      const mergedIds: string[] | undefined = (tone as any).mergedIds;
      if(mergedIds && mergedIds.length){
        for(const mid of mergedIds){
          const gi2 = groupIndex.get(mid); if(!gi2) continue;
          const label2 = computeLabel({ id: mid, index:0, posCents: tone.posCents, cents: tone.cents, freqHz: tone.freqHz } as Tone, roots, multiGen);
          const genNumMatch2 = mid.split('-')[0].match(/^g(\d+)$/); const genNum2 = genNumMatch2? parseInt(genNumMatch2[1],10):1;
          let labelRad2 = labelRadBase; if(gi2 && gi2.size>1){ const spacing=12; const delta2=gi2.idx - gi2.base; labelRad2 = labelRadBase - delta2*spacing; if(labelRad2<10) labelRad2=10; }
          const lx2=cx+Math.cos(a)*labelRad2, ly2=cy+Math.sin(a)*labelRad2;
          if(mid==='0') ctx.fillStyle='#ffffff'; else { const palette2 = GEN_COLORS[(genNum2-1)%GEN_COLORS.length]; ctx.fillStyle=palette2.label; }
          ctx.fillText(label2, lx2, ly2);
        }
      }
      dotGeom.push({ x, y, r:r+2, tone });
    }
    // Unison last
    if(unisonTone){
      const tone = unisonTone;
      const p = tone.posCents / coll.periodCents; const { a, rad, x, y } = spiralCoord(p);
      ctx.beginPath(); ctx.arc(x,y,r*2.4,0,Math.PI*2); ctx.fillStyle='rgba(255,255,255,0.15)'; ctx.fill();
      ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle='#ffffff'; ctx.strokeStyle='#ffffff'; ctx.lineWidth=1.5; ctx.fill(); ctx.stroke();
      const gi = groupIndex.get(tone.id);
      const labelRadBase = rad - 16; let labelRad = labelRadBase; if(gi && gi.size>1){ const spacing=12; const delta=gi.idx - gi.base; labelRad = labelRadBase - delta*spacing; if(labelRad<10) labelRad=10; }
      const lx = cx + Math.cos(a)*labelRad; const ly = cy + Math.sin(a)*labelRad;
      ctx.fillStyle='#ffffff'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font='12px system-ui, sans-serif'; ctx.fillText('0', lx, ly);
      const mergedIds: string[] | undefined = (tone as any).mergedIds;
      if(mergedIds && mergedIds.length){
        for(const mid of mergedIds){
          const gi2 = groupIndex.get(mid); if(!gi2) continue;
          const label2 = computeLabel({ id: mid, index:0, posCents: tone.posCents, cents: tone.cents, freqHz: tone.freqHz } as Tone, roots, multiGen);
          const genNumMatch2 = mid.split('-')[0].match(/^g(\d+)$/); const genNum2 = genNumMatch2? parseInt(genNumMatch2[1],10):1;
          let labelRad2 = labelRadBase; if(gi2 && gi2.size>1){ const spacing=12; const delta2=gi2.idx - gi2.base; labelRad2 = labelRadBase - delta2*spacing; if(labelRad2<10) labelRad2=10; }
          const lx2 = cx + Math.cos(a)*labelRad2; const ly2 = cy + Math.sin(a)*labelRad2;
          if(mid==='0') ctx.fillStyle='#ffffff'; else { const palette2 = GEN_COLORS[(genNum2-1)%GEN_COLORS.length]; ctx.fillStyle=palette2.label; }
          ctx.fillText(label2, lx2, ly2);
        }
      }
      dotGeom.push({ x, y, r:r+2, tone });
    }
    // Period point
    let periodDot: { x:number; y:number; r:number; tone: Tone } | null = null;
    if (unisonTone){
      const periodFreq = unisonTone.freqHz * Math.pow(2, coll.periodCents/1200);
      const periodTone: Tone = { id: 'period', index: unisonTone.index + 1, posCents: coll.periodCents, cents: coll.periodCents, freqHz: periodFreq, label: 'P' };
      ctx.beginPath(); ctx.arc(periodX, periodY, r*2.4, 0, Math.PI*2); ctx.fillStyle='rgba(255,255,255,0.15)'; ctx.fill();
      ctx.beginPath(); ctx.arc(periodX, periodY, r, 0, Math.PI*2); ctx.fillStyle='#ffffff'; ctx.strokeStyle='#ffffff'; ctx.lineWidth=1.6; ctx.fill(); ctx.stroke();
      ctx.fillStyle='#ffffff'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font='12px system-ui, sans-serif'; ctx.fillText('P', periodX, periodY);
      periodDot = { x: periodX, y: periodY, r: r+3, tone: periodTone };
      dotGeom.push(periodDot);
    }
    // Active highlights
    if (coll){
      for (const id of active){ const t = coll.tones.find(tt=>tt.id===id); if(!t) continue; const p = t.posCents / coll.periodCents; const { x, y } = spiralCoord(p); ctx.beginPath(); ctx.arc(x,y,18,0,Math.PI*2); ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=2; ctx.stroke(); }
      if(active.has('period') && periodDot){ ctx.beginPath(); ctx.arc(periodDot.x, periodDot.y, 20, 0, Math.PI*2); ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=2; ctx.stroke(); }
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