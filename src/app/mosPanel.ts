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
  const maxInput = root.querySelector<HTMLInputElement>('#mos-max')!;
  const tolInput = root.querySelector<HTMLInputElement>('#mos-tol')!;
  const detectBtn = root.querySelector<HTMLButtonElement>('#mos-detect-btn')!;
  const buildBtn = root.querySelector<HTMLButtonElement>('#mos-build-scale-btn')!;
  const tableBody = root.querySelector<HTMLTableSectionElement>('#mos-results tbody')!;
  const horoCanvas = root.querySelector<HTMLCanvasElement>('#mos-horogram-canvas')!;
  const horoContainer = root.querySelector<HTMLDivElement>('#mos-horogram')!;
  const visModeSel = root.querySelector<HTMLSelectElement>('#mos-vis-mode');
  const ctx = horoCanvas.getContext('2d');

  let current: MosCandidate[] = [];
  let selected: MosCandidate | null = null;

  function formatPatternCounts(c: MosCandidate){ return `L${c.lCount} s${c.sCount}`; }
  function render(){
  renderHorogram();
    tableBody.innerHTML = current.map(c=>{
      const sel = selected && selected.id===c.id;
      return `<tr data-id="${c.id}" style="cursor:pointer; background:${sel?'#203156':'transparent'};">`+
        `<td style=\"padding:2px 4px;\">${c.length}</td>`+
        `<td style=\"padding:2px 4px; font-family:monospace;\">${formatPatternCounts(c)}</td>`+
        `<td style=\"padding:2px 4px;\">${c.largeSize.toFixed(2)}</td>`+
        `<td style=\"padding:2px 4px;\">${c.smallSize.toFixed(2)}</td>`+
        `<td style=\"padding:2px 4px;\">${c.deviationSummary.max.toFixed(2)}</td>`+
      `</tr>`; }).join('');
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
  if(visModeSel && visModeSel.value !== 'horogram'){ ctx?.clearRect(0,0,horoCanvas.width,horoCanvas.height); return; }
    if(!ctx) return;
    // Resize each draw to avoid cumulative scale transform
    resizeHorogram();
    const W = horoCanvas.clientWidth;
    const H = horoCanvas.clientHeight;
    ctx.clearRect(0,0,W,H);
    // Background gradient subtle
    const grad = ctx.createLinearGradient(0,0,0,H);
    grad.addColorStop(0,'#182236'); grad.addColorStop(1,'#101a2b');
    ctx.fillStyle = grad; ctx.fillRect(0,0,W,H);
    if(!current.length) return;
    // Determine max length for vertical spacing
    const maxLen = Math.max(...current.map(c=> c.length));
    const rowH = H / maxLen; // compress longer candidates proportionally
    // We'll plot each candidate as a row from top (shorter) to bottom (longer)
    // Sort by length ascending for vertical ordering
    const ordered = [...current].sort((a,b)=> a.length - b.length);
    const period = ordered[0].periodCents || 1200;
    // Draw horizontal reference lines every 100 cents (if period ~1200)
    if(period > 500){
      ctx.strokeStyle = '#22324a'; ctx.lineWidth = 1; ctx.beginPath();
      for(let c=0;c<=period;c+=100){
        const x = (c/period)*W; ctx.moveTo(x,0); ctx.lineTo(x,H);
      }
      ctx.stroke();
    }
    for(const cand of ordered){
      const yMid = (cand.length-1) * rowH + rowH/2;
      const baseY = yMid;
      // draw cumulative points
      const pts = cand.cumulative;
      // choose color gradient based on deviation
      const dev = cand.deviationSummary.max;
      const hue = 200; // bluish
      const sat = 60;
      const light = Math.max(30, 65 - Math.min(30, dev*4));
      ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
      const r = Math.max(2, Math.min(4, 600/period));
      for(const pc of pts){
        const x = (pc/period)*W;
        ctx.beginPath(); ctx.arc(x, baseY, r, 0, Math.PI*2); ctx.fill();
      }
      // If selected, draw an outline boxes
      if(selected && selected.id===cand.id){
        ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, baseY - rowH/2 + 1); ctx.lineTo(W, baseY - rowH/2 + 1); ctx.lineTo(W, baseY + rowH/2 -1); ctx.lineTo(0, baseY + rowH/2 -1); ctx.closePath(); ctx.stroke();
      }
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
      const max = parseInt(maxInput.value,10); const tol = parseFloat(tolInput.value);
      // generator options updated elsewhere (mutation observer)
  current = detectMOS({ generator: getSelectedGeneratorValue(), period: currentPeriod(), maxSteps: max, toleranceCents: tol });
      // Preserve selection if still present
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

  buildBtn.addEventListener('click', ()=>{
    if(!selected) return; const refHz = deps.getRefHz();
    const coll = buildMosToneCollection(selected, refHz);
    deps.emit('scale/update', { coll, params: { source:'mos', candidate: selected } });
  });

  if(visModeSel){
    visModeSel.addEventListener('change', ()=>{
      const mode = visModeSel.value;
      horoContainer.style.display = mode === 'none' ? 'none' : '';
      renderHorogram();
    });
  }

  // Initial auto-detect so table populates immediately
  runDetect();
  // Redraw horogram on resize
  window.addEventListener('resize', ()=> renderHorogram());
}
