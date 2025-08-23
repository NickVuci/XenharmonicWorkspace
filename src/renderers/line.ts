import type { ToneCollection, Tone } from '../core/tuning';
import { on, emit } from '../bus';

export function mountLine(canvas: HTMLCanvasElement){
  let coll: ToneCollection | null = null;
  // Track active (sounding) tone ids for highlight
  let active: Set<string> = new Set();
  // No persistent selection when silent
  let dotGeom: Array<{ x:number; y:number; r:number; tone: Tone }>=[];
  let periodDot: { x:number; y:number; r:number; tone: Tone } | null = null; // synthetic period point
  const paddingX = 24;

  // Fixed drawing / layout height so height stays constant regardless of how many views are visible.
  const FIXED_HEIGHT_PX = 500; // display pixels; adjust if desired
  const resize = ()=>{
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    // Force consistent layout height (CSS pixel height) independent of parent layout changes
    canvas.style.height = FIXED_HEIGHT_PX + 'px';
    const rect = canvas.getBoundingClientRect(); // width after any layout changes
    canvas.width = Math.floor(rect.width * dpr);   // fluid width backing store
    canvas.height = Math.floor(FIXED_HEIGHT_PX * dpr); // fixed height backing store
    draw();
  };
  const draw = ()=>{
    const ctx = canvas.getContext('2d')!; const w=canvas.width, h=canvas.height; ctx.clearRect(0,0,w,h); ctx.fillStyle='#0d1428'; ctx.fillRect(0,0,w,h);
  if(!coll) return; dotGeom=[]; periodDot=null; const mid=Math.round(h*0.5); const innerW = w - paddingX*2; const y=mid;
    ctx.strokeStyle='#263864'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(8, mid); ctx.lineTo(w-8, mid); ctx.stroke();
    const r=7;
    // Predefined distinct color palette per generator (expandable)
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
  // Determine if multi-generator (more than one unique prefix)
  const prefixes = new Set(coll.tones.map(t=> t.id.split('-')[0]));
  const multiGen = prefixes.size > 1;
  // Universal unison tone id '0'
  let unisonTone: Tone | undefined = coll.tones.find(t=> t.id==='0');
  // Generator metadata for signed labeling (attached by builders)
  const genMeta: any = (coll as any).__genMeta || { roots:{}, steps:{} };
  const roots: Record<string, number> = genMeta.roots || {};
  // Group tones by (rounded) position to detect overlaps (e.g., multiple rotated roots at 0c)
  const groupMap = new Map<string, Tone[]>();
  const toneKey = (t:Tone)=> (Math.round(t.posCents*1000)).toString(); // 0.001 cent resolution
  for(const t of coll.tones){
    const k = toneKey(t);
    let arr = groupMap.get(k); if(!arr){ arr=[]; groupMap.set(k,arr); }
    arr.push(t);
    // If this tone has mergedIds (collapsed duplicates), create synthetic placeholder entries for stacking only.
    const mergedIds: string[] | undefined = (t as any).mergedIds;
    if(mergedIds && mergedIds.length){
      for(const mid of mergedIds){
        // Create a lightweight pseudo-tone object for label stacking; shares position/freq.
        arr.push({ ...t, id: mid } as any);
      }
    }
  }
  // Build quick index lookup for group position
  const groupIndex = new Map<string, { idx:number; size:number }>();
  for(const arr of groupMap.values()){
    if(arr.length>1){
      arr.sort((a,b)=>{
        const [ag,as] = a.id.split('-'); const [bg,bs] = b.id.split('-');
        if(ag!==bg) return ag.localeCompare(bg);
        return parseInt(as,10)-parseInt(bs,10);
      });
    }
    // Determine baseline index: tone with step index 0 if present, else first
    let baselineIdx = 0;
    for(let i=0;i<arr.length;i++){
      const parts = arr[i].id.split('-');
      if(parts.length===2){ const s=parseInt(parts[1],10); if(s===0){ baselineIdx = i; break; } }
    }
  arr.forEach((t,i)=> groupIndex.set(t.id, { idx:i, size: arr.length, base: baselineIdx } as any));
  }
  // Draw non-unison tones first, then unison on top
  for (const tone of coll.tones){
    if(unisonTone && tone.id===unisonTone.id) continue;
    const x = paddingX + (tone.posCents / coll.periodCents) * innerW;
    // Parse id pattern gN-stepIndex
    let genLabel = 'g1'; let stepRaw = tone.index; // fallback
    const parts = tone.id.split('-');
    if(parts.length===2){ genLabel = parts[0]; const s = parseInt(parts[1],10); if(!isNaN(s)) stepRaw = s; }
  const genNumMatch = genLabel.match(/^g(\d+)$/); const genNum = genNumMatch? parseInt(genNumMatch[1],10):1;
  const isUniversal = tone.id === '0';
  const rootIdx = roots[genLabel] ?? 0;
  const signed = stepRaw - rootIdx;
  const label = isUniversal ? '0' : (multiGen ? `${genNum}${signed>0? '+'+signed : String(signed)}` : (signed>0? '+'+signed : String(signed)));
  const isPrimary = isUniversal || genNum === 1; // universal or primary styling
    ctx.beginPath(); ctx.arc(x, y, r*2.2, 0, Math.PI*2);
    ctx.fillStyle = isPrimary ? 'rgba(122,162,255,0.08)' : 'rgba(255,170,122,0.08)';
    ctx.fill();
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);
  const palette = genColors[(genNum-1) % genColors.length];
  // Halo (consistent color, no vertical gradient influence)
  ctx.beginPath(); ctx.arc(x,y,r*2.2,0,Math.PI*2); ctx.fillStyle=palette.halo; ctx.fill();
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle=palette.base; ctx.strokeStyle=palette.stroke; ctx.fill(); ctx.lineWidth=1.5; ctx.stroke();
  ctx.fillStyle = palette.label;
  ctx.textAlign='center'; ctx.textBaseline='bottom'; ctx.font='12px system-ui, sans-serif';
    let labelY = y - 10; // baseline for unison or first
    const gi: any = groupIndex.get(tone.id);
    if(gi && gi.size>1){
      const spacing = 12;
      const delta = gi.idx - gi.base; // baseline tone stays at y-10, others move downward
      labelY = (y - 10) + delta * spacing;
    }
    ctx.fillText(label, x, labelY);
    // Draw labels for any collapsed (merged) tones stacked at same position
    const mergedIds: string[] | undefined = (tone as any).mergedIds;
    if(mergedIds && mergedIds.length){
      for(const mid of mergedIds){
        const gi2: any = groupIndex.get(mid);
        if(!gi2) continue;
        const parts2 = mid.split('-');
        let step2 = 0; if(parts2.length===2){ const s=parseInt(parts2[1],10); if(!isNaN(s)) step2=s; }
  const genNumMatch2 = parts2[0].match(/^g(\d+)$/); const genNum2 = genNumMatch2? parseInt(genNumMatch2[1],10):1;
  const isUniversal2 = mid === '0';
  const rootIdx2 = roots[parts2[0]] ?? 0;
  const signed2 = step2 - rootIdx2;
  const label2 = isUniversal2 ? '0' : (multiGen ? `${genNum2}${signed2>0? '+'+signed2 : String(signed2)}` : (signed2>0? '+'+signed2 : String(signed2)));
        let labelY2 = y - 10; if(gi2 && gi2.size>1){ const spacing=12; const delta2 = gi2.idx - gi2.base; labelY2 = (y - 10) + delta2 * spacing; }
  const palette2 = genColors[(genNum2-1) % genColors.length];
  ctx.fillStyle = palette2.label;
        ctx.fillText(label2, x, labelY2);
      }
    }
    dotGeom.push({ x, y, r:r+2, tone });
  }
  // Draw unison last (on top)
  if(unisonTone){
    const tone = unisonTone;
    const x = paddingX + (tone.posCents / coll.periodCents) * innerW;
    ctx.beginPath(); ctx.arc(x,y,r*2.4,0,Math.PI*2); ctx.fillStyle='rgba(255,255,255,0.15)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle='#ffffff'; ctx.strokeStyle='#ffffff'; ctx.lineWidth=1.5; ctx.fill(); ctx.stroke();
    // Label positioning with stacking adjustment
    let labelY = y - 10;
    const gi: any = groupIndex.get(tone.id);
    if(gi && gi.size>1){
      const spacing = 12; const delta = gi.idx - gi.base; labelY = (y - 10) + delta * spacing;
    }
    ctx.fillStyle='#ffffff'; ctx.textAlign='center'; ctx.textBaseline='bottom'; ctx.font='12px system-ui, sans-serif';
    ctx.fillText('0', x, labelY);
    const mergedIds: string[] | undefined = (tone as any).mergedIds;
    if(mergedIds && mergedIds.length){
      for(const mid of mergedIds){
        const gi2: any = groupIndex.get(mid); if(!gi2) continue;
        const parts2 = mid.split('-'); let step2=0; if(parts2.length===2){ const s=parseInt(parts2[1],10); if(!isNaN(s)) step2=s; }
  const genNumMatch2 = parts2[0].match(/^g(\d+)$/); const genNum2 = genNumMatch2? parseInt(genNumMatch2[1],10):1;
  const isUniversal2 = mid === '0';
  const rootIdx2 = roots[parts2[0]] ?? 0;
  const signed2 = step2 - rootIdx2;
  const label2 = isUniversal2 ? '0' : (multiGen ? `${genNum2}${signed2>0? '+'+signed2 : String(signed2)}` : (signed2>0? '+'+signed2 : String(signed2)));
        let labelY2 = y - 10; if(gi2 && gi2.size>1){ const spacing=12; const delta2 = gi2.idx - gi2.base; labelY2 = (y - 10) + delta2 * spacing; }
  // Use generator palette color for merged duplicates (not white) unless universal
  if(!isUniversal2){ const palette2b = genColors[(genNum2-1) % genColors.length]; ctx.fillStyle = palette2b.label; } else { ctx.fillStyle='#ffffff'; }
        ctx.fillText(label2, x, labelY2);
      }
    }
    dotGeom.push({ x, y, r:r+2, tone });
  }
    // Synthetic period point aligned with right side (mirrors unison placement on left)
  if(unisonTone){
      const periodX = paddingX + innerW; // = w - paddingX
      const periodFreq = unisonTone.freqHz * Math.pow(2, coll.periodCents/1200);
      const periodTone: Tone = { id: 'period', index: unisonTone.index + 1, posCents: coll.periodCents, cents: coll.periodCents, freqHz: periodFreq, label: 'P' };
  // White period styling (match unison size)
  ctx.beginPath(); ctx.arc(periodX, y, r*2.4, 0, Math.PI*2); ctx.fillStyle='rgba(255,255,255,0.15)'; ctx.fill();
  ctx.beginPath(); ctx.arc(periodX, y, r, 0, Math.PI*2); ctx.fillStyle='#ffffff'; ctx.strokeStyle='#ffffff'; ctx.lineWidth=1.5; ctx.fill(); ctx.stroke();
      ctx.fillStyle='#ffffff'; ctx.textAlign='center'; ctx.textBaseline='bottom'; ctx.font='12px system-ui, sans-serif'; ctx.fillText('P', periodX, y-10);
      periodDot = { x: periodX, y, r: r+3, tone: periodTone };
      dotGeom.push(periodDot);
    }
    // Draw active highlights
    if (coll){
  for (const id of active){ const t = id==='period' && periodDot? periodDot.tone : coll.tones.find(tt=>tt.id===id); if(!t) continue; let x: number; if(id==='period' && periodDot) x = periodDot.x; else x = paddingX + (t.posCents / coll.periodCents) * innerW; ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI*2); ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=2; ctx.stroke(); }
    }
  };

  const pick = (clientX:number, clientY:number)=>{ const rect=canvas.getBoundingClientRect(); const dpr=Math.max(1,window.devicePixelRatio||1); const x=(clientX-rect.left)*dpr; const y=(clientY-rect.top)*dpr; let best: Tone|null=null, bestD=Infinity; for (const g of dotGeom){ const dx=x-g.x, dy=y-g.y; const d2=dx*dx+dy*dy; const r2=(g.r*Math.max(1,dpr))**2; if(d2<=r2 && d2<bestD){ best=g.tone; bestD=d2; } } return best; };

  const offScale = on('scale/update', ({ coll: c })=>{ coll=c; active.clear(); resize(); });
  const offSel   = on('tone/select', ({ id })=>{ /* ignore persistent selection */ draw(); });
  const offOn = on('tone/noteOn', ({ id })=>{ active.add(id); draw(); });
  const offOff = on('tone/noteOff', ({ id })=>{ active.delete(id); draw(); });
  // Mouse interaction: play only while button held unless sustain pedal active
  let pointerDown = false;
  let pointerIds = new Set<string>();
  const pedalMouse: Set<string> = (window as any).__pedalMouseIds ?? new Set();
  const noteOnAt = (clientX:number, clientY:number)=>{ const t = pick(clientX, clientY); if(!t||!coll) return false; const id = t.id; const toneIndex = coll.tones.indexOf(t); const sustain = !!(window as any).sustainPedal; if(!sustain){
      for (const old of [...pointerIds]){ if(old!==id) releaseId(old); }
      pointerIds.clear();
    }
    const shift = (window as any).periodShift||0; const mult = Math.pow(2, (shift * coll.periodCents)/1200);
  if(!active.has(id)){ active.add(id); emit('tone/select', { id }); emit('tone/noteOn', { id, freqHz: t.freqHz * mult }); if(sustain) pedalMouse.add(id); }
    pointerIds.add(id); draw(); return true; };
  const releaseId = (id:string)=>{ if(active.has(id)){ active.delete(id); emit('tone/noteOff', { id }); pedalMouse.delete(id); pointerIds.delete(id); } };
  const noteOffAt = (clientX:number, clientY:number)=>{ const t = pick(clientX, clientY); if(!t||!coll) return; releaseId(t.id); draw(); };
  canvas.addEventListener('pointerdown', (e)=>{ if(e.button!==0) return; pointerDown=true; pointerIds.clear(); noteOnAt(e.clientX,e.clientY); });
  canvas.addEventListener('pointermove', (e)=>{ if(!pointerDown) return; if(e.buttons===0){ pointerDown=false; return; }
  const before = new Set(pointerIds);
    const hit = noteOnAt(e.clientX,e.clientY);
    const sustain = !!(window as any).sustainPedal;
    if(!sustain){
      // If not over any note now, release all previous; else release those not the current one
    if(!hit){ for(const id of [...before]) releaseId(id); }
    else { for (const id of [...before]) if(!pointerIds.has(id)) releaseId(id); }
    }
  });
  canvas.addEventListener('pointerleave', ()=>{ if(!pointerDown) return; const sustain = !!(window as any).sustainPedal; if(!sustain){ for(const id of [...pointerIds]) releaseId(id); pointerIds.clear(); draw(); } });
  window.addEventListener('pointerup', ()=>{ if(!pointerDown) return; pointerDown=false; const sustain = !!(window as any).sustainPedal; if(!sustain){ for (const id of [...pointerIds]) releaseId(id); pointerIds.clear(); draw(); } else { // add any remaining to pedal set for later release
    for (const id of pointerIds) pedalMouse.add(id);
    pointerIds.clear();
    } });
  canvas.addEventListener('contextmenu', e=>{ e.preventDefault(); });
  window.addEventListener('resize', resize, { passive:true });
  resize();
  return ()=>{ offScale(); offSel(); offOn(); offOff(); };
}