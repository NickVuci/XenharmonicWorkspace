// equalDivisions.ts (Phase 1 Core)
// Core math for equal division overlays (logarithmic, linear frequency, reciprocal frequency)
// Phase 1: computation only. No rendering, bus, or UI integration yet.

import type { Tone, ToneCollection } from '../core/tuning';

export type EqualDivisionMode = 'log' | 'linearFreq' | 'reciprocalFreq';

export interface EqualDivisionSpec {
  id: string;                 // stable identifier e.g. 'ed-log-12'
  mode: EqualDivisionMode;
  divisions: number;          // N (segments) >=1
  includeEndpoints?: boolean; // include k=0 and k=N; default false (skip duplicates of unison/period)
  labelPrefix?: string;       // prefix for labels (fallback derived from mode)
  style?: 'points' | 'lines' | 'points+lines'; // placeholder for later phases
  addToScale?: boolean;       // placeholder flag for later commit logic
  toleranceCents?: number;    // duplicate merge tolerance (default 0.5) for future use
}

export interface DivisionPoint {
  k: number;         // index 0..N
  posCents: number;  // within [0, periodCents]
  label: string;     // prefix + k
  isEndpoint: boolean;
}

export interface DivisionOverlay {
  spec: EqualDivisionSpec;
  periodCents: number;
  points: DivisionPoint[]; // sorted ascending posCents
}

function defaultPrefix(mode: EqualDivisionMode): string {
  switch(mode){
    case 'log': return 'L';
    case 'linearFreq': return 'A';
    case 'reciprocalFreq': return 'R';
  }
}

/** Compute equal division overlay relative to the provided period (in cents). */
export function computeEqualDivisions(spec: EqualDivisionSpec, ctx: { periodCents: number }): DivisionOverlay {
  const periodCents = ctx.periodCents;
  if(!isFinite(periodCents) || periodCents <= 0){
    return { spec, periodCents, points: [] };
  }
  let N = Math.max(1, Math.floor(spec.divisions));
  const includeEP = !!spec.includeEndpoints;
  const prefix = spec.labelPrefix || defaultPrefix(spec.mode);
  const points: DivisionPoint[] = [];
  const R = Math.pow(2, periodCents / 1200); // ratio of period

  for(let k=0; k<=N; k++){
    if(!includeEP && (k===0 || k===N)) continue; // skip endpoints when not requested
    let posCents: number;
    switch(spec.mode){
      case 'log': {
        posCents = (k / N) * periodCents;
        break;
      }
      case 'linearFreq': {
        // f_k / f0 = 1 + (k/N)*(R-1)
        const rel = 1 + (k / N) * (R - 1);
        posCents = 1200 * Math.log2(rel);
        break;
      }
      case 'reciprocalFreq': {
        // f_k / f0 = 1 / (1 - k*A) where A = (1 - 1/R)/N
        const A = (1 - 1 / R) / N;
        const rel = 1 / (1 - k * A);
        posCents = 1200 * Math.log2(rel);
        break;
      }
      default:
        throw new Error('Unsupported equal division mode: ' + (spec as any).mode);
    }
    // Guard numerical issues (should not exceed period except rounding for endpoints)
    if(posCents < 0) posCents = 0; // clamp
    if(posCents > periodCents) posCents = periodCents;
    const label = prefix + k;
    points.push({ k, posCents, label, isEndpoint: (k===0 || k===N) });
  }

  // Sort and collapse near duplicates (rare but protects float issues)
  points.sort((a,b)=> a.posCents - b.posCents || a.k - b.k);
  const collapsed: DivisionPoint[] = [];
  const tol = spec.toleranceCents ?? 1e-6; // very small; visual merging done later
  for(const p of points){
    const last = collapsed[collapsed.length-1];
    if(last && Math.abs(last.posCents - p.posCents) < tol){
      // prefer lower k (already inserted) keep existing
      continue;
    }
    collapsed.push(p);
  }

  return { spec, periodCents, points: collapsed };
}

/** Apply divisions to a cloned ToneCollection (Phase 5 placeholder). For now we expose a pure function. */
export function applyDivisionsToCollection(coll: ToneCollection, overlay: DivisionOverlay): ToneCollection {
  // Shallow clone structure; copy tones array
  const cloned: ToneCollection = { periodCents: coll.periodCents, tones: [...coll.tones.map(t=> ({ ...t }))] };
  const unison = cloned.tones.find(t=> t.id==='0');
  const refHz = unison ? unison.freqHz : 440; // fallback
  const periodCents = cloned.periodCents;
  const tolerance = overlay.spec.toleranceCents ?? 0.5;
  for(const p of overlay.points){
    if(p.isEndpoint) continue; // Skip endpoints when injecting
    const exists = cloned.tones.some(t=> Math.abs(t.posCents - p.posCents) < tolerance);
    if(exists) continue;
    const freqHz = refHz * Math.pow(2, p.posCents / 1200);
    cloned.tones.push({ id: `${overlay.spec.id}-${p.k}`, index: p.k, posCents: p.posCents, cents: p.posCents, freqHz });
  }
  cloned.tones.sort((a,b)=> a.posCents - b.posCents || a.id.localeCompare(b.id));
  return cloned;
}

// Lightweight in-file harness (manual): uncomment to debug during dev.
// (window as any).__dbgEqualDivisions = (spec: EqualDivisionSpec, periodCents: number)=>{
//   const ov = computeEqualDivisions(spec, { periodCents });
//   console.log('[equal divisions overlay]', ov);
//   return ov;
// };
