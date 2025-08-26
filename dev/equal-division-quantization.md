# Equal Division (ED / EDO) Quantization & Snapping Design

Goal: Centralize logic for:
- High‑precision cent quantization / merging
- Detecting when a parameter (e.g. generator) is effectively at an equal division
- Optional snapping ("magnetic") to canonical equal tunings
- Reusable utilities for MOS, visualizers, future modules

## 1. Core Concepts

1. **Equal Division Condition**  
A scale of length k is an equal division (EDO) if all steps ≈ period / k.  
For a single generator g (0 < g < period), an ED alignment occurs when:  
  g ≈ (m / k) * period for integers k ≥ 2 and 1 ≤ m < k (usually reduced m/k).  
Example: 700c ≈ 7/12 * 1200c.

2. **Dual Threshold Strategy**  
- Internal epsilon: absorbs floating noise (e.g. 1e-8 c). Never user-facing.  
- Semantic proximity window: e.g. 0.001 c (configurable) to declare “approaching ED”.

3. **Snapping vs Detection**  
- Detection: flag that current parameters are within window of an ED target.  
- Snapping: actively set value = canonical ED value (with hysteresis to prevent jitter).

4. **Hysteresis Windows**  
Enter snap at tighter thresholdEnter (e.g. 0.0005 c), remain snapped until leaving thresholdExit (e.g. 0.0015 c).

5. **Representation**  
Provide both: canonical exact value (period * m / k), display cents (rounded), fraction m/k reduced, pre-snap error.

## 2. Proposed Module API (TypeScript)

```ts
// filepath (planned): src/domain/equalDivision.ts
export interface EDHit {
  k: number;          // division size
  m: number;          // generator numerator (reduced)
  fraction: string;   // "m/k"
  generatorExact: number; // cents
  stepSize: number;   // period / k
  genError: number;   // |currentGen - generatorExact| (cents)
}

export interface EDSnapConfig {
  maxK: number;             // search up to this k
  genWindowCents: number;   // outer detection window (e.g. 0.001)
  enterWindowCents?: number; // tighter enter window (default 0.5 * genWindowCents)
  internalEpsilon?: number;  // float noise merge (default 1e-8)
  periodCents?: number;      // default 1200
}

export interface EDSnapState {
  snapped: boolean;
  currentHit?: EDHit;
}

export function findNearestED(generatorCents: number, cfg: EDSnapConfig): EDHit | undefined;
export function enumerateEDHits(generatorCents: number, cfg: EDSnapConfig): EDHit[]; // optional multi-suggestions
export function shouldSnap(generatorCents: number, prev: EDSnapState, cfg: EDSnapConfig): EDSnapState;
export function snapGenerator(generatorCents: number, state: EDSnapState): number; // returns adjusted value
```

## 3. Detection Algorithm (findNearestED)
For k = 2..maxK:
- m ≈ round(generatorCents * k / periodCents)
- Ensure 0 < m < k and gcd(m,k)=1 (or allow unreduced if desired)
- candidate = (m/k) * periodCents
- error = |candidate - generator|
- Keep smallest error under genWindowCents. Return EDHit or undefined.

## 4. Snapping Policy (shouldSnap)
State Machine:
- If !snapped and error <= enterWindow → snapped=true.
- If snapped and same (m,k) && error <= exitWindow (genWindow) → remain.
- Else snapped=false.

enterWindow = enterWindowCents || genWindowCents * 0.5  
exitWindow  = genWindowCents

## 5. Integration Points
1. **Generator Input / Slider**: Apply snapping logic per change (debounced). Show badge, allow shift-key override.  
2. **MOS Detector**: Use snapped value so ED candidate guaranteed.  
3. **Horogram / Lattice Views**: Highlight ED ring or radial line; unify quantization.  
4. **Scale Builder**: Offer quick “Jump to 12-ED” button leveraging enumeration.

## 6. Quantization Utilities Consolidation
Move from `mos.ts` to `numeric.ts`:
```ts
// src/domain/numeric.ts
export const CENT_QUANT_FACTOR = 1e10;
export function quantizeCents(x:number){ return Math.round(x*CENT_QUANT_FACTOR)/CENT_QUANT_FACTOR; }
export function uniqueWithTol(vals:number[], tol:number): number[] { /* existing logic */ }
export const INTERNAL_POS_EPS = 1e-8;
export const INTERNAL_REL_EPS_FACTOR = 1e-11;
export const MIN_STEP_DIST = 1e-5; // separation to treat sizes distinct
```

## 7. UI / UX Recommendations
- Badge: `Snapped: ED 7/12 (700.0000c)`
- Tooltip: "Magnetic snapping within ±0.001c; hold Shift to ignore"
- Toggle: `[x] ED Snapping` (persist in localStorage)
- Multi-hit dropdown when multiple k within window (rare).

## 8. Performance
- maxK ~ 128 is trivial (O(maxK)).  
- Debounce slider to ~16ms.
- Reuse last hit as search hint (optional micro-optimization).

## 9. Edge Cases & Pitfalls
| Case | Issue | Mitigation |
|------|-------|-----------|
| Very small generator (<1c) | Many trivial m/k | Impose min generator or ignore k where m=0 |
| Multiple close hits | Flicker | Hysteresis + lock to first entered |
| User wants raw ratio | Shift override / toggle off |
| Non-1200 period | Always use runtime periodCents |
| Large k aliasing | Increase maxK if user requests |

## 10. Future Extensions
- Adaptive window scaling with 1/k.
- Enumerate next/previous ED targets with delta display.
- EMA smoothing of noisy inputs before snap check.
- Export ED metadata along with scale builds.

## 11. Implementation Order (Minimal)
1. numeric.ts (quantization utilities)  
2. equalDivision.ts (findNearestED + state machine)  
3. Integrate snapping in generator input  
4. MOS uses centralized quantization  
5. UI indicators + tests  

## 12. Example Usage
```ts
import { findNearestED, shouldSnap, snapGenerator } from './equalDivision';
let snapState: EDSnapState = { snapped:false };
function onGeneratorChange(raw: number){
  const cfg = { maxK:64, genWindowCents:0.001, periodCents:1200 };
  snapState = shouldSnap(raw, snapState, cfg);
  const effective = snapState.snapped ? snapGenerator(raw, snapState) : raw;
  updateGeneratorUI(effective, snapState.currentHit);
}
```

## 13. Threshold Guidance
- genWindowCents: 0.001 default  
- enterWindowCents: 0.0005 (if unset)  
- internalEpsilon: 1e-8  

---
**Summary:** Central module providing ED detection, hysteretic snapping, and unified quantization utilities. Enables consistent behavior across MOS, lattices, and future views while preventing floating noise inconsistencies.
