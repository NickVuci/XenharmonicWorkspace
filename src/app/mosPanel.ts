import { detectMOS, MosCandidate } from '../domain/mos';
import type { ToneCollection, Tone } from '../core/tuning';
import { centsToHz } from '../core/tuning';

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

  function formatPatternCounts(c: MosCandidate){
  if((c as any).isEqualDivision) return 'ED';
    return `L${c.lCount} s${c.sCount}`;
  }
  function render(){
  renderHorogram();
  const levelLimit = Math.max(1, parseInt(levelInput.value,10)||1);
  const ordered = [...current]; // current already sorted by length asc
  const visible = ordered.slice(0, levelLimit);
  tableBody.innerHTML = visible.map((c, idx)=>{
      const sel = selected && selected.id===c.id;
      const base = [`<td style="padding:2px 4px;">${idx+1}</td>`,
        `<td style="padding:2px 4px;">${c.length}</td>`,
        `<td style="padding:2px 4px; font-family:monospace;">${formatPatternCounts(c)}</td>`];
      if((c as any).isEqualDivision){
        base.push(`<td colspan="2" style="padding:2px 4px;">${c.largeSize.toFixed(2)}c</td>`);
      } else {
        base.push(`<td style="padding:2px 4px;">${c.largeSize.toFixed(2)}</td>`);
        base.push(`<td style="padding:2px 4px;">${c.smallSize.toFixed(2)}</td>`);
      }
      return `<tr data-id="${c.id}" style="cursor:pointer; background:${sel?'#203156':'transparent'};">${base.join('')}</tr>`;
    }).join('');
    tableBody.querySelectorAll('tr').forEach(tr=>{
      tr.addEventListener('click', ()=>{
        const id = tr.getAttribute('data-id');
    selected = current.find(c=> c.id===id) || null;
        buildBtn.disabled = !selected; render();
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
    const mode = visModeSel?.value || 'graph';
    resizeHorogram();
    const W = horoCanvas.clientWidth;
    const H = horoCanvas.clientHeight;
    ctx.clearRect(0,0,W,H);
  // flat background to match app
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg') || '#0b1020';
  ctx.fillRect(0,0,W,H);
    if(!current.length || mode==='none') return;
    const levelLimit = Math.max(1, parseInt(levelInput.value,10)||1);
    const drawSet = [...current].slice(0, levelLimit);
    if(mode==='graph'){
      // Evenly spaced horizontal rows by level index (not by candidate length)
      const ordered = [...drawSet].sort((a,b)=> a.length - b.length); // level order
      const levelCount = ordered.length || 1;
      const rowH = H / levelCount;
      const period = ordered[0].periodCents || 1200;
      if(period > 500){
        ctx.strokeStyle = '#22324a'; ctx.lineWidth = 1; ctx.beginPath();
        for(let c=0;c<=period;c+=100){ const x = (c/period)*W; ctx.moveTo(x,0); ctx.lineTo(x,H); }
        ctx.stroke();
      }
      // First pass: non-selected
      for(let i=0;i<ordered.length;i++){
        const cand = ordered[i];
        if(selected && cand.id===selected.id) continue;
        const yMid = i * rowH + rowH/2;
        const pts = cand.cumulative;
        const dev = cand.deviationSummary.max;
        const hue = 200; const sat = 60; const light = Math.max(30, 65 - Math.min(30, dev*4));
        const r = Math.max(2, Math.min(4, 600/period));
        ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
        for(const pc of pts){ const x = (pc/period)*W; ctx.beginPath(); ctx.arc(x, yMid, r, 0, Math.PI*2); ctx.fill(); }
      }
      // Second pass: selected (on top)
    if(selected){
        const selId = selected.id;
        const cand = ordered.find(c=> c.id===selId);
        if(cand){
          const yMid = (ordered.indexOf(cand)) * rowH + rowH/2;
          const pts = cand.cumulative;
          const dev = cand.deviationSummary.max;
      const hue = 42; const sat = 90; const light = 60;
      const rBase = Math.max(2, Math.min(4, 600/period));
      const r = rBase * 1.4;
          ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
      for(const pc of pts){ const x = (pc/period)*W; ctx.beginPath(); ctx.arc(x, yMid, r, 0, Math.PI*2); ctx.fill(); ctx.strokeStyle='rgba(255,190,80,0.8)'; ctx.lineWidth=0.9; ctx.beginPath(); ctx.arc(x,yMid,r+0.9,0,Math.PI*2); ctx.stroke(); }
        }
      }
      return;
    }
    if(mode==='horogram'){
      // Radial horogram: evenly spaced concentric rings by level index
      const ordered = [...drawSet].sort((a,b)=> a.length - b.length);
      const period = ordered[0].periodCents || 1200;
      const cx = W/2; const cy = H/2; const maxR = Math.min(W,H)/2 - 6;
      const minR = Math.min(14, maxR*0.18);
      const levelCount = ordered.length || 1;
      function radiusForIndex(i: number){ if(levelCount===1) return (minR+maxR)/2; const t = i/(levelCount-1); return minR + t*(maxR - minR); }
      ctx.strokeStyle = '#24354d'; ctx.lineWidth = 1;
      for(let i=0;i<ordered.length;i++){
        const r = radiusForIndex(i); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.stroke();
      }
      // Non-selected levels' points
      const uniformPointR = 3; // uniform point radius for all rings / selections
      for(let i=0;i<ordered.length;i++){
        const cand = ordered[i];
        if(selected && cand.id===selected.id) continue;
        const r = radiusForIndex(i);
        const pts = cand.cumulative;
        const dev = cand.deviationSummary.max;
        const hue = 200; const sat = 65; const light = Math.max(35, 70 - Math.min(35, dev*4));
        const pointR = uniformPointR;
        ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
        for(const pc of pts){
          // Adjusted: set angle so increasing pc maps to clockwise (inverted from prior behavior) 
          const ang = (pc/period)*Math.PI*2 - Math.PI/2; // 0 at top, positive pc advances clockwise via flipped interpretation
          const x = cx + Math.cos(ang)*r; const y = cy + Math.sin(ang)*r;
          ctx.beginPath(); ctx.arc(x,y,pointR,0,Math.PI*2); ctx.fill();
        }
      }
      // Selected level points last
      if(selected){
        const selId = selected.id; const idx = ordered.findIndex(c=> c.id===selId);
        if(idx>=0){
          const cand = ordered[idx];
          const r = radiusForIndex(idx);
          const pts = cand.cumulative;
          const hue = 42; const sat = 90; const light = 58;
          const pointR = uniformPointR; // same size as others (highlight via color + stroke only)
          ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
          for(const pc of pts){
            const ang = (pc/period)*Math.PI*2 - Math.PI/2; // clockwise orientation after inversion
            const x = cx + Math.cos(ang)*r; const y = cy + Math.sin(ang)*r;
            ctx.beginPath(); ctx.arc(x,y,pointR,0,Math.PI*2); ctx.fill();
            ctx.strokeStyle='rgba(255,190,80,0.8)'; ctx.lineWidth=0.9; ctx.beginPath(); ctx.arc(x,y,pointR+1,0,Math.PI*2); ctx.stroke();
          }
        }
      }
      return;
    }
  }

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
      const levelLimit = Math.max(1, parseInt(levelInput.value,10)||1);
  const tol = parseFloat(tolInput.value);
  // Current generator cents (primary only for now)
  const genInput = document.getElementById('generatorSlider') as HTMLInputElement | null;
  const genC = genInput ? Number(genInput.value) : NaN;
      // Incrementally increase maxSteps until we have desired number of candidates or hit cap.
  const MAX_CAP = 1024; // extended safety cap for deeper MOS levels
  let maxSteps = 2;
  let candidates: MosCandidate[] = [];
  const filtered: MosCandidate[] = [];
  const all: MosCandidate[] = []; // accumulate for ED post-pass
      const ENUM_LIMIT = 64; // modest upper bound to allow future ED injection
      while(maxSteps <= MAX_CAP && maxSteps <= ENUM_LIMIT){
        candidates = detectMOS({ generator: getSelectedGeneratorValue(), period: currentPeriod(), maxSteps, toleranceCents: tol });
        // Filter rule: keep equal divisions, all length<=2, and unbalanced two-step (L!=s)
        for(const c of candidates){
          if(filtered.some(f=> f.id===c.id)) continue; // avoid duplicates
          const any: any = c as any;
      // Promote to ED when generator is effectively EXACT multiple of period/k (strict window < 0.0005c)
            if(!any.isEqualDivision && isFinite(genC)){
              const period = c.periodCents;
              const k = c.length;
              const step = period / k;
              const mApprox = Math.round(genC / step);
              if(mApprox>0 && mApprox<k){
                const ideal = mApprox * step;
        if(Math.abs(ideal - genC) < 0.0005){
                  (c as any).isEqualDivision = true; // mark for display only
                }
              }
            }
            // Collect regardless for ED post processing
            if(!all.some(a=> a.id===c.id)) all.push(c);
            if((c as any).isEqualDivision || c.length <=2 || c.lCount !== c.sCount){
              filtered.push(c);
            }
        }
  if(maxSteps === MAX_CAP) break;
  maxSteps++;
      }
      // Post-pass: ensure at least one (largest length) ED candidate included if one exists near current generator
      const edCandidates = all.filter(c=> (c as any).isEqualDivision).sort((a,b)=> a.length - b.length);
      if(edCandidates.length){
        const preferred = edCandidates[edCandidates.length-1]; // largest length ED
        const already = filtered.some(f=> f.id===preferred.id);
        if(!already){
          if(filtered.length >= levelLimit){
            // Replace the last non-ED (prefer smallest-length non-ED) to keep ED visible
            const nonEdIdx = filtered.findIndex(f=> !(f as any).isEqualDivision);
            if(nonEdIdx>=0){
              filtered[nonEdIdx] = preferred;
            } else {
              // fallback: replace last
              filtered[filtered.length-1] = preferred;
            }
          } else {
            filtered.push(preferred);
          }
        }
      }
      // Re-sort filtered by length
      filtered.sort((a,b)=> a.length - b.length);
      // If no ED in first N but an ED exists later, promote the first ED beyond N into view
      const N = levelLimit;
      const hasEDVisible = filtered.slice(0, N).some(c=> (c as any).isEqualDivision);
      if(!hasEDVisible){
        const edIdx = filtered.findIndex(c=> (c as any).isEqualDivision);
        if(edIdx >= N && edIdx !== -1){
          // Replace last slot with ED candidate
            filtered[N-1] = filtered[edIdx];
        }
      }
      // Final trim
      if(filtered.length > N) filtered.length = N;
      current = filtered;
      if(!selected || !current.some(c=> c.id===selected!.id)){ selected = null; buildBtn.disabled = true; }
      render();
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
