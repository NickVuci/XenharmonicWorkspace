# Equal Divisions Module Plan

Date: 2025-08-23
Status: Draft
Owner: (assign)

## Goals
Provide a unified module to generate and visualize several kinds of *equal* (or evenly parameterized) divisions of a period so they can:
- Appear as an overlay (points, lines, or both) on existing circle + line visuals.
- Optionally become playable tones (ephemeral or committed into the current `ToneCollection`).
- Support three parameterization domains:
  1. Logarithmic (standard N-EDO / equal temperament over the period)
  2. Arithmetic (equal steps in linear frequency between 1/1 and the period ratio)
  3. Reciprocal-Arithmetic (equal steps in 1/f, i.e. harmonic-like spacing)

## Non-Goals (Initial Phase)
- Persist user-defined equal division overlays across sessions (could add later via localStorage).
- Automatic best rational approximation labeling (can leverage existing ratio approximation later).
- Multi-period or chained division overlays.

## Terminology & Math
Let period ratio be `R` (>=1). If only `periodCents` is available, `R = 2^(periodCents/1200)`.
Let `N` = number of divisions (segments). Points considered are usually k = 0..N. We will allow `includeEndpoints` to drop 0 and/or period duplicate where appropriate.
All generated positions are converted to cents positions `posCents` in `[0, periodCents]`.

### 1. Logarithmic Equal Division (Log / 'log')
Classic equal temperament: `posCents_k = k * (periodCents / N)`.
- If endpoints included, k=0..N. Otherwise often we exclude k=0 and k=N (already represented by unison & period reference).
- When added to scale: skip unison (0) and period (duplicates) by tolerance.

### 2. Arithmetic Equal Divisions in Frequency (Linear / 'linearFreq')
Equal steps in *frequency* between `f0` and `f1 = f0 * R`.
Let `Δf = (f1 - f0) / N`. k-th frequency `f_k = f0 + k * Δf`.
Relative factor: `f_k / f0 = 1 + k/N * (R - 1)`.
Convert to cents: `posCents_k = 1200 * log2( 1 + (k/N)*(R - 1) )`.
Monotonic, compressed toward the top in cents.

### 3. Reciprocal-Arithmetic Equal Divisions (Reciprocal / 'reciprocalFreq')
Equal steps in reciprocal frequency (1/f) between `1/f0` and `1/f1 = 1/(f0*R)`.
Let `g0 = 1/f0`, `g1 = g0 / R`. `Δg = (g1 - g0)/N = g0*(1/R - 1)/N` (negative).
`g_k = g0 + k * Δg = g0 * ( 1 + k*(1/R - 1)/N )`.
Frequency ratio: `f_k / f0 = g0 / g_k = 1 / ( 1 + k*(1/R - 1)/N )`.
Define `A = (1 - 1/R)/N` (positive since R>=1). Then:
`f_k / f0 = 1 / ( 1 - k*A )` because `(1/R - 1) = -(1 - 1/R)`.
`posCents_k = 1200 * log2( 1 / (1 - k*A) ) = -1200 * log2( 1 - k*A )`.
This expands intervals upward (denser near unison in frequency, wider in cents near the period).
Constraint safety: For k=N, `1 - N*A = 1 - (1 - 1/R) = 1/R > 0`, so no singularity.

### 4. Optional Future Modes (Not Implemented Yet)
- Equal steps in log(log(f)) or stretched temperaments.
- Equal steps in harmonic index mapping (e.g., mapping k to harmonic (k+1)).

## Data Structures (Proposed)
```
// src/domain/equalDivisions.ts
export type EqualDivisionMode = 'log' | 'linearFreq' | 'reciprocalFreq';

export interface EqualDivisionSpec {
  id: string;                // stable identifier (e.g., 'ed-log-12')
  mode: EqualDivisionMode;
  divisions: number;         // N (segments) >= 1 (practically >=2 for internal points)
  includeEndpoints?: boolean;// default false (omit 0 & period duplicates)
  labelPrefix?: string;      // e.g., 'L', 'A', 'R' or user custom
  style?: 'points' | 'lines' | 'points+lines'; // default 'points'
  addToScale?: boolean;      // if true, points become playable tones injected into coll
  toleranceCents?: number;   // duplicate merge tolerance (default 0.5)
}

export interface DivisionPoint {
  k: number;          // division index (0..N)
  posCents: number;   // within [0, periodCents]
  label: string;      // displayed label (prefix + k or computed)
  isEndpoint: boolean;
}

export interface DivisionOverlay {
  spec: EqualDivisionSpec;
  periodCents: number;
  points: DivisionPoint[];  // sorted ascending posCents
}
```

## Core API
```
computeEqualDivisions(spec: EqualDivisionSpec, ctx: { periodCents: number }): DivisionOverlay;
applyDivisionsToCollection(coll: ToneCollection, overlay: DivisionOverlay): ToneCollection; // returns cloned+augmented
```
- `applyDivisionsToCollection` inserts synthetic tones with ids `${spec.id}-${k}`; skip endpoints unless `spec.includeEndpoints`.
- Each inserted tone: `id`, `index: k`, `posCents`, `cents: posCents` (absolute within period frame), `freqHz` derived from any reference unison inside existing collection (find tone id '0').
- No ratio assignment (set `ratio` undefined) unless a future approximation step is requested.

## Event Bus Additions
Events:
- `divisions/overlay/update` -> `{ overlays: DivisionOverlay[] }` (support multiple overlays layering).
- `divisions/overlay/clear` -> clears overlays.
- `divisions/commit` -> commit one overlay to scale (produces new `ToneCollection` via scale builder augmentation and re-emits `scale/update`).

## Rendering Integration
### Circle Renderer
- Add optional overlay rendering pass after baseline arcs but before labels.
- For each overlay:
  - Lines: draw radial lines at each `posCents` (light alpha color). For spiral: compute angle from posCents using existing `spiralCoord` function (reuse p = posCents / periodCents). Lines extend from center to circle radius R (NOT along spiral path). Distinguish endpoints (maybe thicker or dashed if included).
  - Points-only: small hollow circles (different palette) that are not part of `coll.tones` unless committed. Provide picking if we allow audition — ephemeral frequency computed from unison freq.

### Line Renderer
- Lines: vertical lines at x = (posCents / periodCents) * innerW + padding.
- Points: small markers at baseline y.

### Picking Logic
- Maintain separate `overlayGeom` arrays. On pointer press, if overlay point clicked and `addToScale==false`, emit `tone/noteOn` with synthesized ephemeral id (e.g., `ovp:specId:k`). Also optionally emit `tone/select` for highlight.

## UI Integration (Phase 2+)
New panel `Equal Divisions` (e.g., inside `views` or `app/equalDivisionsPanel.ts`):
Controls:
- Mode select (log / linear freq / reciprocal freq)
- Divisions (N numeric input / slider)
- Include endpoints (checkbox)
- Style (points / lines / both)
- Label prefix (text, default: derived from mode: L/A/R)
- Add to scale (toggle). When active, show button to Commit (actually inject) vs ephemeral overlay.
- [Re]Generate button (or auto-update on change with debounce).
- Clear overlays button.

## Labeling Strategy
`label = prefix + k`.
If endpoints excluded, first internal division uses k=1 still (consistent). Optionally display fraction like `k/N` later (not initial).

## Edge Cases & Rules
- `divisions < 1` -> treat as 1 (only endpoints). Warn or clamp.
- Duplicate positions (e.g., R=1 or N=0) -> collapse.
- When committing to scale: if a division coincides (within tolerance) with existing tone position, skip insertion.
- Merging overlays: allow multiple overlays simultaneously (different colors). Color strategy: fixed palette cycling (e.g., `['#8ab4f8','#f28b82','#fdd663','#81c995']`).

## Color & Style
Proposed overlay palette separate from generator colors. Keep subtle: lines semi-transparent; points outlined.
- Mode -> default color mapping:
  - log: blue-cyan
  - linearFreq: amber
  - reciprocalFreq: magenta

## Performance
Computational cost negligible (O(N)). Re-render overlays on resize or `scale/update` (recomputing angles). Provide memoization keyed by `(spec.id, periodCents)` if needed (likely overkill initially).

## Implementation Phases
### Phase 1: Core Math & Module
1. Add `src/domain/equalDivisions.ts` with math + exported functions.
2. Unit tests (quick ad-hoc or future test harness) verifying monotonic ordering and endpoint correctness for each mode.

### Phase 2: Bus + Overlay State
3. Add simple overlay manager (in memory singleton) with methods: `addOverlay(spec)`, `removeOverlay(id)`, `clear()`, `list()`. Emits bus events.
4. Hook into scale updates: when period changes, recompute overlays (keep specs, recompute points).

### Phase 3: Renderer Integration
5. Extend circle & line renderers to subscribe to `divisions/overlay/update` and store overlays.
6. Add drawing code for radial / vertical lines and overlay points.
7. Add picking for overlay points.

### Phase 4: UI Panel
8. Implement panel component (mirroring patterns used for existing UI) to create/update/clear overlays.
9. Options to commit overlay: triggers injection (Phase 5) or a new scale rebuild with inserted tones (makes them part of `coll.tones`).

### Phase 5: Commit / Uncommit Mechanics
10. Implement `applyDivisionsToCollection` cloning pattern, then emit `scale/update` with augmented collection.
11. Provide undo (store previous collection & restore on uncommit).

### Phase 6: Polish & Extensions
12. Visual legend for overlays.
13. Optional `fraction` labeling style (k/N) toggle.
14. Optional rational approximation pass for each overlay point (defer until ratio approx pipeline matured).

## Contracts / Function Signatures
```
// Inputs: spec + context (period in cents)
// Output: stable overlay with sorted points
computeEqualDivisions(spec, { periodCents }): DivisionOverlay
  - Validates N, derives period ratio, computes point list based on mode.

applyDivisionsToCollection(coll, overlay): ToneCollection
  - Produces shallow-cloned collection with inserted tones (ids prefixed by overlay spec id).
  - Re-sorts by posCents.

buildOverlayTone(freqHzRef, posCents): Tone
  - Helper to standardize ephemeral tone creation when auditioning overlay points.
```
Error modes: throw for invalid mode or NaN; clamp N; ignore negative period.

## Pseudocode (Core Compute)
```
function computeEqualDivisions(spec, { periodCents }) {
  const N = Math.max(1, spec.divisions|0);
  const includeEP = !!spec.includeEndpoints;
  const points = [];
  const R = 2 ** (periodCents / 1200);
  for (let k=0; k<=N; k++) {
    if(!includeEP && (k===0 || k===N)) continue;
    let ratio;
    switch(spec.mode){
      case 'log':
        ratio = k / N; // fraction of period in cents
        break;
      case 'linearFreq': {
        const rel = 1 + (k / N) * (R - 1); // f_k / f0
        ratio = Math.log2(rel) * 1200 / periodCents; // normalized fraction
        break;
      }
      case 'reciprocalFreq': {
        const A = (1 - 1/R)/N;
        const rel = 1 / (1 - k*A); // f_k / f0
        ratio = Math.log2(rel) * 1200 / periodCents;
        break;
      }
    }
    const posCents = ratio * periodCents;
    points.push({ k, posCents, label: (spec.labelPrefix||defaultsForMode(spec.mode)) + k, isEndpoint: (k===0||k===N) });
  }
  points.sort((a,b)=> a.posCents - b.posCents);
  return { spec, periodCents, points };
}
```

## Edge Case Table
| Case | Handling |
|------|----------|
| N=1 | Only endpoints; if endpoints excluded -> empty overlay (warn) |
| periodCents <= 0 | Abort overlay (return empty) |
| duplicate pos due to float | collapse via tolerance before returning |
| committing overlay w/ duplicates | skip duplicates (tolerance) |

## Testing Ideas
- For log mode with period=1200 and N=12 -> posCents[5] ≈ 500.
- For linearFreq with R=2, N=4 -> sequence differences in cents shrink as k increases.
- For reciprocalFreq with R=2, N=4 -> sequence differences in cents grow as k increases.
- Roundtrip: committing overlay preserves order + total count (minus skips).

## Incremental Delivery Strategy
1. Implement module + console harness (manual call) to log arrays.
2. Wire bus + basic overlay drawing (lines only) to verify geometry fast.
3. Add points + picking.
4. Add UI controls.
5. Commit logic + undo.
6. Polish (labels, colors, legend).

## Potential Risks & Mitigations
- Visual clutter with many overlays: add visibility toggles & per-overlay delete.
- Performance when many N (e.g., 4096 EDO): clamp display (maybe max N for overlay points 1024; above that draw only lines subset or density-managed sampling).
- Event ordering (scale updates while overlays recompute): ensure overlay recompute triggered after `scale/update` or debounced.

## Follow-Up Enhancements (Backlog)
- Snap generator to nearest log-division point (assist ET-based tuning design).
- Export overlay as scale file (JSON / CSV).
- Ratio approximation suggestions per overlay point (choose limit or prime limit).
- Adaptive label density (hide some labels when too dense) + hover reveal.

## Immediate Next Steps
1. Approve plan / adjust naming.
2. Implement Phase 1 (core file + minimal tests / harness).
3. Proceed with Phase 2 & 3 if stable.

---
END OF PLAN
