# Refactor Plan – 2025-08-22

Goal: Reduce `src/index.ts` surface area, separate pure domain logic (tuning + scale construction) from UI/DOM orchestration, and prepare for incremental feature growth (multi‑generators, analysis, future lattice/spiral experiments) without index bloat.

---
## Current Pain Points
- `index.ts` mixes: parsing, state, rendering toggles, keyboard I/O, rebuild logic, pitch analysis wiring, slider throttling, audio volume changes.
- Hard to unit test because logic lives behind DOM queries.
- Mixed responsibilities obscure defects (e.g., spiral bug origin was easier to reason about after isolating wrapping logic).
- No central app state model; mutable globals sprinkled throughout.

---
## Completed / Proposed First Extraction (Slice 1)
(Already outlined; ready to implement as first PR.)

1. `intervals.ts`
   - `parseInterval`, `intervalToDisplay`, `intervalToCents` (pure helpers).
2. `scaleBuilder.ts`
   - `buildScale` (calls `stackGenerator`), rotation/root handling, merging secondary generator, helper clamps.
3. `keyboard.ts`
   - Encapsulate keyboard event listeners, sustain/panic, octave (period) shifting.
4. `views.ts`
   - Encapsulate circle/line mount/unmount logic (returns a function to update on state change).
5. `index.ts`
   - Reduced to: DOM element acquisition, constructing modules, orchestrating rebuild, pitch analysis integration.
6. Introduce `AppState` object for `coll`, `lastParams`, and module handles (keyboard).
7. Keep behavior identical (no visual or event contract changes) – allows regression test by comparing bundle size & manual UI smoke.

---
## Next Extraction Waves
### Wave 2 (Interaction & UI Hygiene)
- `sliders.ts`: Throttle logic, pointer/keyboard step adjustments; expose callbacks (`onGeneratorChange` etc.).
- `secondGeneratorUI.ts`: Toggle show/hide 2nd generator, root parity constraints.
- `pitchAnalysisUI.ts`: Table render + Hz update, selection summary.
- `periodShift.ts`: Wrap `periodMultiplier` + UI indicator update; centralize arrow key & UI sync (removes duplicate code between keyboard & views).

### Wave 3 (Audio & Playback Cohesion)
- `audio/engine.ts`: Panic, noteOn/noteOff dispatch bridging bus events to WebAudio nodes.
- `audio/volume.ts`: Volume slider logic + persistence (e.g., localStorage future).

### Wave 4 (State & Bus Evolution)
- Introduce a lightweight store (simple subscribe/notify) to replace ad‑hoc `emit('scale/update', …)`—still compatible with current bus for gradual migration.
- Derive computed values (e.g., `periodMultiplier`) as selectors instead of recalculating in several places.

### Wave 5 (Testing & Tooling)
- Add Jest / Vitest config (pure modules only: intervals, scaleBuilder, rotation logic, wrapping edge cases).
- Snapshot tests for building combined generator collections.
- Linting (ESLint + Prettier) to keep consistency post modularization.

---
## Proposed Target Directory Layout
```
src/
  core/
    tuning.ts            # Fundamental ratio + stacking math (already present)
  domain/
    intervals.ts         # Interval parsing/formatting helpers
    scaleBuilder.ts      # Build & merge generator collections
  app/
    state.ts             # (Future) central AppState store & selectors
    keyboard.ts          # Keyboard controller
    views.ts             # View toggles / mounting abstractions
    sliders.ts           # (Planned) Generator slider logic
    secondGeneratorUI.ts # (Planned) 2nd generator UI controls
    periodShift.ts       # (Planned) Period shift state & UI sync
    pitchAnalysisUI.ts   # (Planned) Pitch analysis rendering
  audio/
    engine.ts            # (Planned) WebAudio note handling
    volume.ts            # (Planned) Volume slider integration
  renderers/
    circle.ts
    line.ts
  bus.ts
  index.ts               # Orchestrator; wires modules + initial boot

dev/
  20250822-refactorPlan.md
  *-plan.md (other design notes)
```
(Names can be adapted; key is splitting domain, app orchestration, and rendering.)

---
## Incremental Migration Strategy
| Step | Change | Risk | Rollback |
|------|--------|------|----------|
| 1 | Add new pure modules, switch imports in `index.ts` | Low | Revert file moves; keep old code commented locally |
| 2 | Move keyboard logic | Low | Re-enable original listeners (kept under feature flag) |
| 3 | Extract scale building & test | Low/Med | Revert to inline `rebuild` if mismatch |
| 4 | Move slider + second generator UI | Med | Keep old code hidden behind `if(false)` temporarily |
| 5 | Introduce store | Med | Fallback: keep `AppState` object only |

---
## Testing Focus / Edge Cases
- Period in cents + generators mixed ratio/cents (spiral fix regression check).
- Rotation/root changes preserving relative ordering & ratio reduction rules.
- Dual generator merge: collision tolerance (currently 0.5 cents); consider making tolerance configurable.
- Sustain pedal release path (Shift up) clearing only non-held notes.
- Slider throttling: Ensure last input always triggers a rebuild.

---
## Potential Enhancements Post-Refactor
- Configurable period shift keyboard mapping (expose in settings panel).
- Persist last used tuning parameters in localStorage.
- Add an accessibility mode (larger labels, high contrast).
- Provide an export (JSON) of current scale (ratios + cents + frequencies).
- Add debug overlay for spiral coordinate mapping (verifies p ∈ [0,1)).

---
## Suggested Naming & Style Conventions
- Pure modules: no direct DOM or bus usage (return values only).
- App modules: accept dependency injection of pure functions where feasible.
- Keep public function names verb-based (`buildScale`, `createKeyboard`, `initViews`).
- Avoid re-export barrels until structure stabilizes.

---
## Immediate Action Items
1. Implement Slice 1 extractions exactly as specified (PR 1).
2. Add small Vitest config + tests for `intervals` + `buildScale` (PR 2).
3. Extract slider + second generator UI (PR 3).
4. Introduce `periodShift.ts` and remove direct window state coupling (PR 4).
5. Evaluate store abstraction need (PR 5, optional).

---
## Acceptance Criteria for Slice 1
- Bundle builds successfully (`npm run build`).
- No console errors; UI renders and functions identically.
- File `index.ts` shrinks by ≥30% LOC (approx baseline before extraction).
- Spiral behavior unchanged (verify with mixed period/generator types).

---
## Open Questions
- Should ratio collision tolerance (0.5 cents) become user-configurable? (Impacts merging logic.)
- Keep BigInt ratio formatting or add simplified/limit option for very large exponents?
- Provide a deterministic ordering for tones with near-equal `posCents` (currently numeric sort only)?

---
## Glossary
- "Rotation" – Re-rooting so chosen generator step becomes 0/1/1 visually and frequency reference shifts.
- "Wrap" – Modulus placement of interval within current period.
- "Spiral" – Experimental circle view with expanding radial offset approaching period point.

---
## Summary
This staged refactor modularizes the app without feature freeze, prioritizes pure/testable code paths, and sets foundation for richer UI (lattice, exports, persistence) while preventing `index.ts` from re-accumulating unrelated logic.
