// Generic canvas drawing helpers shared by renderers (Phase 3)
export const DOT_BASE_R = 7;
export const HALO_SCALE = 2.2;
export const UNISON_OUTER_SCALE = 2.4;
export const PERIOD_OUTER_SCALE = 2.4;
export const LABEL_STACK_SPACING = 12;
export const HIGHLIGHT_R = 18;

interface Palette { base:string; stroke:string; halo:string; label:string; }

export function drawToneDot(ctx: CanvasRenderingContext2D, opts: { x:number; y:number; r:number; palette: Palette; }){
  const { x,y,r,palette } = opts;
  // Halo
  ctx.beginPath(); ctx.arc(x,y,r*HALO_SCALE,0,Math.PI*2); ctx.fillStyle=palette.halo; ctx.fill();
  // Core dot
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle=palette.base; ctx.strokeStyle=palette.stroke; ctx.fill(); ctx.lineWidth=1.5; ctx.stroke();
}

export function drawUnisonDot(ctx: CanvasRenderingContext2D, opts:{ x:number; y:number; r:number; }){
  const { x,y,r } = opts;
  ctx.beginPath(); ctx.arc(x,y,r*UNISON_OUTER_SCALE,0,Math.PI*2); ctx.fillStyle='rgba(255,255,255,0.15)'; ctx.fill();
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle='#ffffff'; ctx.strokeStyle='#ffffff'; ctx.lineWidth=1.5; ctx.fill(); ctx.stroke();
}

export function drawPeriodDot(ctx: CanvasRenderingContext2D, opts:{ x:number; y:number; r:number; }){
  const { x,y,r } = opts;
  ctx.beginPath(); ctx.arc(x,y,r*PERIOD_OUTER_SCALE,0,Math.PI*2); ctx.fillStyle='rgba(255,255,255,0.15)'; ctx.fill();
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle='#ffffff'; ctx.strokeStyle='#ffffff'; ctx.lineWidth=1.5; ctx.fill(); ctx.stroke();
}

export function drawHighlight(ctx: CanvasRenderingContext2D, opts:{ x:number; y:number; r?:number; }){
  const { x,y,r = HIGHLIGHT_R } = opts;
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=2; ctx.stroke();
}

export function drawLabel(ctx: CanvasRenderingContext2D, opts:{ x:number; y:number; text:string; color:string; align?:CanvasTextAlign; baseline?:CanvasTextBaseline; }){
  const { x,y,text,color,align='center', baseline='bottom' } = opts;
  ctx.fillStyle=color;
  ctx.textAlign=align;
  ctx.textBaseline=baseline;
  ctx.font='12px system-ui, sans-serif';
  ctx.fillText(text, x, y);
}
