import type { ToneCollection, Tone } from '../core/tuning';
import { toRatio } from '../core/tuning';
import { on, emit } from '../bus';
import { computeLabel, getRootsMeta, isMultiGen } from './shared';
import { drawLabel, drawHighlight, DOT_BASE_R, drawUnisonDot } from './drawUtil';
import { parseInterval, intervalToCents } from '../domain/intervals';

interface NodeGeom { x:number; y:number; r:number; tone: Tone; }

export function mountLattice(canvas: HTMLCanvasElement){
  let coll: ToneCollection | null = null;
  const active = new Set<string>();
  const dpr = Math.max(1, window.devicePixelRatio||1);
  let mode: 'square' | 'triangular' = 'square';
  let zoom = 1;
  let nodes: NodeGeom[] = [];
  let offsetText = '5/4';
  let offsetCents: number | null = null;

  const parent = canvas.parentElement || document.body;
  if(getComputedStyle(parent).position === 'static'){ parent.style.position='relative'; }
  const ui = document.createElement('div');
  ui.style.position='absolute'; ui.style.top='6px'; ui.style.right='6px'; ui.style.display='flex'; ui.style.alignItems='center'; ui.style.gap='4px'; ui.style.zIndex='10';
  ui.innerHTML = `
    <button data-act="zoom-out" style="width:26px;height:26px;background:#1d2b46;color:#fff;border:1px solid #33485f;border-radius:4px;cursor:pointer">−</button>
    <button data-act="zoom-in" style="width:26px;height:26px;background:#1d2b46;color:#fff;border:1px solid #33485f;border-radius:4px;cursor:pointer">+</button>
    <button data-act="mode" style="height:26px;padding:0 6px;background:#263b5d;color:#fff;border:1px solid #33485f;border-radius:4px;cursor:pointer;font-size:11px" title="Toggle lattice geometry">Sq</button>
    <input data-act="offset" value="5/4" title="Vertical offset (only used when no 2nd generator)" style="height:26px;width:56px;background:#0f1829;color:#d6ecff;border:1px solid #33485f;border-radius:4px;padding:0 4px;font-size:11px" />
  `;
  parent.appendChild(ui);

  function parseOffset(){
    try {
      const iv = parseInterval(offsetText, { kind:'ratio', ratio: toRatio(3n,2n) });
      offsetCents = intervalToCents(iv);
    } catch { offsetCents = null; }
  }
  parseOffset();

  ui.addEventListener('click', e=>{
    const b = (e.target as HTMLElement).closest('button'); if(!b) return;
    const act = b.getAttribute('data-act');
    if(act==='zoom-in'){ zoom = Math.min(4, zoom * 1.25); requestDraw(); }
    else if(act==='zoom-out'){ zoom = Math.max(0.4, zoom / 1.25); requestDraw(); }
    else if(act==='mode'){ mode = mode==='square' ? 'triangular' : 'square'; (b as HTMLButtonElement).textContent = mode==='square' ? 'Sq' : 'Tri'; requestDraw(); }
  });
  ui.addEventListener('change', e=>{
    const inp = (e.target as HTMLElement).closest('input[data-act="offset"]') as HTMLInputElement | null;
    if(inp){ offsetText = inp.value.trim() || '5/4'; parseOffset(); requestDraw(); }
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
      const exx = cell, exy = 0; const eyx = cell/2, eyy = -cell*sqrt3/2;
      const cols = Math.ceil(canvas.width / cell)+4; const rows = Math.ceil(canvas.height / (cell*sqrt3/2))+6;
      for(let k=-rows;k<=rows;k++){ // constant k2
        const p1x = cx + (-cols)*exx + k*eyx; const p1y = cy + (-cols)*exy + k*eyy;
        const p2x = cx + (cols)*exx + k*eyx; const p2y = cy + (cols)*exy + k*eyy; ctx.moveTo(p1x,p1y); ctx.lineTo(p2x,p2y); }
      for(let k=-cols;k<=cols;k++){ // constant k1
        const p1x = cx + k*exx + (-rows)*eyx; const p1y = cy + k*exy + (-rows)*eyy;
        const p2x = cx + k*exx + (rows)*eyx; const p2y = cy + k*exy + (rows)*eyy; ctx.moveTo(p1x,p1y); ctx.lineTo(p2x,p2y); }
      for(let k=-cols;k<=cols;k++){ // ex-ey
        const p1x = cx + k*(exx-eyx) + (-rows)*eyx; const p1y = cy + k*(exy-eyy) + (-rows)*eyy;
        const p2x = cx + k*(exx-eyx) + (rows)*eyx; const p2y = cy + k*(exy-eyy) + (rows)*eyy; ctx.moveTo(p1x,p1y); ctx.lineTo(p2x,p2y); }
    }
    ctx.stroke();

    // Prepare tone nodes (playable). They occupy discrete (gx,gy) derived from ids.
    const roots = getRootsMeta(coll); const multi = isMultiGen(coll);
    const r = DOT_BASE_R * dpr * Math.min(1.6, Math.max(0.55, cell/70));
    for(const t of tones){
      const { gx, gy } = deriveCoords(t); if(!isFinite(gx)||!isFinite(gy)) continue;
      const tx = mode==='square' ? gx : (gx + 0.5*gy);
      const tyUnits = mode==='square' ? gy : (-sqrt3/2)*gy;
      const x = cx + tx*cell; const y = cy - tyUnits*cell;
      if(x < -r || x > canvas.width + r || y < -r || y > canvas.height + r) continue;
      const isUnison = t.id==='0';
      if(isUnison){ drawUnisonDot(ctx, { x, y, r }); }
      else { ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle = t.id.startsWith('g1-')? '#7aa2ff' : (t.id.startsWith('g2-')? '#ffb37a' : '#9fb0c9'); ctx.fill(); ctx.strokeStyle='#17202e'; ctx.lineWidth=1.1; ctx.stroke(); }
      if(cell > 55){ const label = computeLabel(t, roots, multi); drawLabel(ctx, { x, y: y - (r+6), text: label, color:'#d4e6ff', baseline:'middle' }); }
      nodes.push({ x, y, r: r+2, tone: t });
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
