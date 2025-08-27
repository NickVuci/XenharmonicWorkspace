# MOS → ED Transition Refactor Pre-Plan

Date: 2025-08-26
Scope: Preparatory refactor & behavior plan for adding correct MOS→Equal Division (ED) display logic in `mosPanel`.

## Objectives
1. Clean up `mosPanel.ts` (currently monolithic) before adding new hiding / labeling behavior.
2. Implement clear, minimal changes to support: when a MOS level collapses to equal division, it shows as `ED<periodLabel>` and deeper rows hide until the generator shifts back to two-step MOS.

## Current Issues in `mosPanel.ts`
- Single large `initMosPanel` mixes: DOM querying, detection loop, table rendering, canvas drawing, event wiring.
- Inline HTML string building; difficult to adjust column logic.
- Partial ED handling: pattern appears as `ED[###c]`, no hiding logic, casts with `any`.
- Repeated parsing of level limit & cloning of candidate arrays.
- `render()` calls `renderHorogram()` internally; coupling complicates optimization.
- Canvas scaling: uses `ctx.scale` on each resize without resetting transform (possible cumulative scaling bugs).
- Magic numbers (colors, caps) hard-coded.
- Detection filtering mixes display constraints (skips balanced two-step except lengths ≤2) inside candidate discovery loop.
- No performance guard to skip unnecessary re-renders.

## Required New Behavior
1. Pattern cell: show `ED2` (if period 2/1) instead of `ED[1200c]`. Keep size column unchanged.
2. Merge step-size columns for ED row (already partially implemented with `colspan`).
3. Hide (do not render) all deeper candidates after the first ED candidate (shortest length ED) appears.
4. Restore hidden rows once ED condition no longer applies.
5. Preserve or clear selection appropriately when selected row is hidden.

## Refactor Steps (Phase 1: Structural Cleanup, Minimal Behavior Change)
1. Extract helpers inside `mosPanel.ts` (or a sibling module later):
   - `getLevelLimit()`
   - `periodShortLabel(raw: string, periodCents: number)`
   - `formatMosPattern(candidate, rawPeriod)`
   - `applyEdVisibilityRule(cands: MosCandidate[]): MosCandidate[]`
   - `buildTableRows(cands, selectionId)`
2. Introduce constants: `MAX_STEPS_CAP`, `GRID_STEP_CENTS`, palette values.
3. Add `resetCanvas(ctx, dpr)` to handle transform resets.
4. Separate orchestrator `renderAll()` that calls `renderTable()` and `renderHorogram()`; `runDetect()` invokes only this.
5. Replace `(c as any).isEqualDivision` with typed access (`isEqualDivision` already on interface definition).
6. Isolate event setup in `setupEventListeners()` returning a cleanup (future-proof).
7. Move detection filtering into a pure function `deriveDisplayCandidates(raw, desiredCount)`; keep core detection call simple.
8. Add lightweight change detection: memoize last candidate ID list + selection; skip re-render if unchanged.
9. Fix canvas scaling by resetting transform before scaling.

## Behavior Steps (Phase 2: ED Display Logic)
1. Implement `periodShortLabel`:
   - If raw period input is ratio `n/d`, reduce; label `n` when `d=1`, else `n/d`.
   - Else if numeric/cents, show integer `c` if near integer, else 1–2 decimals + `c`.
2. Update `formatMosPattern`:
   - ED: `ED<periodShortLabel>`
   - MOS: `L{lCount} s{sCount}`.
3. After filtering candidates but before slicing to level limit, apply `applyEdVisibilityRule`:
   - Find index of first ED; slice array up to that index inclusive.
4. Table generation: maintain merged step-size column for ED (`colspan=2`).
5. Selection handling: if selected ID not in post-ED-slice list, clear selection.
6. (Optional enhancement deferred) Adjust header when ED present—rename combined column to `Step`.

## Phase 3 (Optional Enhancements)
- Highlight ED row (background tint or icon).
- Tooltip on ED row: "Equal division; deeper MOS levels hidden." 
- Toggle to show hidden rows (grayed) for analytic comparison.
- Smooth fade animation on hide/show.

## Edge Cases & Handling
- Multiple ED lengths simultaneously: show only the first (shortest) ED row; hide rest.
- Level limit < ED index: behavior unchanged until ED enters visible window.
- Period not 2/1 (e.g., 3/1): label uses `3` or reduced ratio.
- Rapid slider movement: ensure no thrown errors; guard code inside `try/catch` already present for detection.
- Multi-generator UI changes: `ensureGenOptions` still invoked; unaffected by ED logic.

## Testing Plan
Manual Scenarios:
1. Sweep generator around values where 12-ED emerges; verify ED labeling & no extra rows hidden wrongly.
2. Force ED at a mid-level length (e.g., length=5) and confirm deeper lengths vanish and reappear when leaving ED.
3. Change period input to a ratio & cents value; pattern label updates accordingly (`ED2`, `ED1902c`).
4. Verify selection clearing when selected row gets hidden.

Future Automated:
- Unit test for `applyEdVisibilityRule` with mock candidate arrays.
- Snapshot test for pattern formatting outputs.

## Risks & Mitigations
- Risk: Refactor introduces regressions in event wiring → Mitigation: incremental commits, maintain identical external API (`initMosPanel`).
- Risk: Performance regression from extra helper indirection → Mitigation: add memo guard & cheap length/ID diff check.
- Risk: Canvas transform compounding fix alters visual scale → Confirm visually after change.

## Rollback Strategy
Keep refactor changes in isolated commit; revert if UI malfunction. Optional feature flag (boolean near top) to disable ED slicing quickly if issues found.

## Execution Order Summary
1. Phase 1 refactor (structure & helpers, no logic change except scaling fix).
2. Implement Phase 2 ED logic & labeling.
3. Validate manually; adjust per feedback.
4. (Optional) Phase 3 enhancements.

---
Ready to proceed with Phase 1 implementation.
