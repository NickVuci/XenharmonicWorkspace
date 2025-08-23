# index.ts Cleanup & Refactor Suggestions (2025-08-23)

## Overview
`src/index.ts` has successfully shed a lot of logic via recent extractions (scaleBuilder, sliders, keyboard, periodShift, views). The remaining orchestration layer can be trimmed further for clarity, reduced bundle size, and easier future modularization.

---
## 1. Unused / Redundant Imports
DONE: Removed unused imports.
Removed:
	- `ratioDiv`, `ratioMul`, `ratioCompare`, `stackGenerator`, `type Tone`
	- ratioApprox helpers (entire import line)
	- `panicAllNotes`
Benefit: smaller bundle, clearer intent.

---
## 2. Dead / No-op Functions & Calls
DONE: Deleted `updatePeriodUI`, `updateGenUI`, `updatePeriodBlock` plus their call sites.

---
## 3. Param Object Noise
PARTIAL: Initially removed but re-added `generator` because the event bus `Params` interface requires it. Future: extend bus `Params` to accept a richer shape or emit a derived object.

---
## 4. Conditional Logic Cleanups
DONE: Replaced `if(steps2)` with `if(hasSecond)`. Removed dynamic listener hack; attached `steps2` input listener once with visibility guard.

---
## 5. Repeated Logic (Extract Helpers)
DONE: Added `domain/tones.ts` with helpers.
Replaced duplicated root + period frequency logic with `getRootTone` + `computePeriodFreq`.
```ts
const rootTone = coll.tones.find(t=> Math.abs(t.posCents) < 1e-6) || coll.tones.find(t=> t.index===0) || coll.tones[0];
if(rootTone){ const pf = rootTone.freqHz * Math.pow(2, coll.periodCents/1200) * mult; ... }
```
Action: extract `getRootTone(coll)` and `computePeriodFreq(rootTone, coll, mult)` utilities (pure) into a small `./domain/tones.ts` or colocate temporarily near top.

Also arrow-key micro-step logic in generator input duplicates interval → cents conversion; could extract `intervalToCentsNumber(interval: Interval): number` (already partly available via imported `intervalToCents`). You can just use `intervalToCents(curI)` instead of manual log math.

---
## 6. Event Handling Improvements
PARTIAL: Added unload cleanup only for views earlier; other listeners still ad-hoc (future extraction: second generator + generic disposables registry).

---
## 7. Type Tightening / Clarity
PENDING: Not yet changed. (Would require updating bus + view contract.)

---
## 8. Minor Performance / Micro Polish
PENDING: Not yet addressed; low priority relative to upcoming module extractions.

---
## 9. Future Extraction Targets (Adjacent Wins)
(Aligns with existing refactor trajectory.)
- `Second generator UI` block → `app/secondGeneratorUI.ts` (takes callbacks: show/hide state, rebuild hook).
- Pitch analysis integration wrappers (`renderPitchTable`, etc.) → `app/pitchAnalysisUI.ts` with dependency injection.
- Active retune / period-shift frequency update loops → unify under a single `retuneActiveTones(mult)` helper.

---
## 10. Suggested Patch Outline (Non-breaking)
Order of safe incremental commits:
1. Remove unused imports + dead functions & calls.
2. Clean `getParams()` (drop `generator` prop; fix `if(hasSecond)` logic).
3. Extract helpers: `getRootTone`, `computePeriodFreq`, reuse in three spots.
4. Replace manual cents computation in generator key handler with `intervalToCents`.
5. Move steps2 listener attachment outside `rebuild()`.
6. Add disposable registry + unload cleanup (already partly done for views).
7. (Optional) Introduce cached `currentParams` updated only inside `rebuild()` and supply to views via closure.

Applied steps 1,2,4,5 (partial 3 & 6). Build verified.

---
## 11. Risk Assessment
- All changes are internal refactors (no external API). Low risk.
- Main functional risk: forgetting to emit `scale/update` after visibility toggles if changing param sourcing — mitigate by writing a quick unit or integration test later.

---
## 12. Expected Bundle Impact
- Removing unused imports & dead code should shave a few hundred bytes gzipped.
- Helper extraction is neutral; replacing duplicated code may produce minor savings.

---
## 13. Quick Win Patch (Illustrative Diff Snippets)
Applied (with noted adjustments). Kept `generator` in params for bus contract.
```diff
-import { toRatio, ratioDiv, ratioMul, ratioCompare, type Interval, type ToneCollection, stackGenerator, type Tone } from './core/tuning';
+import { toRatio, type Interval, type ToneCollection } from './core/tuning';
-import { approxRatioFromCents, flushApproxRatioCache, approxRatioStats, attachApproxRatioDebugToWindow } from './ratioApprox';
-import { initToneIfAvailable, attachAudio, panicAllNotes } from './audio';
+import { initToneIfAvailable, attachAudio } from './audio';
```

```diff
-function updatePeriodUI(){}
-function updateGenUI(){}
-function updatePeriodBlock(_c: ToneCollection | null){}
-// calls removed
```

```diff
- if(steps2){
+ if(hasSecond){
```

```diff
- const cents = 1200 * (Math.log(Number(curI.ratio.n)) - Math.log(Number(curI.ratio.d))) / Math.log(2);
+ const cents = intervalToCents(curI);
```

---
## 14. Summary
Cleanup applied: unused imports removed, dead stubs deleted, conditional bug fixed, helper extraction done, listener hack removed. Remaining opportunities: param typing refinement, disposable registry, second generator UI extraction, micro-perf tweaks. Bundle size now ~31.17 kB (gzip 10.26 kB).

Let me know if you’d like me to apply the initial patch set now or stage it in smaller commits.
