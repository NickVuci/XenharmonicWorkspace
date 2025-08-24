import type { ToneCollection, Tone } from '../core/tuning';
import { on } from '../bus';
import { computeLabel, getRootsMeta, isMultiGen } from './shared';
import { drawLabel, drawHighlight, DOT_BASE_R, drawUnisonDot } from './drawUtil';

interface InternalNode { gx:number; gy:number; tone: Tone; }
interface NodeGeom { x:number; y:number; r:number; tone: Tone; }

export function mountLattice(canvas: HTMLCanvasElement){
  let coll: ToneCollection | null = null;
  const active: Set<string> = new Set();
  const dpr = Math.max(1, window.devicePixelRatio||1);
  let mode: 'square' | 'triangular' = 'square';
  let zoom = 1;
  let nodes: NodeGeom[] = [];

  // Inject simple overlay controls (mode toggle & zoom +/-)
  const parent = canvas.parentElement || document.body;
  const ui = document.createElement('div');
  ui.style.position='absolute'; ui.style.top='6px'; ui.style.right='6px'; ui.style.display='flex'; ui.style.gap='4px'; ui.style.zIndex='10';
  ui.innerHTML = `
    <button data-act="zoom-out" style="width:28px;height:28px;line-height:1;background:#1d2b46;color:#fff;border:1px solid #33485f;border-radius:4px;cursor:pointer">−</button>
    <button data-act="zoom-in" style="width:28px;height:28px;line-height:1;background:#1d2b46;color:#fff;border:1px solid #33485f;border-radius:4px;cursor:pointer">+</button>
    <button data-act="mode" title="Toggle lattice geometry" style="height:28px;padding:0 8px;background:#263b5d;color:#fff;border:1px solid #33485f;border-radius:4px;cursor:pointer;font-size:12px">Sq</button>
  `;
  // Ensure parent is positioned
  if(getComputedStyle(parent).position === 'static'){ parent.style.position='relative'; }
  parent.appendChild(ui);

  ui.addEventListener('click', e=>{
    const btn = (e.target as HTMLElement).closest('button'); if(!btn) return;
    const act = btn.getAttribute('data-act');
    if(act==='zoom-in'){ zoom = Math.min(4, zoom * 1.25); requestDraw(); }
    else if(act==='zoom-out'){ zoom = Math.max(0.4, zoom / 1.25); requestDraw(); }
    else if(act==='mode'){ mode = mode==='square' ? 'triangular' : 'square'; (btn as HTMLButtonElement).textContent = mode==='square'? 'Sq':'Tri'; requestDraw(); }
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
    if(parts.length!==2){ return { gx: 0, gy: 0 }; }
    const prefix = parts[0];
    const step = parseInt(parts[1],10)||0;
    if(prefix==='g1') return { gx: step, gy: 0 };
    if(prefix==='g2') return { gx: 0, gy: step };
    const gMatch = prefix.match(/^g(\d+)$/); if(gMatch){
      const n = parseInt(gMatch[1],10);
      return { gx: step, gy: step * (n-1) }; // simple spreading
    }
    if(prefix.startsWith('ed')) return { gx: NaN, gy: NaN }; // skip ED overlay tones
    return { gx: 0, gy: 0 };
  }

  let rafId = 0;
  function requestDraw(){ cancelAnimationFrame(rafId); rafId = requestAnimationFrame(draw); }

  function draw(){
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,canvas.width, canvas.height);
    ctx.fillStyle = '#0d1428';
    ctx.fillRect(0,0,canvas.width, canvas.height);
    nodes = [];
    if(!coll) return;

    const roots = getRootsMeta(coll);
    const multi = isMultiGen(coll);
    const base: InternalNode[] = coll.tones
      .filter(t=> !t.id.startsWith('ed-'))
      .map(t=> ({ tone: t, ...deriveCoords(t) }))
      .filter(n=> isFinite(n.gx) && isFinite(n.gy));
    if(!base.length) return;

    // Compute transformed coords for layout
    interface TCoord { n: InternalNode; tx:number; ty:number; }
    const sqrt3 = Math.sqrt(3);
    const tcoords: TCoord[] = base.map(n=>{
      if(mode==='square') return { n, tx: n.gx, ty: n.gy };
      // triangular
      const tx = n.gx + 0.5 * n.gy;
      const ty = - (sqrt3/2) * n.gy;
      return { n, tx, ty };
    });
    const xs = tcoords.map(c=> c.tx); const ys = tcoords.map(c=> c.ty);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = 50 * dpr;
  const availW = canvas.width - pad*2;
  const availH = canvas.height - pad*2;
  let spanX = maxX - minX || 1;
  let spanY = maxY - minY || 1;
  // base scale to fit entire lattice
  let scaleBase = Math.min(availW / spanX, availH / spanY);
  // Clamp zoom so grid never overflows canvas
  let maxZoom = Math.min(canvas.width/(spanX*scaleBase+pad*2), canvas.height/(spanY*scaleBase+pad*2), 4);
  zoom = Math.max(0.4, Math.min(zoom, maxZoom));
  const scale = scaleBase * zoom;
  // Center lattice in canvas
  const offsetX = pad + (availW - spanX*scale)/2 - minX*scale;
  const offsetY = pad + (availH - spanY*scale)/2 - minY*scale;

    // Draw lattice background lines (limited density)
    ctx.strokeStyle = mode==='square' ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if(mode==='square'){
      // derive integer ranges
      const gxVals = Array.from(new Set(base.map(b=> b.gx))).sort((a,b)=> a-b);
      const gyVals = Array.from(new Set(base.map(b=> b.gy))).sort((a,b)=> a-b);
      for(const gx of gxVals){
        let x = offsetX + (gx - minX) * scale; // only valid if minX maps exactly; but minX is from transformed coords, so adjust using transform
      }
      // Instead draw using transformed axis increments along tx/ty grid - simplified: skip dense grid, draw bounding box frame
      ctx.rect(offsetX + minX*scale, offsetY + minY*scale, spanX*scale, spanY*scale);
    } else {
      // triangular: just frame as well
      ctx.rect(offsetX + minX*scale, offsetY + minY*scale, spanX*scale, spanY*scale);
    }
    ctx.stroke();

    const baseR = DOT_BASE_R * dpr * Math.min(1.6, Math.max(0.6, scale/60));
    for(const c of tcoords){
      const x = offsetX + c.tx * scale;
      const y = offsetY + c.ty * scale;
      const t = c.n.tone;
      const label = computeLabel(t, roots, multi);
      const isUnison = t.id==='0';
      if(isUnison){ drawUnisonDot(ctx, { x, y, r: baseR }); }
      else {
        ctx.beginPath(); ctx.arc(x,y,baseR,0,Math.PI*2);
        if(t.id.startsWith('g1-')) ctx.fillStyle = '#7aa2ff';
        else if(t.id.startsWith('g2-')) ctx.fillStyle = '#ffb37a';
        else ctx.fillStyle = '#9fb0c9';
        ctx.fill(); ctx.strokeStyle='#1a1a1a'; ctx.lineWidth=1.1; ctx.stroke();
      }
      // Only show labels if scale large enough
      if(scale > 40){
        drawLabel(ctx, { x, y: y - (baseR+6), text: label, color:'#d4e6ff', baseline:'middle' });
      }
      nodes.push({ x, y, r: baseR+2, tone: t });
    }
    for(const id of active){ const n = nodes.find(nn=> nn.tone.id===id); if(n){ drawHighlight(ctx, { x:n.x, y:n.y }); } }
  }

  // Events
  const offScale = on('scale/update', ({ coll: c })=>{ coll = c; requestDraw(); });
  const offSel = on('tone/select', ({ id })=>{ active.add(id); requestDraw(); });
  const offOn = on('tone/noteOn', ({ id })=>{ active.add(id); requestDraw(); });
  const offOff = on('tone/noteOff', ({ id })=>{ active.delete(id); requestDraw(); });
  resize();
  requestDraw();
  return ()=>{ offScale(); offSel(); offOn(); offOff(); cancelAnimationFrame(rafId); window.removeEventListener('resize', resize); try { ui.remove(); } catch{} };
}
