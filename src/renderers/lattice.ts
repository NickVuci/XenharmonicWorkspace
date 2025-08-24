import type { ToneCollection, Tone } from '../core/tuning';
import { on, emit } from '../bus';
import { computeLabel, getRootsMeta, isMultiGen } from './shared';
import { extrapolateInterval } from '../domain/extrapolate';
import { drawLabel, drawHighlight, DOT_BASE_R, drawUnisonDot } from './drawUtil';

interface NodeGeom { x:number; y:number; r:number; tone: Tone; }

export function mountLattice(canvas: HTMLCanvasElement){
  let coll: ToneCollection | null = null;
  const active = new Set<string>();
  const dpr = Math.max(1, window.devicePixelRatio||1);
  let mode: 'square' | 'triangular' = 'square';
  let zoom = 1;
  let nodes: NodeGeom[] = [];
  let labelMode: 'ratio' | 'cents' = 'ratio';
  let axisX = 'g1';
  let axisY = 'g2';
  let axisWrap: HTMLDivElement | null = null;
  let offsetText = '0'; // integer step reference into generated set when single generator (0 = aligned)
  let offsetSteps = 0;  // parsed integer (can be negative)
  let showExtrap = true; // toggle for displaying extrapolated interval info
  let extrapLabelMode: 'ratio' | 'cents' | 'coords' | 'ratio+coords' | 'fullratio' = 'ratio';

  const parent = canvas.parentElement || document.body;
  if(getComputedStyle(parent).position === 'static'){ parent.style.position='relative'; }
  const ui = document.createElement('div');
  ui.style.position='absolute'; ui.style.top='6px'; ui.style.right='6px'; ui.style.display='flex'; ui.style.alignItems='center'; ui.style.gap='4px'; ui.style.zIndex='10';
  ui.innerHTML = `
    <button data-act="zoom-out" style="width:26px;height:26px;background:#1d2b46;color:#fff;border:1px solid #33485f;border-radius:4px;cursor:pointer">−</button>
    <button data-act="zoom-in" style="width:26px;height:26px;background:#1d2b46;color:#fff;border:1px solid #33485f;border-radius:4px;cursor:pointer">+</button>
    <button data-act="mode" style="height:26px;padding:0 6px;background:#263b5d;color:#fff;border:1px solid #33485f;border-radius:4px;cursor:pointer;font-size:11px" title="Toggle lattice geometry">Sq</button>
    <div style="display:flex;align-items:center;gap:2px;">
      <button data-act="offset-dec" title="Decrease offset" style="width:20px;height:26px;background:#1a2538;color:#9fc3ff;border:1px solid #33485f;border-radius:4px;cursor:pointer;">▾</button>
      <input data-act="offset" type="number" step="1" min="-64" max="64" value="0" title="Vertical offset step (only no 2nd generator, 0=center)" style="height:26px;width:52px;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;padding:0 4px;font-size:11px;text-align:center" />
      <button data-act="offset-inc" title="Increase offset" style="width:20px;height:26px;background:#1a2538;color:#9fc3ff;border:1px solid #33485f;border-radius:4px;cursor:pointer;">▴</button>
    </div>
    <button data-act="labelmode" style="height:26px;padding:0 6px;background:#1d2b46;color:#d8ecff;border:1px solid #33485f;border-radius:4px;cursor:pointer;font-size:11px" title="Toggle label mode (ratio / cents)">R</button>
  <button data-act="extrap" style="height:26px;padding:0 6px;background:#1d2b46;color:#cfe6ff;border:1px solid #33485f;border-radius:4px;cursor:pointer;font-size:11px" title="Toggle extrapolated interval grid">Ex</button>
  <button data-act="extrap-labelmode" style="height:26px;padding:0 6px;background:#1d2b46;color:#d8ecff;border:1px solid #33485f;border-radius:4px;cursor:pointer;font-size:11px" title="Cycle extrapolated label mode (ratio / cents / coords / ratio+coords / fullratio)">XR</button>
  `;
  parent.appendChild(ui);

  function ensureAxisSelectors(gPrefixes: string[]){
    const need = gPrefixes.length > 2;
    if(!need){ if(axisWrap){ axisWrap.style.display='none'; } return; }
    if(!axisWrap){
      axisWrap = document.createElement('div');
      axisWrap.style.cssText = 'position:absolute; top:40px; right:6px; display:flex; flex-direction:column; gap:4px; background:#101a2b; padding:6px 8px; border:1px solid #2a3b52; border-radius:6px; z-index:11; backdrop-filter:blur(4px);';
      axisWrap.innerHTML = `
        <label style="display:flex;align-items:center;gap:4px;font:11px sans-serif;color:#b7c9e6;">X
          <select data-act="axis-x" style="background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:22px;font-size:11px;"></select>
        </label>
        <label style="display:flex;align-items:center;gap:4px;font:11px sans-serif;color:#b7c9e6;">Y
          <select data-act="axis-y" style="background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:22px;font-size:11px;"></select>
        </label>`;
      parent.appendChild(axisWrap);
      axisWrap.addEventListener('change', e=>{
        const sel = e.target as HTMLSelectElement;
        if(sel.getAttribute('data-act')==='axis-x'){ axisX = sel.value; if(axisX===axisY){ axisY = gPrefixes.find(g=> g!==axisX) || axisY; } }
        else if(sel.getAttribute('data-act')==='axis-y'){ axisY = sel.value; if(axisY===axisX){ axisX = gPrefixes.find(g=> g!==axisY) || axisX; } }
        refreshAxisSelects(gPrefixes);
        requestDraw();
      });
    }
    axisWrap.style.display='flex';
    refreshAxisSelects(gPrefixes);
  }

  function refreshAxisSelects(gPrefixes: string[]){
    if(!axisWrap) return;
  const sx = axisWrap.querySelector('select[data-act="axis-x"]') as HTMLSelectElement | null;
  const sy = axisWrap.querySelector('select[data-act="axis-y"]') as HTMLSelectElement | null;
    // Preserve current selections if still present, else default
    if(!gPrefixes.includes(axisX)) axisX = gPrefixes[0];
    if(!gPrefixes.includes(axisY) || axisY===axisX){ axisY = gPrefixes.find(g=> g!==axisX) || gPrefixes[0]; }
  const mkOpts = (sel: HTMLSelectElement | null, current: string)=>{ if(!sel) return; sel.innerHTML = gPrefixes.map(g=> `<option value="${g}" ${g===current? 'selected':''}>${g}</option>`).join(''); };
  mkOpts(sx, axisX); mkOpts(sy, axisY);
  }

  function parseOffset(){
    const v = parseInt(offsetText,10);
    offsetSteps = isFinite(v) ? v : 0;
    if(offsetSteps < -128) offsetSteps = -128; if(offsetSteps > 128) offsetSteps = 128;
  }
  parseOffset();

  ui.addEventListener('click', e=>{
    const b = (e.target as HTMLElement).closest('button'); if(!b) return;
    const act = b.getAttribute('data-act');
  if(act==='zoom-in'){ zoom = Math.min(4, zoom * 1.25); requestDraw(); }
  else if(act==='zoom-out'){ zoom = Math.max(0.4, zoom / 1.25); requestDraw(); }
  else if(act==='mode'){ mode = mode==='square' ? 'triangular' : 'square'; (b as HTMLButtonElement).textContent = mode==='square' ? 'Sq' : 'Tri'; requestDraw(); }
  else if(act==='offset-inc'){ const inp = ui.querySelector<HTMLInputElement>('input[data-act="offset"]'); if(inp){ inp.value = String(parseInt(inp.value||'0',10)+1); offsetText=inp.value; parseOffset(); requestDraw(); } }
  else if(act==='offset-dec'){ const inp = ui.querySelector<HTMLInputElement>('input[data-act="offset"]'); if(inp){ inp.value = String(parseInt(inp.value||'0',10)-1); offsetText=inp.value; parseOffset(); requestDraw(); } }
  else if(act==='labelmode'){ labelMode = labelMode==='ratio' ? 'cents' : 'ratio'; (b as HTMLButtonElement).textContent = labelMode==='ratio' ? 'R' : 'C'; requestDraw(); }
  else if(act==='extrap'){ showExtrap = !showExtrap; (b as HTMLButtonElement).style.opacity = showExtrap ? '1' : '0.45'; requestDraw(); }
  else if(act==='extrap-labelmode'){
    extrapLabelMode = extrapLabelMode==='ratio'? 'cents' : extrapLabelMode==='cents'? 'coords' : extrapLabelMode==='coords'? 'ratio+coords' : extrapLabelMode==='ratio+coords'? 'fullratio' : 'ratio';
    (b as HTMLButtonElement).textContent = extrapLabelMode==='ratio'? 'XR' : extrapLabelMode==='cents'? 'XC' : extrapLabelMode==='coords'? 'XG' : extrapLabelMode==='ratio+coords'? 'XR+' : 'XF';
    requestDraw();
  }
  });
  ui.addEventListener('change', e=>{
    const inp = (e.target as HTMLElement).closest('input[data-act="offset"]') as HTMLInputElement | null;
  if(inp){ offsetText = inp.value.trim() || '0'; parseOffset(); requestDraw(); }
  });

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
    if(!coll) return;
  const tones = coll.tones.filter(t=> !t.id.startsWith('ed-'));
  const hasG2 = tones.some(t=> t.id.startsWith('g2-'));
  const offsetInp = ui.querySelector<HTMLInputElement>('input[data-act="offset"]')!;
  offsetInp.style.display = hasG2 ? 'none' : '';
  if(!hasG2) parseOffset();
  // Gather generator prefixes
  const gPrefixes = Array.from(new Set(tones.map(t=> t.id.split('-')[0]).filter(p=> /^g\d+$/.test(p)))).sort((a,b)=> parseInt(a.slice(1),10)-parseInt(b.slice(1),10));
  ensureAxisSelectors(gPrefixes);

    const cx = canvas.width/2; const cy = canvas.height/2;
    const sqrt3 = Math.sqrt(3);
    const cell = 70 * dpr * zoom; // base cell size
    // Draw infinite lattice grid covering canvas
    ctx.beginPath(); ctx.lineWidth=1; ctx.strokeStyle = mode==='square'? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.05)';
    if(mode==='square'){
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
    const roots = getRootsMeta(coll); const multi = isMultiGen(coll);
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
    if(hasG2){
      const pairMode = (gPrefixes.length > 2);
      if(showExtrap){
        // Build maps for actual tone chains on selected axes (for playability & highlighting)
        const rootsMeta = roots;
        const mapX = new Map<number, Tone>();
        const mapY = new Map<number, Tone>();
        let unison: Tone | undefined = tones.find(t=> t.id==='0');
        for(const t of tones){
          if(t.id==='0') continue;
            const [pref, stepStr] = t.id.split('-');
            if(!/^g\d+$/.test(pref)) continue;
            if(pairMode && pref!==axisX && pref!==axisY) continue;
            const stepVal = parseInt(stepStr||'0',10)||0;
            const rootShift = rootsMeta[pref] || 0;
            const rel = stepVal - rootShift;
            if(pref===axisX) mapX.set(rel, t);
            else if(pref===axisY) mapY.set(rel, t);
        }
        // Determine lattice bounds (# cells) to cover visible canvas
        const Nx = Math.ceil(canvas.width / (2*cell)) + 2;
        const Ny = Math.ceil(canvas.height / (2*cell)) + 2;
        for(let gy=-Ny; gy<=Ny; gy++){
          for(let gx=-Nx; gx<=Nx; gx++){
            // Skip far off-screen earlier to save work (approx by projected positions)
            const tx = mode==='square'? gx : (gx + 0.5*gy);
            const tyUnits = mode==='square'? gy : (-sqrt3/2)*gy;
            const x = cx + tx*cell; const y = cy - tyUnits*cell;
            if(x < -r || x > canvas.width + r || y < -r || y > canvas.height + r) continue;
            const intervalInfo = extrapolateInterval(coll, gx, gy, axisX, axisY);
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
            if(cell>55){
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
            if(isActual && tone){ nodes.push({ x, y, r: drawR+2, tone }); }
          }
        }
      } else {
        // Original rendering of only provided generator tones
        for(const t of tones){
          if(t.id==='0'){
            const x = cx; const y = cy; drawUnisonDot(ctx,{x,y,r}); if(cell>55){ drawLabel(ctx,{x, y: y-(r+6), text: labelFor(t), color:'#d4e6ff', baseline:'middle'}); } nodes.push({ x, y, r: r+2, tone: t }); continue;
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
          const tx = mode==='square'? gx : (gx + 0.5*gy);
          const tyUnits = mode==='square'? gy : (-sqrt3/2)*gy;
          const x = cx + tx*cell; const y = cy - tyUnits*cell;
          if(x < -r || x > canvas.width + r || y < -r || y > canvas.height + r) continue;
          ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);
          ctx.fillStyle = prefix==='g1'? '#7aa2ff' : (prefix==='g2'? '#ffb37a' : '#9fb0c9');
          ctx.fill(); ctx.strokeStyle='#17202e'; ctx.lineWidth=1.1; ctx.stroke();
          if(cell>55){ drawLabel(ctx,{ x, y: y-(r+6), text: labelFor(t), color:'#d4e6ff', baseline:'middle'}); }
          nodes.push({ x, y, r: r+2, tone: t });
        }
      }
    } else {
      // Single generator with offset replication.
    const g1Tones = tones.filter(t=> t.id==='0' || t.id.startsWith('g1-'));
      // Determine horizontal indexing range present
      const stepIndices = g1Tones.map(t=> t.id==='0'?0: parseInt(t.id.split('-')[1],10)||0);
      const maxStep = Math.max(...stepIndices, 0);
      const minStep = Math.min(...stepIndices, 0);
      // Vertical extent: choose enough layers to fill canvas
      const rowsNeeded = Math.ceil((canvas.height/2)/cell)+1;
    for(let k2=-rowsNeeded; k2<=rowsNeeded; k2++){
        for(const t of g1Tones){
      const rawStep = t.id==='0'? 0 : (parseInt(t.id.split('-')[1],10)||0);
      const step = t.id==='0'? 0 : (rawStep - rootG1); // signed relative to rotation
          // Horizontal shift per layer in triangular mode using offsetSteps
          // Apply horizontal shift for each vertical layer in BOTH square and triangular modes
          let sGlobal = step + k2*offsetSteps;
          const tx = sGlobal; // transformed later per mode
          const tyUnits = mode==='square'? k2 : k2; // we transform below
          let x:number, y:number;
          if(mode==='square'){
            x = cx + tx*cell; y = cy - tyUnits*cell; // horizontal shift applied via tx
          } else { // triangular coordinates with basis vectors
            const exx = cell, eyx = cell/2, eyy = -cell*Math.sqrt(3)/2; // ex=(1,0) ey=(1/2,-√3/2)
            const px = tx*exx + k2*eyx; const py = k2*eyy; // note tx already includes shift
            x = cx + px; y = cy + py; // py already negative upwards
          }
          if(x < -r || x > canvas.width + r || y < -r || y > canvas.height + r) continue;
          // Only playable if base row (k2===0)
            const playable = (k2===0);
          // Extrapolated interval for ghost (and base) nodes beyond provided set
          // For single-generator replication the vertical axis isn't an independent generator;
          // the actual interval is purely along g1 at step (tx). Use gy=0 so extrapolation succeeds.
          const intervalInfo = extrapolateInterval(coll, tx, 0, 'g1', 'g2');
          if(playable){
            const isUnison = t.id==='0';
            if(isUnison){ drawUnisonDot(ctx, { x, y, r }); }
            else { ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle = '#7aa2ff'; ctx.fill(); ctx.strokeStyle='#17202e'; ctx.lineWidth=1.1; ctx.stroke(); }
            if(cell>55){
              const baseLabel = labelFor(t);
              let extra = '';
              if(showExtrap && intervalInfo && intervalInfo.cents !== t.cents){
                // show signed delta vs stored cents if differing (extrapolated context)
                const diff = Math.round((intervalInfo.cents - t.cents)*100)/100;
                if(Math.abs(diff) > 0.01) extra = ` (${diff>0? '+'+diff: diff}c)`;
              }
              drawLabel(ctx,{ x, y: y-(r+6), text: baseLabel+extra, color:'#d4e6ff', baseline:'middle'});
            }
            nodes.push({ x, y, r: r+2, tone: t });
          } else {
            // Non-playable ghost node (smaller, hollow)
            ctx.beginPath(); ctx.arc(x,y,r*0.7,0,Math.PI*2);
            ctx.strokeStyle='rgba(200,220,255,0.25)'; ctx.lineWidth=1; ctx.stroke();
            if(showExtrap && intervalInfo && cell>60){
              // Provide extrapolated label (ratio or cents) for ghost nodes
              const text = intervalInfo.ratio ? `${intervalInfo.ratio.n}/${intervalInfo.ratio.d}` : (Math.round(intervalInfo.posCents*100)/100)+'c';
              drawLabel(ctx,{ x, y: y-(r*0.7+5), text, color:'#9fb5d4', baseline:'middle'});
            }
          }
        }
      }
    }
    for(const id of active){ const n = nodes.find(nn=> nn.tone.id===id); if(n){ drawHighlight(ctx, { x:n.x, y:n.y }); } }
  }

  // Picking only for playable tone nodes
  function pick(x:number,y:number){ for(const n of nodes){ const dx=x-n.x, dy=y-n.y; if(dx*dx+dy*dy <= n.r*n.r) return n; } return null; }
  function toCanvas(e: MouseEvent){ const r = canvas.getBoundingClientRect(); return { x:(e.clientX-r.left)*dpr, y:(e.clientY-r.top)*dpr }; }
  let downNode: NodeGeom | null = null;
  canvas.addEventListener('mousedown', e=>{ if(e.button!==0) return; const {x,y}=toCanvas(e); const n=pick(x,y); if(n){ downNode=n; emit('tone/select',{id:n.tone.id}); emit('tone/noteOn',{id:n.tone.id, freqHz: n.tone.freqHz}); }});
  window.addEventListener('mouseup', ()=>{ if(downNode){ emit('tone/noteOff',{id:downNode.tone.id}); downNode=null; }});
  canvas.addEventListener('mouseleave', ()=>{ if(downNode){ emit('tone/noteOff',{id:downNode.tone.id}); downNode=null; }});

  const offScale = on('scale/update', ({ coll: c })=>{ coll=c; parseOffset(); requestDraw(); });
  const offSel = on('tone/select', ({ id })=>{ active.add(id); requestDraw(); });
  const offOn = on('tone/noteOn', ({ id })=>{ active.add(id); requestDraw(); });
  const offOff = on('tone/noteOff', ({ id })=>{ active.delete(id); requestDraw(); });
  resize(); requestDraw();
  return ()=>{ offScale(); offSel(); offOn(); offOff(); cancelAnimationFrame(raf); window.removeEventListener('resize', resize); try{ ui.remove(); }catch{} };
}
