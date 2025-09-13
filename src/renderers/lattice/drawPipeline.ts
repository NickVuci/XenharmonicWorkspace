import type { Tone, ToneCollection } from '../../core/tuning';
import { drawLabel, drawHighlight, drawUnisonDot, DOT_BASE_R } from '../drawUtil';
import { LABEL_CELL_THRESHOLD, BASE_CELL } from './constants';
import { buildExtrapGrid, buildSingleGen, buildEqualDivision, prepareToneData } from './data';
import { formatActualLabel, formatEdLabel, formatExtrapLabel } from './labels';
import type { GeometryBackend } from './geometry';
import { GeometryMode } from './constants';
import { extrapolateInterval } from '../../domain/extrapolate';

export interface LatticeNode { x:number; y:number; r:number; tone: Tone; gx?:number; gy?:number; }

export interface DrawInputs {
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  dpr: number;
  zoom: number;
  mode: GeometryMode;
  geometry: GeometryBackend;
  coll: ToneCollection | null;
  inputMode: string; // 'generator' | 'equal-division'
  showExtrap: boolean;
  extrapLabelMode: string; // 'ratio' | 'cents' | 'coords' | 'steps'
  edLabelSteps: boolean;
  labelMode: 'ratio' | 'cents';
  axisX: string; axisY: string;
  inputSingleGen: string; inputPairX: string; inputPairY: string; inputEdDivisions: number; inputEdXStep: number; inputEdYStep: number; offsetSteps: number;
  roots: Record<string, number> | null; multi: boolean; prepared: ReturnType<typeof prepareToneData>;
  active: Set<string>;
}

export interface DrawResult { nodes: LatticeNode[]; }

export function drawPipeline(di: DrawInputs): DrawResult {
  const { ctx, canvas, dpr, zoom, mode, geometry, coll, showExtrap, extrapLabelMode, edLabelSteps, labelMode, axisX, axisY, inputMode, inputSingleGen, inputPairX, inputPairY, inputEdDivisions, inputEdXStep, inputEdYStep, offsetSteps, roots, multi, prepared, active } = di;
  const nodes: LatticeNode[] = [];
  const cx = canvas.width/2; const cy = canvas.height/2;
  const cell = BASE_CELL * dpr * zoom;
  // Centralized radius scaling (future: share across renderers)
  const radiusScale = Math.min(1.6, Math.max(0.55, cell/70));
  const rBase = DOT_BASE_R * dpr * radiusScale;
  const tones = coll? coll.tones.filter(t=> !t.id.startsWith('ed-')) : [];
  const labelFor = (t: Tone) => formatActualLabel(labelMode, t, roots||{}, !!multi);
  const hasG2 = prepared? prepared.hasG2 : false;

  // Clear & background + grid
  ctx.setTransform(1,0,0,1,0,0);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#0d1428';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  geometry.drawGrid(ctx, cx, cy, canvas.width, canvas.height, cell);

  function pushNode(x:number,y:number,r:number,t:Tone,gx?:number,gy?:number){ nodes.push({ x, y, r, tone:t, gx, gy }); }

  if(inputMode==='equal-division'){
    const Nx = Math.ceil(canvas.width / (2*cell)) + 2; const Ny = Math.ceil(canvas.height / (2*cell)) + 2;
    const rUni = rBase;
  const edNodes = buildEqualDivision({ coll, divisions: inputEdDivisions, xStep: inputEdXStep, yStep: inputEdYStep, Nx, Ny, rootFreq: coll? (coll.tones.find(t=> t.id==='0')||coll.tones[0]).freqHz : 440 });
    // Pre-draw MOS connection lines UNDER points (persist even when playing)
    // Build MOS step set from current collection tones mapped to EDO wrapped indices
    const mosStepSet = new Set<number>();
    if(coll && coll.tones.some(t=> t.id==='0' || t.id.startsWith('m'))){
      const N = inputEdDivisions;
      const stepC = 1200 / Math.max(1, N);
      for(const t of coll.tones){
        if(t.id==='0' || t.id.startsWith('m')){
          const pos = ((t.posCents % 1200)+1200)%1200;
          const idx = Math.round(pos / stepC);
          const wrapped = ((idx % N)+N)%N;
          mosStepSet.add(wrapped);
        }
      }
    }
    if(mosStepSet.size){
      // Map grid coords to pixel positions for quick neighbor lookup
      const keyFor = (gx:number,gy:number)=> `${gx}|${gy}`;
      const posMap = new Map<string,{x:number;y:number;wrappedIndex:number}>();
      for(const n of edNodes){
        const { xUnits, yUnits } = geometry.project(n.gx, n.gy);
        const x = cx + xUnits*cell; const y = cy - yUnits*cell;
        if(x < -rUni || x > canvas.width + rUni || y < -rUni || y > canvas.height + rUni) continue;
        posMap.set(keyFor(n.gx, n.gy), { x, y, wrappedIndex: n.wrappedIndex });
      }
      // Draw bold lines for edges where both endpoints are in MOS step set
      const lineW = Math.max(2, Math.min(6, cell * 0.08));
      ctx.save();
      ctx.strokeStyle = '#b8cee3'; // light blue, same family as lattice points
      ctx.lineWidth = lineW;
      ctx.lineCap = 'round';
      for(const n of edNodes){
        const a = posMap.get(keyFor(n.gx, n.gy));
        if(!a) continue;
        if(!mosStepSet.has(n.wrappedIndex)) continue;
        // Right neighbor
        const r = posMap.get(keyFor(n.gx+1, n.gy));
        if(r && mosStepSet.has(r.wrappedIndex)){
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(r.x, r.y); ctx.stroke();
        }
        // Up neighbor
        const u = posMap.get(keyFor(n.gx, n.gy+1));
        if(u && mosStepSet.has(u.wrappedIndex)){
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(u.x, u.y); ctx.stroke();
        }
        // Third lattice direction (triangular geometry): up-left (gx-1, gy+1)
        if(geometry.id === GeometryMode.Triangular){
          const d = posMap.get(keyFor(n.gx-1, n.gy+1));
          if(d && mosStepSet.has(d.wrappedIndex)){
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(d.x, d.y); ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
    for(const n of edNodes){
      const { xUnits, yUnits } = geometry.project(n.gx, n.gy);
      const x = cx + xUnits*cell; const y = cy - yUnits*cell;
      if(x < -rUni || x > canvas.width + rUni || y < -rUni || y > canvas.height + rUni) continue;
      ctx.beginPath(); ctx.arc(x,y,rUni,0,Math.PI*2); ctx.fillStyle='#b8cee3'; ctx.fill(); ctx.strokeStyle='#142132'; ctx.lineWidth=1; ctx.stroke();
      if(cell>LABEL_CELL_THRESHOLD){ const text = formatEdLabel(extrapLabelMode as any, { posCents:n.posCents, gx:n.gx, gy:n.gy, wrappedIndex:n.wrappedIndex }, edLabelSteps); drawLabel(ctx,{ x, y: y-(rUni+6), text, color:'#e5f3ff', baseline:'middle'}); }
      pushNode(x,y,rUni+2,n.tone,n.gx,n.gy);
    }
  } else if(hasG2 && axisY!=='offset'){
    const pairMode = !!(prepared && prepared.generatorPrefixes.length > 2);
    const usePairSelection = inputMode==='pair-gen' || (pairMode && inputMode==='auto');
    if(coll){
      const Nx = Math.ceil(canvas.width / (2*cell)) + 2; const Ny = Math.ceil(canvas.height / (2*cell)) + 2; const rootFreq = coll.tones.find(t=> t.id==='0')?.freqHz || 440;
      if(showExtrap){
        const grid = buildExtrapGrid({ coll, prepared: prepared!, pairGX: axisX, pairGY: axisY, usePairSelection, showExtrap, Nx, Ny, rootFreq, extrapolateInterval });
        for(const g of grid){
          const { xUnits, yUnits } = geometry.project(g.gx, g.gy);
          const x = cx + xUnits*cell; const y = cy - yUnits*cell;
          if(x < -rBase || x > canvas.width + rBase || y < -rBase || y > canvas.height + rBase) continue;
          const drawR = g.isActual ? rBase : rBase*0.55;
          ctx.beginPath(); ctx.arc(x,y,drawR,0,Math.PI*2); ctx.fillStyle = g.isActual? '#d8e9fa':'#8ba0b4'; ctx.fill(); ctx.strokeStyle = g.isActual? '#1a2533':'#1a2330'; ctx.lineWidth=1; ctx.stroke();
          if(cell>LABEL_CELL_THRESHOLD && g.interval){ const text = formatExtrapLabel(extrapLabelMode as any, g.interval, g.gx, g.gy); drawLabel(ctx,{ x, y: y-(drawR+6), text, color:g.isActual? '#ecf6ff':'#c7d8e9', baseline:'middle'}); }
          pushNode(x,y,drawR+2,g.tone,g.gx,g.gy);
        }
      } else {
        for(const t of tones){
          if(t.id==='0'){ const x = cx; const y = cy; drawUnisonDot(ctx,{x,y,r:rBase}); if(cell>55){ drawLabel(ctx,{ x, y: y-(rBase+6), text: labelFor(t), color:'#d4e6ff', baseline:'middle'}); } pushNode(x,y,rBase+2,t,0,0); continue; }
          const [prefix, stepStr] = t.id.split('-'); if(!/^g\d+$/.test(prefix)) continue; if(pairMode && prefix!==axisX && prefix!==axisY) continue; const stepVal = parseInt(stepStr||'0',10)||0; const rootShift = (roots||{})[prefix]||0; const rel = stepVal-rootShift; let gx=0,gy=0; if(pairMode){ if(prefix===axisX){ gx=rel; } else if(prefix===axisY){ gy=rel; } } else { if(prefix==='g1') gx=rel; else if(prefix==='g2') gy=rel; else gx=rel; }
          const { xUnits, yUnits } = geometry.project(gx, gy); const x = cx + xUnits*cell; const y = cy - yUnits*cell; if(x < -rBase || x > canvas.width + rBase || y < -rBase || y > canvas.height + rBase) continue;
          ctx.beginPath(); ctx.arc(x,y,rBase,0,Math.PI*2); ctx.fillStyle = prefix==='g1'? '#7aa2ff' : (prefix==='g2'? '#ffb37a' : '#9fb0c9'); ctx.fill(); ctx.strokeStyle='#17202e'; ctx.lineWidth=1.1; ctx.stroke(); if(cell>LABEL_CELL_THRESHOLD){ drawLabel(ctx,{ x, y: y-(rBase+6), text: labelFor(t), color:'#d4e6ff', baseline:'middle'}); }
          pushNode(x,y,rBase+2,t,gx,gy);
        }
      }
    }
  } else { // single generator lattice replication when extrapolate enabled
    if(coll && prepared){
      const targetGen = inputSingleGen || 'g1';
      const per = prepared.perGenerator.get(targetGen) || new Map<number,Tone>();
      const unison = coll.tones.find(t=> t.id==='0');
      const relSteps = Array.from(per.keys()).sort((a,b)=> a-b);
      const Nx = Math.ceil(canvas.width / (2*cell)) + 2; const Ny = Math.ceil(canvas.height / (2*cell)) + 2;
      if(showExtrap){
        for(let gy=-Ny; gy<=Ny; gy++){
          const shift = offsetSteps * gy;
            if(unison){
              const gx = -shift;
              const { xUnits, yUnits } = geometry.project(gx, gy);
              const x = cx + xUnits*cell; const y = cy - yUnits*cell;
              if(!(x < -rBase || x > canvas.width + rBase || y < -rBase || y > canvas.height + rBase)){
                drawUnisonDot(ctx,{x,y,r:rBase});
                if(cell>LABEL_CELL_THRESHOLD){ drawLabel(ctx,{ x, y: y-(rBase+6), text: labelFor(unison), color:'#d4e6ff', baseline:'middle'}); }
                pushNode(x,y,rBase+2,unison,gx,gy);
              }
            }
            for(const step of relSteps){
              const tone = per.get(step)!;
              const gx = step - shift;
              const { xUnits, yUnits } = geometry.project(gx, gy);
              const x = cx + xUnits*cell; const y = cy - yUnits*cell;
              if(x < -rBase || x > canvas.width + rBase || y < -rBase || y > canvas.height + rBase) continue;
              if(tone.id==='0') continue;
              ctx.beginPath(); ctx.arc(x,y,rBase,0,Math.PI*2); ctx.fillStyle='#7aa2ff'; ctx.fill(); ctx.strokeStyle='#17202e'; ctx.lineWidth=1.1; ctx.stroke();
              if(cell>LABEL_CELL_THRESHOLD){ drawLabel(ctx,{ x, y: y-(rBase+6), text: labelFor(tone), color:'#d4e6ff', baseline:'middle'}); }
              pushNode(x,y,rBase+2,tone,gx,gy);
            }
        }
      } else {
        if(unison){
          const { xUnits, yUnits } = geometry.project(0, 0);
          const x = cx + xUnits*cell; const y = cy - yUnits*cell;
          drawUnisonDot(ctx,{x,y,r:rBase});
          if(cell>LABEL_CELL_THRESHOLD){ drawLabel(ctx,{ x, y: y-(rBase+6), text: labelFor(unison), color:'#d4e6ff', baseline:'middle'}); }
          pushNode(x,y,rBase+2,unison,0,0);
        }
        for(const step of relSteps){
          const tone = per.get(step)!; if(tone.id==='0') continue;
          const { xUnits, yUnits } = geometry.project(step, 0);
          const x = cx + xUnits*cell; const y = cy - yUnits*cell;
          if(x < -rBase || x > canvas.width + rBase || y < -rBase || y > canvas.height + rBase) continue;
          ctx.beginPath(); ctx.arc(x,y,rBase,0,Math.PI*2); ctx.fillStyle='#7aa2ff'; ctx.fill(); ctx.strokeStyle='#17202e'; ctx.lineWidth=1.1; ctx.stroke();
          if(cell>LABEL_CELL_THRESHOLD){ drawLabel(ctx,{ x, y: y-(rBase+6), text: labelFor(tone), color:'#d4e6ff', baseline:'middle'}); }
          pushNode(x,y,rBase+2,tone,step,0);
        }
      }
    }
  }

  // Highlights (unordered overlay)
  if(inputMode==='equal-division'){
    const activeEdSteps = new Set<number>();
    for(const id of active){ if(id==='0'){ activeEdSteps.add(0); continue; } const m=id.match(/^ed-(\d+)$/); if(m) activeEdSteps.add(parseInt(m[1],10)); }
    // Map active scale (non-ED) ids to wrapped EDO step indices so keyboard-played notes outline correct ED nodes
    const activeScaleSteps = new Set<number>();
    if(coll){
      const N = inputEdDivisions; const stepC = 1200/Math.max(1,N);
      for(const id of active){
        if(id==='period') continue;
        if(/^ed-/.test(id)) continue;
        const t = coll.tones.find(tt=> tt.id===id);
        if(!t) continue;
        const pos = ((t.posCents % 1200)+1200)%1200;
        const idx = Math.round(pos / stepC);
        const wrapped = ((idx % N)+N)%N;
        activeScaleSteps.add(wrapped);
      }
    }
  // Build highlight set only from actively played notes (ed-* and non-ED mapped to steps)
  const union = new Set<number>([...activeEdSteps, ...activeScaleSteps]);
    if(union.size){
      for(const n of nodes){ const m=n.tone.id.match(/^ed-(\d+)$/); if(m && union.has(parseInt(m[1],10))){ drawHighlight(ctx,{x:n.x,y:n.y}); } }
    }
  } else {
    // In replicated single-generator mode (no g2 or Y axis is 'offset'), highlight every occurrence of the active tone id.
    const replicatedSingle = (!hasG2) || axisY==='offset';
    // If current collection was built using an EDO step generator, also highlight matching EDO lattice points
    const edoMeta: any = (coll as any)?.__generatorEdo;
    if(replicatedSingle){
      for(const id of active){
        for(const n of nodes){ if(n.tone.id===id){ drawHighlight(ctx,{x:n.x,y:n.y}); } }
      }
      if(edoMeta && typeof edoMeta.N==='number' && typeof edoMeta.step==='number'){
        // Highlight lattice nodes whose wrappedIndex equals the generator step under N-EDO
        for(const n of nodes){
          // We can derive wrappedIndex from tone.posCents relative to 1200/N; use a small tolerance
          const N = edoMeta.N; const stepC = 1200/N; const idx = Math.round(((n.tone.posCents % 1200)+1200)%1200 / stepC); const wrapped = ((idx % N)+N)%N;
          if(wrapped === edoMeta.step){ drawHighlight(ctx,{ x:n.x, y:n.y }); }
        }
      }
    } else {
      // Multi-generator: highlight first occurrence only (original behavior)
      for(const id of active){ const n=nodes.find(nn=> nn.tone.id===id); if(n) drawHighlight(ctx,{x:n.x,y:n.y}); }
      if(edoMeta && typeof edoMeta.N==='number' && typeof edoMeta.step==='number'){
        for(const n of nodes){
          const N = edoMeta.N; const stepC = 1200/N; const idx = Math.round(((n.tone.posCents % 1200)+1200)%1200 / stepC); const wrapped = ((idx % N)+N)%N;
          if(wrapped === edoMeta.step){ drawHighlight(ctx,{ x:n.x, y:n.y }); }
        }
      }
    }
  }

  return { nodes };
}
