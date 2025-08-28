import { GeometryMode, InputMode, LabelSelection } from './constants';

export interface LatticeUIStateSnapshot {
  mode: GeometryMode;
  inputMode: InputMode;
  axisX: string;
  axisY: string;
  yOffset: number;
  yOffsetEnabled: boolean; // derived: axisY === 'offset'
  inputEdDivisions: number;
  inputEdXStep: number;
  inputEdYStep: number;
  showExtrap: boolean;
  labelSelection: LabelSelection;
}

export interface LatticeUICallbacks {
  onZoom(delta: 'in' | 'out'): void;
  onToggleGeometry(): void;
  onToggleExtrap(): void;
  onLabelSelection(sel: LabelSelection): void;
  onInputModeChange(mode: InputMode): void;
  onAxisChange(axisX: string, axisY: string): void;
  onYOffsetChange(v: number): void;
  onEqualDivChange(divisions: number, xStep: number, yStep: number): void;
}

export interface LatticeUIHandles {
  root: HTMLDivElement;
  setExtrapActive(active: boolean): void;
  setGeometryMode(mode: GeometryMode): void;
  updateLabelOptions(options: { v: LabelSelection; t: string }[], selected: LabelSelection): void;
  updatePanel(prefixes: string[], snapshot: LatticeUIStateSnapshot): void;
  destroy(): void;
}

export function createLatticeUI(parent: HTMLElement, snapshot: LatticeUIStateSnapshot, cb: LatticeUICallbacks): LatticeUIHandles {
  if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  const ui = document.createElement('div');
  ui.style.position = 'absolute'; ui.style.top = '6px'; ui.style.right = '6px'; ui.style.display='flex'; ui.style.alignItems='center'; ui.style.gap='4px'; ui.style.zIndex='10';
  ui.innerHTML = `
    <button data-act="extrap" style="height:26px;padding:0 6px;background:#1d2b46;color:#cfe6ff;border:1px solid #33485f;border-radius:4px;cursor:pointer;font-size:11px" title="Toggle extrapolated grid">Ex</button>
    <select data-act="label-select" title="Label mode" style="height:26px;background:#1d2b46;color:#e0f4ff;border:1px solid #33485f;border-radius:4px;font-size:11px;padding:0 4px;min-width:90px;"></select>`;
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

  let panel: HTMLDivElement | null = null;

  function fillSelect(sel: HTMLSelectElement, opts: string[], current: string){
    sel.innerHTML = opts.map(o=>`<option value="${o}" ${o===current?'selected':''}>${o}</option>`).join('');
  }

  function ensurePanel(prefixes: string[], snap: LatticeUIStateSnapshot){
    if(!panel){
      panel = document.createElement('div');
      panel.style.cssText = 'position:absolute; left:6px; top:6px; display:flex; flex-direction:column; gap:4px; background:#101a2a; padding:6px 8px; border:1px solid #2a3b52; border-radius:6px; z-index:11; font:11px sans-serif; color:#c9d8ed; min-width:140px; max-width:160px; justify-self:start;';
      panel.innerHTML = `
        <label style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">Mode
          <select data-act="in-mode" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:20px;font-size:11px;padding:0 2px;min-width:80px;">
            <option value="generator">Generator</option>
            <option value="equal-division">Equal</option>
          </select>
        </label>
        <div data-slot="axes" style="display:flex;flex-direction:column;gap:3px;">
          <label style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">X
            <select data-act="axis-x" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:20px;font-size:11px;padding:0 2px;min-width:80px;"></select>
          </label>
          <label style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">Y
            <select data-act="axis-y" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:20px;font-size:11px;padding:0 2px;min-width:80px;"></select>
          </label>
          <div data-slot="yoff-val" style="display:none;">
            <label style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">Offset
              <input data-act="yoff-val" type="number" min="-128" max="128" value="0" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:20px;font-size:11px;padding:0 4px;text-align:center;" />
            </label>
          </div>
        </div>
        <div data-slot="equal" style="display:none;flex-direction:column;gap:3px;">
          <label style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">Div
            <input data-act="in-ed-div" type="number" min="2" max="720" value="${snap.inputEdDivisions}" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:20px;font-size:11px;padding:0 4px;text-align:center;" />
          </label>
          <label style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">X
            <input data-act="in-ed-hstep" type="number" min="1" max="719" value="${snap.inputEdXStep}" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:20px;font-size:11px;padding:0 4px;text-align:center;" />
          </label>
          <label style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">Y
            <input data-act="in-ed-ystep" type="number" min="1" max="719" value="${snap.inputEdYStep}" style="flex:1;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;height:20px;font-size:11px;padding:0 4px;text-align:center;" />
          </label>
        </div>`;
      parent.appendChild(panel);
      panel.addEventListener('change', e=>{
        const el = e.target as HTMLElement;
        if(!(el instanceof HTMLSelectElement || el instanceof HTMLInputElement)) return;
        const act = el.getAttribute('data-act');
        if(act==='in-mode'){ cb.onInputModeChange(el.value as InputMode); }
        else if(act==='axis-x' || act==='axis-y'){
          const ax = panel!.querySelector<HTMLSelectElement>('select[data-act="axis-x"]')!.value;
          const ay = panel!.querySelector<HTMLSelectElement>('select[data-act="axis-y"]')!.value;
          if(ax===ay){
            const pool = prefixes.filter(p=> p!==ax);
            if(pool.length){
              const xSel = panel!.querySelector<HTMLSelectElement>('select[data-act="axis-x"]');
              const ySel = panel!.querySelector<HTMLSelectElement>('select[data-act="axis-y"]');
              if(act==='axis-x' && ySel) ySel.value = pool[0];
              else if(xSel) xSel.value = pool[0];
            }
          }
          const xSel2 = panel!.querySelector<HTMLSelectElement>('select[data-act="axis-x"]');
          const ySel2 = panel!.querySelector<HTMLSelectElement>('select[data-act="axis-y"]');
          if(xSel2 && ySel2){ cb.onAxisChange(xSel2.value, ySel2.value); }
          // toggle offset visibility when axis Y changes
          const slot = panel!.querySelector<HTMLDivElement>('div[data-slot="yoff-val"]');
          if(slot){ slot.style.display = (ySel2?.value==='offset') ? 'block':'none'; }
        } else if(act==='in-ed-div' || act==='in-ed-hstep' || act==='in-ed-ystep'){
          const div = parseInt((panel!.querySelector('[data-act="in-ed-div"]') as HTMLInputElement).value,10);
          const xs = parseInt((panel!.querySelector('[data-act="in-ed-hstep"]') as HTMLInputElement).value,10);
          const ys = parseInt((panel!.querySelector('[data-act="in-ed-ystep"]') as HTMLInputElement).value,10);
          cb.onEqualDivChange(div, xs, ys);
        } else if(act==='yoff-val'){
          const v = parseInt((el as HTMLInputElement).value,10); cb.onYOffsetChange(isFinite(v)? v:0);
        }
      });
    }
    const selMode = panel.querySelector<HTMLSelectElement>('select[data-act="in-mode"]')!;
    selMode.value = snap.inputMode;
    const selX = panel.querySelector<HTMLSelectElement>('select[data-act="axis-x"]')!;
    const selY = panel.querySelector<HTMLSelectElement>('select[data-act="axis-y"]')!;
    // Distinct lists: Y can include 'offset', X cannot
    const yList = prefixes.includes('offset') ? prefixes : ['offset', ...prefixes];
    const xList = yList.filter(p=> p!=='offset');
    if(!xList.length) xList.push('g1');
    if(!xList.includes(snap.axisX)) snap.axisX = xList[0];
    if(!yList.includes(snap.axisY)){ snap.axisY = 'offset'; }
    if(snap.axisY === snap.axisX){
      // ensure different if possible; if only one real gen, keep axisY as offset
      if(xList.length>1){ snap.axisY = yList.find(p=> p!==snap.axisX) || 'offset'; }
      else snap.axisY = 'offset';
    }
    selX.innerHTML = xList.map(p=>`<option value="${p}" ${p===snap.axisX?'selected':''}>${p}</option>`).join('');
    selY.innerHTML = yList.map(p=>`<option value="${p}" ${p===snap.axisY?'selected':''}>${p}</option>`).join('');
    // y offset
  const yoffSlot = panel.querySelector<HTMLDivElement>('div[data-slot="yoff-val"]')!; yoffSlot.style.display = snap.axisY==='offset'? 'block':'none';
    const yoffVal = panel.querySelector<HTMLInputElement>('input[data-act="yoff-val"]')!; yoffVal.value = String(snap.yOffset);
    // equal slot visibility
  (panel.querySelector<HTMLDivElement>('div[data-slot="equal"]')!).style.display = snap.inputMode==='equal-division'? 'flex':'none';
  (panel.querySelector<HTMLDivElement>('div[data-slot="axes"]')!).style.display = snap.inputMode==='generator'? 'flex':'none';
  }

  // legacy ensureInputPanel replaced by ensurePanel

  // Root event delegation for base buttons / controls (excluding those handled inside panels)
  function handleClick(e: Event){
    const btn = (e.target as HTMLElement).closest('button'); if(!btn) return;
    const act = btn.getAttribute('data-act'); if(!act) return;
    if(act==='zoom-in') cb.onZoom('in');
    else if(act==='zoom-out') cb.onZoom('out');
    else if(act==='mode') cb.onToggleGeometry();
    else if(act==='extrap') cb.onToggleExtrap();
  }
  function handleChange(e: Event){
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
    setExtrapActive(active){ const b = ui.querySelector<HTMLButtonElement>('button[data-act="extrap"]'); if(b){ b.style.opacity = active? '1':'0.45'; } },
    setGeometryMode(m){ modeBtn.textContent = m===GeometryMode.Square ? 'Sq':'Tri'; },
    updateLabelOptions,
  updatePanel(prefixes, snap){ ensurePanel(prefixes, snap); },
  destroy(){ try{ ui.remove(); zoomStack.remove(); modeBtn.remove(); panel?.remove(); }catch{} }
  };
}
