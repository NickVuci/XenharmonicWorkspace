import type { ToneCollection, Tone } from '../core/tuning';
import { on, emit } from '../bus';
import { computeLabel, getRootsMeta, isMultiGen } from './shared';
import { extrapolateInterval } from '../domain/extrapolate';
import { drawLabel, drawHighlight, DOT_BASE_R, drawUnisonDot } from './drawUtil';
import { GeometryMode, InputMode, LabelSelection, BASE_CELL, ZOOM_MIN, ZOOM_MAX, ZOOM_STEP, OFFSET_MIN, OFFSET_MAX, ED_DIV_MIN, ED_DIV_MAX, ED_HSTEP_MIN, ED_HSTEP_MAX, LABEL_CELL_THRESHOLD } from './lattice/constants';
import { createLatticeUI } from './lattice/ui';

interface NodeGeom { x:number; y:number; r:number; tone: Tone; gx?:number; gy?:number; }

export function mountLattice(canvas: HTMLCanvasElement){
  let coll: ToneCollection | null = null;
  const active = new Set<string>();
  const dpr = Math.max(1, window.devicePixelRatio||1);
  let mode: GeometryMode = GeometryMode.Square;
  let zoom = 1;
  let nodes: NodeGeom[] = [];
  let labelMode: 'ratio' | 'cents' = 'ratio';
  let axisX = 'g1';
  let axisY = 'g2';
  // UI state (axis selection handled via UI module now)
  let offsetText = '0'; // integer step reference into generated set when single generator (0 = aligned)
  let offsetSteps = 0;  // parsed integer (can be negative)
  let showExtrap = true; // toggle for displaying extrapolated interval info
  let extrapLabelMode: 'ratio' | 'cents' | 'coords' | 'ratio+coords' | 'fullratio' = 'ratio';
  let edLabelSteps = false; // show simple ED step numbers when in equal-division mode
  // Input selection state
  let inputMode: InputMode = 'auto';
  let inputSingleGen = 'g1';
  let inputPairX = 'g1';
  let inputPairY = 'g2';
  let inputEdDivisions = 12;
  let inputEdHorizStep = 1; // horizontal generator step (in ED steps)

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
  // (Legacy input panel functions removed; handled by uiHandles)

  // Axis selectors handled in UI module

  function parseOffset(){
    const v = parseInt(offsetText,10);
    offsetSteps = isFinite(v) ? v : 0;
  if(offsetSteps < OFFSET_MIN) offsetSteps = OFFSET_MIN; if(offsetSteps > OFFSET_MAX) offsetSteps = OFFSET_MAX;
  }
  parseOffset();

  // (Event listeners removed; UI module callbacks drive state)

  function applyLabelSelection(val: LabelSelection){
    if(inputMode==='equal-division'){
      if(val==='ed-steps'){ edLabelSteps = true; extrapLabelMode='cents'; }
      else { edLabelSteps = false; if(val==='ed-cents') extrapLabelMode='cents'; else if(val==='ed-coords') extrapLabelMode='coords'; else if(val==='ed-cents+coords') extrapLabelMode='ratio+coords'; }
      labelMode = (val==='ed-cents'||val==='ed-cents+coords')? 'cents':'ratio';
    } else {
      edLabelSteps = false;
      if(val==='ratio' || val==='cents'){
        labelMode = val as any;
        extrapLabelMode = val as any;
      } else {
        // extended modes: ratio+coords, fullratio, coords
        extrapLabelMode = val as any;
        if(val==='coords') labelMode = 'cents'; // keep numeric for coords-only
        else labelMode = 'ratio';
      }
    }
  }

  function updateLabelDropdown(effectiveHasG2:boolean){
  const sel = uiHandles.root.querySelector<HTMLSelectElement>('select[data-act="label-select"]'); if(!sel) return;
    let opts: {v:string; t:string;}[] = [];
    if(inputMode==='equal-division'){
      opts = [
        {v:'ed-cents', t:'Cents'},
        {v:'ed-steps', t:'Steps'},
        {v:'ed-coords', t:'Coords'},
        {v:'ed-cents+coords', t:'Cents+Coords'}
      ];
    } else if(effectiveHasG2 && showExtrap){
      opts = [ {v:'ratio', t:'Ratio'}, {v:'cents', t:'Cents'}, {v:'coords', t:'Coords'}, {v:'ratio+coords', t:'Ratio+Coords'}, {v:'fullratio', t:'Full Ratio'} ];
    } else {
      opts = [ {v:'ratio', t:'Ratio'}, {v:'cents', t:'Cents'} ];
    }
    const current = sel.value;
    sel.innerHTML = opts.map(o=> `<option value="${o.v}">${o.t}</option>`).join('');
    // choose best match or default
    const preferred = current && opts.some(o=> o.v===current) ? current : opts[0].v;
  sel.value = preferred;
  applyLabelSelection(preferred as LabelSelection);
  }

  function resize(){
    const rect = parent.getBoundingClientRect();
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
    requestDraw();
  }
  window.addEventListener('resize', resize, { passive:true });

  function deriveCoords(t: Tone){
    const parts = t.id.split('-');
    if(parts.length!==2) return { gx: 0, gy: 0 };
    const prefix = parts[0]; const step = parseInt(parts[1],10)||0;
    if(prefix==='g1') return { gx: step, gy: 0 };
    if(prefix==='g2') return { gx: 0, gy: step };
    const m = prefix.match(/^g(\d+)$/); if(m){ const n = parseInt(m[1],10); return { gx: step, gy: step*(n-1) }; }
    return { gx: 0, gy: 0 };
  }

  let raf = 0; function requestDraw(){ cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }

  function draw(){
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = '#0d1428'; ctx.fillRect(0,0,canvas.width,canvas.height);
    nodes = [];
    if(!coll && inputMode!== 'equal-division') return; // allow equal-division lattice without external collection
  const tones = coll? coll.tones.filter(t=> !t.id.startsWith('ed-')) : [];
  const hasG2 = tones.some(t=> t.id.startsWith('g2-'));
  uiHandles.setOffsetVisible(!hasG2);
  if(!hasG2) parseOffset();
  // Gather generator prefixes
  const gPrefixes = Array.from(new Set(tones.map(t=> t.id.split('-')[0]).filter(p=> /^g\d+$/.test(p)))).sort((a,b)=> parseInt(a.slice(1),10)-parseInt(b.slice(1),10));
  uiHandles.updateAxisSelectors(gPrefixes, axisX, axisY);
  uiHandles.updateInputPanel(gPrefixes, {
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
  });

    const cx = canvas.width/2; const cy = canvas.height/2;
    const sqrt3 = Math.sqrt(3);
  const cell = BASE_CELL * dpr * zoom; // base cell size
    // Draw infinite lattice grid covering canvas
  ctx.beginPath(); ctx.lineWidth=1; ctx.strokeStyle = mode===GeometryMode.Square? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.05)';
  if(mode===GeometryMode.Square){
      const colsLeft = Math.ceil(cx / cell)+2, colsRight = Math.ceil((canvas.width-cx)/cell)+2;
      for(let i=-colsLeft;i<=colsRight;i++){ const x = cx + i*cell; ctx.moveTo(x,0); ctx.lineTo(x,canvas.height); }
      const rowsUp = Math.ceil(cy / cell)+2, rowsDown = Math.ceil((canvas.height-cy)/cell)+2;
      for(let j=-rowsUp;j<=rowsDown;j++){ const y = cy + j*cell; ctx.moveTo(0,y); ctx.lineTo(canvas.width,y); }
    } else {
      // Equilateral triangular grid: three families of parallel lines
      const exx = cell, exy = 0;               // a = (1,0)
      const eyx = cell/2, eyy = -cell*sqrt3/2; // b = (1/2,-√3/2)
      // Axial integer coordinate ranges (i,j)
      const N = Math.ceil(canvas.width / cell)+4;
      const M = Math.ceil(canvas.height / (cell*sqrt3/2))+4;
      // Family 1: j constant (vary i)
      for(let j=-M; j<=M; j++){
        const iMin = -N, iMax = N;
        const x1 = cx + (iMin*exx + j*eyx); const y1 = cy + (iMin*exy + j*eyy);
        const x2 = cx + (iMax*exx + j*eyx); const y2 = cy + (iMax*exy + j*eyy);
        ctx.moveTo(x1,y1); ctx.lineTo(x2,y2);
      }
      // Family 2: i constant (vary j)
      for(let i=-N; i<=N; i++){
        const jMin = -M, jMax = M;
        const x1 = cx + (i*exx + jMin*eyx); const y1 = cy + (i*exy + jMin*eyy);
        const x2 = cx + (i*exx + jMax*eyx); const y2 = cy + (i*exy + jMax*eyy);
        ctx.moveTo(x1,y1); ctx.lineTo(x2,y2);
      }
      // Family 3: i + j = k constant (diagonals forming triangles)
      const kMin = -N - M, kMax = N + M;
      for(let k=kMin; k<=kMax; k++){
        // i ranges where j = k - i within [-M, M]
        let iStart = Math.max(-N, k - M);
        let iEnd = Math.min(N, k + M);
        if(iStart > iEnd) continue;
        const jStart = k - iStart;
        const jEnd = k - iEnd;
        const x1 = cx + (iStart*exx + jStart*eyx); const y1 = cy + (iStart*exy + jStart*eyy);
        const x2 = cx + (iEnd*exx + jEnd*eyx); const y2 = cy + (iEnd*exy + jEnd*eyy);
        ctx.moveTo(x1,y1); ctx.lineTo(x2,y2);
      }
    }
    ctx.stroke();

    // Prepare nodes
  const roots = coll? getRootsMeta(coll) : {} as any; const multi = coll? isMultiGen(coll) : false;
    const r = DOT_BASE_R * dpr * Math.min(1.6, Math.max(0.55, cell/70));
    nodes = [];
    const labelFor = (t: Tone) => {
      if(labelMode==='ratio'){
        if(t.ratio){ return `${t.ratio.n}/${t.ratio.d}`; }
        // fallback to generator/g step label for non-ratio
        return computeLabel(t, roots, multi);
      } else { // cents
        const c = t.posCents; // wrapped position
        return (Math.round(c*100)/100).toString() + 'c';
      }
    };
  const rootG1 = roots['g1'] || 0;
    // Determine effective rendering context based on inputMode
    let effectiveHasG2 = hasG2;
    let effectiveSingleGen = 'g1';
    let pairGX = axisX, pairGY = axisY;
    if(inputMode==='single-gen'){
      effectiveHasG2 = false;
      effectiveSingleGen = inputSingleGen;
    } else if(inputMode==='pair-gen'){
      effectiveHasG2 = true;
      pairGX = inputPairX; pairGY = inputPairY;
    } else if(inputMode==='equal-division'){
      effectiveHasG2 = false; // treat as single linear sequence
      effectiveSingleGen = 'ed';
    }
    if(effectiveHasG2){
      updateLabelDropdown(true);
      const pairMode = (gPrefixes.length > 2);
      const usePairSelection = inputMode==='pair-gen' || (pairMode && inputMode==='auto');
  if(showExtrap && coll){
        // Build maps for actual tone chains on selected axes (for playability & highlighting)
        const rootsMeta = roots;
        const mapX = new Map<number, Tone>();
        const mapY = new Map<number, Tone>();
        let unison: Tone | undefined = tones.find(t=> t.id==='0');
        for(const t of tones){
          if(t.id==='0') continue;
            const [pref, stepStr] = t.id.split('-');
            if(!/^g\d+$/.test(pref)) continue;
            if(usePairSelection && pref!==pairGX && pref!==pairGY) continue;
            const stepVal = parseInt(stepStr||'0',10)||0;
            const rootShift = rootsMeta[pref] || 0;
            const rel = stepVal - rootShift;
            if(pref===pairGX) mapX.set(rel, t);
            else if(pref===pairGY) mapY.set(rel, t);
        }
        // Determine lattice bounds (# cells) to cover visible canvas
        const Nx = Math.ceil(canvas.width / (2*cell)) + 2;
        const Ny = Math.ceil(canvas.height / (2*cell)) + 2;
        for(let gy=-Ny; gy<=Ny; gy++){
          for(let gx=-Nx; gx<=Nx; gx++){
            // Skip far off-screen earlier to save work (approx by projected positions)
            const tx = mode===GeometryMode.Square? gx : (gx + 0.5*gy);
            const tyUnits = mode===GeometryMode.Square? gy : (-sqrt3/2)*gy;
            const x = cx + tx*cell; const y = cy - tyUnits*cell;
            if(x < -r || x > canvas.width + r || y < -r || y > canvas.height + r) continue;
            const intervalInfo = extrapolateInterval(coll, gx, gy, pairGX, pairGY);
            if(!intervalInfo) continue;
            // Determine if this lattice point corresponds to an actual provided tone
            let tone: Tone | undefined;
            if(gx===0 && gy===0 && unison){ tone = unison; }
            else if(gy===0){ tone = mapX.get(gx); }
            else if(gx===0){ tone = mapY.get(gy); }
            const isActual = !!tone;
            const drawR = isActual ? r : r*0.55;
            ctx.beginPath(); ctx.arc(x,y,drawR,0,Math.PI*2);
            ctx.fillStyle = isActual ? '#d8e9fa' : '#8ba0b4';
            ctx.fill(); ctx.strokeStyle = isActual? '#1a2533' : '#1a2330'; ctx.lineWidth=1; ctx.stroke();
            if(cell>LABEL_CELL_THRESHOLD){
              let text: string;
              switch(extrapLabelMode){
                case 'ratio':
                  text = intervalInfo.ratio? `${intervalInfo.ratio.n}/${intervalInfo.ratio.d}` : (Math.round(intervalInfo.posCents*100)/100)+'c';
                  break;
                case 'cents':
                  text = (Math.round(intervalInfo.posCents*100)/100)+'c';
                  break;
                case 'coords':
                  text = `${gx},${gy}`;
                  break;
                case 'ratio+coords':
                  { const base = intervalInfo.ratio? `${intervalInfo.ratio.n}/${intervalInfo.ratio.d}` : (Math.round(intervalInfo.posCents*100)/100)+'c'; text = base + ` @${gx},${gy}`; }
                  break;
                case 'fullratio':
                  text = intervalInfo.ratio? `${intervalInfo.ratio.n}/${intervalInfo.ratio.d}` : (Math.round(intervalInfo.posCents*100)/100)+'c';
                  break;
              }
              drawLabel(ctx,{ x, y: y-(drawR+6), text, color: isActual? '#ecf6ff':'#c7d8e9', baseline:'middle'});
            }
            if(isActual && tone){
              nodes.push({ x, y, r: drawR+2, tone, gx, gy });
            } else if(showExtrap){
              // Synthesize extrapolated playable tone
              const centsAbs = intervalInfo.posCents;
              const rootFreq = coll.tones.find(t=> t.id==='0')?.freqHz || 440;
              const freqHz = rootFreq * Math.pow(2, centsAbs/1200);
              const synth: Tone = { id:`x-${gx}_${gy}`, index:0, posCents:centsAbs, cents:centsAbs, freqHz };
              nodes.push({ x, y, r: drawR+2, tone: synth, gx, gy });
            }
          }
        }
      } else {
        // Original rendering of only provided generator tones
        for(const t of tones){
          if(t.id==='0'){
            const x = cx; const y = cy; drawUnisonDot(ctx,{x,y,r}); if(cell>55){ drawLabel(ctx,{x, y: y-(r+6), text: labelFor(t), color:'#d4e6ff', baseline:'middle'}); } nodes.push({ x, y, r: r+2, tone: t, gx:0, gy:0 }); continue;
          }
          const [prefix, stepStr] = t.id.split('-');
          if(!/^g\d+$/.test(prefix)) continue;
          if(pairMode && prefix!==axisX && prefix!==axisY) continue; // show only selected pair when >2
          const stepVal = parseInt(stepStr||'0',10)||0;
          const rootShift = roots[prefix] || 0;
          const rel = stepVal - rootShift;
          let gx=0, gy=0;
          if(pairMode){
            if(prefix===axisX){ gx = rel; gy = 0; }
            else if(prefix===axisY){ gx = 0; gy = rel; }
          } else {
            if(prefix==='g1') gx = rel; else if(prefix==='g2') gy = rel; else gx = rel;
          }
          const tx = mode===GeometryMode.Square? gx : (gx + 0.5*gy);
          const tyUnits = mode===GeometryMode.Square? gy : (-sqrt3/2)*gy;
          const x = cx + tx*cell; const y = cy - tyUnits*cell;
          if(x < -r || x > canvas.width + r || y < -r || y > canvas.height + r) continue;
          ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);
          ctx.fillStyle = prefix==='g1'? '#7aa2ff' : (prefix==='g2'? '#ffb37a' : '#9fb0c9');
          ctx.fill(); ctx.strokeStyle='#17202e'; ctx.lineWidth=1.1; ctx.stroke();
          if(cell>LABEL_CELL_THRESHOLD){ drawLabel(ctx,{ x, y: y-(r+6), text: labelFor(t), color:'#d4e6ff', baseline:'middle'}); }
          nodes.push({ x, y, r: r+2, tone: t, gx, gy });
        }
      }
  } else if(inputMode==='equal-division') {
      updateLabelDropdown(false);
      // Independent equal-division lattice (can exist without external collection)
      const period = 1200; // fixed octave period
  const rootFreq = coll? (coll.tones.find(t=> t.id==='0') || coll.tones[0]).freqHz : 440;
      const stepCents = period / inputEdDivisions;
      // Build canonical tones for one period to enable playback mapping
      const edTones: Tone[] = [];
      for(let k=0;k<inputEdDivisions;k++){
        const pos = k * stepCents; const freqHz = rootFreq * Math.pow(2, pos/1200);
        edTones.push({ id:`ed-${k}`, index:k, posCents:pos, cents:pos, freqHz });
      }
      const edMap = new Map<number,Tone>(); for(const t of edTones) edMap.set(t.index,t);
      const Nx = Math.ceil(canvas.width / (2*cell)) + 2;
      const Ny = Math.ceil(canvas.height / (2*cell)) + 2;
      const rUni = DOT_BASE_R * dpr * Math.min(1.6, Math.max(0.55, cell/70));
      for(let gy=-Ny; gy<=Ny; gy++){
        for(let gx=-Nx; gx<=Nx; gx++){
          // horizontal generator step scaling + offset mixing
          const gxh = gx*inputEdHorizStep + gy*offsetSteps; // horizontal contribution in steps
          const totalSteps = gxh + gy; // combine with vertical primitive step (size 1)
          const posWrapped = ((totalSteps % inputEdDivisions)+inputEdDivisions)%inputEdDivisions;
          const posCents = posWrapped * stepCents;
          const tx = mode===GeometryMode.Square? gx : (gx + 0.5*gy);
          const tyUnits = mode===GeometryMode.Square? gy : (-Math.sqrt(3)/2)*gy;
          const x = cx + tx*cell; const y = cy - tyUnits*cell;
          if(x < -rUni || x > canvas.width + rUni || y < -rUni || y > canvas.height + rUni) continue;
          ctx.beginPath(); ctx.arc(x,y,rUni,0,Math.PI*2);
          ctx.fillStyle = '#b8cee3'; ctx.fill(); ctx.strokeStyle='#142132'; ctx.lineWidth=1; ctx.stroke();
          if(cell>LABEL_CELL_THRESHOLD){
            let text='';
            if(edLabelSteps){
              text = String(posWrapped);
            } else {
              switch(extrapLabelMode){
                case 'ratio':
                case 'fullratio':
                case 'cents':
                  text = (Math.round(posCents*100)/100)+'c'; break;
                case 'coords':
                  text = `${gx},${gy}`; break;
                case 'ratio+coords':
                  text = (Math.round(posCents*100)/100)+'c@'+gx+','+gy; break;
              }
            }
            drawLabel(ctx,{ x, y: y-(rUni+6), text, color:'#e5f3ff', baseline:'middle'});
          }
          const tone = edMap.get(posWrapped) || edTones[0];
          if(tone) nodes.push({ x, y, r: rUni+2, tone, gx, gy });
        }
      }
  } else {
      updateLabelDropdown(false);
      // Single generator mapped lattice
      const targetGen = (inputMode==='single-gen') ? inputSingleGen : 'g1';
      const genTonesArr = tones.filter(t=> t.id==='0' || t.id.startsWith(targetGen+'-'));
      const rootShiftLocal = roots[targetGen] || 0;
      const stepMap = new Map<number, Tone>();
      for(const t of genTonesArr){ if(t.id==='0'){ stepMap.set(0,t); continue; } const k=parseInt(t.id.split('-')[1],10)||0; stepMap.set(k-rootShiftLocal, t); }
      const Nx = Math.ceil(canvas.width / (2*cell)) + 2;
      const Ny = Math.ceil(canvas.height / (2*cell)) + 2;
      for(let gy=-Ny; gy<=Ny; gy++){
        for(let gx=-Nx; gx<=Nx; gx++){
          const gxMapped = gx + gy*offsetSteps;
          const tone = stepMap.get(gxMapped);
          if(!tone) continue;
          const tx = mode===GeometryMode.Square? gx : (gx + 0.5*gy); // keep visual grid stable
          const tyUnits = mode===GeometryMode.Square? gy : (-sqrt3/2)*gy;
          const x = cx + tx*cell; const y = cy - tyUnits*cell;
          if(x < -r || x > canvas.width + r || y < -r || y > canvas.height + r) continue;
          const isUnison = tone.id==='0';
          if(isUnison){ drawUnisonDot(ctx,{x,y,r}); }
          else { ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle='#7aa2ff'; ctx.fill(); ctx.strokeStyle='#17202e'; ctx.lineWidth=1.1; ctx.stroke(); }
          if(cell>LABEL_CELL_THRESHOLD){ drawLabel(ctx,{ x, y: y-(r+6), text: labelFor(tone), color:'#d4e6ff', baseline:'middle'}); }
          nodes.push({ x, y, r: r+2, tone, gx:gxMapped, gy });
        }
      }
    }
    if(inputMode==='equal-division'){
      // Collect active ED step indices; treat '0' (unison) as alias of 'ed-0'
      const stepSet = new Set<number>();
      for(const id of active){
        if(id === '0') { stepSet.add(0); continue; }
        const m = id.match(/^ed-(\d+)$/); if(m){ stepSet.add(parseInt(m[1],10)); }
      }
      if(stepSet.size){
        for(const n of nodes){ const m = n.tone.id.match(/^ed-(\d+)$/); if(m && stepSet.has(parseInt(m[1],10))){ drawHighlight(ctx,{ x:n.x, y:n.y }); } }
      } else {
        for(const id of active){ const n = nodes.find(nn=> nn.tone.id===id); if(n){ drawHighlight(ctx,{ x:n.x, y:n.y }); } }
      }
    } else {
      for(const id of active){ const n = nodes.find(nn=> nn.tone.id===id); if(n){ drawHighlight(ctx, { x:n.x, y:n.y }); } }
    }
  }

  // Picking only for playable tone nodes
  function pick(x:number,y:number){ for(const n of nodes){ const dx=x-n.x, dy=y-n.y; if(dx*dx+dy*dy <= n.r*n.r) return n; } return null; }
  function toCanvas(e: MouseEvent){ const r = canvas.getBoundingClientRect(); return { x:(e.clientX-r.left)*dpr, y:(e.clientY-r.top)*dpr }; }
  let downNode: NodeGeom | null = null;
  let triadActive: string[] = [];
  function playTriad(ids: string[]){
    triadActive = ids;
    for(const id of ids){ const n = nodes.find(nn=> nn.tone.id===id); if(n){ emit('tone/select',{id:n.tone.id}); emit('tone/noteOn',{id:n.tone.id, freqHz:n.tone.freqHz}); } }
  }
  function stopTriad(){ for(const id of triadActive){ emit('tone/noteOff',{id}); } triadActive=[]; }
  canvas.addEventListener('mousedown', e=>{
    if(e.button!==0) return; const {x,y}=toCanvas(e); const n=pick(x,y);
    if(n){ downNode=n; emit('tone/select',{id:n.tone.id}); emit('tone/noteOn',{id:n.tone.id, freqHz: n.tone.freqHz}); return; }
    if(mode===GeometryMode.Triangular){
      const cx = canvas.width/2; const cy = canvas.height/2; const cell = BASE_CELL * dpr * zoom; const sqrt3=Math.sqrt(3);
      const dx = (x - cx)/cell; const gyf = ( (y - cy) / (sqrt3/2*cell) ); const gxf = dx - 0.5*gyf;
      const i = Math.floor(gxf); const j = Math.floor(gyf); const fx = gxf - i; const fy = gyf - j;
      const tri = (fx + fy <= 1) ? [[i,j],[i+1,j],[i,j+1]] : [[i+1,j],[i+1,j+1],[i,j+1]];
      const cornerIds: string[] = [];
      for(const [gxI,gyI] of tri){ const node = nodes.find(nn=> nn.gx===gxI && nn.gy===gyI); if(node){ cornerIds.push(node.tone.id); } }
      const uniq = Array.from(new Set(cornerIds));
      if(uniq.length===3){ playTriad(uniq); }
    }
  });
  window.addEventListener('mouseup', ()=>{ if(downNode){ emit('tone/noteOff',{id:downNode.tone.id}); downNode=null; } if(triadActive.length) stopTriad(); });
  canvas.addEventListener('mouseleave', ()=>{ if(downNode){ emit('tone/noteOff',{id:downNode.tone.id}); downNode=null; } if(triadActive.length) stopTriad(); });

  const offScale = on('scale/update', ({ coll: c })=>{ coll=c; parseOffset(); requestDraw(); });
  const offSel = on('tone/select', ({ id })=>{ active.add(id); requestDraw(); });
  const offOn = on('tone/noteOn', ({ id })=>{ active.add(id); requestDraw(); });
  const offOff = on('tone/noteOff', ({ id })=>{ active.delete(id); requestDraw(); });
  resize(); requestDraw();
  return ()=>{ offScale(); offSel(); offOn(); offOff(); cancelAnimationFrame(raf); window.removeEventListener('resize', resize); uiHandles.destroy(); };
}
