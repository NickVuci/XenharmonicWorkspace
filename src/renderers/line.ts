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

  const draw = ()=>{ const ctx = canvas.getContext('2d')!; const w=canvas.width, h=canvas.height; ctx.clearRect(0,0,w,h); ctx.fillStyle='#0d1428'; ctx.fillRect(0,0,w,h); if(!coll) return; dotGeom=[]; periodDot=null; const mid=Math.round(h*0.5); const innerW = w - paddingX*2; const y=mid; ctx.strokeStyle='#263864'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(8, mid); ctx.lineTo(w-8, mid); ctx.stroke(); const r=DOT_BASE_R; const multiGen = isMultiGen(coll); const unisonTone = coll.tones.find(t=> t.id==='0'); const roots = getRootsMeta(coll); const { groupIndex } = buildGroups(coll);
    for (const tone of coll.tones){ if(unisonTone && tone.id===unisonTone.id) continue; const x = paddingX + (tone.posCents / coll.periodCents) * innerW; const label = computeLabel(tone, roots, multiGen); const genNumMatch = tone.id.split('-')[0].match(/^g(\d+)$/); const genNum = genNumMatch? parseInt(genNumMatch[1],10):1; const isUniversal = tone.id === '0'; const isPrimary = isUniversal || genNum === 1; const palette = GEN_COLORS[(genNum-1) % GEN_COLORS.length]; // background emphasis ring
      if(isPrimary){ ctx.beginPath(); ctx.arc(x,y,r*2.2,0,Math.PI*2); ctx.fillStyle='rgba(122,162,255,0.08)'; ctx.fill(); } else { ctx.beginPath(); ctx.arc(x,y,r*2.2,0,Math.PI*2); ctx.fillStyle='rgba(255,170,122,0.08)'; ctx.fill(); }
      drawToneDot(ctx, { x,y,r, palette });
      let labelY = y - 10; const gi: any = groupIndex.get(tone.id); if(gi && gi.size>1){ const delta = gi.idx - gi.base; labelY = (y - 10) + delta * LABEL_STACK_SPACING; }
      drawLabel(ctx, { x, y: labelY, text: label, color: palette.label });
      const mergedIds: string[] | undefined = (tone as any).mergedIds; if(mergedIds && mergedIds.length){ for(const mid of mergedIds){ const gi2: any = groupIndex.get(mid); if(!gi2) continue; const label2 = computeLabel({ id: mid, index:0, posCents: tone.posCents, cents: tone.cents, freqHz: tone.freqHz } as Tone, roots, multiGen); const genNumMatch2 = mid.split('-')[0].match(/^g(\d+)$/); const genNum2 = genNumMatch2? parseInt(genNumMatch2[1],10):1; const isUniversal2 = mid === '0'; let labelY2 = y - 10; if(gi2 && gi2.size>1){ const delta2 = gi2.idx - gi2.base; labelY2 = (y - 10) + delta2 * LABEL_STACK_SPACING; } const palette2 = GEN_COLORS[(genNum2-1) % GEN_COLORS.length]; drawLabel(ctx, { x, y: labelY2, text: label2, color: isUniversal2 ? '#ffffff' : palette2.label }); } }
      dotGeom.push({ x, y, r:r+2, tone }); }
    if(unisonTone){ const tone = unisonTone; const x = paddingX + (tone.posCents / coll.periodCents) * innerW; drawUnisonDot(ctx, { x,y,r }); let labelY = y - 10; const gi: any = groupIndex.get(tone.id); if(gi && gi.size>1){ const delta = gi.idx - gi.base; labelY = (y - 10) + delta * LABEL_STACK_SPACING; } drawLabel(ctx, { x, y: labelY, text: '0', color: '#ffffff' }); const mergedIds: string[] | undefined = (tone as any).mergedIds; if(mergedIds && mergedIds.length){ for(const mid of mergedIds){ const gi2: any = groupIndex.get(mid); if(!gi2) continue; const label2 = computeLabel({ id: mid, index:0, posCents: tone.posCents, cents: tone.cents, freqHz: tone.freqHz } as Tone, roots, multiGen); const genNumMatch2 = mid.split('-')[0].match(/^g(\d+)$/); const genNum2 = genNumMatch2? parseInt(genNumMatch2[1],10):1; const isUniversal2 = mid === '0'; let labelY2 = y - 10; if(gi2 && gi2.size>1){ const delta2 = gi2.idx - gi2.base; labelY2 = (y - 10) + delta2 * LABEL_STACK_SPACING; } const palette2b = GEN_COLORS[(genNum2-1) % GEN_COLORS.length]; drawLabel(ctx, { x, y: labelY2, text: label2, color: isUniversal2? '#ffffff' : palette2b.label }); } } dotGeom.push({ x, y, r:r+2, tone }); }
    if(unisonTone){ const periodX = paddingX + innerW; const periodFreq = unisonTone.freqHz * Math.pow(2, coll.periodCents/1200); const periodTone: Tone = { id: 'period', index: unisonTone.index + 1, posCents: coll.periodCents, cents: coll.periodCents, freqHz: periodFreq, label: 'P' }; drawPeriodDot(ctx, { x: periodX, y, r }); drawLabel(ctx, { x: periodX, y: y-10, text: 'P', color: '#ffffff' }); periodDot = { x: periodX, y, r: r+3, tone: periodTone }; dotGeom.push(periodDot); }
    if (coll){ for (const id of active){ const t = id==='period' && periodDot? periodDot.tone : coll.tones.find(tt=>tt.id===id); if(!t) continue; let x: number = id==='period' && periodDot? periodDot.x : paddingX + (t.posCents / coll.periodCents) * innerW; drawHighlight(ctx, { x, y }); } }
  };

  const pick = (clientX:number, clientY:number)=>{ const rect=canvas.getBoundingClientRect(); const dpr=Math.max(1,window.devicePixelRatio||1); const x=(clientX-rect.left)*dpr; const y=(clientY-rect.top)*dpr; let best: Tone|null=null, bestD=Infinity; for (const g of dotGeom){ const dx=x-g.x, dy=y-g.y; const d2=dx*dx+dy*dy; const r2=(g.r*Math.max(1,dpr))**2; if(d2<=r2 && d2<bestD){ best=g.tone; bestD=d2; } } return best; };

  const offScale = on('scale/update', ({ coll: c })=>{ coll=c; active.clear(); resize(); });
  const offSel   = on('tone/select', ({ id })=>{ active.add(id); draw(); });
  const offOn    = on('tone/noteOn', ({ id })=>{ active.add(id); draw(); });
  const offOff   = on('tone/noteOff', ({ id })=>{ active.delete(id); draw(); });

  const detachPointer = attachPointerController({ canvas, getColl: ()=> coll, pick: (x,y)=> pick(x,y), onNoteOn: (id, freqHz)=>{ emit('tone/select', { id }); emit('tone/noteOn', { id, freqHz }); active.add(id); draw(); }, onNoteOff: (id)=>{ emit('tone/noteOff', { id }); active.delete(id); draw(); } });

  window.addEventListener('resize', resize, { passive:true });
  resize();
  return ()=>{ offScale(); offSel(); offOn(); offOff(); detachPointer(); window.removeEventListener('resize', resize); };
}