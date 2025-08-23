# Refactor Plan – 2025-08-22

Goal: Reduce `src/index.ts` surface area, separate pure domain logic (tuning + scale construction) from UI/DOM orchestration, and prepare for incremental feature growth (multi‑generators, analysis, future lattice/spiral experiments) without index bloat.

---
## Current Pain Points
- `index.ts` mixes: parsing, state, rendering toggles, keyboard I/O, rebuild logic, pitch analysis wiring, slider throttling, audio volume changes.
- Hard to unit test because logic lives behind DOM queries.
- Mixed responsibilities obscure defects (e.g., spiral bug origin was easier to reason about after isolating wrapping logic).
- No central app state model; mutable globals sprinkled throughout.

---
## Progress Snapshot (2025-08-23)
Status Legend: ✅ done, 🚧 in progress / partial, ⏳ not started, ❓ open question

### Slice 1 (Initial Extraction)
1. `intervals.ts` – ✅ implemented (`parseInterval`, `intervalToDisplay`, `intervalToCents`).
2. `scaleBuilder.ts` – ✅ implemented (`buildScale` with rotation + merge + ratio normalization).
3. `keyboard.ts` – ✅ implemented (sustain, panic, key mapping) – period shift later moved out.
4. `views.ts` – ⏳ not started (mount/unmount still inline in `index.ts`).
5. `index.ts` reduction – ✅ significantly reduced (delegated scale build, keyboard, sliders, period shift).
6. `AppState` object/store – ⏳ not started (globals still present; planned for store wave).
7. Behavior parity – ✅ manual smoke: build succeeds, UI unchanged.

### Wave 2 (Interaction & UI Hygiene)
- `sliders.ts` – ✅ implemented (primary + secondary generator throttling & keyboard step logic).
- `secondGeneratorUI.ts` – ⏳ not started (toggle & root parity logic still inline).
- `pitchAnalysisUI.ts` – ⏳ not started (table rendering still in `pitchAnalysis.ts`).
- `periodShift.ts` – ✅ implemented (central shift state + retune + indicator).

### Wave 3 (Audio & Playback)
- `audio/engine.ts` – ⏳ not started.
- `audio/volume.ts` – ⏳ not started (volume slider still inline in `index.ts`).

### Wave 4 (State & Bus Evolution)
- Store abstraction – ⏳ not started.

### Wave 5 (Testing & Tooling)
- Vitest/Jest setup – ⏳ not started.
- Snapshot / unit tests – ⏳ not started.
- ESLint / Prettier – ⏳ not started.

### Additional Extracted Beyond Original Order
- `periodShift.ts` (originally listed for Wave 2) – pulled forward & completed.

### Technical Debt / Follow-ups
- Remove now-unused imports in `index.ts` (ratio helpers no longer needed there).
- Consider merging mount/unmount into future `views.ts` with diff-safe API.
- Document merge tolerance (0.5c) in `scaleBuilder.ts` and make configurable later.

---
## (Original) Completed / Proposed First Extraction (Slice 1)
(Updated to reflect actual status; see progress snapshot above.)

1. `intervals.ts` – ✅
2. `scaleBuilder.ts` – ✅
3. `keyboard.ts` – ✅ (period shifting responsibility extracted subsequently)
4. `views.ts` – ⏳
5. `index.ts` reduction – ✅
6. `AppState` – ⏳ (deferred to store wave)
7. Parity guarantee – ✅

---
## Next Extraction Waves
### Wave 2 (Interaction & UI Hygiene)
- `sliders.ts`: ✅ done.
- `secondGeneratorUI.ts`: ⏳ pending.
- `pitchAnalysisUI.ts`: ⏳ pending.
- `periodShift.ts`: ✅ done.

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
## Immediate Action Items (Updated)
1. Extract `views.ts` (mount/unmount + emit on change) – keep API minimal.
2. Extract `secondGeneratorUI.ts` (toggle + root clamps) removing inline code in `index.ts`.
3. Extract `pitchAnalysisUI.ts` or decide to keep `pitchAnalysis.ts` as-is but wrap with dependency injection – choose approach.
4. Introduce Vitest config + initial tests for `intervals` + `buildScale` + rotation edge cases.
5. Plan `state.ts` lightweight store (or skip if bus remains sufficient) – decide before audio engine extraction.
6. Optional cleanup: prune unused imports & annotate `scaleBuilder` with merge tolerance TODO.

---
## Acceptance Criteria for Slice 1 (Met)
✅ Bundle builds successfully (`npm run build`).
✅ No console errors observed (manual run).
✅ `index.ts` LOC reduced >30% (multiple modules extracted: intervals, scaleBuilder, keyboard, sliders, periodShift).
✅ Spiral behavior preserved (rotation & mixed ratio/cents logic unaffected by refactor).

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
