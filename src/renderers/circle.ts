import type { ToneCollection, Tone } from '../core/tuning';
import { on, emit } from '../bus';
import { GEN_COLORS, isMultiGen, getRootsMeta, buildGroups, computeLabel } from './shared';
import { attachPointerController } from './interact';
import { DOT_BASE_R, drawToneDot, drawUnisonDot, drawPeriodDot, drawHighlight, drawLabel, LABEL_STACK_SPACING } from './drawUtil';

export function mountCircle(canvas: HTMLCanvasElement){
  let coll: ToneCollection | null = null;
  let active: Set<string> = new Set();
  let dotGeom: Array<{ x:number; y:number; r:number; tone: Tone }>=[];
  let periodDot: { x:number; y:number; r:number; tone: Tone } | null = null;

  const FIXED_HEIGHT_PX = 500;
  const resize = ()=>{ const dpr = Math.max(1, window.devicePixelRatio || 1); canvas.style.height = FIXED_HEIGHT_PX + 'px'; const rect = canvas.getBoundingClientRect(); canvas.width = Math.floor(rect.width * dpr); canvas.height = Math.floor(FIXED_HEIGHT_PX * dpr); draw(); };

  const draw = ()=>{ const ctx = canvas.getContext('2d')!; const w=canvas.width, h=canvas.height; ctx.clearRect(0,0,w,h); ctx.fillStyle='#0d1428'; ctx.fillRect(0,0,w,h); if(!coll) return; dotGeom=[]; periodDot=null; const cx=w/2; const margin = 30; const PERIOD_OFFSET = 18; const topExtra = 24; const R = Math.max(40, (Math.min(w,h)/2) - margin); let cy = topExtra + PERIOD_OFFSET + R; const unisonAngle = -Math.PI/2; const periodX = cx + Math.cos(unisonAngle) * (R + PERIOD_OFFSET); const periodY = cy + Math.sin(unisonAngle) * (R + PERIOD_OFFSET); ctx.strokeStyle='#263864'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(cx, cy, R, unisonAngle, unisonAngle + Math.PI, false); ctx.stroke(); const angleStart = unisonAngle + Math.PI; const angleEnd = unisonAngle + Math.PI * 2; const SPIRAL_STEPS = 64; const smoothstep = (t:number)=> t*t*(3-2*t); ctx.beginPath(); for(let i=0;i<=SPIRAL_STEPS;i++){ const t = i / SPIRAL_STEPS; const ang = angleStart + (angleEnd - angleStart) * t; const rad = R + PERIOD_OFFSET * smoothstep(t); const x = cx + Math.cos(ang) * rad; const y = cy + Math.sin(ang) * rad; if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y); } ctx.stroke(); const r=DOT_BASE_R; const multiGen = isMultiGen(coll); const unisonTone = coll.tones.find(t=> t.id==='0'); const roots = getRootsMeta(coll); const { groupIndex } = buildGroups(coll); const spiralCoord = (p:number)=>{ if(p <= 0.5){ const t = p / 0.5; const a = unisonAngle + t * Math.PI; const rad = R; return { a, rad, x: cx + Math.cos(a)*rad, y: cy + Math.sin(a)*rad }; } const t2 = (p - 0.5) / 0.5; const a = angleStart + (angleEnd - angleStart)*t2; const rad = R + PERIOD_OFFSET * smoothstep(t2); return { a, rad, x: cx + Math.cos(a)*rad, y: cy + Math.sin(a)*rad }; };

    type LabelEntry = { x:number; y:number; text:string; color:string };
    const labels: LabelEntry[] = [];
    interface DotEntry { tone: Tone; x:number; y:number; a:number; rad:number; paletteIdx:number; }
    const dots: DotEntry[] = [];

    for(const tone of coll.tones){
      if(unisonTone && tone.id===unisonTone.id) continue;
      const p = tone.posCents / coll.periodCents; const { a, rad, x, y } = spiralCoord(p);
      const genNumMatch = tone.id.split('-')[0].match(/^g(\d+)$/); const genNum = genNumMatch? parseInt(genNumMatch[1],10):1; const paletteIdx = (genNum-1)%GEN_COLORS.length;
      dots.push({ tone, x, y, a, rad, paletteIdx });
      const label = computeLabel(tone, roots, multiGen);
      const gi = groupIndex.get(tone.id);
      const isED = tone.id.startsWith('ed-');
      const OUT_OFFSET = 16; // outward label offset for ED tones
      const labelRadBase = isED ? (rad + OUT_OFFSET) : (rad - 16);
      let labelRad = labelRadBase;
      if(gi && gi.size>1){
        const delta = gi.idx - gi.base;
        // stack inward for non-ED, outward still for ED
        labelRad = isED ? (labelRadBase + delta * LABEL_STACK_SPACING) : (labelRadBase - delta * LABEL_STACK_SPACING);
        if(labelRad < 10) labelRad = 10;
      }
      const lx=cx+Math.cos(a)*labelRad, ly=cy+Math.sin(a)*labelRad;
      labels.push({ x: lx, y: ly, text: label, color: GEN_COLORS[paletteIdx].label });
      const mergedIds: string[] | undefined = (tone as any).mergedIds;
      if(mergedIds && mergedIds.length){
        for(const mid of mergedIds){
          const gi2 = groupIndex.get(mid); if(!gi2) continue;
            const label2 = computeLabel({ id: mid, index:0, posCents: tone.posCents, cents: tone.cents, freqHz: tone.freqHz } as Tone, roots, multiGen);
            const genNumMatch2 = mid.split('-')[0].match(/^g(\d+)$/); const genNum2 = genNumMatch2? parseInt(genNumMatch2[1],10):1;
            const paletteIdx2 = (genNum2-1)%GEN_COLORS.length;
            let labelRad2 = labelRadBase;
            if(gi2 && gi2.size>1){ const delta2=gi2.idx - gi2.base; labelRad2 = isED ? (labelRadBase + delta2*LABEL_STACK_SPACING) : (labelRadBase - delta2*LABEL_STACK_SPACING); if(labelRad2<10) labelRad2=10; }
            const lx2=cx+Math.cos(a)*labelRad2, ly2=cy+Math.sin(a)*labelRad2;
            const isUniversal2 = mid==='0';
            labels.push({ x: lx2, y: ly2, text: label2, color: isUniversal2? '#ffffff' : GEN_COLORS[paletteIdx2].label });
        }
      }
    }

    let unisonData: { x:number; y:number; a:number; rad:number } | null = null;
    if(unisonTone){
      const p = unisonTone.posCents / coll.periodCents; const { a, rad, x, y } = spiralCoord(p); unisonData = { x,y,a,rad };
      const gi = groupIndex.get(unisonTone.id); const labelRadBase = rad - 16; let labelRad = labelRadBase; if(gi && gi.size>1){ const delta=gi.idx - gi.base; labelRad = labelRadBase - delta*LABEL_STACK_SPACING; if(labelRad<10) labelRad=10; }
      const lx = cx + Math.cos(a)*labelRad; const ly = cy + Math.sin(a)*labelRad; labels.push({ x: lx, y: ly, text: '0', color: '#ffffff' });
      const mergedIds: string[] | undefined = (unisonTone as any).mergedIds; if(mergedIds && mergedIds.length){ for(const mid of mergedIds){ const gi2 = groupIndex.get(mid); if(!gi2) continue; const label2 = computeLabel({ id: mid, index:0, posCents: unisonTone.posCents, cents: unisonTone.cents, freqHz: unisonTone.freqHz } as Tone, roots, multiGen); const genNumMatch2 = mid.split('-')[0].match(/^g(\d+)$/); const genNum2 = genNumMatch2? parseInt(genNumMatch2[1],10):1; const paletteIdx2 = (genNum2-1)%GEN_COLORS.length; let labelRad2 = labelRadBase; if(gi2 && gi2.size>1){ const delta2=gi2.idx - gi2.base; labelRad2 = labelRadBase - delta2*LABEL_STACK_SPACING; if(labelRad2<10) labelRad2=10; } const lx2 = cx + Math.cos(a)*labelRad2; const ly2 = cy + Math.sin(a)*labelRad2; const isUniversal2 = mid==='0'; labels.push({ x: lx2, y: ly2, text: label2, color: isUniversal2? '#ffffff' : GEN_COLORS[paletteIdx2].label }); } }
    }

    if(unisonTone){
      const periodFreq = unisonTone.freqHz * Math.pow(2, coll.periodCents/1200);
      const periodTone: Tone = { id: 'period', index: unisonTone.index + 1, posCents: coll.periodCents, cents: coll.periodCents, freqHz: periodFreq, label: 'P' };
      periodDot = { x: periodX, y: periodY, r: r+3, tone: periodTone };
      // Place label slightly above the period dot
      const LABEL_OFFSET = (r+3) + 6; // dot radius plus padding
      labels.push({ x: periodX, y: periodY - LABEL_OFFSET, text: 'P', color: '#ffffff' });
    }

    // Optional equal-division radial lines (non-interactive)
    const wantEDLines = (window as any).__edLines;
  if(wantEDLines){
      // If points overlay active we have ed-* tones; else synth positions from config
      let edTones = coll.tones.filter(t=> t.id.startsWith('ed-'));
      if(edTones.length === 0){
        const cfg = (coll as any).__edConfig; if(cfg){
          const N = Math.max(1, cfg.divisions|0); const kind = cfg.kind; const periodCents = coll.periodCents; const refHz = cfg.refHz || 1; const periodFreq = refHz * Math.pow(2, periodCents/1200);
          edTones = [] as any;
          const cfgPeriodRatio = (coll as any).__edConfig?.periodRatio;
          let pStr: string;
          if(cfgPeriodRatio){ pStr = (cfgPeriodRatio.d===1n) ? `${cfgPeriodRatio.n}` : `${cfgPeriodRatio.n}/${cfgPeriodRatio.d}`; }
          else { const pStrRaw = Math.round(periodCents*10)/10; pStr = Math.abs(pStrRaw - Math.round(pStrRaw))<1e-6? `${Math.round(pStrRaw)}c` : `${pStrRaw}c`; }
          const pushTone = (k:number, pc:number)=>{ const freq = refHz * Math.pow(2, pc/1200); const code = kind==='log'?'ed':(kind==='otonal'?'od':'ud'); const label=`${k}\\${N}${code}${pStr}`; const edInfo: any = { kind, divisions: N, periodCents }; if(cfgPeriodRatio) edInfo.periodRatio = cfgPeriodRatio; else edInfo.periodCents = periodCents; edTones.push({ id:`ed-${k}`, index:k, posCents: pc, cents: pc, freqHz: freq, label, __edInfo: edInfo } as any); };
          if(kind === 'log'){
            const step = periodCents / N; for(let k=1;k<N;k++){ pushTone(k, k*step); }
          } else if(kind === 'otonal'){
            for(let k=1;k<N;k++){ const f = refHz + (periodFreq - refHz) * (k/N); const ratio = f / refHz; const cents = 1200 * Math.log2(ratio); pushTone(k, ((cents % periodCents)+periodCents)%periodCents); }
          } else { // utonal
            const invRoot = 1/refHz; const invPeriod = 1/periodFreq; for(let k=1;k<N;k++){ const inv = invRoot + (invPeriod - invRoot) * (k/N); const f = 1/inv; const ratio = f/refHz; const cents = 1200 * Math.log2(ratio); pushTone(k, ((cents % periodCents)+periodCents)%periodCents); }
          }
        }
      }
      ctx.save();
      ctx.strokeStyle='rgba(255,255,255,0.12)'; ctx.lineWidth=1;
      for(const t of edTones){
        const p = t.posCents / coll.periodCents; const { x, y, a, rad } = spiralCoord(p);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x,y); ctx.stroke();
        // If points overlay is OFF (so these are synthetic), also push labels outward
        // Or if points are ON we already handled labels earlier.
        // Detect points ON via presence of ed-* tones in coll itself.
        // We'll add labels in both cases to ensure consistency, but guard against duplicates by checking existing label for same angle & text.
        const pointsOverlayOn = coll.tones.some(tt=> tt.id.startsWith('ed-'));
        if(!pointsOverlayOn){
          const labelText = computeLabel(t as Tone, roots, multiGen);
          const OUT_OFFSET = 16;
            const labelRad = rad + OUT_OFFSET;
            const lx = cx + Math.cos(a)*labelRad;
            const ly = cy + Math.sin(a)*labelRad;
            labels.push({ x: lx, y: ly, text: labelText, color: '#cccccc' });
        }
      }
      ctx.restore();
    }

    // Draw dots first (excluding unison)
    for(const d of dots){
      const isED = d.tone.id.startsWith('ed-');
      if(isED){
        ctx.beginPath(); ctx.arc(d.x,d.y,r,0,Math.PI*2); ctx.fillStyle='#000000'; ctx.strokeStyle='#222'; ctx.lineWidth=1.2; ctx.fill(); ctx.stroke();
      } else {
        const palette = GEN_COLORS[d.paletteIdx]; drawToneDot(ctx, { x:d.x, y:d.y, r, palette });
      }
      dotGeom.push({ x:d.x, y:d.y, r:r+2, tone: d.tone });
    }
    if(unisonTone && unisonData){ drawUnisonDot(ctx, { x: unisonData.x, y: unisonData.y, r }); dotGeom.push({ x: unisonData.x, y: unisonData.y, r:r+2, tone: unisonTone }); }
    if(periodDot){ drawPeriodDot(ctx, { x: periodDot.x, y: periodDot.y, r }); dotGeom.push(periodDot); }

    // Labels pass
    for(const L of labels){ drawLabel(ctx, { x:L.x, y:L.y, text:L.text, color:L.color, baseline:'middle' }); }

    if(coll){ for(const id of active){ if(id==='period' && periodDot){ drawHighlight(ctx, { x: periodDot.x, y: periodDot.y, r:18 }); continue; } const t = coll.tones.find(tt=>tt.id===id); if(!t) continue; const p = t.posCents / coll.periodCents; const { x, y } = spiralCoord(p); drawHighlight(ctx, { x,y }); } }
  };

  const pick = (clientX:number, clientY:number)=>{ const rect=canvas.getBoundingClientRect(); const dpr=Math.max(1,window.devicePixelRatio||1); const x=(clientX-rect.left)*dpr; const y=(clientY-rect.top)*dpr; let best: Tone|null=null, bestD=Infinity; for (const g of dotGeom){ const dx=x-g.x, dy=y-g.y; const d2=dx*dx+dy*dy; const r2=(g.r*Math.max(1,dpr))**2; if(d2<=r2 && d2<bestD){ best=g.tone; bestD=d2; } } return best; };

  const offScale = on('scale/update', ({ coll: c })=>{ coll=c; active.clear(); resize(); });
  // Mirror lattice behavior: ensure unison '0' is highlighted when period plays.
  let unisonPlayCount = 0; let periodUnisonLinkCount = 0;
  function ensureUnison(){ active.add('0'); }
  function maybeRemoveUnison(){ if(unisonPlayCount===0 && periodUnisonLinkCount===0) active.delete('0'); }
  const offSel   = on('tone/select', ({ id })=>{ active.add(id); draw(); });
  const offOn    = on('tone/noteOn', ({ id })=>{
    if(id==='0'){ unisonPlayCount++; ensureUnison(); }
    else if(id==='period'){ periodUnisonLinkCount++; ensureUnison(); }
    active.add(id); draw();
  });
  const offOff   = on('tone/noteOff', ({ id })=>{
    if(id==='0'){ unisonPlayCount=Math.max(0,unisonPlayCount-1); maybeRemoveUnison(); }
    else if(id==='period'){ periodUnisonLinkCount=Math.max(0,periodUnisonLinkCount-1); maybeRemoveUnison(); }
    active.delete(id); draw();
  });

  const detachPointer = attachPointerController({ canvas, getColl: ()=> coll, pick: (x,y)=> pick(x,y), onNoteOn: (id, freqHz)=>{ emit('tone/select', { id }); emit('tone/noteOn', { id, freqHz }); active.add(id); draw(); }, onNoteOff: (id)=>{ emit('tone/noteOff', { id }); active.delete(id); draw(); } });

  window.addEventListener('resize', resize, { passive:true });
  resize();
  return ()=>{ offScale(); offSel(); offOn(); offOff(); detachPointer(); window.removeEventListener('resize', resize); };
}