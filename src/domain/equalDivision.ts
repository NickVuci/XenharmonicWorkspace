// Equal Division (ED / EDO) detection & snapping logic
// Centralized module using numeric helpers. Designed per design doc.

import { quantizeCents, internalTol } from './numeric';

export interface EDHit {
  k: number;               // number of equal divisions of the period
  m: number;               // generator numerator (reduced)
  fraction: string;        // "m/k"
  generatorExact: number;  // exact generator cents (period * m/k)
  stepSize: number;        // period / k
  genError: number;        // absolute error vs current generator (cents)
}

export interface EDSnapConfig {
  maxK: number;                // search limit for k
  genWindowCents: number;      // outer detection window (exit window)
  enterWindowCents?: number;   // tighter window to begin snapping
  internalEpsilon?: number;    // override internal epsilon
  periodCents?: number;        // default 1200
  requireReduced?: boolean;    // if true, only consider reduced m/k (gcd=1) (default true)
}

export interface EDSnapState {
  snapped: boolean;
  currentHit?: EDHit;          // hit we are snapped to
}

function gcd(a: number, b: number): number {
  while (b !== 0) { const t = a % b; a = b; b = t; }
  return Math.abs(a);
}

function makeHit(k: number, m: number, period: number, gen: number): EDHit {
  const step = period / k;
  const generatorExact = (m / k) * period;
  const genError = Math.abs(generatorExact - gen);
  return {
    k,
    m,
    fraction: `${m}/${k}`,
    generatorExact: quantizeCents(generatorExact),
    stepSize: quantizeCents(step),
    genError
  };
}

export function findNearestED(generatorCents: number, cfg: EDSnapConfig): EDHit | undefined {
  const period = cfg.periodCents ?? 1200;
  const maxK = Math.max(2, cfg.maxK|0);
  const win = cfg.genWindowCents;
  const requireReduced = cfg.requireReduced !== false; // default true
  let best: EDHit | undefined;
  for (let k=2; k<=maxK; k++) {
    // ideal m approx
    const mApprox = Math.round(generatorCents * k / period);
    if (mApprox <= 0 || mApprox >= k) continue; // invalid
    if (requireReduced && gcd(mApprox, k) !== 1) continue;
    const hit = makeHit(k, mApprox, period, generatorCents);
    if (hit.genError <= win) {
      if (!best || hit.genError < best.genError) best = hit;
    }
  }
  return best;
}

export function enumerateEDHits(generatorCents: number, cfg: EDSnapConfig): EDHit[] {
  const period = cfg.periodCents ?? 1200;
  const maxK = Math.max(2, cfg.maxK|0);
  const win = cfg.genWindowCents;
  const requireReduced = cfg.requireReduced !== false;
  const out: EDHit[] = [];
  for (let k=2; k<=maxK; k++) {
    const mApprox = Math.round(generatorCents * k / period);
    if (mApprox <= 0 || mApprox >= k) continue;
    if (requireReduced && gcd(mApprox, k) !== 1) continue;
    const hit = makeHit(k, mApprox, period, generatorCents);
    if (hit.genError <= win) out.push(hit);
  }
  out.sort((a,b)=> a.genError - b.genError || a.k - b.k);
  return out;
}

export function shouldSnap(generatorCents: number, prev: EDSnapState, cfg: EDSnapConfig): EDSnapState {
  const period = cfg.periodCents ?? 1200;
  const enterWin = cfg.enterWindowCents ?? cfg.genWindowCents * 0.5;
  const exitWin = cfg.genWindowCents;
  const candidate = findNearestED(generatorCents, cfg);

  if (!prev.snapped) {
    if (candidate && candidate.genError <= enterWin) {
      return { snapped: true, currentHit: candidate };
    }
    return { snapped: false };
  }
  // If snapped previously
  if (!candidate) return { snapped: false }; // lost any nearby hit
  const same = prev.currentHit && candidate.k === prev.currentHit.k && candidate.m === prev.currentHit.m;
  if (same && candidate.genError <= exitWin) {
    // remain snapped (update error if changed)
    return { snapped: true, currentHit: candidate };
  }
  // Possibly switch to closer candidate inside enter window
  if (candidate.genError <= enterWin) {
    return { snapped: true, currentHit: candidate };
  }
  return { snapped: false };
}

export function snapGenerator(generatorCents: number, state: EDSnapState): number {
  if (!state.snapped || !state.currentHit) return generatorCents;
  return state.currentHit.generatorExact;
}

// Convenience: produce status summary for debugging in console
export function edSnapSummary(gen: number, state: EDSnapState): string {
  if (!state.snapped || !state.currentHit) return `gen=${gen.toFixed(6)} (free)`;
  const h = state.currentHit;
  return `gen=${gen.toFixed(6)} snapped-> ${h.fraction} (${h.generatorExact.toFixed(6)}c; err=${h.genError.toExponential(2)})`;
}

// Optional global exposure for quick experimentation
if (typeof window !== 'undefined') {
  (window as any).__ed = { findNearestED, enumerateEDHits, shouldSnap, snapGenerator, edSnapSummary };
}
