import { GeometryMode } from './constants';

export interface GeometryBackend {
  id: GeometryMode;
  /** Project logical lattice coordinates (gx, gy) into abstract grid units prior to pixel scaling and centering. */
  project(gx: number, gy: number): { xUnits: number; yUnits: number };
  /** Inverse project from abstract grid units (xUnits,yUnits) back to fractional (gx,gy). */
  inverse(xUnits: number, yUnits: number): { gx: number; gy: number };
  /** Draw the infinite-ish grid covering the visible canvas area. */
  drawGrid(ctx: CanvasRenderingContext2D, cx: number, cy: number, width: number, height: number, cell: number): void;
}

export const squareGeometry: GeometryBackend = {
  id: GeometryMode.Square,
  project(gx, gy){ return { xUnits: gx, yUnits: gy }; },
  inverse(xUnits, yUnits){ return { gx: xUnits, gy: yUnits }; },
  drawGrid(ctx, cx, cy, width, height, cell){
    ctx.beginPath();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    const colsLeft = Math.ceil(cx / cell)+2, colsRight = Math.ceil((width-cx)/cell)+2;
    for(let i=-colsLeft;i<=colsRight;i++){ const x = cx + i*cell; ctx.moveTo(x,0); ctx.lineTo(x,height); }
    const rowsUp = Math.ceil(cy / cell)+2, rowsDown = Math.ceil((height-cy)/cell)+2;
    for(let j=-rowsUp;j<=rowsDown;j++){ const y = cy + j*cell; ctx.moveTo(0,y); ctx.lineTo(width,y); }
    ctx.stroke();
  }
};

const SQRT3 = Math.sqrt(3);
export const triangularGeometry: GeometryBackend = {
  id: GeometryMode.Triangular,
  project(gx, gy){
    // xUnits matches previous tx = gx + 0.5*gy; yUnits matches previous tyUnits = (-sqrt3/2)*gy (note sign inversion handled by caller when computing pixel y)
    return { xUnits: gx + 0.5*gy, yUnits: gy * (SQRT3/2) }; // caller subtracts yUnits*cell from cy
  },
  inverse(xUnits, yUnits){
    // From project: xUnits = gx + 0.5*gy; yUnits = (√3/2)*gy
    const gy = yUnits / (SQRT3/2);
    const gx = xUnits - 0.5*gy;
    return { gx, gy };
  },
  drawGrid(ctx, cx, cy, width, height, cell){
    ctx.beginPath();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    const exx = cell, exy = 0;               // a = (1,0)
    const eyx = cell/2, eyy = -cell*SQRT3/2; // b = (1/2,-√3/2)
    const N = Math.ceil(width / cell)+4;
    const M = Math.ceil(height / (cell*SQRT3/2))+4;
    for(let j=-M; j<=M; j++){ // family 1
      const iMin = -N, iMax = N;
      const x1 = cx + (iMin*exx + j*eyx); const y1 = cy + (iMin*exy + j*eyy);
      const x2 = cx + (iMax*exx + j*eyx); const y2 = cy + (iMax*exy + j*eyy);
      ctx.moveTo(x1,y1); ctx.lineTo(x2,y2);
    }
    for(let i=-N; i<=N; i++){ // family 2
      const jMin = -M, jMax = M;
      const x1 = cx + (i*exx + jMin*eyx); const y1 = cy + (i*exy + jMin*eyy);
      const x2 = cx + (i*exx + jMax*eyx); const y2 = cy + (i*exy + jMax*eyy);
      ctx.moveTo(x1,y1); ctx.lineTo(x2,y2);
    }
    const kMin = -N - M, kMax = N + M; // family 3
    for(let k=kMin; k<=kMax; k++){
      let iStart = Math.max(-N, k - M);
      let iEnd = Math.min(N, k + M);
      if(iStart > iEnd) continue;
      const jStart = k - iStart;
      const jEnd = k - iEnd;
      const x1 = cx + (iStart*exx + jStart*eyx); const y1 = cy + (iStart*exy + jStart*eyy);
      const x2 = cx + (iEnd*exx + jEnd*eyx); const y2 = cy + (iEnd*exy + jEnd*eyy);
      ctx.moveTo(x1,y1); ctx.lineTo(x2,y2);
    }
    ctx.stroke();
  }
};

export function getGeometry(mode: GeometryMode): GeometryBackend {
  return mode===GeometryMode.Square ? squareGeometry : triangularGeometry;
}
