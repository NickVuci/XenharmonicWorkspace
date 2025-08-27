import { detectMOS, MosCandidate } from '../domain/mos';
import type { ToneCollection, Tone } from '../core/tuning';
import { centsToHz } from '../core/tuning';

// ---------------------------
// Constants / Config
// ---------------------------
const MAX_STEPS_CAP = 1024;         // Safety cap for deeper MOS search
const GRID_STEP_CENTS = 100;        // Vertical grid / background line step (graph mode)
const HORO_BG_FALLBACK = '#0b1020'; // Fallback background color
// Color palette (could later externalize)
const COLOR_NON_SELECTED = { hue: 200, sat: 60 } as const;
const COLOR_SELECTED = { hue: 42, sat: 90 } as const;
const COLOR_RING = '#24354d';
const COLOR_GRID = '#22324a';

// Build a ToneCollection from a MOS candidate (simple linear mapping)
export function buildMosToneCollection(candidate: MosCandidate, refHz: number = 440): ToneCollection {
  const { periodCents, cumulative } = candidate;
  const tones: Tone[] = cumulative.map((pc, i) => {
    const freq = centsToHz(pc, refHz);
    return { id: i === 0 ? '0' : `m${i}`, index: i, posCents: pc, cents: pc, freqHz: freq };
  });
  tones.sort((a,b)=> a.posCents - b.posCents || a.id.localeCompare(b.id));
  return { periodCents, tones };
}

export function initMosPanel(deps: { emit(type:string, payload:any):void; getRefHz(): number; }): void {
  const root = document.getElementById('mos-panel'); if(!root) return;
  // Displays that mirror main UI inputs (#generatorInput, #periodInput)
  const genSelect = root.querySelector<HTMLSelectElement>('#mos-gen-select')!;
  // Levels input: number of successive MOS levels (candidates) to display; detection expands until this many found.
  const levelInput = root.querySelector<HTMLInputElement>('#mos-levels')!;
  const tolInput = root.querySelector<HTMLInputElement>('#mos-tol')!;
  const detectBtn = root.querySelector<HTMLButtonElement>('#mos-detect-btn')!;
  const buildBtn = root.querySelector<HTMLButtonElement>('#mos-build-scale-btn')!;
  const tableBody = root.querySelector<HTMLTableSectionElement>('#mos-results tbody')!;
  const horoCanvas = root.querySelector<HTMLCanvasElement>('#mos-horogram-canvas')!;
  const horoContainer = root.querySelector<HTMLDivElement>('#mos-horogram')!;
  const visualRegion = root.querySelector<HTMLDivElement>('#mos-visual-region')!;
  const visModeSel = root.querySelector<HTMLSelectElement>('#mos-vis-mode');
  const ctx = horoCanvas.getContext('2d');

  let current: MosCandidate[] = [];
  let selected: MosCandidate | null = null;
  // Memo for avoiding redundant re-renders
  let lastRenderSig = '';

  // ---------------------------
  // Helper Functions (pure-ish)
  // ---------------------------
  function getLevelLimit(): number { return Math.max(1, parseInt(levelInput.value,10)||1); }
  function periodShortLabel(raw: string, periodCents: number): string {
    const s = (raw||'').trim();
    // Ratio n/d?
    const m = s.match(/^([0-9]+)\s*\/\s*([0-9]+)$/);
    if(m){
      let n = parseInt(m[1],10); let d = parseInt(m[2],10);
      if(d>0){
        const g = (a:number,b:number):number=> b? g(b,a%b):a;
        const gval = g(n,d); n/=gval; d/=gval;
        return d===1? `${n}` : `${n}/${d}`;
      }
    }
    // Cents w/ c suffix
    if(/c$/i.test(s)){
      const num = parseFloat(s.slice(0,-1));
      if(isFinite(num)){
        const rounded = Math.round(num);
        return Math.abs(num-rounded)<0.01 ? `${rounded}c` : `${num.toFixed(2)}c`;
      }
    }
    // Plain number -> treat as cents
    const num = parseFloat(s);
    if(isFinite(num)){
      const rounded = Math.round(num);
      return Math.abs(num-rounded)<0.01 ? `${rounded}c` : `${num.toFixed(2)}c`;
    }
    // Fallback to integer period cents
    const perInt = Math.round(periodCents);
    return `${perInt}c`;
  }
  function formatMosPattern(c: MosCandidate, rawPeriod: string){
    if(c.isEqualDivision){
      const label = periodShortLabel(rawPeriod, c.periodCents);
      return `ED${label}`;
    }
    return `L${c.lCount} s${c.sCount}`;
  }
  function applyEdVisibilityRule(cands: MosCandidate[]): MosCandidate[] {
    const idx = cands.findIndex(c=> c.isEqualDivision);
    if(idx === -1) return cands;
    return cands.slice(0, idx+1); // include first ED only, hide deeper
  }

  function buildTableRows(cands: MosCandidate[]): string {
    return cands.map((c, idx)=>{
      const sel = selected && selected.id===c.id;
      const base: string[] = [
        `<td style="padding:2px 4px;">${idx+1}</td>`,
        `<td style="padding:2px 4px;">${c.length}</td>`,
        `<td style="padding:2px 4px; font-family:monospace;">${formatMosPattern(c, currentPeriod())}</td>`
      ];
      if(c.isEqualDivision){
        base.push(`<td colspan="2" style="padding:2px 4px;">${c.largeSize.toFixed(2)}c</td>`);
      } else {
        base.push(`<td style="padding:2px 4px;">${c.largeSize.toFixed(2)}</td>`);
        base.push(`<td style="padding:2px 4px;">${c.smallSize.toFixed(2)}</td>`);
      }
      return `<tr data-id="${c.id}" style="cursor:pointer; background:${sel?'#203156':'transparent'};">${base.join('')}</tr>`;
    }).join('');
  }

  // ---------------------------
  // Rendering
  // ---------------------------
  function renderTable(){
    const levelLimit = getLevelLimit();
    const ordered = applyEdVisibilityRule([...current]);
    const visible = ordered.slice(0, levelLimit);
    // Clear selection if now hidden by ED slicing
    if(selected && !visible.some(c=> c.id===selected!.id)){
      selected = null; buildBtn.disabled = true;
    }
    // Build signature to skip redundant updates
  const periodSig = currentPeriod(); // include raw period so ED label updates when period text changes
  const sig = visible.map(c=>c.id).join('|') + '::' + (selected? selected.id : '-') + '::' + periodSig;
    if(sig === lastRenderSig) return; // nothing changed
    lastRenderSig = sig;
    tableBody.innerHTML = buildTableRows(visible);
    tableBody.querySelectorAll('tr').forEach(tr=>{
      tr.addEventListener('click', ()=>{
        const id = tr.getAttribute('data-id');
        selected = current.find(c=> c.id===id) || null;
        buildBtn.disabled = !selected; // selection changed; no need to re-run detect
        renderTable();
        renderHorogram(); // highlight selection
      });
    });
  }

  function resizeHorogram(){
    if(!ctx) return;
    const rect = horoCanvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    // Reset transform before resizing / scaling (prevents compounding scaling)
    ctx.setTransform(1,0,0,1,0,0);
    horoCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
    horoCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.scale(dpr, dpr);
  }

  function renderHorogram(){
    if(!ctx) return;
    const mode = visModeSel?.value || 'graph';
    resizeHorogram();
    const W = horoCanvas.clientWidth;
    const H = horoCanvas.clientHeight;
    ctx.clearRect(0,0,W,H);
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg') || HORO_BG_FALLBACK;
    ctx.fillRect(0,0,W,H);
    if(!current.length || mode==='none') return;
    const levelLimit = getLevelLimit();
  // Apply same ED hiding logic as table so visual rows stay in sync
  const drawSet = applyEdVisibilityRule([...current]).slice(0, levelLimit);
    if(mode==='graph'){
      const ordered = [...drawSet].sort((a,b)=> a.length - b.length);
      const levelCount = ordered.length || 1;
      const rowH = H / levelCount;
      const period = ordered[0].periodCents || 1200;
      if(period > 500){
        ctx.strokeStyle = COLOR_GRID; ctx.lineWidth = 1; ctx.beginPath();
        for(let c=0;c<=period;c+=GRID_STEP_CENTS){ const x = (c/period)*W; ctx.moveTo(x,0); ctx.lineTo(x,H); }
        ctx.stroke();
      }
      // Non-selected pass
      for(let i=0;i<ordered.length;i++){
        const cand = ordered[i];
        if(selected && cand.id===selected.id) continue;
        const yMid = i * rowH + rowH/2;
        const pts = cand.cumulative;
        const dev = cand.deviationSummary.max;
        const { hue, sat } = COLOR_NON_SELECTED;
        const light = Math.max(30, 65 - Math.min(30, dev*4));
        const r = Math.max(2, Math.min(4, 600/period));
        ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
        for(const pc of pts){ const x = (pc/period)*W; ctx.beginPath(); ctx.arc(x, yMid, r, 0, Math.PI*2); ctx.fill(); }
      }
      // Selected pass
      if(selected){
        const cand = ordered.find(c=> c.id===selected!.id);
        if(cand){
          const yMid = (ordered.indexOf(cand)) * rowH + rowH/2;
          const pts = cand.cumulative;
          const period = ordered[0].periodCents || 1200;
          const { hue, sat } = COLOR_SELECTED;
          const light = 60;
          const rBase = Math.max(2, Math.min(4, 600/period));
          const r = rBase * 1.4;
          ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
          for(const pc of pts){
            const x = (pc/period)*W; ctx.beginPath(); ctx.arc(x, yMid, r, 0, Math.PI*2); ctx.fill();
            ctx.strokeStyle='rgba(255,190,80,0.8)'; ctx.lineWidth=0.9; ctx.beginPath(); ctx.arc(x,yMid,r+0.9,0,Math.PI*2); ctx.stroke();
          }
        }
      }
      return;
    }
    if(mode==='horogram'){
      const ordered = [...drawSet].sort((a,b)=> a.length - b.length);
      const period = ordered[0].periodCents || 1200;
      const cx = W/2; const cy = H/2; const maxR = Math.min(W,H)/2 - 6;
      const minR = Math.min(14, maxR*0.18);
      const levelCount = ordered.length || 1;
      function radiusForIndex(i: number){ if(levelCount===1) return (minR+maxR)/2; const t = i/(levelCount-1); return minR + t*(maxR - minR); }
      ctx.strokeStyle = COLOR_RING; ctx.lineWidth = 1;
      for(let i=0;i<ordered.length;i++){ const r = radiusForIndex(i); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.stroke(); }
      const uniformPointR = 3;
      // Non-selected
      for(let i=0;i<ordered.length;i++){
        const cand = ordered[i]; if(selected && cand.id===selected.id) continue;
        const r = radiusForIndex(i); const pts = cand.cumulative; const dev = cand.deviationSummary.max;
        const { hue, sat } = COLOR_NON_SELECTED; const light = Math.max(35, 70 - Math.min(35, dev*4));
        ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
        for(const pc of pts){ const ang = (pc/period)*Math.PI*2 - Math.PI/2; const x = cx + Math.cos(ang)*r; const y = cy + Math.sin(ang)*r; ctx.beginPath(); ctx.arc(x,y,uniformPointR,0,Math.PI*2); ctx.fill(); }
      }
      // Selected
      if(selected){
        const idx = ordered.findIndex(c=> c.id===selected!.id);
        if(idx>=0){
          const cand = ordered[idx]; const r = radiusForIndex(idx); const pts = cand.cumulative;
          const { hue, sat } = COLOR_SELECTED; const light = 58;
          ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
          for(const pc of pts){ const ang = (pc/period)*Math.PI*2 - Math.PI/2; const x = cx + Math.cos(ang)*r; const y = cy + Math.sin(ang)*r; ctx.beginPath(); ctx.arc(x,y,uniformPointR,0,Math.PI*2); ctx.fill(); ctx.strokeStyle='rgba(255,190,80,0.8)'; ctx.lineWidth=0.9; ctx.beginPath(); ctx.arc(x,y,uniformPointR+1,0,Math.PI*2); ctx.stroke(); }
        }
      }
    }
  }

  function renderAll(){
    renderTable();
    renderHorogram();
  }
  // (Old inline renderHorogram removed – consolidated above)

  function collectGeneratorInputs(): HTMLInputElement[]{
    const base: HTMLInputElement[] = [];
    const primary = document.getElementById('generatorInput') as HTMLInputElement | null; if(primary) base.push(primary);
    const g2Wrap = document.getElementById('gen2-wrap');
    const gen2 = document.getElementById('generator2Input') as HTMLInputElement | null; if(g2Wrap && g2Wrap.style.display!=='none' && gen2) base.push(gen2);
    // dynamic generators (id pattern generator{N}Input inside #extra-generators)
    const extra = document.querySelectorAll('#extra-generators input[type="text"][id^="generator"]');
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
    return inp ? inp.value.trim() : (inputs[0]?.value.trim() || '3/2');
  }
  function currentPeriod(): string { const el = document.getElementById('periodInput') as HTMLInputElement | null; return el? el.value.trim() : '2/1'; }
  ensureGenOptions();
  genSelect.addEventListener('change', ()=>{ runDetect(); });

  // Auto-detect logic with small debounce to avoid excessive recomputes while typing/dragging
  let autoTimer: number | undefined; // retained in case we reintroduce debounce on text inputs
  function runDetect(){
    try {
      const levelLimit = getLevelLimit();
      const tol = parseFloat(tolInput.value);
      // Incrementally increase maxSteps until we have desired number of candidates or hit cap.
      let maxSteps = 2;
      let candidates: MosCandidate[] = [];
      const filtered: MosCandidate[] = [];
      while(maxSteps <= MAX_STEPS_CAP && filtered.length < levelLimit){
        candidates = detectMOS({ generator: getSelectedGeneratorValue(), period: currentPeriod(), maxSteps, toleranceCents: tol });
        // Filter rule: keep equal divisions, all length<=2, and unbalanced two-step (L!=s)
        for(const c of candidates){
          if(filtered.some(f=> f.id===c.id)) continue; // avoid duplicates
            if(c.isEqualDivision || c.length <=2 || c.lCount !== c.sCount){
              filtered.push(c);
              if(filtered.length >= levelLimit) break;
            }
        }
        if(filtered.length >= levelLimit || maxSteps === MAX_STEPS_CAP) break;
        maxSteps++;
      }
      current = filtered;
      if(!selected || !current.some(c=> c.id===selected!.id)){ selected = null; buildBtn.disabled = true; }
      renderAll();
    } catch (e){ /* swallow during live typing */ }
  }
  // High-frequency updates: generatorSlider -> immediate detect; others debounced
  const genSlider = document.getElementById('generatorSlider');
  if(genSlider){ genSlider.addEventListener('input', ()=>{ runDetect(); }); }
  // Listen to any generator inputs + period
  const observerTargets = ['generatorInput','generator2Input','periodInput'];
  observerTargets.forEach(id=>{ const el = document.getElementById(id) as HTMLElement | null; if(!el) return; el.addEventListener('input', ()=>{ runDetect(); }); el.addEventListener('change', ()=>{ runDetect(); }); });
  // Dynamic extra generators container
  const extraWrap = document.getElementById('extra-generators'); if(extraWrap){
    extraWrap.addEventListener('input', (e)=>{ if((e.target as HTMLElement).tagName==='INPUT'){ runDetect(); } });
    // Observe dynamic generator additions/removals
    const mo = new MutationObserver(()=>{ ensureGenOptions(); runDetect(); });
    mo.observe(extraWrap, { childList:true, subtree:false });
  }
  // Observe display toggle for second generator (id stable but style changes)
  const g2Wrap = document.getElementById('gen2-wrap');
  if(g2Wrap){
    const ro = new MutationObserver(()=>{ ensureGenOptions(); runDetect(); });
    ro.observe(g2Wrap, { attributes:true, attributeFilter:['style'] });
  }
  // If view checkbox toggled on after being off, refresh
  const mosChk = document.getElementById('view-mos') as HTMLInputElement | null;
  if(mosChk){ mosChk.addEventListener('change', ()=>{ if(mosChk.checked){ ensureGenOptions(); runDetect(); } }); }

  detectBtn.addEventListener('click', ()=>{ selected = null; buildBtn.disabled = true; runDetect(); });
  levelInput.addEventListener('input', ()=>{ runDetect(); });

  buildBtn.addEventListener('click', ()=>{
    if(!selected) return; const refHz = deps.getRefHz();
    const coll = buildMosToneCollection(selected, refHz);
    deps.emit('scale/update', { coll, params: { source:'mos', candidate: selected } });
  });

  if(visModeSel){
    visModeSel.addEventListener('change', ()=>{
      const mode = visModeSel.value;
      const show = mode !== 'none';
      horoContainer.style.display = show ? '' : 'none';
      visualRegion.style.display = show ? '' : 'none';
      renderHorogram();
    });
  }

  // Initial auto-detect so table populates immediately
  runDetect();
  // Redraw horogram on resize
  window.addEventListener('resize', ()=> renderHorogram());
}
