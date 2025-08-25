import type { ToneCollection, Tone } from '../core/tuning';
import { on, emit } from '../bus';
import { GeometryMode, InputMode, LabelSelection, BASE_CELL, ZOOM_MIN, ZOOM_MAX, ZOOM_STEP, OFFSET_MIN, OFFSET_MAX, ED_DIV_MIN, ED_DIV_MAX, ED_HSTEP_MIN, ED_HSTEP_MAX } from './lattice/constants';
import { createLatticeUI } from './lattice/ui';
import { getGeometry } from './lattice/geometry';
import { prepareToneData } from './lattice/data';
import { availableLabelOptions, deriveLabelState } from './lattice/labels';
import { attachPointerController } from './interact';
import { detectTriad } from './lattice/triads';
import { drawPipeline } from './lattice/drawPipeline';

// Helper: compute a lightweight generator hash (ordering + relative roots) to invalidate cache on rotations
function computeGeneratorSignature(coll: ToneCollection | null){
  if(!coll) return 'none';
  const meta: any = (coll as any).__genMeta;
  const roots: Record<string, number> = meta?.roots || {};
  const prefixes = new Set<string>();
  for(const t of coll.tones){ const p = t.id.split('-')[0]; if(/^g\d+$/.test(p)) prefixes.add(p); }
  const ordered = Array.from(prefixes).sort((a,b)=> parseInt(a.slice(1),10)-parseInt(b.slice(1),10));
  const rootsPart = ordered.map(p=> p+':'+(roots[p]??0)).join(';');
  return ordered.join(',') + '|' + rootsPart;
}

interface NodeGeom { x:number; y:number; r:number; tone: Tone; gx?:number; gy?:number; }

export function mountLattice(canvas: HTMLCanvasElement){
  let coll: ToneCollection | null = null;
  const active = new Set<string>();
  const dpr = Math.max(1, window.devicePixelRatio||1);
  let mode: GeometryMode = GeometryMode.Square;
  let zoom = 1;
  let nodes: NodeGeom[] = [];
  // Structural tracking
  let prevStructuralKey = '';
  let rebuildCount = 0; let redrawCount = 0;
  try { (window as any).__latticeDebug = { get rebuilds(){ return rebuildCount; }, get redraws(){ return redrawCount; } }; } catch {}
  // Label / mode state
  let labelMode: 'ratio' | 'cents' = 'ratio';
  let axisX = 'g1'; let axisY = 'g2';
  let offsetText = '0'; let offsetSteps = 0;
  let showExtrap = true;
  let extrapLabelMode: 'ratio' | 'cents' | 'coords' | 'steps' = 'ratio';
  let edLabelSteps = false; let showGenSteps = false;
  let inputMode: InputMode = 'auto';
  let inputSingleGen = 'g1';
  let inputPairX = 'g1'; let inputPairY = 'g2';
  let inputEdDivisions = 12; let inputEdHorizStep = 1;

  const parent = canvas.parentElement || document.body;
  const uiHandles = createLatticeUI(parent, {
    mode,
    inputMode,
    inputSingleGen,
    inputPairX,
    inputPairY,
    inputEdDivisions,
    inputEdHorizStep,
    showExtrap,
    labelSelection: 'ratio',
    offsetSteps,
  }, {
    onZoom: dir=>{ if(dir==='in') zoom = Math.min(ZOOM_MAX, zoom*ZOOM_STEP); else zoom = Math.max(ZOOM_MIN, zoom/ZOOM_STEP); requestDraw(); },
    onToggleGeometry: ()=>{ mode = mode===GeometryMode.Square? GeometryMode.Triangular : GeometryMode.Square; uiHandles.setGeometryMode(mode); requestDraw(); },
    onToggleExtrap: ()=>{ showExtrap = !showExtrap; uiHandles.setExtrapActive(showExtrap); requestDraw(); },
    onOffsetChange: v=>{ offsetText=String(v); parseOffset(); requestDraw(); },
    onLabelSelection: v=>{ applyLabelSelection(v); requestDraw(); },
    onInputModeChange: m=>{ inputMode = m; requestDraw(); },
    onSingleGenChange: g=>{ inputSingleGen=g; requestDraw(); },
    onPairChange: (x,y)=>{ inputPairX=x; inputPairY=y; requestDraw(); },
    onEqualDivChange: (div,hs)=>{ if(isFinite(div)&&div>=ED_DIV_MIN){ inputEdDivisions=Math.min(Math.max(ED_DIV_MIN,div),ED_DIV_MAX); } if(isFinite(hs)&&hs>=ED_HSTEP_MIN){ inputEdHorizStep=Math.min(Math.max(ED_HSTEP_MIN,hs), Math.max(ED_HSTEP_MIN,inputEdDivisions-1)); } requestDraw(); },
    onAxesChange: (ax,ay)=>{ axisX=ax; axisY=ay; requestDraw(); }
  });

  function parseOffset(){ const v = parseInt(offsetText,10); offsetSteps = isFinite(v)? v : 0; if(offsetSteps<OFFSET_MIN) offsetSteps=OFFSET_MIN; if(offsetSteps>OFFSET_MAX) offsetSteps=OFFSET_MAX; }
  parseOffset();

  function applyLabelSelection(val: LabelSelection){
    const derived = deriveLabelState(val, inputMode);
    labelMode = derived.labelMode; extrapLabelMode = derived.extrapLabelMode; edLabelSteps = derived.edLabelSteps; showGenSteps = derived.showSteps;
  }
  let labelCtxSig = '';
  function refreshLabelDropdown(hasG2:boolean){
    const sel = uiHandles.root.querySelector<HTMLSelectElement>('select[data-act="label-select"]'); if(!sel) return;
    const contextSig = [inputMode, showExtrap?'ex1':'ex0', hasG2?'g2':'g1'].join('|');
    // Only rebuild option list when availability context changes
    if(contextSig !== labelCtxSig){
      labelCtxSig = contextSig;
      const opts = availableLabelOptions({ inputMode, hasG2, showExtrap });
      const current = sel.value as LabelSelection;
      sel.innerHTML = opts.map(o=>`<option value="${o.value}">${o.title}</option>`).join('');
      const preferred = current && opts.some(o=> o.value===current) ? current : opts[0].value;
      sel.value = preferred;
      applyLabelSelection(preferred);
    }
  }

  // Draw scheduling
  let raf = 0; let pendingDraw = false; let lastCellUsed = 0;
  function requestDraw(){ if(pendingDraw) return; pendingDraw=true; raf = requestAnimationFrame(()=>{ pendingDraw=false; draw(); }); }
  function flushDraw(){ if(pendingDraw){ cancelAnimationFrame(raf); pendingDraw=false; draw(); } }
  function resize(){ const rect = parent.getBoundingClientRect(); canvas.width=Math.floor(rect.width*dpr); canvas.height=Math.floor(rect.height*dpr); requestDraw(); }
  window.addEventListener('resize', resize, { passive:true });
  let ro: ResizeObserver | null = null; if((window as any).ResizeObserver){ ro = new ResizeObserver(()=>{ resize(); }); try { ro.observe(parent); } catch {} }
  // Perf & layout tracking
  let layoutVersion = 0; let nodesLayoutVersion = 0; let prevZoom = zoom; const frameTimes:number[] = []; let baselineLogged=false;
  function logBaselineOnce(){ if(baselineLogged) return; if(frameTimes.length<30) return; const avg = frameTimes.reduce((a,b)=>a+b,0)/frameTimes.length; try { if((window as any).__debugLattice){ console.log('[lattice] baseline', { frames:frameTimes.length, avgMs:avg.toFixed(2), nodeCount:nodes.length }); } } catch {} baselineLogged=true; }
  function draw(){
    const t0 = performance.now();
    const ctx = canvas.getContext('2d')!;
    if(!coll && inputMode!== 'equal-division') { ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,canvas.width,canvas.height); ctx.fillStyle='#0d1428'; ctx.fillRect(0,0,canvas.width,canvas.height); return; }
    const prepared = prepareToneData(coll);
    const hasG2 = prepared? prepared.hasG2 : false;
    uiHandles.setOffsetVisible(!hasG2);
    if(!hasG2) parseOffset();
    const gPrefixes = prepared? prepared.generatorPrefixes : [];
    uiHandles.updateAxisSelectors(gPrefixes, axisX, axisY);
    uiHandles.updateInputPanel(gPrefixes, { mode, inputMode, inputSingleGen, inputPairX, inputPairY, inputEdDivisions, inputEdHorizStep, showExtrap, labelSelection:'ratio', offsetSteps });
    refreshLabelDropdown(hasG2);
    // Structural key computation
    const collSig = coll ? (coll.tones.length+':' + (coll.tones[0]?.id||'') + ':' + (coll.tones[coll.tones.length-1]?.id||'')) : 'none';
    const genSig = computeGeneratorSignature(coll);
    const effectiveHasG2 = (inputMode==='pair-gen') || (hasG2 && inputMode!=='single-gen' && inputMode!=='equal-division');
    const pairGX = axisX; const pairGY = axisY;
    // Structural key excludes label-only modes so label changes trigger redraw only
    const structuralKey = [collSig, genSig, inputMode, effectiveHasG2?'g2':'g1', pairGX, pairGY, axisX, axisY, showExtrap?'ex1':'ex0', inputSingleGen, inputPairX, inputPairY, inputEdDivisions, inputEdHorizStep, offsetSteps].join('|');
    const structuralChanged = structuralKey !== prevStructuralKey;
    if(structuralChanged){ prevStructuralKey = structuralKey; rebuildCount++; layoutVersion++; }
    else if(zoom!==prevZoom){ layoutVersion++; }
    prevZoom = zoom;
    if(!structuralChanged) redrawCount++;
    if((window as any).__debugLattice){ console.log('[lattice]', structuralChanged?'rebuild':'redraw', { rebuildCount, redrawCount }); }
    const roots = prepared? prepared.roots : ({} as any); const multi = prepared? prepared.multi : false;
    // Clear & background move into pipeline soon; keep here minimal for now
    ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,canvas.width,canvas.height); ctx.fillStyle='#0d1428'; ctx.fillRect(0,0,canvas.width,canvas.height);
    const { nodes: builtNodes } = drawPipeline({ ctx, canvas, dpr, zoom, mode, geometry:getGeometry(mode), coll, inputMode, showExtrap, extrapLabelMode, edLabelSteps, labelMode, axisX, axisY, inputSingleGen, inputPairX, inputPairY, inputEdDivisions, inputEdHorizStep, offsetSteps, roots, multi, prepared, active });
    nodes = builtNodes;
    lastCellUsed = BASE_CELL * dpr * zoom;
    nodesLayoutVersion = layoutVersion;
    // Debug geometry symmetric sanity (triangular mode only, once per rebuild)
    if(structuralChanged && mode===GeometryMode.Triangular && (window as any).__debugLattice){
      try {
        const g = getGeometry(mode);
        const a = g.project(1,0); const b = g.project(-1,0);
        const symOk = Math.abs((a.xUnits) - (-b.xUnits)) < 1e-6;
        if(!symOk) console.warn('[lattice] triangular symmetry check failed', a, b);
      } catch {}
    }
    const dt = performance.now()-t0; frameTimes.push(dt); logBaselineOnce();
  }

  // Picking only for playable tone nodes
  function pickToneAt(clientX:number, clientY:number){
    if(nodesLayoutVersion !== layoutVersion) return null; // stale nodes (shouldn't happen, defensive)
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) * dpr;
    const y = (clientY - rect.top) * dpr;
    for(const n of nodes){ const dx=x-n.x, dy=y-n.y; if(dx*dx+dy*dy <= n.r*n.r) return n.tone; }
    return null;
  }
  // Triad plugin state
  let triadActive: string[] = [];
  const triadStop = ()=>{ if(!triadActive.length) return; for(const id of triadActive){ emit('tone/noteOff',{id}); } triadActive=[]; };
  const handleTriadPointerDown = (e: PointerEvent)=>{
    if(e.button!==0) return;
    if(mode!==GeometryMode.Triangular){ return; }
    // Ensure nodes & lastCellUsed reflect current zoom/size before picking
    flushDraw();
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * dpr;
    const y = (e.clientY - rect.top) * dpr;
    const cxNow = canvas.width/2; const cyNow = canvas.height/2;
    const ids = detectTriad({ mode, nodes, x, y, cx: cxNow, cy: cyNow, cell: lastCellUsed, geometry: getGeometry(mode) });
    if(ids){
      e.stopImmediatePropagation();
      triadActive = ids;
      for(const id of ids){ const n = nodes.find(nn=> nn.tone.id===id); if(n){ emit('tone/select',{id}); emit('tone/noteOn',{id, freqHz:n.tone.freqHz}); } }
    }
  };
  const handleTriadPointerUp = ()=>{ triadStop(); };
  const handleTriadLeave = ()=>{ triadStop(); };
  canvas.addEventListener('pointerdown', handleTriadPointerDown, { capture:true });
  window.addEventListener('pointerup', handleTriadPointerUp);
  canvas.addEventListener('pointerleave', handleTriadLeave);

  // Attach unified pointer controller for single-note behavior
  const detachPointer = attachPointerController({
    canvas,
    getColl: ()=> coll,
    pick: (clientX: number, clientY: number)=> pickToneAt(clientX, clientY),
    onNoteOn: (id: string, freqHz: number)=>{ emit('tone/select',{id}); emit('tone/noteOn',{id, freqHz}); },
    onNoteOff: (id: string)=>{ emit('tone/noteOff',{id}); }
  });

  const offScale = on('scale/update', ({ coll: c })=>{ coll=c; parseOffset(); requestDraw(); });
  const offSel = on('tone/select', ({ id })=>{ active.add(id); requestDraw(); });
  const offOn = on('tone/noteOn', ({ id })=>{ active.add(id); requestDraw(); });
  const offOff = on('tone/noteOff', ({ id })=>{ active.delete(id); requestDraw(); });
  resize(); requestDraw();
  return ()=>{ offScale(); offSel(); offOn(); offOff(); cancelAnimationFrame(raf); if(ro) try { ro.disconnect(); } catch {}; window.removeEventListener('resize', resize); uiHandles.destroy(); canvas.removeEventListener('pointerdown', handleTriadPointerDown, true); window.removeEventListener('pointerup', handleTriadPointerUp); canvas.removeEventListener('pointerleave', handleTriadLeave); detachPointer(); };
}
