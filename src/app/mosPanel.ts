import { detectMOS, MosCandidate } from '../domain/mos';
import type { ToneCollection, Tone } from '../core/tuning';
import { centsToHz } from '../core/tuning';
import {
  MOS_CONSTANTS,
  MOS_ELEMENT_IDS,
  MOS_TONE_IDS,
  MOS_VIS_MODES,
  MOS_TABLE,
  MOS_HOROGRAM,
  MOS_COLORS,
  MOS_MATH,
  EVENT_TYPES,
  DOM_EVENTS,
  UI_DISPLAY,
} from '../config';

// Build a ToneCollection from a MOS candidate (simple linear mapping)
export function buildMosToneCollection(candidate: MosCandidate, refHz: number = MOS_CONSTANTS.DEFAULT_REF_HZ): ToneCollection {
  const { periodCents, cumulative } = candidate;
  const tones: Tone[] = cumulative.map((pc, i) => {
    const freq = centsToHz(pc, refHz);
    return { id: i === 0 ? MOS_TONE_IDS.ROOT : `${MOS_TONE_IDS.MOS_PREFIX}${i}`, index: i, posCents: pc, cents: pc, freqHz: freq };
  });
  tones.sort((a,b)=> a.posCents - b.posCents || a.id.localeCompare(b.id));
  return { periodCents, tones };
}

export function initMosPanel(deps: { emit(type:string, payload:any):void; on?<T=any>(type:string, handler:(detail:any)=>void): ()=>void; getRefHz(): number; }): void {
  const root = document.getElementById(MOS_ELEMENT_IDS.ROOT); if(!root) return;
  // Displays that mirror main UI inputs (#generatorInput, #periodInput)
  const genSelect = root.querySelector<HTMLSelectElement>(MOS_ELEMENT_IDS.GEN_SELECT)!;
  // Levels input: number of successive MOS levels (candidates) to display; detection expands until this many found.
  const levelInput = root.querySelector<HTMLInputElement>(MOS_ELEMENT_IDS.LEVELS_INPUT)!;
  const tolInput = root.querySelector<HTMLInputElement>(MOS_ELEMENT_IDS.TOLERANCE_INPUT)!;
  const detectBtn = root.querySelector<HTMLButtonElement>(MOS_ELEMENT_IDS.DETECT_BTN)!;
  const buildBtn = root.querySelector<HTMLButtonElement>(MOS_ELEMENT_IDS.BUILD_BTN)!;
  const tableBody = root.querySelector<HTMLTableSectionElement>(MOS_ELEMENT_IDS.TABLE_BODY)!;
  const horoCanvas = root.querySelector<HTMLCanvasElement>(MOS_ELEMENT_IDS.HOROGRAM_CANVAS)!;
  const horoContainer = root.querySelector<HTMLDivElement>(MOS_ELEMENT_IDS.HOROGRAM_CONTAINER)!;
  const visualRegion = root.querySelector<HTMLDivElement>(MOS_ELEMENT_IDS.VISUAL_REGION)!;
  const visModeSel = root.querySelector<HTMLSelectElement>(MOS_ELEMENT_IDS.VIS_MODE_SELECT);
  const ctx = horoCanvas.getContext('2d');

  let current: MosCandidate[] = [];
  let selected: MosCandidate | null = null;
  // Track which selected.cumulative indices currently align with the active scale (via scale/update)
  let matchedIdxs: Set<number> = new Set();
  // Track whether current selection was auto-selected from generator updates
  let autoSelected = false;

  // Utility: modular delta within period (smallest absolute difference)
  function modDelta(period: number, a: number, b: number){
    const p = period;
    let d = (a - b) % p; if(d < -p/2) d += p; if(d > p/2) d -= p; return Math.abs(d);
  }
  function recomputeMatchesFromScale(collLike: { periodCents: number; tones: Array<{ posCents:number }> } | null){
    matchedIdxs.clear();
    if(!selected || !collLike) return;
    const period = selected.periodCents; // assume MOS period; compare within this domain
    const eps = 1.0; // cents tolerance for alignment highlight
    const pts = selected.cumulative;
    // Build a quick list of positions from current scale normalized into [0, period)
    const tonePos = collLike.tones.map(t=> ((t.posCents % period) + period) % period);
    for(let i=0;i<pts.length;i++){
      const pc = ((pts[i] % period) + period) % period;
      // Check any tone within eps (mod period)
      for(const tp of tonePos){ if(modDelta(period, pc, tp) <= eps){ matchedIdxs.add(i); break; } }
    }
  }

  function formatPatternCounts(c: MosCandidate){
    if((c as any).isEqualDivision){
      // Display ED[period] using integer period cents for clarity
      const per = Math.round(c.periodCents);
      return `ED[${per}c]`;
    }
    return `L${c.lCount} s${c.sCount}`;
  }
  function render(){
  renderHorogram();
  const levelLimit = Math.max(1, parseInt(levelInput.value,10)||1);
  const ordered = [...current]; // current already sorted by length asc
  const visible = ordered.slice(0, levelLimit);
  tableBody.innerHTML = visible.map((c, idx)=>{
      const sel = selected && selected.id===c.id;
      const base = [`<td style="padding:${MOS_TABLE.CELL_PADDING};">${idx+1}</td>`,
        `<td style="padding:${MOS_TABLE.CELL_PADDING};">${c.length}</td>`,
        `<td style="padding:${MOS_TABLE.CELL_PADDING}; font-family:monospace;">${formatPatternCounts(c)}</td>`];
      if((c as any).isEqualDivision){
        base.push(`<td colspan="2" style="padding:${MOS_TABLE.CELL_PADDING};">${c.largeSize.toFixed(2)}c</td>`);
      } else {
        base.push(`<td style="padding:${MOS_TABLE.CELL_PADDING};">${c.largeSize.toFixed(2)}</td>`);
        base.push(`<td style="padding:${MOS_TABLE.CELL_PADDING};">${c.smallSize.toFixed(2)}</td>`);
      }
      return `<tr data-id="${c.id}" style="cursor:${MOS_TABLE.CURSOR}; background:${sel?MOS_TABLE.SELECTED_BG:MOS_TABLE.DEFAULT_BG};">${base.join('')}</tr>`;
    }).join('');
    tableBody.querySelectorAll('tr').forEach(tr=>{
      tr.addEventListener('click', ()=>{
        const id = tr.getAttribute('data-id');
        selected = current.find(c=> c.id===id) || null;
  autoSelected = false; // manual selection overrides auto
        buildBtn.disabled = !selected;
        // Immediately render this MOS on the main views
        if(selected){
          // Sync generator steps input to this MOS length (k tones => steps = k-1)
          try { const stepsEl = document.querySelector<HTMLInputElement>('#steps'); if(stepsEl) stepsEl.value = String(Math.max(0, selected.length - 1)); } catch{}
          const refHz = deps.getRefHz();
          const coll = buildMosToneCollection(selected, refHz);
          deps.emit(EVENT_TYPES.SCALE_UPDATE, { coll, params: { source:'mos', candidate: selected } });
          // Recompute matches using this new scale (will typically light all)
          recomputeMatchesFromScale(coll as any);
        }
        render();
      });
    });
  }
  function resizeHorogram(){
    if(!ctx) return;
    const rect = horoCanvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    horoCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
    horoCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.scale(dpr, dpr);
  }
  function renderHorogram(){
    if(!ctx) return;
    const mode = visModeSel?.value || MOS_VIS_MODES.GRAPH;
    resizeHorogram();
    const W = horoCanvas.clientWidth;
    const H = horoCanvas.clientHeight;
    ctx.clearRect(0,0,W,H);
  // flat background to match app
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(MOS_HOROGRAM.BG_CSS_VAR) || MOS_HOROGRAM.FALLBACK_BG;
  ctx.fillRect(0,0,W,H);
    if(!current.length || mode===MOS_VIS_MODES.NONE) return;
    const levelLimit = Math.max(1, parseInt(levelInput.value,10)||1);
    const drawSet = [...current].slice(0, levelLimit);
    if(mode===MOS_VIS_MODES.GRAPH){
      // Evenly spaced horizontal rows by level index (not by candidate length)
      const ordered = [...drawSet].sort((a,b)=> a.length - b.length); // level order
      const levelCount = ordered.length || 1;
      const rowH = H / levelCount;
      const period = ordered[0].periodCents || MOS_CONSTANTS.DEFAULT_REF_HZ; // Note: this should likely be 1200, will preserve existing logic
      if(period > MOS_HOROGRAM.MIN_PERIOD_FOR_GRID){
        ctx.strokeStyle = MOS_HOROGRAM.GRID_COLOR; ctx.lineWidth = MOS_HOROGRAM.GRID_WIDTH; ctx.beginPath();
        for(let c=0;c<=period;c+=MOS_HOROGRAM.GRID_SPACING){ const x = (c/period)*W; ctx.moveTo(x,0); ctx.lineTo(x,H); }
        ctx.stroke();
      }
      // First pass: non-selected
      for(let i=0;i<ordered.length;i++){
        const cand = ordered[i];
        if(selected && cand.id===selected.id) continue;
        const yMid = i * rowH + rowH/2;
        const pts = cand.cumulative;
        const dev = cand.deviationSummary.max;
        const hue = MOS_COLORS.DEFAULT_HUE; const sat = MOS_COLORS.DEFAULT_SAT; const light = Math.max(MOS_COLORS.DEFAULT_LIGHT_MIN, MOS_COLORS.DEFAULT_LIGHT_MAX - Math.min(30, dev*MOS_COLORS.DEVIATION_COLOR_FACTOR));
        const r = Math.max(MOS_HOROGRAM.MIN_POINT_RADIUS, Math.min(MOS_HOROGRAM.MAX_POINT_RADIUS, MOS_HOROGRAM.POINT_RADIUS_FACTOR/period));
        ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
        for(const pc of pts){ const x = (pc/period)*W; ctx.beginPath(); ctx.arc(x, yMid, r, 0, MOS_MATH.FULL_CIRCLE); ctx.fill(); }
      }
  // Second pass: selected (on top)
    if(selected){
        const selId = selected.id;
        const cand = ordered.find(c=> c.id===selId);
        if(cand){
          const yMid = (ordered.indexOf(cand)) * rowH + rowH/2;
          const pts = cand.cumulative;
          const dev = cand.deviationSummary.max;
      const hue = MOS_COLORS.SELECTED_HUE; const sat = MOS_COLORS.SELECTED_SAT; const light = MOS_COLORS.SELECTED_LIGHT;
      const rBase = Math.max(MOS_HOROGRAM.MIN_POINT_RADIUS, Math.min(MOS_HOROGRAM.MAX_POINT_RADIUS, MOS_HOROGRAM.POINT_RADIUS_FACTOR/period));
      const r = rBase * MOS_HOROGRAM.SELECTED_RADIUS_MULT;
          ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
  for(let i=0;i<pts.length;i++){ const pc = pts[i]; const x = (pc/period)*W; const hit = matchedIdxs.has(i); ctx.beginPath(); ctx.arc(x, yMid, r * (hit? 1.25:1), 0, MOS_MATH.FULL_CIRCLE); ctx.fill(); ctx.strokeStyle= hit? '#8aff9a' : MOS_COLORS.SELECTED_STROKE; ctx.lineWidth= hit? (MOS_COLORS.SELECTED_STROKE_WIDTH*1.6) : MOS_COLORS.SELECTED_STROKE_WIDTH; ctx.beginPath(); ctx.arc(x,yMid,(r+MOS_COLORS.SELECTED_STROKE_WIDTH) * (hit?1.25:1),0,MOS_MATH.FULL_CIRCLE); ctx.stroke(); }
        }
      }
      return;
    }
    if(mode===MOS_VIS_MODES.HOROGRAM){
      // Radial horogram: evenly spaced concentric rings by level index
      const ordered = [...drawSet].sort((a,b)=> a.length - b.length);
      const period = ordered[0].periodCents || MOS_CONSTANTS.DEFAULT_REF_HZ; // Note: preserving existing logic, likely should be 1200
      const cx = W/2; const cy = H/2; const maxR = Math.min(W,H)/2 - MOS_HOROGRAM.RING_BORDER_PADDING;
      const minR = Math.min(MOS_HOROGRAM.MIN_RING_RADIUS, maxR*MOS_HOROGRAM.RING_RADIUS_SCALE);
      const levelCount = ordered.length || 1;
      function radiusForIndex(i: number){ if(levelCount===1) return (minR+maxR)/2; const t = i/(levelCount-1); return minR + t*(maxR - minR); }
      ctx.strokeStyle = MOS_HOROGRAM.RING_STROKE_COLOR; ctx.lineWidth = MOS_HOROGRAM.RING_STROKE_WIDTH;
      for(let i=0;i<ordered.length;i++){
        const r = radiusForIndex(i); ctx.beginPath(); ctx.arc(cx, cy, r, 0, MOS_MATH.FULL_CIRCLE); ctx.stroke();
      }
      // Non-selected levels' points
      const uniformPointR = MOS_HOROGRAM.UNIFORM_POINT_RADIUS; // uniform point radius for all rings / selections
      for(let i=0;i<ordered.length;i++){
        const cand = ordered[i];
        if(selected && cand.id===selected.id) continue;
        const r = radiusForIndex(i);
        const pts = cand.cumulative;
        const dev = cand.deviationSummary.max;
        const hue = MOS_COLORS.DEFAULT_HUE; const sat = MOS_COLORS.HORO_DEFAULT_SAT; const light = Math.max(MOS_COLORS.HORO_LIGHT_MIN, MOS_COLORS.HORO_LIGHT_MAX - Math.min(MOS_COLORS.HORO_LIGHT_MIN, dev*MOS_COLORS.HORO_DEVIATION_FACTOR));
        const pointR = uniformPointR;
        ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
        for(const pc of pts){
          // Adjusted: set angle so increasing pc maps to clockwise (inverted from prior behavior) 
          const ang = (pc/period)*MOS_MATH.FULL_CIRCLE + MOS_MATH.ANGLE_OFFSET; // 0 at top, positive pc advances clockwise via flipped interpretation
          const x = cx + Math.cos(ang)*r; const y = cy + Math.sin(ang)*r;
          ctx.beginPath(); ctx.arc(x,y,pointR,0,MOS_MATH.FULL_CIRCLE); ctx.fill();
        }
      }
      // Selected level points last
      if(selected){
        const selId = selected.id; const idx = ordered.findIndex(c=> c.id===selId);
        if(idx>=0){
          const cand = ordered[idx];
          const r = radiusForIndex(idx);
          const pts = cand.cumulative;
          const hue = MOS_COLORS.SELECTED_HUE; const sat = MOS_COLORS.SELECTED_SAT; const light = MOS_COLORS.HORO_SELECTED_LIGHT;
          const pointR = uniformPointR; // same size as others (highlight via color + stroke only)
          ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
          for(let i=0;i<pts.length;i++){
            const pc = pts[i];
            const ang = (pc/period)*MOS_MATH.FULL_CIRCLE + MOS_MATH.ANGLE_OFFSET; // clockwise orientation after inversion
            const x = cx + Math.cos(ang)*r; const y = cy + Math.sin(ang)*r;
            const hit = matchedIdxs.has(i);
            ctx.beginPath(); ctx.arc(x,y, pointR * (hit? 1.25:1),0,MOS_MATH.FULL_CIRCLE); ctx.fill();
            ctx.strokeStyle = hit? '#8aff9a' : MOS_COLORS.SELECTED_STROKE; ctx.lineWidth = hit? (MOS_COLORS.SELECTED_STROKE_WIDTH*1.6) : MOS_COLORS.SELECTED_STROKE_WIDTH; ctx.beginPath(); ctx.arc(x,y,(pointR+1) * (hit?1.25:1),0,MOS_MATH.FULL_CIRCLE); ctx.stroke();
          }
        }
      }
      return;
    }
  }

  function collectGeneratorInputs(): HTMLInputElement[]{
    const base: HTMLInputElement[] = [];
    const primary = document.getElementById(MOS_ELEMENT_IDS.GENERATOR_INPUT) as HTMLInputElement | null; if(primary) base.push(primary);
    const g2Wrap = document.getElementById(MOS_ELEMENT_IDS.GEN2_WRAP);
    const gen2 = document.getElementById(MOS_ELEMENT_IDS.GENERATOR2_INPUT) as HTMLInputElement | null; if(g2Wrap && g2Wrap.style.display!==UI_DISPLAY.NONE && gen2) base.push(gen2);
    // dynamic generators (id pattern generator{N}Input inside #extra-generators)
    const extra = document.querySelectorAll(`#${MOS_ELEMENT_IDS.EXTRA_GENERATORS} input[type="text"][id^="generator"]`);
    extra.forEach(el=>{ if(el instanceof HTMLInputElement) base.push(el); });
    return base;
  }
  function ensureGenOptions(){
    const inputs = collectGeneratorInputs();
    const prev = genSelect.value || 'g1';
    const desired = inputs.map((_inp, idx)=> `g${idx+1}`);
    // Only rebuild if counts/order changed
    const currentVals = Array.from(genSelect.querySelectorAll('option')).map(o=> o.value);
    let changed = currentVals.length !== desired.length || currentVals.some((v,i)=> v!==desired[i]);
    if(!changed) return; // no rebuild required
    genSelect.innerHTML = desired.map(v=> `<option value="${v}">${v}</option>`).join('');
    if(desired.includes(prev)) genSelect.value = prev; else genSelect.value = 'g1';
  }
  function getSelectedGeneratorValue(): string {
    const idx = parseInt(genSelect.value.slice(1),10)-1; // g1 -> 0
    const inputs = collectGeneratorInputs();
    const inp = inputs[idx];
    return inp ? inp.value.trim() : (inputs[0]?.value.trim() || MOS_CONSTANTS.DEFAULT_GENERATOR);
  }
  function currentPeriod(): string { const el = document.getElementById(MOS_ELEMENT_IDS.PERIOD_INPUT) as HTMLInputElement | null; return el? el.value.trim() : MOS_CONSTANTS.DEFAULT_PERIOD; }
  ensureGenOptions();
  genSelect.addEventListener(DOM_EVENTS.CHANGE, ()=>{ runDetect(); });

  // Auto-detect logic with small debounce to avoid excessive recomputes while typing/dragging
  let autoTimer: number | undefined; // retained in case we reintroduce debounce on text inputs
  function runDetect(){
    try {
      const levelLimit = Math.max(1, parseInt(levelInput.value,10)||1);
      const tol = parseFloat(tolInput.value);
      // Incrementally increase maxSteps until we have desired number of candidates or hit cap.
      let maxSteps = MOS_CONSTANTS.INITIAL_MAX_STEPS;
      let candidates: MosCandidate[] = [];
      const filtered: MosCandidate[] = [];
      while(maxSteps <= MOS_CONSTANTS.MAX_DETECTION_CAP && filtered.length < levelLimit){
        candidates = detectMOS({ generator: getSelectedGeneratorValue(), period: currentPeriod(), maxSteps, toleranceCents: tol });
        // Filter rule: keep equal divisions, all length<=2, and unbalanced two-step (L!=s)
        for(const c of candidates){
          if(filtered.some(f=> f.id===c.id)) continue; // avoid duplicates
          const any: any = c as any;
            if(any.isEqualDivision || c.length <=2 || c.lCount !== c.sCount){
              filtered.push(c);
              if(filtered.length >= levelLimit) break;
            }
        }
        if(filtered.length >= levelLimit || maxSteps >= MOS_CONSTANTS.MAX_DETECTION_CAP) break;
        maxSteps++;
      }
      current = filtered;
      if(!selected || !current.some(c=> c.id===selected!.id)){ selected = null; buildBtn.disabled = true; }
      render();
    } catch (e){ /* swallow during live typing */ }
  }
  // High-frequency updates: generatorSlider -> immediate detect; others debounced
  const genSlider = document.getElementById(MOS_ELEMENT_IDS.GENERATOR_SLIDER);
  if(genSlider){ genSlider.addEventListener(DOM_EVENTS.INPUT, ()=>{ runDetect(); }); }
  // Listen to any generator inputs + period
  const observerTargets = [MOS_ELEMENT_IDS.GENERATOR_INPUT,MOS_ELEMENT_IDS.GENERATOR2_INPUT,MOS_ELEMENT_IDS.PERIOD_INPUT];
  observerTargets.forEach(id=>{ const el = document.getElementById(id) as HTMLElement | null; if(!el) return; el.addEventListener(DOM_EVENTS.INPUT, ()=>{ runDetect(); }); el.addEventListener(DOM_EVENTS.CHANGE, ()=>{ runDetect(); }); });
  // Dynamic extra generators container
  const extraWrap = document.getElementById(MOS_ELEMENT_IDS.EXTRA_GENERATORS); if(extraWrap){
    extraWrap.addEventListener(DOM_EVENTS.INPUT, (e)=>{ if((e.target as HTMLElement).tagName==='INPUT'){ runDetect(); } });
    // Observe dynamic generator additions/removals
    const mo = new MutationObserver(()=>{ ensureGenOptions(); runDetect(); });
    mo.observe(extraWrap, { childList:true, subtree:false });
  }
  // Observe display toggle for second generator (id stable but style changes)
  const g2Wrap = document.getElementById(MOS_ELEMENT_IDS.GEN2_WRAP);
  if(g2Wrap){
    const ro = new MutationObserver(()=>{ ensureGenOptions(); runDetect(); });
    ro.observe(g2Wrap, { attributes:true, attributeFilter:['style'] });
  }
  // If view checkbox toggled on after being off, refresh
  const mosChk = document.getElementById(MOS_ELEMENT_IDS.VIEW_MOS_CHECKBOX) as HTMLInputElement | null;
  if(mosChk){ mosChk.addEventListener(DOM_EVENTS.CHANGE, ()=>{ if(mosChk.checked){ ensureGenOptions(); runDetect(); } }); }

  detectBtn.addEventListener(DOM_EVENTS.CLICK, ()=>{ selected = null; buildBtn.disabled = true; runDetect(); });
  levelInput.addEventListener(DOM_EVENTS.INPUT, ()=>{ runDetect(); });

  buildBtn.addEventListener(DOM_EVENTS.CLICK, ()=>{
    if(!selected) return; const refHz = deps.getRefHz();
  autoSelected = false; // manual action
  // Sync generator steps input to this MOS length (k tones => steps = k-1)
  try { const stepsEl = document.querySelector<HTMLInputElement>('#steps'); if(stepsEl) stepsEl.value = String(Math.max(0, selected.length - 1)); } catch{}
    const coll = buildMosToneCollection(selected, refHz);
    deps.emit(EVENT_TYPES.SCALE_UPDATE, { coll, params: { source:'mos', candidate: selected } });
  recomputeMatchesFromScale(coll as any);
  renderHorogram();
  });

  if(visModeSel){
    visModeSel.addEventListener(DOM_EVENTS.CHANGE, ()=>{
      const mode = visModeSel.value;
  const show = mode !== MOS_VIS_MODES.NONE;
  horoContainer.style.display = show ? UI_DISPLAY.DEFAULT : UI_DISPLAY.NONE;
  visualRegion.style.display = show ? UI_DISPLAY.DEFAULT : UI_DISPLAY.NONE;
  renderHorogram();
    });
  }

  // Initial auto-detect so table populates immediately
  runDetect();
  // Redraw horogram on resize
  window.addEventListener('resize', ()=> renderHorogram());

  // Subscribe to scale updates to recompute alignment highlights
  try {
    const off = deps.on ? deps.on(EVENT_TYPES.SCALE_UPDATE as any, ({ coll, params }: any)=>{
      // Recompute highlight matches for current selection
      recomputeMatchesFromScale(coll);
      // If the generator scale (non-MOS source) currently forms a MOS at its step count, auto-select/highlight it
      try {
        if(params && params.source !== 'mos' && typeof params.steps === 'number'){
          const targetLen = Math.max(2, (params.steps|0) + 1); // steps + unison
          // Detect for the currently chosen generator & period
          const candidates = detectMOS({ generator: getSelectedGeneratorValue(), period: currentPeriod(), maxSteps: targetLen });
          const hit = candidates.find(c=> c.length === targetLen);
          if(hit){
            // Ensure it appears in our current list for table/horogram
            if(!current.some(c=> c.id===hit.id)){
              current.push(hit);
              current.sort((a,b)=> a.length - b.length || a.id.localeCompare(b.id));
            }
            selected = hit;
            autoSelected = true;
            buildBtn.disabled = false;
            render();
          } else {
            // No MOS at this step count: if current selection was auto, deactivate it
            if(autoSelected){
              selected = null;
              autoSelected = false;
              matchedIdxs.clear();
              buildBtn.disabled = true;
              render();
            }
          }
        }
      } catch{}
      // If no selection state changed above, still refresh the horogram highlights
      if(selected){ renderHorogram(); }
    }) : null;
    // Note: no explicit cleanup hook as panel persists for app lifetime
  } catch{}
}
