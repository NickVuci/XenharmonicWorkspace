# Multi-Generator Rotation: Why g1 Works and Others Misbehave

_Date: 2025-08-23_

## Goal
Explain why rotations appear correct for the first generator (g1) but not for additional generators (g2, g3+). Identify semantic differences in code paths and resulting state that can cause incorrect signed offsets, label drift, or wrong cent positions for non‑primary generators. Provide hypotheses and remediation steps.

## Overview of the Build Paths
There are two builder modules:

1. `scaleBuilder.ts` (legacy 1–2 generator path)
2. `multiScaleBuilder.ts` (general N generator path now used in `index.ts::rebuild()`)

Current UI (`rebuild()`) exclusively uses `buildMultiScale`, so observed issues stem from `multiScaleBuilder` + downstream renderers.

## Working Baseline (g1)
For g1 each cycle:
- Stack produced by `stackGenerator(period, generatorInterval, {steps, includeUnison:true}, ref, 'g1')`.
- Optional rotation: `rotateCollection(coll, rootIndex, p, 'g1')` when `rootIndex > 0`.
- After all stacks merged, a universal unison (`id '0'`) is injected and later used to normalize ratios.
- Metadata `(coll as any).__genMeta = { roots: { g1: rootIndex }, steps: { g1: steps } }` is attached.
- Renderers compute signed label: `signed = stepIndex - roots[gPrefix]`.
- Pitch table mirrors same logic now.

Because g1 path always sets `includeUnison:true`, the unrotated unison reference exists before rotation, rotation logic finds the correct `g1-rootIndex` tone, adjusts all `cents/posCents/freqHz`, then root tone explicitly forced to 0c and refHz. Sorting occurs. Later, unison is replaced by universal `0` (still at 0c) so label math remains coherent.

## Differences for Other Generators
| Aspect | g1 | g2+ | Effect / Risk |
|--------|----|-----|---------------|
| includeUnison passed to `stackGenerator` | true | false | No initial k=0 tone for g2+, meaning rootIndex==0 yields no explicit root tone; rotation semantics differ subtly. |
| Rotation pre-normalization | Yes (if rootIndex>0) | Yes (if rootIndex>0) | Works only if target tone id exists; absence of k=0 may shift intended baseline mental model. |
| Target id pattern in rotation | `g1-<rootIdx>` | `gX-<rootIdx>` | Works, but if `rootIdx` equals 0 for non-unison stack, the tone actually with id `gX-0` exists? includeUnison=false starts `start=1`, so id `gX-0` DOES NOT exist. Rotation with rootIndex 0 is skipped (guard >0). Metadata still records rootIndex (0) causing label offsets later to misalign with actual first generated tone index (1). |
| Metadata `roots[gX] = rootIndex` | rootIndex maybe 0..steps | same | When includeUnison=false, using 0 as a root means "virtual" unison never present in that stack; computed signed = stepIdx - 0 instead of (stepIdx - firstStepIdx). |
| Universal unison injection | Replaces near-zero g1-0 | Removes any near-zero duplicates of others but they rarely have one (no unison) | Non issue for g2+, but there is no anchor per generator; signed offsets rely on virtual root. |
| Ratio normalization | After merge using unison '0' | same | Fine. |
| Label computation (renderers & table) | subtracts rootIdx (real tone existed originally) | subtracts rootIdx that might refer to non-existent id when rootIdx=0 & no unison | Off-by-one conceptual baseline; perceived rotation mismatch. |
| Merging & duplicate collapse | g1 priorities first | later generators may have tones collapsed or merged into g1 | Can hide rotated tones, obscuring expected root placement visually. |

## Key Root Cause Patterns
1. Virtual Root for Generators Without Unison
   - For g2+ with `includeUnison:false`, index 0 tone isn't created, but `roots[g2]` can be 0. Signed calculation treats step0 as existing root even though smallest existing step is 1. Users setting rotation 0 expect the tone labeled `g2+0` (or 0) to align with actual first step but code labels first actual tone as `+1` or `1` depending on multiGen state.

2. Rotation Semantics Depend on Existing Target Tone
   - `rotateCollection` guard: only rotates when `rootIdx > 0` (in multi builder the check is `if(g.rootIndex > 0 && g.rootIndex <= g.steps)`), so rootIndex 0 never triggers rotation. For stacks without unison, wanting "no rotation" is okay, but choosing a non-zero rotation references an existing id (e.g., g2-1). After rotation, root tone becomes that chosen step (set to 0c). However, when later computing signed offsets, baseline subtracts `rootIdx` (e.g., 1) from each original step index (which were re-centered but indices themselves were NOT renumbered). The tone used as new root still has its original `index` value (e.g., 1), not 0, so signed = 1 - 1 = 0 is fine, but other tones now may wrap; however, collapsed duplicates can reorder relative positions, making visual mismatch appear like rotation failed.

3. Lack of Index Renormalization After Rotation
   - Rotation adjusts `cents/posCents/freqHz` but leaves `tone.index` unchanged. For g1 this is acceptable due to presence of original unison (k=0) and mental mapping. For generators starting at k=1, rotated root retains index 1 (never becomes 0), so signed offset uses arithmetic shift but diagram expectation might assume renumbering relative to new root or treating first actual tone as 0 when rootIndex==1.

4. Signed Label When Multi-Gen vs Single
   - Multi-gen path prefixes gen number; single-gen path simplifies. Primary generator typically displays symmetric +/- around chosen root because root index actually exists. Secondary lacks negative side if rotation baseline is conceptually off.

5. Merged Tone Stacking Obscures Distinct Root Cents
   - When collapse is enabled, a rotated generator root may fold into an existing g1 tone near same cents; label stacking shows multiple labels at same position but ordering/sorting chooses baseline based on step index 0 presence (absent for g2). This causes root label vertical stacking offset differences for line view (groupIndex chooses baseline by scanning for step index 0). If no step index 0 is present in group, baseline default is 0th array element, potentially another generator tone rather than the intended rotated root.

## Concrete Code Sites Involved
- `multiScaleBuilder.ts::stackGenerator` invocation with `includeUnison:false` for all but first generator.
- `multiScaleBuilder.ts::rotateCollection` preserves `tone.index`.
- `renderers/line.ts` & `renderers/circle.ts`: group baseline determination:
  ```ts
  for(let i=0;i<arr.length;i++){ const parts=arr[i].id.split('-'); if(parts.length===2){ const s=parseInt(parts[1],10); if(s===0){ baselineIdx=i; break; } }
  }
  ```
  If no `*-0`, baselineIdx stays 0 (could point to non-root tone after rotation & merging).
- Pitch table column now mirrors signed label logic but inherits same assumptions.

## Symptoms Explained
| Symptom | Underlying Difference |
|---------|-----------------------|
| Rotating g2 seems to do nothing (label pattern unchanged) | Root index 0 is virtual; choosing 0 never triggers rotation; indices not renumbered hide effect. |
| Rotating g2 to step k repositions tones but labels look offset | Rotation changes cents but labels compute signed vs original indices; absence of 0 index for baseline disrupts perceived center. |
| Some rotated roots overlay g1 tones making root hard to spot | Merge collapse folds overlapping positions; baseline stacking logic favors presence of a 0 index tone which g2 lacks. |
| Negative offsets missing or asymmetrical | Without a physical step 0 and without reindexing post-rotation, signed values become one-sided positive set minus a constant. |

## Validation Thought Experiment
- Suppose g2 has steps=3 (indices 1,2,3 physically). RootIndex=2.
- Rotation sets tone g2-2 to pos 0c (index still 2). Signed for that tone: 2-2=0 (good). Others: (1-2)=-1, (3-2)=+1. Negative offset appears (OK!). BUT if collapse removed g2-1 because it overlaps with a g1 tone, set is now { g2-2 (0), g2-3(+1) }. Visually user expects maybe -1,+1 around root; missing -1 → looks like rotation failed.
- If rootIndex=0 (default), no rotation executed. Indices {1,2,3} produce signed {1,2,3}. User might expect centered set {0,±1} depending on steps — mismatch again.

## Remediation Options
1. Provide Unison Placeholder for All Generators
   - Set `includeUnison:true` for every generator and then remove duplicates via merge collapse. Pros: all stacks have index 0, baseline logic consistent, signed labeling stable. Cons: extra tones to collapse; may clutter metadata.
2. Synthesize Virtual Index 0 After Stack
   - If `includeUnison:false`, after rotation / generation, create a synthetic (non-playable) tone object `gX-0` at cents 0 referencing chosen root. Adjust signed labeling & stacking to treat it as baseline. Keep it out of audio/pitch table except label math. Simpler than full unison generation.
3. Reindex After Rotation for Non-Primary Generators
   - After `rotateCollection`, subtract rootIndex from every `tone.index` (mod steps+1 if needed) so new root has index 0. Update ids accordingly (rename). Need to also update any mergedIds arrays. More invasive but yields clean semantics.
4. Adjust Label Logic (Minimal)
   - Detect absence of any `*-0` for a generator; treat its configured `rootIndex` tone id as baseline in `groupIndex` and in label signed computation use `(originalIndex - rootIndex)`. Already done; issue remains when collapsed negative side disappears. Could also artificially display symmetrical range by inferring missing negatives (visual only) — probably misleading.
5. Merge Strategy Change
   - When collapsing, ensure baseline root tone for each generator is retained (do not collapse away the tone representing negative side). Could prioritize keeping the tone whose (index - rootIndex) == -1 when selecting which duplicate survives.

## Recommended Path
Implement Option 2 (virtual baseline tone) plus small tweaks:
- When building each non-primary generator stack, ALWAYS record its selected root (even if 0 skip). After merging, if no actual tone with id `<prefix>-0` exists, inject a lightweight metadata entry for label baseline (not pushed into `coll.tones`, but stored in `__genMeta.baseline[prefix] = rootIndex`). Update renderers: if searching for baseline index, use baseline map when step 0 tone missing.
- Update signed label computation to use baseline value and original step index but still show negative properly even if tone removed by collapse (only for existing tones). Document that collapsed symmetric partner might be hidden.

## Immediate Low-Risk Fixes
- In `buildMultiScale`, set `includeUnison:true` for all generators. (Easiest to test hypothesis quickly.)
- Or adjust UI to disallow rootIndex 0 for generators without unison (force min=1) so that a real target tone always exists and labeling includes negative side when possible.

## Next Steps
1. Choose quick experiment: enable `includeUnison:true` for g2+ → observe if rotations feel correct.
2. If confirmed, either keep or implement virtual baseline approach to avoid extra duplicate collapse overhead.
3. Modify renderer baseline detection to use `roots[prefix]` directly instead of scanning for step index 0 for groups missing it.
4. Update pitch table labeling to align (already using roots, but ensure negative side robust when collapsed tones missing).
5. Add a dev debug panel showing per-generator: steps, rootIndex, existing steps present after merge, computed signed labels.

## Appendix: Code References
- Generation: `core/tuning.ts::stackGenerator`
- Multi builder: `domain/multiScaleBuilder.ts`
- Rotation: `rotateCollection` in both builders
- Labeling: `renderers/line.ts`, `renderers/circle.ts`, `pitchAnalysis.ts`
- Merging logic: `mergeCollections` (collapse vs preserve duplicates)

---
Prepared for internal debugging. Modify as implementation decisions evolve.
