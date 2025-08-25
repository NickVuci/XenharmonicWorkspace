import { GeometryMode, InputMode, LabelSelection } from './constants';

export interface LatticeUIStateSnapshot {
  mode: GeometryMode;
  inputMode: InputMode;
  inputSingleGen: string;
  inputPairX: string;
  inputPairY: string;
  inputEdDivisions: number;
  inputEdHorizStep: number;
  showExtrap: boolean;
  labelSelection: LabelSelection;
  offsetSteps: number;
}

export interface LatticeUICallbacks {
  onZoom(delta: 'in' | 'out'): void;
  onToggleGeometry(): void;
  onToggleExtrap(): void;
  onOffsetChange(newVal: number): void;
  onLabelSelection(sel: LabelSelection): void;
  onInputModeChange(mode: InputMode): void;
  onSingleGenChange(gen: string): void;
  onPairChange(x: string, y: string): void;
  onEqualDivChange(divisions: number, horizStep: number): void;
  onAxesChange(axisX: string, axisY: string): void;
}

export interface LatticeUIHandles {
  root: HTMLDivElement;
  getOffsetInput(): HTMLInputElement | null;
  setOffsetVisible(show: boolean): void;
  setOffsetValue(v: number): void;
  setExtrapActive(active: boolean): void;
  setGeometryMode(mode: GeometryMode): void;
  updateLabelOptions(options: { v: LabelSelection; t: string }[], selected: LabelSelection): void;
  updateAxisSelectors(prefixes: string[], axisX: string, axisY: string): void;
  updateInputPanel(prefixes: string[], snapshot: LatticeUIStateSnapshot): void;
  destroy(): void;
}

export function createLatticeUI(parent: HTMLElement, snapshot: LatticeUIStateSnapshot, cb: LatticeUICallbacks): LatticeUIHandles {
  if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  const ui = document.createElement('div');
  ui.style.position = 'absolute'; ui.style.top = '6px'; ui.style.right = '6px'; ui.style.display='flex'; ui.style.alignItems='center'; ui.style.gap='4px'; ui.style.zIndex='10';
  ui.innerHTML = `
    <div style="display:flex;align-items:center;gap:2px;">
      <button data-act="offset-dec" title="Decrease offset" style="width:20px;height:26px;background:#1a2538;color:#9fc3ff;border:1px solid #33485f;border-radius:4px;cursor:pointer;">▾</button>
      <input data-act="offset" type="number" step="1" min="-64" max="64" value="${snapshot.offsetSteps}" title="Vertical offset step (only no 2nd generator, 0=center)" style="height:26px;width:52px;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;padding:0 4px;font-size:11px;text-align:center" />
      <button data-act="offset-inc" title="Increase offset" style="width:20px;height:26px;background:#1a2538;color:#9fc3ff;border:1px solid #33485f;border-radius:4px;cursor:pointer;">▴</button>
    </div>
    <button data-act="extrap" style="height:26px;padding:0 6px;background:#1d2b46;color:#cfe6ff;border:1px solid #33485f;border-radius:4px;cursor:pointer;font-size:11px" title="Toggle extrapolated interval grid">Ex</button>
    <select data-act="label-select" title="Label display mode" style="height:26px;background:#1d2b46;color:#e0f4ff;border:1px solid #33485f;border-radius:4px;font-size:11px;padding:0 4px;min-width:90px;"></select>`;
  parent.appendChild(ui);

  // Zoom controls
  const zoomStack = document.createElement('div');
  zoomStack.style.cssText = 'position:absolute; right:6px; bottom:6px; display:flex; flex-direction:column-reverse; gap:6px; z-index:12;';
  zoomStack.innerHTML = `
    <button data-act="zoom-out" style="width:32px;height:32px;background:#162338;color:#fff;border:1px solid #32475f;border-radius:6px;cursor:pointer;font-size:18px;line-height:1;">−</button>
    <button data-act="zoom-in" style="width:32px;height:32px;background:#162f50;color:#fff;border:1px solid #365a82;border-radius:6px;cursor:pointer;font-size:18px;line-height:1;">+</button>`;
  parent.appendChild(zoomStack);

  // Geometry toggle button
  const modeBtn = document.createElement('button');
  modeBtn.dataset.act = 'mode';
  modeBtn.textContent = snapshot.mode === GeometryMode.Square ? 'Sq' : 'Tri';
  modeBtn.title = 'Toggle lattice geometry';
  modeBtn.style.cssText = 'position:absolute; right:6px; bottom:82px; width:32px; height:32px; background:#263b5d; color:#fff; border:1px solid #33485f; border-radius:6px; cursor:pointer; font-size:11px; z-index:12; display:flex; align-items:center; justify-content:center;';
  parent.appendChild(modeBtn);

  let axisWrap: HTMLDivElement | null = null;
  let inputWrap: HTMLDivElement | null = null;

  function fillSelect(sel: HTMLSelectElement, opts: string[], current: string){
    sel.innerHTML = opts.map(o=>`<option value="${o}" ${o===current?'selected':''}>${o}</option>`).join('');
  }

  function ensureAxisSelectors(prefixes: string[], axisX: string, axisY: string){
    const need = prefixes.length > 2;
    if(!need){ if(axisWrap) axisWrap.style.display='none'; return; }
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
        if(sel.getAttribute('data-act')==='axis-x' || sel.getAttribute('data-act')==='axis-y'){
          const sx = axisWrap!.querySelector<HTMLSelectElement>('select[data-act="axis-x"]')!;
          const sy = axisWrap!.querySelector<HTMLSelectElement>('select[data-act="axis-y"]')!;
          cb.onAxesChange(sx.value, sy.value);
        }
      });
    }
    axisWrap.style.display='flex';
    const sx = axisWrap.querySelector<HTMLSelectElement>('select[data-act="axis-x"]')!;
    const sy = axisWrap.querySelector<HTMLSelectElement>('select[data-act="axis-y"]')!;
    if(!prefixes.includes(axisX)) axisX = prefixes[0];
    if(!prefixes.includes(axisY) || axisY===axisX){ axisY = prefixes.find(g=> g!==axisX) || prefixes[0]; }
    fillSelect(sx, prefixes, axisX);
    fillSelect(sy, prefixes, axisY);
  }

  function ensureInputPanel(prefixes: string[], snap: LatticeUIStateSnapshot){
    if(!inputWrap){
      inputWrap = document.createElement('div');
      inputWrap.style.cssText = 'position:absolute; left:6px; top:6px; display:flex; flex-direction:column; gap:4px; background:#101a2a; padding:6px 8px 8px; border:1px solid #2a3b52; border-radius:6px; z-index:11; font:11px sans-serif; color:#c9d8ed; min-width:150px;';
      inputWrap.innerHTML = `
        <label style="display:flex;align-items:center;gap:4px;">Mode
          <select data-act="in-mode" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:22px;font-size:11px;">
            <option value="auto">Auto</option>
            <option value="single-gen">1 Gen</option>
            <option value="pair-gen">2 Gens</option>
            <option value="equal-division">Equal</option>
          </select>
        </label>
        <div data-slot="single-gen" style="display:none;gap:4px;">
          <label style="display:flex;align-items:center;gap:4px;">Gen
            <select data-act="in-single-gen" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:22px;font-size:11px;"></select>
          </label>
        </div>
        <div data-slot="pair-gen" style="display:none;flex-direction:column;gap:4px;">
          <label style="display:flex;align-items:center;gap:4px;">X
            <select data-act="in-pair-x" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:22px;font-size:11px;"></select>
          </label>
          <label style="display:flex;align-items:center;gap:4px;">Y
            <select data-act="in-pair-y" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:22px;font-size:11px;"></select>
          </label>
        </div>
        <div data-slot="equal-division" style="display:none;flex-direction:column;gap:4px;">
          <label style="display:flex;align-items:center;gap:4px;">Div
            <input data-act="in-ed-div" type="number" min="2" max="720" value="${snap.inputEdDivisions}" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:22px;font-size:11px;padding:0 4px;" />
          </label>
          <label style="display:flex;align-items:center;gap:4px;">H Step
            <input data-act="in-ed-hstep" type="number" min="1" max="719" value="${snap.inputEdHorizStep}" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:22px;font-size:11px;padding:0 4px;" />
          </label>
        </div>`;
      parent.appendChild(inputWrap);
      inputWrap.addEventListener('change', e=>{
        const el = e.target as HTMLElement;
        if(!(el instanceof HTMLSelectElement || el instanceof HTMLInputElement)) return;
        const act = el.getAttribute('data-act');
        if(act==='in-mode'){ cb.onInputModeChange(el.value as InputMode); }
        else if(act==='in-single-gen'){ cb.onSingleGenChange(el.value); }
        else if(act==='in-pair-x' || act==='in-pair-y'){
          const selX = inputWrap!.querySelector<HTMLSelectElement>('select[data-act="in-pair-x"]')!;
          const selY = inputWrap!.querySelector<HTMLSelectElement>('select[data-act="in-pair-y"]')!;
          if(selX.value === selY.value){
            // attempt to switch the changed one to a different prefix if collision
            const pool = prefixes.filter(p=> p!==selX.value);
            if(pool.length){ if(act==='in-pair-x') selX.value = pool[0]; else selY.value = pool[0]; }
          }
          cb.onPairChange(selX.value, selY.value);
        } else if(act==='in-ed-div' || act==='in-ed-hstep'){
          const div = parseInt((inputWrap!.querySelector('[data-act="in-ed-div"]') as HTMLInputElement).value,10);
          const hs = parseInt((inputWrap!.querySelector('[data-act="in-ed-hstep"]') as HTMLInputElement).value,10);
          cb.onEqualDivChange(div, hs);
        }
      });
    }
    // Fill selects
    const selSingle = inputWrap.querySelector<HTMLSelectElement>('select[data-act="in-single-gen"]')!;
    fillSelect(selSingle, prefixes, snap.inputSingleGen);
    const selPairX = inputWrap.querySelector<HTMLSelectElement>('select[data-act="in-pair-x"]')!;
    const selPairY = inputWrap.querySelector<HTMLSelectElement>('select[data-act="in-pair-y"]')!;
    fillSelect(selPairX, prefixes, snap.inputPairX);
    fillSelect(selPairY, prefixes.filter(g=> g!==snap.inputPairX), snap.inputPairY===snap.inputPairX? (prefixes.find(g=> g!==snap.inputPairX) || prefixes[0]) : snap.inputPairY);
    // Visibility
    const showSlot = (slot:string, cond:boolean)=>{ const el = inputWrap!.querySelector<HTMLDivElement>(`[data-slot="${slot}"]`); if(el) el.style.display = cond ? (slot==='pair-gen'?'flex':'block') : 'none'; };
    showSlot('single-gen', snap.inputMode==='single-gen');
    showSlot('pair-gen', snap.inputMode==='pair-gen');
    showSlot('equal-division', snap.inputMode==='equal-division');
  }

  // Root event delegation for base buttons / controls (excluding those handled inside panels)
  function handleClick(e: Event){
    const btn = (e.target as HTMLElement).closest('button'); if(!btn) return;
    const act = btn.getAttribute('data-act'); if(!act) return;
    if(act==='zoom-in') cb.onZoom('in');
    else if(act==='zoom-out') cb.onZoom('out');
    else if(act==='mode') cb.onToggleGeometry();
    else if(act==='extrap') cb.onToggleExtrap();
    else if(act==='offset-inc' || act==='offset-dec'){
      const inp = ui.querySelector<HTMLInputElement>('input[data-act="offset"]'); if(!inp) return;
      let v = parseInt(inp.value||'0',10); if(isNaN(v)) v=0; v += (act==='offset-inc'? 1 : -1); inp.value = String(v); cb.onOffsetChange(v);
    }
  }
  function handleChange(e: Event){
    const inp = (e.target as HTMLElement).closest('input[data-act="offset"]') as HTMLInputElement | null;
    if(inp){ const v=parseInt(inp.value||'0',10); cb.onOffsetChange(isFinite(v)? v:0); return; }
    const sel = (e.target as HTMLElement).closest('select[data-act="label-select"]') as HTMLSelectElement | null;
    if(sel){ cb.onLabelSelection(sel.value as LabelSelection); }
  }
  ui.addEventListener('click', handleClick);
  parent.addEventListener('click', e=>{ const b = (e.target as HTMLElement).closest('button[data-act="zoom-in"],button[data-act="zoom-out"]'); if(!b) return; const act=b.getAttribute('data-act'); cb.onZoom(act==='zoom-in'?'in':'out'); });
  ui.addEventListener('change', handleChange);
  modeBtn.addEventListener('click', ()=> cb.onToggleGeometry());

  function updateLabelOptions(options: { v: LabelSelection; t: string }[], selected: LabelSelection){
    const sel = ui.querySelector<HTMLSelectElement>('select[data-act="label-select"]'); if(!sel) return;
    const cur = sel.value as LabelSelection;
    sel.innerHTML = options.map(o=>`<option value="${o.v}">${o.t}</option>`).join('');
    sel.value = options.some(o=> o.v===cur) ? cur : selected;
  }

  return {
    root: ui,
    getOffsetInput: ()=> ui.querySelector<HTMLInputElement>('input[data-act="offset"]'),
    setOffsetVisible(show){ const inp = ui.querySelector<HTMLInputElement>('input[data-act="offset"]'); if(inp){ inp.style.display = show? '' : 'none'; } },
    setOffsetValue(v){ const inp = ui.querySelector<HTMLInputElement>('input[data-act="offset"]'); if(inp){ inp.value = String(v); } },
    setExtrapActive(active){ const b = ui.querySelector<HTMLButtonElement>('button[data-act="extrap"]'); if(b){ b.style.opacity = active? '1':'0.45'; } },
    setGeometryMode(m){ modeBtn.textContent = m===GeometryMode.Square ? 'Sq':'Tri'; },
    updateLabelOptions,
    updateAxisSelectors(prefixes, axisX, axisY){ ensureAxisSelectors(prefixes, axisX, axisY); },
    updateInputPanel(prefixes, snap){ ensureInputPanel(prefixes, snap); },
    destroy(){ try{ ui.remove(); zoomStack.remove(); modeBtn.remove(); axisWrap?.remove(); inputWrap?.remove(); }catch{} }
  };
}
