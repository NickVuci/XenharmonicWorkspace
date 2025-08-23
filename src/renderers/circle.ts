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
  if(!coll) return; dotGeom=[]; const cx=w/2;
  // Geometry layout: add extra top padding so the period point & its glow aren't clipped
  const margin = 30; // horizontal safety margin
  const PERIOD_OFFSET = 18; // radial expansion for period point (hoisted earlier for layout calc)
  const topExtra = 24; // extra pixels above the period point glow
  const R = Math.max(40, (Math.min(w,h)/2) - margin); // keep original circle radius heuristic
  // Center y chosen so that: topExtra + PERIOD_OFFSET + R + periodGlow <= cy and bottom fits in canvas
  let cy = topExtra + PERIOD_OFFSET + R; // shift circle downward without changing its size
  // Spiral experiment: split circle into two curves.
  // Right arc stays on radius R from unison (top) to bottom. Left side becomes a smooth outward spiral
  // transitioning from radius R at bottom to radius R+PERIOD_OFFSET at the unison angle (period point).
  // Previous attempt used angle range [π/2 -> -π/2] which traversed the RIGHT side again (angles decreasing),
  // causing both curves to overlap on the right and the left half to appear missing.
  // Fix: traverse left side using angles [π/2 -> 3π/2] (i.e. unisonAngle+π to unisonAngle+2π) increasing.
  const unisonAngle = -Math.PI/2; // top
  const periodX = cx + Math.cos(unisonAngle) * (R + PERIOD_OFFSET);
  const periodY = cy + Math.sin(unisonAngle) * (R + PERIOD_OFFSET);
    ctx.strokeStyle='#263864'; ctx.lineWidth=2;
    // Right arc (unison -> bottom): standard circle arc
    ctx.beginPath();
    ctx.arc(cx, cy, R, unisonAngle, unisonAngle + Math.PI, false);
    ctx.stroke();
    // Left spiral (bottom -> period point) with smooth radial easing (smoothstep for zero slope at ends)
  const angleStart = unisonAngle + Math.PI;      // bottom (π/2)
  const angleEnd = unisonAngle + Math.PI * 2;    // top again (3π/2) after passing left side
  const SPIRAL_STEPS = 64;
    const smoothstep = (t:number)=> t*t*(3-2*t); // C1 continuous easing
    ctx.beginPath();
    for(let i=0;i<=SPIRAL_STEPS;i++){
      const t = i / SPIRAL_STEPS;
  const ang = angleStart + (angleEnd - angleStart) * t; // interpolate angle along LEFT side
  const rad = R + PERIOD_OFFSET * smoothstep(t);        // ease outward so radius and slope match at both ends
      const x = cx + Math.cos(ang) * rad;
      const y = cy + Math.sin(ang) * rad;
      if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    }
    ctx.stroke();
    const r=7;
    const genColors = [
      { base:'#7aa2ff', stroke:'#243b7a', halo:'rgba(122,162,255,0.12)', label:'#cfe0ff' },
      { base:'#ffb37a', stroke:'#7a4b24', halo:'rgba(255,170,122,0.12)', label:'#ffe7cf' },
      { base:'#b07aff', stroke:'#422b7a', halo:'rgba(176,122,255,0.12)', label:'#e7d4ff' },
      { base:'#54e6c1', stroke:'#2b6b7a', halo:'rgba(84,230,193,0.12)', label:'#d4fff2' },
      { base:'#ff91c6', stroke:'#7a2b5a', halo:'rgba(255,145,198,0.12)', label:'#ffdcee' },
      { base:'#a6ff7a', stroke:'#4a7a2b', halo:'rgba(166,255,122,0.12)', label:'#ecffd9' },
      { base:'#7ad1ff', stroke:'#24527a', halo:'rgba(122,209,255,0.12)', label:'#d6f2ff' },
      { base:'#ffd37a', stroke:'#7a6124', halo:'rgba(255,211,122,0.12)', label:'#fff1d6' }
    ];
  const prefixes = new Set(coll.tones.map(t=> t.id.split('-')[0]));
  const multiGen = prefixes.size > 1;
  // Universal unison tone id '0'
  let unisonTone: Tone | undefined = coll.tones.find(t=> t.id==='0');
  // Generator metadata for signed labeling
  const genMeta: any = (coll as any).__genMeta || { roots:{}, steps:{} };
  const roots: Record<string, number> = genMeta.roots || {};
  let periodDot: { x:number; y:number; r:number; tone: Tone } | null = null;
  // Helper: map normalized p in [0,1) to spiral coordinates (matching drawn curve)
  const spiralCoord = (p:number)=>{
      // segment 1 (right arc): p in [0,0.5]
      if(p <= 0.5){ const t = p / 0.5; const a = unisonAngle + t * Math.PI; const rad = R; return { a, rad, x: cx + Math.cos(a)*rad, y: cy + Math.sin(a)*rad }; }
      // segment 2 (left spiral): p in (0.5,1]
      const t2 = (p - 0.5) / 0.5; const a = angleStart + (angleEnd - angleStart)*t2; const rad = R + PERIOD_OFFSET * smoothstep(t2); return { a, rad, x: cx + Math.cos(a)*rad, y: cy + Math.sin(a)*rad };
  };
  // Build overlap groups (rounded 0.001c) to manage label stacking radial inward.
  const groupMap = new Map<string, Tone[]>();
  const keyFor = (t:Tone)=> (Math.round(t.posCents*1000)).toString();
  for(const t of coll.tones){
    const k=keyFor(t); let arr=groupMap.get(k); if(!arr){ arr=[]; groupMap.set(k,arr);} arr.push(t);
    const mergedIds: string[] | undefined = (t as any).mergedIds;
    if(mergedIds && mergedIds.length){
      for(const mid of mergedIds){ arr.push({ ...t, id: mid } as any); }
    }
  }
  // Prepare lookup for group indices and baseline (tone with step index 0 if present).
  interface GI { idx:number; size:number; base:number }
  const groupIndex = new Map<string, GI>();
  for(const arr of groupMap.values()){
    if(arr.length>1){
      arr.sort((a:Tone,b:Tone)=>{ // sort by generator then step index
        const [ag,as] = a.id.split('-'); const [bg,bs] = b.id.split('-');
        if(ag!==bg) return ag.localeCompare(bg);
        return parseInt(as,10)-parseInt(bs,10);
      });
    }
    let baseIdx = 0;
    for(let i=0;i<arr.length;i++){
      const parts = arr[i].id.split('-'); if(parts.length===2){ const s=parseInt(parts[1],10); if(s===0){ baseIdx=i; break; } }
    }
    arr.forEach((t,i)=> groupIndex.set(t.id,{ idx:i, size:arr.length, base:baseIdx }));
  }
  // Draw non-unison tones first, then unison top-most
  for (const tone of coll.tones){
    if(unisonTone && tone.id===unisonTone.id) continue;
    const p = tone.posCents / coll.periodCents; const { a, rad, x, y } = spiralCoord(p);
    let genLabel = 'g1'; let stepRaw = tone.index;
    const parts = tone.id.split('-'); if(parts.length===2){ genLabel=parts[0]; const s=parseInt(parts[1],10); if(!isNaN(s)) stepRaw=s; }
  const genNumMatch = genLabel.match(/^g(\d+)$/); const genNum = genNumMatch? parseInt(genNumMatch[1],10):1;
  const isUniversal = tone.id === '0';
  const rootIdx = roots[genLabel] ?? 0;
  const signed = stepRaw - rootIdx;
  const label = isUniversal ? '0' : (multiGen ? `${genNum}${signed>0? '+'+signed : String(signed)}` : (signed>0? '+'+signed : String(signed)));
    const palette = genColors[(genNum-1) % genColors.length];
  ctx.beginPath(); ctx.arc(x,y,r*2.2,0,Math.PI*2); ctx.fillStyle=palette.halo; ctx.fill();
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle=palette.base; ctx.strokeStyle=palette.stroke; ctx.fill(); ctx.lineWidth=1.5; ctx.stroke();
    const gi = groupIndex.get(tone.id);
    const labelRadBase = rad - 16; // baseline (0 label) distance inward from dot
    let labelRad = labelRadBase;
    if(gi && gi.size>1){
      const spacing = 12; // radial px per stacked label
      const delta = gi.idx - gi.base; // baseline stays fixed; others go further inward
      labelRad = labelRadBase - delta * spacing;
      if(labelRad < 10) labelRad = 10; // clamp to avoid crossing center
    }
    const lx=cx+Math.cos(a)*labelRad, ly=cy+Math.sin(a)*labelRad;
    ctx.fillStyle=palette.label; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font='12px system-ui, sans-serif';
    ctx.fillText(label, lx, ly);
    // Render labels for any merged (collapsed) tones associated with this tone
    const mergedIds: string[] | undefined = (tone as any).mergedIds;
    if(mergedIds && mergedIds.length){
      for(const mid of mergedIds){
        const gi2 = groupIndex.get(mid);
        if(!gi2) continue;
        const parts2 = mid.split('-'); let step2=0; if(parts2.length===2){ const s=parseInt(parts2[1],10); if(!isNaN(s)) step2=s; }
  const genNumMatch2 = parts2[0].match(/^g(\d+)$/); const genNum2 = genNumMatch2? parseInt(genNumMatch2[1],10):1;
  const isUniversal2 = mid === '0';
  const rootIdx2 = roots[parts2[0]] ?? 0;
  const signed2 = step2 - rootIdx2;
  const label2 = isUniversal2 ? '0' : (multiGen ? `${genNum2}${signed2>0? '+'+signed2 : String(signed2)}` : (signed2>0? '+'+signed2 : String(signed2)));
        let labelRad2 = labelRadBase;
        if(gi2 && gi2.size>1){ const spacing=12; const delta2=gi2.idx - gi2.base; labelRad2 = labelRadBase - delta2*spacing; if(labelRad2<10) labelRad2=10; }
        const lx2=cx+Math.cos(a)*labelRad2, ly2=cy+Math.sin(a)*labelRad2;
  if(isUniversal2) ctx.fillStyle='#ffffff'; else { const palette2 = genColors[(genNum2-1)%genColors.length]; ctx.fillStyle=palette2.label; }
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
    const labelRadBase = rad - 16;
    let labelRad = labelRadBase;
    if(gi && gi.size>1){ const spacing=12; const delta=gi.idx - gi.base; labelRad = labelRadBase - delta*spacing; if(labelRad<10) labelRad=10; }
    const lx = cx + Math.cos(a)*labelRad; const ly = cy + Math.sin(a)*labelRad;
    ctx.fillStyle='#ffffff'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font='12px system-ui, sans-serif'; ctx.fillText('0', lx, ly);
    const mergedIds: string[] | undefined = (tone as any).mergedIds;
    if(mergedIds && mergedIds.length){
      for(const mid of mergedIds){
        const gi2 = groupIndex.get(mid); if(!gi2) continue;
        const parts2 = mid.split('-'); let step2=0; if(parts2.length===2){ const s=parseInt(parts2[1],10); if(!isNaN(s)) step2=s; }
  const genNumMatch2 = parts2[0].match(/^g(\d+)$/); const genNum2 = genNumMatch2? parseInt(genNumMatch2[1],10):1;
  const isUniversal2 = mid === '0';
  const rootIdx2 = roots[parts2[0]] ?? 0;
  const signed2 = step2 - rootIdx2;
  const label2 = isUniversal2 ? '0' : (multiGen ? `${genNum2}${signed2>0? '+'+signed2 : String(signed2)}` : (signed2>0? '+'+signed2 : String(signed2)));
        let labelRad2 = labelRadBase;
        if(gi2 && gi2.size>1){ const spacing=12; const delta2=gi2.idx - gi2.base; labelRad2 = labelRadBase - delta2*spacing; if(labelRad2<10) labelRad2=10; }
        const lx2 = cx + Math.cos(a)*labelRad2; const ly2 = cy + Math.sin(a)*labelRad2;
  if(isUniversal2) ctx.fillStyle='#ffffff'; else { const palette2 = genColors[(genNum2-1)%genColors.length]; ctx.fillStyle=palette2.label; }
        ctx.fillText(label2, lx2, ly2);
      }
    }
    dotGeom.push({ x, y, r:r+2, tone });
  }
    // Add a playable period point directly above unison (spiral experiment)
  if (unisonTone){
      const aTop = -Math.PI/2; // angle for unison/period axis
      const px = periodX;
      const py = periodY;
      // Derive period frequency from unison (assumes unison present and its freqHz is reference)
      const periodFreq = unisonTone.freqHz * Math.pow(2, coll.periodCents/1200);
      const periodTone: Tone = { id: 'period', index: unisonTone.index + 1, posCents: coll.periodCents, cents: coll.periodCents, freqHz: periodFreq, label: 'P' };
      // Visual styling: slightly larger with distinct hue
  ctx.beginPath(); ctx.arc(px, py, r*2.4, 0, Math.PI*2); ctx.fillStyle='rgba(255,255,255,0.15)'; ctx.fill();
  ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI*2); ctx.fillStyle='#ffffff'; ctx.strokeStyle='#ffffff'; ctx.lineWidth=1.6; ctx.fill(); ctx.stroke();
  ctx.fillStyle='#ffffff'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font='12px system-ui, sans-serif'; ctx.fillText('P', px, py);
      periodDot = { x: px, y: py, r: r+3, tone: periodTone };
      dotGeom.push(periodDot);
    }
    if (coll){
  for (const id of active){ const t = coll.tones.find(tt=>tt.id===id); if(!t) continue; const p = t.posCents / coll.periodCents; const { x, y } = spiralCoord(p); ctx.beginPath(); ctx.arc(x,y,18,0,Math.PI*2); ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=2; ctx.stroke(); }
      // Highlight period point if active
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