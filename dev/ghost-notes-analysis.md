# Ghost Pitch Collection / "Invisible Notes" Bug Analysis

Date: 2025-08-21

## Summary
When the scale (tone collection) was rebuilt (changing generator, steps, adding/removing second generator), previously "selected" / active notes appeared to morph into a different hidden collection that only became visible on interaction. This looked like a ghost pitch collection.

## Root Cause
Event payloads and state tracking used the *array position* (index within `coll.tones` after sorting by `posCents`) as the tone identity, while UI labels and user reasoning relied on `tone.index` (generator step number, and `+1000` offset for second generator). Rebuilds reorder and replace the `coll.tones` array, so retained active indices referenced the wrong Tone objects afterward. Renderers cleared their own `active` set on `scale/update`, but global / audio state (`activeIndices` etc.) persisted stale numeric indices. This mismatch produced the apparent swap / disappearance.

### Contributing Factors
- `findIndex` lookups in renderers convert a picked Tone object back to *current array position* for events; after a rebuild, identical physical click locations yield different indices.
- Second generator tones had indices offset by +1000 for display distinction, but events still used array positions.
- Repeated attachment of `steps2` input listener inside `rebuild()` multiplied rebuild frequency, increasing timing windows for inconsistencies.
- No clearing of global `activeIndices` + audio `live` voices on scale rebuild (unless manually panicked), leaving stale references.

## Current Mitigation (Quick Fix Approach)
1. Clear all active sets and emit noteOff for any sounding indices before (or immediately after) emitting a new `scale/update`.
2. Ensure `steps2` listener added only once (not on every rebuild).
3. (Renderers already clear their local `active` sets on `scale/update`).

This stops ghost visuals by eliminating stale index references after rebuild.

## Recommended Long-Term Refactor
Introduce a *stable tone identity* decoupled from array ordering.

### Proposed Changes
- Extend `Tone` with `id: string` (e.g. `g1-<step>` and `g2-<step>`).
- Maintain a map `toneId -> Tone` or `toneId -> arrayIndex` on each rebuild.
- Change event bus contracts:
  - Replace `{ index: number }` with `{ id: string }` in `tone/select`, `tone/noteOn`, `tone/noteOff`.
  - Include `freqHz` directly with `noteOn` (still helpful).
- Renderers & audio track `Set<string>` active IDs.
- Picking returns the tone's `id` (no `findIndex`); drawing iterates all tones and checks membership in `activeIds`.
- Panic / sustain logic updates to work with IDs.
- Optionally expose both generator step (`step`) and display order (`orderIndex`) for UI.

### Benefits
- Sorting, deduping, merging second generator tones becomes safe.
- Removes O(n) `findIndex` per pointer move.
- Prevents identity drift across rebuilds.
- Enables future multi-view / lattice expansions without fragile index coupling.

### Edge Cases / Details
- Deduped tones (within ~0.5¢) must consistently choose which generator claims the shared position; ensure deterministic `id` assignment (e.g., prefer primary generator, skip second's duplicate).
- Sustain pedal sets must migrate from numeric to string IDs.
- Back-compat: transitional layer could map old `{ index }` to new IDs if needed.

## Implementation Outline
1. Update `core/tuning.ts`: add `id` & (optionally) `step` fields when generating tones.
2. Adjust merge in `rebuild()` to assign `id` instead of `index + 1000` hack.
3. Modify `bus.ts` event type signatures.
4. Refactor `index.ts`, `audio.ts`, renderers (`line.ts`, `circle.ts`).
5. Add a utility `getToneMap(coll): Map<string, Tone>`.
6. Introduce a panic on rebuild (ensuring clean state) before emitting `scale/update`.
7. Test manual flows: generator drag, add/remove second generator, change steps, sustain pedal, panic key, period shift.

## Potential Additional Enhancements
- Cache: Precompute `displayLabel` (e.g. step number or ratio) to simplify draw loops.
- Optional color-coding by prime factors if ratio data later added.
- Guidelines for a future lattice view can reuse stable IDs and period-wrapped positions.

## Risks / Considerations
- Breaking change to event payloads (update all senders/receivers simultaneously).
- Need migration or full refactor in one commit to avoid intermediate inconsistent state.

## Minimal Patch vs. Full Refactor
| Aspect | Minimal Patch | Full Refactor |
|--------|---------------|---------------|
| Time | Very short | Moderate | 
| Fixes ghost visuals | Yes | Yes |
| Future-proof identity | No | Yes |
| Removes O(n) findIndex | No | Yes |
| Simplifies multi-view sync | Partial | Strong |

## Suggested Next Step
Plan a dedicated refactor branch implementing stable tone IDs, then merge after manual regression testing.

---
Prepared for future reference. Update this doc after implementing the tone ID refactor.
