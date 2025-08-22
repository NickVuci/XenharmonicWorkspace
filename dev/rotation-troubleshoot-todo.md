# Rotation & Generator Playback Troubleshooting TODO

Goal: Ensure generator root rotations (both generators) produce consistent cents, ratio, and Hz values; period tone playback remains invariant (aside from transposition multiplier); keyboard/table selections map to post-rotation ordering; merged multi‑generator scale preserves uniqueness & correct identities after rotations.

## 1. Reproduce & Characterize Current Issues
- [ ] Verify period tone Hz before and after several root rotations (g1 & g2) with identical params; confirm no drift.
- [ ] After rotating g1 then enabling g2, check if previously rotated g1 root still at posCents≈0.
- [ ] Rotate g2 only (leave g1 root=0); confirm g2 tones integrate without altering g1 tone ordering or period playback.
- [ ] Rapidly alternate root indices (e.g. 0→3→5→0) and watch for cumulative floating point drift in freqHz.
- [ ] Confirm pitch analysis table Hz matches recomputed `refHz * 2^(cents/1200)` for every row after each rotation.

## 2. Identity & Selection Mapping
- [ ] Validate keyboard key -> tone.id mapping still points to correct (audibly matching) tone after rotation (since array ordering changes but ids stay).
- [ ] Confirm clicking a table row plays the same frequency as pressing its corresponding keyboard key (accounting for ordinal vs original id mismatch).
- [ ] Ensure synthetic period row playback uses current root (posCents ≈ 0) every rebuild.

## 3. Ratio Consistency
- [ ] For exact-ratio generators (both periods & generators ratio-based), check that ratio recalculation: `rotatedRatio = originalRatio / rootRatio * (periodRatio^k)` only multiplies by period ratio when needed to enforce >1.
- [ ] Inspect any tones lacking `ratio` after rotation (should only be those originally approximate); ensure approximation fallback displays stable results across rotations.

## 4. Frequency Recalculation Logic
Current approach: After rotation, reset `cents = posCents` and `freqHz = refHz * 2^(cents/1200)`.
- [ ] Confirm no stale `freqHz` values remain (e.g., missed branch when both generators active).
- [ ] Add invariant check: `Math.abs(freqHz - refHz*Math.pow(2, cents/1200)) < 1e-9` in dev mode.
- [ ] Assess floating point error accumulation for large step counts or many rotations; consider storing cents as integer microcents to avoid drift.

## 5. Period Invariance Tests
- [ ] Programmatically rotate through all possible root indices and record period playback frequency; expect constant ratio to root (2^(periodCents/1200)).
- [ ] If deviation found, log: rootIdx, rootTone.freqHz, computedPeriodHz, expectedPeriodHz.

## 6. Merge (Two Generators) Edge Cases
- [ ] Rotation order test: rotate g1 then g2 vs g2 then g1 (by enabling/disabling second gen) – confirm resulting merged tone set identical (posCents & freqHz) modulo sorting.
- [ ] Duplicate suppression threshold (0.5¢): verify rotations do not push nearly-equal tones across boundary causing flicker (maybe tighten or recompute after frequency normalization).

## 7. UI / Display Alignment
- [ ] Confirm displayed ordinal IDs (post-rotation) always match vertical ordering and selection summary order.
- [ ] Optionally show original step index (tooltip) for debugging; remove before release.

## 8. Instrumentation & Debug Helpers
- [ ] Add temporary `window.__dumpScale()` returning array of `{id,posCents,cents,freqHz}` for quick console diffs pre/post rotation.
- [ ] Add `window.__verifyRotations()` performing all invariant checks; console.warn on violations.
- [ ] Consider a `DEV` flag gating extra ratio / frequency assertions to avoid runtime cost in prod.

## 9. Potential Root Causes & Hypotheses
| Symptom | Possible Cause | Test |
| ------- | -------------- | ---- |
| Period pitch shifts | Using original index 0 tone instead of current root | Confirm selection uses root detection by posCents≈0 |
| Hz mismatch row vs playback | freqHz recomputed but table baseHz attribute not refreshed | Re-run table Hz update after rotation & verify `data-basehz` |
| Ratios < 1 appear | Period ratio multiplication insufficient or skipped | Log ratioCompare before/after normalization |
| Drift after multiple rotations | Repeated subtraction-of-shift vs recompute-from-generator | Use direct recompute each time (already done) + monitor error |
| Duplicate tone flicker | Post-rotation rounding moves posCents across 0.5¢ threshold | Log near-duplicate pairs around threshold |

## 10. Action Plan (Proposed Sequence)
1. Implement debug helpers (#8).
2. Run invariants for single generator; fix period or Hz mismatches.
3. Extend to two generators; ensure rotations independent.
4. Tighten duplicate merge logic (maybe track canonical posCents pre-rotation then remap).
5. Add microcent integer representation (optional) if drift > tolerance.
6. Remove debug hooks after stabilization; write brief doc section summarizing rotation math.

## 11. Success Criteria
- Rotating either generator leaves period playback frequency ratio constant to root.
- Table Hz, cents, ratios reflect current rotated state with no stale values.
- No cumulative drift over >100 rotation cycles (epsilon < 1e-9 relative for freq).
- Duplicate suppression stable (no flicker) during rapid rotations.

## 12. Follow-Up Enhancements (Post-Fix)
- Mode memory: persist last root per generator when toggling second generator.
- Display dual IDs: ordinal + original step (small muted text) for advanced users.
- Batch rotation animation (smooth reorder) instead of abrupt resort.
- Add optional lattice preview based on rotated root center.

---
(Prepare to execute these steps tomorrow; keep console clear before running invariant scripts.)
