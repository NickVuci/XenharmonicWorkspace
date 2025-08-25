import { GeometryMode } from './constants';
import type { GeometryBackend } from './geometry';

export interface TriadNodeLike { gx?:number; gy?:number; tone:{ id:string; freqHz:number }; }

const SQRT3 = Math.sqrt(3);

/**
 * Detect a triangular lattice cell triad under pointer for triangular geometry.
 * Uses inverse of project():
 *  project: xUnits = gx + 0.5*gy; yUnits = (√3/2)*gy; pixel: x = cx + xUnits*cell; y = cy - yUnits*cell
 *  inverse: dy = (cy - y)/cell; gyf = dy / (√3/2); dx = (x - cx)/cell; gxf = dx - 0.5*gyf.
 */
export function detectTriad(args:{
  mode: GeometryMode;
  nodes: TriadNodeLike[];
  x: number; y: number; // canvas pixel coords (already DPR-scaled)
  cx: number; cy: number; cell: number;
  geometry: GeometryBackend;
}): string[] | null {
  const { mode, nodes, x, y, cx, cy, cell } = args;
  if(mode !== GeometryMode.Triangular) return null;
  if(!cell) return null;
  const dyUnits = (cy - y) / cell; // yUnits = (√3/2)*gy
  const gyf = dyUnits / (SQRT3/2);
  const dxUnits = (x - cx) / cell; // xUnits = gx + 0.5*gy
  const gxf = dxUnits - 0.5*gyf;
  if(!isFinite(gxf) || !isFinite(gyf)) return null;
  const i = Math.floor(gxf); const j = Math.floor(gyf);
  const fx = gxf - i; const fy = gyf - j;
  const tri = (fx + fy <= 1) ? [[i,j],[i+1,j],[i,j+1]] : [[i+1,j],[i+1,j+1],[i,j+1]];
  const out: string[] = [];
  for(const [gx,gy] of tri){ const n = nodes.find(nn=> nn.gx===gx && nn.gy===gy); if(n){ out.push(n.tone.id); } }
  const uniq = Array.from(new Set(out));
  return uniq.length===3 ? uniq : null;
}
