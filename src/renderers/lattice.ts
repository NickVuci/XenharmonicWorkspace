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
  const intervals: Record<string, { cents:number }> = meta?.intervals || {};
  const prefixes = new Set<string>();
  for(const t of coll.tones){ const p = t.id.split('-')[0]; if(/^g\d+$/.test(p)) prefixes.add(p); }
  const ordered = Array.from(prefixes).sort((a,b)=> parseInt(a.slice(1),10)-parseInt(b.slice(1),10));
  const rootsPart = ordered.map(p=> p+':'+(roots[p]??0)).join(';');
  const ivPart = ordered.map(p=> p+':' + (intervals[p]? intervals[p].cents.toFixed(5):'')).join(';');
  return ordered.join(',') + '|' + rootsPart + '|' + ivPart;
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
  // Debug control flags (local, surfaced via window.__latticeDebug)
  let debugEnabled = false;
  let debugForceRoundtrip = false;
  try {
    (window as any).__latticeDebug = {
      get rebuilds(){ return rebuildCount; },
      get redraws(){ return redrawCount; },
      roundtripThreshold: 0.05,
      lastRoundtrip: null,
      get enabled(){ return debugEnabled; },
      set enabled(v:boolean){ debugEnabled = !!v; if(debugEnabled) requestDraw(); },
      get force(){ return debugForceRoundtrip; },
      set force(v:boolean){ debugForceRoundtrip = !!v; if(v) requestDraw(); },
      roundtrip: ()=> { debugForceRoundtrip = true; requestDraw(); },
      sample: ()=> { debugForceRoundtrip = true; requestDraw(); },
      // Manual pick test: supply clientX, clientY (window coords). Logs internal mapping + nearest node.
      testPick(clientX:number, clientY:number){
        if(!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const xPx = (clientX - rect.left) * dpr;
        const yPx = (clientY - rect.top) * dpr;
        const cell = BASE_CELL * dpr * zoom;
        const cxNow = canvas.width/2; const cyNow = canvas.height/2;
        const geom = getGeometry(mode);
        const xUnits = (xPx - cxNow) / cell;
        const yUnits = (cyNow - yPx) / cell;
        const inv = geom.inverse(xUnits, yUnits);
        const gxRound = Math.round(inv.gx); const gyRound = Math.round(inv.gy);
        let best:any=null; let bestDist2=Infinity;
        for(const n of nodes){ if(n.gx===gxRound && n.gy===gyRound){ const dx=xPx-n.x; const dy=yPx-n.y; const d2=dx*dx+dy*dy; if(d2<bestDist2){ best=n; bestDist2=d2; } } }
        console.log('[lattice debug] testPick', { clientX, clientY, dpr, storedDpr: window.devicePixelRatio, xPx, yPx, xUnits, yUnits, inv, gxRound, gyRound, bestNode: best? { gx:best.gx, gy:best.gy, id:best.tone.id, nPx:{ x:best.x, y:best.y } }: null, distPx: best? Math.sqrt(bestDist2): null });
        if(best){ debugLastPick = { x:xPx, y:yPx, nodeX: best.x, nodeY: best.y, gx: best.gx, gy: best.gy }; requestDraw(); }
      }
    };
  } catch {}
  // Label / mode state
  let labelMode: 'ratio' | 'cents' = 'ratio';
  let axisX = 'g1'; let axisY = 'g2';
  let showExtrap = true;
  let extrapLabelMode: 'ratio' | 'cents' | 'coords' | 'steps' = 'ratio';
  let edLabelSteps = false; let showGenSteps = false;
  let inputMode: InputMode = 'generator';
  let axisXSel = 'g1'; let axisYSel = 'g2';
  let yOffsetValue = 0; // active only if axisYSel==='offset'
  let inputEdDivisions = 12; let inputEdXStep = 1; let inputEdYStep = 1;

  const parent = canvas.parentElement || document.body;
  const uiHandles = createLatticeUI(parent, {
    mode,
    inputMode,
  axisX: axisXSel,
  axisY: axisYSel,
  yOffset: yOffsetValue,
  yOffsetEnabled: axisYSel==='offset',
  inputEdDivisions,
  inputEdXStep,
  inputEdYStep,
    showExtrap,
    labelSelection: 'ratio'
  }, {
    onZoom: dir=>{ if(dir==='in') zoom = Math.min(ZOOM_MAX, zoom*ZOOM_STEP); else zoom = Math.max(ZOOM_MIN, zoom/ZOOM_STEP); requestDraw(); },
    onToggleGeometry: ()=>{ mode = mode===GeometryMode.Square? GeometryMode.Triangular : GeometryMode.Square; uiHandles.setGeometryMode(mode); requestDraw(); },
    onToggleExtrap: ()=>{ showExtrap = !showExtrap; uiHandles.setExtrapActive(showExtrap); requestDraw(); },
    onLabelSelection: v=>{ applyLabelSelection(v); requestDraw(); },
    onInputModeChange: m=>{ inputMode = m; requestDraw(); },
  onAxisChange: (ax,ay)=>{ axisXSel=ax; axisYSel=ay; requestDraw(); },
  onYOffsetChange: v=>{ yOffsetValue = Math.max(OFFSET_MIN, Math.min(OFFSET_MAX, v)); requestDraw(); },
  onEqualDivChange: (div,xs,ys)=>{ if(isFinite(div)&&div>=ED_DIV_MIN){ inputEdDivisions=Math.min(Math.max(ED_DIV_MIN,div),ED_DIV_MAX); } if(isFinite(xs)&&xs>=ED_HSTEP_MIN){ inputEdXStep=Math.min(Math.max(ED_HSTEP_MIN,xs), Math.max(ED_HSTEP_MIN,inputEdDivisions-1)); } if(isFinite(ys)&&ys>=ED_HSTEP_MIN){ inputEdYStep=Math.min(Math.max(ED_HSTEP_MIN,ys), Math.max(ED_HSTEP_MIN,inputEdDivisions-1)); } requestDraw(); }
  });

  // (Legacy offsetText parsing removed; yOffsetValue directly managed by UI now.)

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
  // Debug probe state
  let debugLastPick: { x:number; y:number; nodeX?:number; nodeY?:number; gx?:number; gy?:number } | null = null;
  function debugRoundtripCheck(ctx: CanvasRenderingContext2D, cell:number){
    if(!debugEnabled){ debugForceRoundtrip = false; return; }
    const geom = getGeometry(mode);
    const cx0 = canvas.width/2; const cy0 = canvas.height/2;
    let maxErr = 0; let worst: any = null; let sample = 0;
    for(const n of nodes){
      if(n.gx===undefined || n.gy===undefined) continue;
      const xUnits = (n.x - cx0)/cell; const yUnits = (cy0 - n.y)/cell;
      const inv = (geom as any).inverse ? (geom as any).inverse(xUnits, yUnits) : { gx:n.gx, gy:n.gy };
      const err = Math.hypot(inv.gx - (n.gx||0), inv.gy - (n.gy||0));
      if(err>maxErr){ maxErr=err; worst={ id:n.tone.id, gx:n.gx, gy:n.gy, inv, err, xUnits, yUnits }; }
      if(++sample>400) break;
    }
    const dbg = (window as any).__latticeDebug;
    if(dbg){ dbg.lastRoundtrip = { maxErr, worst, sampled: sample, mode, zoom }; }
    const threshold = dbg?.roundtripThreshold ?? 0.05;
    if(debugForceRoundtrip || maxErr > threshold){
      try {
        const dpiMismatch = (window.devicePixelRatio||1) !== dpr;
        console.log('[lattice debug] roundtrip', { maxErr: +maxErr.toFixed(4), worst, threshold, sampled: sample, mode, zoom, dpiMismatch });
      } catch{}
    }
    debugForceRoundtrip = false;
    if(debugLastPick){
      ctx.save();
      ctx.strokeStyle = '#ff0'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(debugLastPick.x, debugLastPick.y, 5, 0, Math.PI*2); ctx.stroke();
      if(debugLastPick.nodeX!=null){
        ctx.strokeStyle = '#f0f';
        ctx.beginPath(); ctx.arc(debugLastPick.nodeX, debugLastPick.nodeY!, 5, 0, Math.PI*2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(debugLastPick.x, debugLastPick.y); ctx.lineTo(debugLastPick.nodeX, debugLastPick.nodeY!); ctx.stroke();
      }
      ctx.restore();
    }
  }
  function logBaselineOnce(){ if(baselineLogged) return; if(frameTimes.length<30) return; const avg = frameTimes.reduce((a,b)=>a+b,0)/frameTimes.length; try { if((window as any).__debugLattice){ console.log('[lattice] baseline', { frames:frameTimes.length, avgMs:avg.toFixed(2), nodeCount:nodes.length }); } } catch {} baselineLogged=true; }
  function draw(){
    const t0 = performance.now();
    const ctx = canvas.getContext('2d')!;
    if(!coll && inputMode!== 'equal-division') { ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,canvas.width,canvas.height); ctx.fillStyle='#0d1428'; ctx.fillRect(0,0,canvas.width,canvas.height); return; }
    const prepared = prepareToneData(coll);
    const hasG2 = prepared? prepared.hasG2 : false;
  const gPrefixes = prepared? prepared.generatorPrefixes : [];
  // Ensure Y axis uses 'offset' by default when only one real generator
  if(gPrefixes.length<=1 && axisYSel!=='offset') axisYSel = 'offset';
  uiHandles.updatePanel(['offset', ...gPrefixes], { mode, inputMode, axisX: axisXSel, axisY: axisYSel, yOffset: yOffsetValue, yOffsetEnabled: axisYSel==='offset', inputEdDivisions, inputEdXStep, inputEdYStep, showExtrap, labelSelection:'ratio' });
  // Treat as single-generator view if Y axis is 'offset' even if additional generators exist
  const effHasG2Local = hasG2 && axisYSel!=='offset';
  refreshLabelDropdown(effHasG2Local);
    // Structural key computation
    const collSig = coll ? (coll.tones.length+':' + (coll.tones[0]?.id||'') + ':' + (coll.tones[coll.tones.length-1]?.id||'')) : 'none';
    const genSig = computeGeneratorSignature(coll);
  const effectiveHasG2 = inputMode==='generator' && hasG2 && axisYSel!=='offset'; // freeze single-gen layout when offset mode active
  const pairGX = axisXSel; const pairGY = axisYSel;
  const structuralKey = [collSig, genSig, inputMode, effectiveHasG2?'g2':'g1', pairGX, pairGY, showExtrap?'ex1':'ex0', inputEdDivisions, inputEdXStep, inputEdYStep, axisYSel==='offset'? ('yoff'+yOffsetValue):'yoff0'].join('|');
    const structuralChanged = structuralKey !== prevStructuralKey;
    if(structuralChanged){ prevStructuralKey = structuralKey; rebuildCount++; layoutVersion++; }
    else if(zoom!==prevZoom){ layoutVersion++; }
    prevZoom = zoom;
    if(!structuralChanged) redrawCount++;
  if(debugEnabled){ console.log('[lattice]', structuralChanged?'rebuild':'redraw', { rebuildCount, redrawCount }); }
    const roots = prepared? prepared.roots : ({} as any); const multi = prepared? prepared.multi : false;
  const { nodes: builtNodes } = drawPipeline({ ctx, canvas, dpr, zoom, mode, geometry:getGeometry(mode), coll, inputMode, showExtrap, extrapLabelMode, edLabelSteps, labelMode, axisX: axisXSel, axisY: axisYSel, inputSingleGen: axisXSel, inputPairX: axisXSel, inputPairY: axisYSel, inputEdDivisions, inputEdXStep, inputEdYStep, offsetSteps: axisYSel==='offset'? yOffsetValue:0, roots, multi, prepared, active });
    nodes = builtNodes;
    lastCellUsed = BASE_CELL * dpr * zoom;
    nodesLayoutVersion = layoutVersion;
    // Debug geometry symmetric sanity (triangular mode only, once per rebuild)
  if(structuralChanged && mode===GeometryMode.Triangular && debugEnabled){
      try {
        const g = getGeometry(mode);
        const a = g.project(1,0); const b = g.project(-1,0);
        const symOk = Math.abs((a.xUnits) - (-b.xUnits)) < 1e-6;
        if(!symOk) console.warn('[lattice] triangular symmetry check failed', a, b);
      } catch {}
    }
  // Debug probes after drawing nodes/highlights
  debugRoundtripCheck(ctx, lastCellUsed);
  const dt = performance.now()-t0; frameTimes.push(dt); logBaselineOnce();
  }

  // Unified pick: map screen -> fractional lattice -> nearest integer (gx,gy) within tolerance then find node.
  function pickToneAt(clientX:number, clientY:number){
    if(nodesLayoutVersion !== layoutVersion) return null;
    const rect = canvas.getBoundingClientRect();
    const xPx = (clientX - rect.left) * dpr;
    const yPx = (clientY - rect.top) * dpr;
    const cell = BASE_CELL * dpr * zoom;
    const cxNow = canvas.width/2; const cyNow = canvas.height/2;
    const geom = getGeometry(mode);
    // Convert to abstract grid units used by geometry.project
    const xUnits = (xPx - cxNow) / cell;
    const yUnits = (cyNow - yPx) / cell; // invert back (since draw used cy - yUnits*cell)
    const inv = geom.inverse(xUnits, yUnits);
    const gxRound = Math.round(inv.gx);
    const gyRound = Math.round(inv.gy);
    // Find closest node with these logical coords (allow multiple tones share coords only unison duplication case)
    let best: Tone | null = null; let bestDist2 = Infinity; let bestNode:any=null;
    for(const n of nodes){
      if(n.gx===gxRound && n.gy===gyRound){
        const dx = xPx - n.x; const dy = yPx - n.y; const d2 = dx*dx+dy*dy;
        if(d2 < bestDist2 && d2 <= (n.r*n.r*2.25)){ best=n.tone; bestDist2=d2; bestNode=n; }
      }
    }
  if(debugEnabled){ debugLastPick = { x:xPx, y:yPx, nodeX: bestNode?.x, nodeY: bestNode?.y, gx:gxRound, gy:gyRound }; }
    return best;
  }
  // Triad plugin state
  let triadActive: string[] = [];
  const triadStop = ()=>{ if(!triadActive.length) return; for(const id of triadActive){ emit('tone/noteOff',{id}); } triadActive=[]; };
  const handleTriadPointerDown = (e: PointerEvent)=>{
    if(e.button!==0) return;
    if(mode!==GeometryMode.Triangular){ return; }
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

  const offScale = on('scale/update', ({ coll: c })=>{ coll=c; requestDraw(); });
  // Track activation sources so that when the virtual 'period' tone is played we also highlight the unison (1/1, id '0').
  // We keep lightweight reference counts so releasing period does not clear an explicitly held unison, and vice‑versa.
  let unisonPlayCount = 0;              // how many overlapping noteOn events for id '0'
  let periodUnisonLinkCount = 0;        // how many active period noteOns are contributing to unison highlight
  function ensureUnisonActive(){ active.add('0'); }
  function maybeRemoveUnison(){ if(unisonPlayCount===0 && periodUnisonLinkCount===0){ active.delete('0'); } }
  const offSel = on('tone/select', ({ id })=>{ active.add(id); requestDraw(); });
  const offOn = on('tone/noteOn', ({ id })=>{
    if(id==='0'){
      unisonPlayCount++; ensureUnisonActive();
    } else if(id==='period'){
      periodUnisonLinkCount++; // highlight both period (even if no node) & unison root
      ensureUnisonActive();
    }
    active.add(id);
    requestDraw();
  });
  const offOff = on('tone/noteOff', ({ id })=>{
    if(id==='0'){
      unisonPlayCount = Math.max(0, unisonPlayCount-1);
      maybeRemoveUnison();
    } else if(id==='period'){
      periodUnisonLinkCount = Math.max(0, periodUnisonLinkCount-1);
      maybeRemoveUnison();
    }
    active.delete(id);
    requestDraw();
  });
  resize(); requestDraw();
  return ()=>{ offScale(); offSel(); offOn(); offOff(); cancelAnimationFrame(raf); if(ro) try { ro.disconnect(); } catch {}; window.removeEventListener('resize', resize); uiHandles.destroy(); canvas.removeEventListener('pointerdown', handleTriadPointerDown, true); window.removeEventListener('pointerup', handleTriadPointerUp); canvas.removeEventListener('pointerleave', handleTriadLeave); detachPointer(); };
}
