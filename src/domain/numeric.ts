// Centralized numeric / quantization utilities for tuning & MOS logic
// Future modules (equal division snapping, lattice views) should import from here.

export const CENT_QUANT_FACTOR = 1e10; // 1e-10 cent grid
export const INTERNAL_POS_EPS = 1e-8;  // absolute epsilon for merging nearly identical cents
export const INTERNAL_REL_EPS_FACTOR = 1e-11; // relative epsilon * period
export const MIN_STEP_DIST = 1e-5; // minimum cents separation to regard two step sizes as distinct

export function quantizeCents(x: number): number {
  return Math.round(x * CENT_QUANT_FACTOR) / CENT_QUANT_FACTOR;
}

// Merge sorted values whose gap <= tol (order independent input)
export function uniqueWithTol(vals: number[], tol: number): number[] {
  if (!vals.length) return [];
  const sorted = [...vals].sort((a,b)=> a-b);
  const out: number[] = [sorted[0]];
  let last = sorted[0];
  for (let i=1;i<sorted.length;i++) {
    const v = sorted[i];
    if (Math.abs(v - last) > tol) { out.push(v); last = v; }
  }
  return out;
}

export function internalTol(periodCents: number): number {
  return Math.max(INTERNAL_POS_EPS, periodCents * INTERNAL_REL_EPS_FACTOR);
}
