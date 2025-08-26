import type { ToneCollection, Tone } from '../core/tuning';
import { on, emit } from '../bus';
import { GEN_COLORS, isMultiGen, getRootsMeta, buildGroups, computeLabel } from './shared';
import { attachPointerController } from './interact';
import { DOT_BASE_R, drawToneDot, drawUnisonDot, drawPeriodDot, drawHighlight, drawLabel, LABEL_STACK_SPACING } from './drawUtil';

export function mountLine(canvas: HTMLCanvasElement){
  let coll: ToneCollection | null = null;
  let active: Set<string> = new Set();
  let dotGeom: Array<{ x:number; y:number; r:number; tone: Tone }>=[];
  let periodDot: { x:number; y:number; r:number; tone: Tone } | null = null;
  const paddingX = 24;
  const FIXED_HEIGHT_PX = 500;

  const resize = ()=>{ const dpr = Math.max(1, window.devicePixelRatio || 1); canvas.style.height = FIXED_HEIGHT_PX + 'px'; const rect = canvas.getBoundingClientRect(); canvas.width = Math.floor(rect.width * dpr); canvas.height = Math.floor(FIXED_HEIGHT_PX * dpr); draw(); };

  const draw = ()=>{
    const ctx = canvas.getContext('2d')!;
    const w=canvas.width, h=canvas.height;
    ctx.clearRect(0,0,w,h); ctx.fillStyle='#0d1428'; ctx.fillRect(0,0,w,h);
    if(!coll) return;
    dotGeom=[]; periodDot=null;
    const mid=Math.round(h*0.5); const innerW = w - paddingX*2; const y=mid;

    // Baseline line
    ctx.strokeStyle='#263864'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(8, mid); ctx.lineTo(w-8, mid); ctx.stroke();

    const r=DOT_BASE_R;
    const multiGen = isMultiGen(coll);
    const unisonTone = coll.tones.find(t=> t.id==='0');
    const roots = getRootsMeta(coll);
    const { groupIndex } = buildGroups(coll);

    type LabelEntry = { x:number; y:number; text:string; color:string };
    const labels: LabelEntry[] = [];

    // Precompute dots (excluding unison) & labels
    interface DotEntry { tone: Tone; x:number; paletteIdx:number; isPrimary:boolean; }
    const dots: DotEntry[] = [];

  for(const tone of coll.tones){
      if(unisonTone && tone.id===unisonTone.id) continue;
      const x = paddingX + (tone.posCents / coll.periodCents) * innerW;
      const genNumMatch = tone.id.split('-')[0].match(/^g(\d+)$/); const genNum = genNumMatch? parseInt(genNumMatch[1],10):1;
      const paletteIdx = (genNum-1) % GEN_COLORS.length;
      const isUniversal = tone.id==='0';
      const isPrimary = isUniversal || genNum===1;
      dots.push({ tone, x, paletteIdx, isPrimary });
      const label = computeLabel(tone, roots, multiGen);
      let labelY = y - 10; const gi: any = groupIndex.get(tone.id); if(gi && gi.size>1){ const delta = gi.idx - gi.base; labelY = (y - 10) + delta * LABEL_STACK_SPACING; }
      labels.push({ x, y: labelY, text: label, color: GEN_COLORS[paletteIdx].label });
      const mergedIds: string[] | undefined = (tone as any).mergedIds;
      if(mergedIds && mergedIds.length){
        for(const mid of mergedIds){
          const gi2: any = groupIndex.get(mid); if(!gi2) continue;
            const label2 = computeLabel({ id: mid, index:0, posCents: tone.posCents, cents: tone.cents, freqHz: tone.freqHz } as Tone, roots, multiGen);
            const genNumMatch2 = mid.split('-')[0].match(/^g(\d+)$/); const genNum2 = genNumMatch2? parseInt(genNumMatch2[1],10):1;
            const paletteIdx2 = (genNum2-1) % GEN_COLORS.length;
            let labelY2 = y - 10; if(gi2 && gi2.size>1){ const delta2 = gi2.idx - gi2.base; labelY2 = (y - 10) + delta2 * LABEL_STACK_SPACING; }
            const isUniversal2 = mid==='0';
            labels.push({ x, y: labelY2, text: label2, color: isUniversal2? '#ffffff' : GEN_COLORS[paletteIdx2].label });
        }
      }
    }

    // Unison + merged labels
    let unisonX: number | null = null;
    if(unisonTone){
      unisonX = paddingX + (unisonTone.posCents / coll.periodCents) * innerW;
      const gi: any = groupIndex.get(unisonTone.id);
      let labelY = y - 10; if(gi && gi.size>1){ const delta = gi.idx - gi.base; labelY = (y - 10) + delta * LABEL_STACK_SPACING; }
      labels.push({ x: unisonX, y: labelY, text: '0', color: '#ffffff' });
      const mergedIds: string[] | undefined = (unisonTone as any).mergedIds;
      if(mergedIds && mergedIds.length){
        for(const mid of mergedIds){
          const gi2: any = groupIndex.get(mid); if(!gi2) continue;
          const label2 = computeLabel({ id: mid, index:0, posCents: unisonTone.posCents, cents: unisonTone.cents, freqHz: unisonTone.freqHz } as Tone, roots, multiGen);
          const genNumMatch2 = mid.split('-')[0].match(/^g(\d+)$/); const genNum2 = genNumMatch2? parseInt(genNumMatch2[1],10):1; const paletteIdx2 = (genNum2-1) % GEN_COLORS.length; const isUniversal2 = mid==='0';
          let labelY2 = y - 10; if(gi2 && gi2.size>1){ const delta2=gi2.idx - gi2.base; labelY2 = (y - 10) + delta2 * LABEL_STACK_SPACING; }
          labels.push({ x: unisonX, y: labelY2, text: label2, color: isUniversal2? '#ffffff': GEN_COLORS[paletteIdx2].label });
        }
      }
    }

    // Period dot & label (added after computing labels to keep order consistent)
    if(unisonTone){
      const periodX = paddingX + innerW; const periodFreq = unisonTone.freqHz * Math.pow(2, coll.periodCents/1200);
      const periodTone: Tone = { id: 'period', index: unisonTone.index + 1, posCents: coll.periodCents, cents: coll.periodCents, freqHz: periodFreq, label: 'P' };
      periodDot = { x: periodX, y, r: r+3, tone: periodTone };
      labels.push({ x: periodX, y: y-10, text: 'P', color: '#ffffff' });
    }

    // Optional ED guide lines
    if((window as any).__edLines){
      let edTones = coll.tones.filter(t=> t.id.startsWith('ed-'));
      if(edTones.length === 0){
        const cfg = (coll as any).__edConfig; if(cfg){
          const N = Math.max(1, cfg.divisions|0); const kind = cfg.kind; const periodCents = coll.periodCents; const rootFreq = coll.tones.find(t=> t.id==='0')?.freqHz || 1; const periodFreq = rootFreq * Math.pow(2, periodCents/1200);
          const cfgPeriodRatio = (coll as any).__edConfig?.periodRatio;
          let pStr: string;
          if(cfgPeriodRatio){ pStr = (cfgPeriodRatio.d===1n) ? `${cfgPeriodRatio.n}` : `${cfgPeriodRatio.n}/${cfgPeriodRatio.d}`; }
          else { const pStrRaw = Math.round(periodCents*10)/10; pStr = Math.abs(pStrRaw - Math.round(pStrRaw))<1e-6? `${Math.round(pStrRaw)}c` : `${pStrRaw}c`; }
          const pushTone = (k:number, pc:number)=>{ const freq = rootFreq * Math.pow(2, pc/1200); const code = kind==='log'?'ed':(kind==='otonal'?'od':'ud'); const label=`${k}\\${N}${code}${pStr}`; const edInfo: any = { kind, divisions: N, periodCents }; if(cfgPeriodRatio) edInfo.periodRatio = cfgPeriodRatio; else edInfo.periodCents = periodCents; edTones.push({ id:`ed-${k}`, index:k, posCents:pc, cents:pc, freqHz: freq, label, __edInfo: edInfo } as any); };
          if(kind==='log'){
            const step = periodCents / N; for(let k=1;k<N;k++){ pushTone(k, k*step); }
          } else if(kind==='otonal'){
            for(let k=1;k<N;k++){ const f = rootFreq + (periodFreq - rootFreq)*(k/N); const ratio = f/rootFreq; const cents = 1200*Math.log2(ratio); const pc = ((cents % periodCents)+periodCents)%periodCents; pushTone(k, pc); }
          } else { // utonal
            const invRoot = 1/rootFreq; const invPeriod = 1/periodFreq; for(let k=1;k<N;k++){ const inv = invRoot + (invPeriod - invRoot)*(k/N); const f = 1/inv; const ratio = f/rootFreq; const cents = 1200*Math.log2(ratio); const pc = ((cents % periodCents)+periodCents)%periodCents; pushTone(k, pc); }
          }
        }
      }
      ctx.save(); ctx.strokeStyle='rgba(255,255,255,0.12)'; ctx.lineWidth=1;
      for(const t of edTones){
        const x = paddingX + (t.posCents / coll.periodCents) * innerW;
        ctx.beginPath(); ctx.moveTo(x, y-40); ctx.lineTo(x, y+40); ctx.stroke();
      }
      ctx.restore();
    }

    // Draw dots (non-unison)
    for(const d of dots){
      const isED = d.tone.id.startsWith('ed-');
      if(isED){
        // Simple black dot (no halo ring)
        ctx.beginPath(); ctx.arc(d.x,y,r,0,Math.PI*2); ctx.fillStyle='#000000'; ctx.strokeStyle='#222'; ctx.lineWidth=1.2; ctx.fill(); ctx.stroke();
      } else {
        const palette = GEN_COLORS[d.paletteIdx];
        if(d.isPrimary){ ctx.beginPath(); ctx.arc(d.x,y,r*2.2,0,Math.PI*2); ctx.fillStyle='rgba(122,162,255,0.08)'; ctx.fill(); } else { ctx.beginPath(); ctx.arc(d.x,y,r*2.2,0,Math.PI*2); ctx.fillStyle='rgba(255,170,122,0.08)'; ctx.fill(); }
        drawToneDot(ctx, { x:d.x, y, r, palette });
      }
      dotGeom.push({ x:d.x, y, r:r+2, tone: d.tone });
    }

    // Unison / period dots on top
    if(unisonTone && unisonX!=null){ drawUnisonDot(ctx, { x: unisonX, y, r }); dotGeom.push({ x: unisonX, y, r:r+2, tone: unisonTone }); }
    if(periodDot){ drawPeriodDot(ctx, { x: periodDot.x, y: periodDot.y, r }); dotGeom.push(periodDot); }

    // Label pass
    for(const L of labels){ drawLabel(ctx, L); }

    // Active highlight rings
    if (coll){
      for (const id of active){ const t = id==='period' && periodDot? periodDot.tone : coll.tones.find(tt=>tt.id===id); if(!t) continue; let hx: number = id==='period' && periodDot? periodDot.x : (id==='0' && unisonX!=null? unisonX : paddingX + (t.posCents / coll.periodCents) * innerW); drawHighlight(ctx, { x: hx, y }); }
    }
  };

  const pick = (clientX:number, clientY:number)=>{ const rect=canvas.getBoundingClientRect(); const dpr=Math.max(1,window.devicePixelRatio||1); const x=(clientX-rect.left)*dpr; const y=(clientY-rect.top)*dpr; let best: Tone|null=null, bestD=Infinity; for (const g of dotGeom){ const dx=x-g.x, dy=y-g.y; const d2=dx*dx+dy*dy; const r2=(g.r*Math.max(1,dpr))**2; if(d2<=r2 && d2<bestD){ best=g.tone; bestD=d2; } } return best; };

  const offScale = on('scale/update', ({ coll: c })=>{ coll=c; active.clear(); resize(); });
  // Keep unison highlighted when period tone is active.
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