# Multi-Generator System Revamp Plan
Date: 2025-08-21  
Updated: 2025-08-23

## Objective
Replace the fixed (primary + optional second) generator model with a fully dynamic list of N generators. Each generator is user‑addable/removable and exposes three core controls:
1. Interval (ratio or cents) + linked slider (constrained to current period)  
2. Count (currently "steps") – how many stacked applications to include  
3. Orientation / Mode root (which stacked element is treated as 1/1 / 0c)

This enables arbitrary multi-dimensional generator sets (foundation for advanced lattices or Wilson / generalized temperaments) while keeping UI consistent.

---
## Current Implementation Status (2025-08-23)
| Aspect | Plan Target | Current Code Status | Notes |
|--------|-------------|---------------------|-------|
| Data model | Dynamic `GeneratorConfig[]` | Fixed primary + optional secondary | Needs new state container & IDs |
| Per-generator root | `rootIndex` per generator | Two: primaryRootIndex / secondaryRootIndex | Generalize rotation code |
| Combination algorithm | Cartesian sum (cap) / progressive | Two independent stacks unioned | No cross-sums yet |
| Dedupe | Epsilon after wrap (all tones) | 0.5c merge for 2 stacks | Implement general bucket |
| Explosion safeguards | Estimate + cap + warning | None | Add estimateComboCount + UI alert |
| Tone IDs | Vector-based stable | `g1-k` / `g2-k` | Introduce indexVector IDs |
| Events | `mg/update`, generator/* | Only `scale/update` | Emit both during transition |
| UI | Generator cards list | Single + toggle second | Build generatorsUI module |
| Sliders | Per-card slider | One or two sliders | Reuse generalized logic |
| Persistence | URL / localStorage (optional) | None | Defer |
| Ratio normalization | After combined sums | Two-stack rotation normalization | Define multi-gen policy |
| Tests / parity | Automated parity harness | Manual | Add comparison script |
| Performance guards | Combo estimate & cap | None | Add before UI launch |
| Feature flag | Toggle multi-gen path | None | Add `#mg` or query param |

Summary: Core multi-generator engine & UI not yet begun; recent modular refactors (scaleBuilder, sliders, views) simplify forthcoming integration.

---
## Terminology
- Period (P): The wrapping interval (e.g., 2/1).
- Generators Gᵢ: Intervals (ratio or cents) defined relative to the unison reference before mode shifts.
- Mode Root (rootIndexᵢ): The generator step number within that generator's own stacked line that is redefined to 0c (1/1) before period wrapping.
- Count (countᵢ): Number of stacked steps (non-negative integer ≥1).  
  Proposed display label: "Count" instead of "Steps" (clearer, not implying discrete time).

Optional future attribute (NOT initial): direction = up | down | both (if we later want symmetrical negative indices). For now, direction is implicitly upward from 0 .. (countᵢ−1) then *re-based* by mode root.

---
## Generator Data Model
```ts
interface GeneratorConfig {
  id: string;              // stable unique id (uuid or incremental string)
  interval: Interval;      // ratio or cents
  count: number;           // >=1
  rootIndex: number;       // 0 .. count-1 (which step becomes unison)
  // Future / optional:
  // direction: 'up' | 'down' | 'both';
  // includeUnison: boolean (if we want to skip root entirely) – for now always include
}

interface MultiGeneratorState {
  period: Interval;        // wraps results
  generators: GeneratorConfig[];
  refHz: number;
}
```

---
## Tone Construction Algorithm
We need to produce a `ToneCollection` given arbitrary generators with per-generator re-basing.

### Step 1: Normalize Inputs
- Convert period -> periodCents.
- For each generator, compute genCentsᵢ = intervalToCents(Gᵢ.interval).
- Compute rootShiftᵢ = rootIndexᵢ * genCentsᵢ.

### Step 2: Define Step Ranges Per Generator
We store an integer set Sᵢ = {0,1,...,countᵢ−1}. For mode rooting we conceptually subtract `rootIndexᵢ` from each so the chosen root maps to 0.
Effective step offset list: Sᵢ' = { (k - rootIndexᵢ) * genCentsᵢ | k in Sᵢ }.

### Step 3: Combine Generators
Full Cartesian combination naïvely yields Π(countᵢ) points – can explode. Strategies:

| Strategy | Description | Pros | Cons |
|----------|-------------|------|------|
| Full Cartesian | Generate all sums Σ sⱼ' | Simple | Exponential blow-up |
| Bounded Radius | BFS outward, limit | Controls growth | Ordering heuristics |
| Progressive Merge | Start with base set of first generator; iteratively merge subsequent ones (add sums) with prune | Lower growth for large counts | Slight complexity |

Initial MVP: Full Cartesian with a safety cap (e.g., hard stop at 10k raw combinations and show warning). This is acceptable for small counts.

Pseudo:
```ts
const combos: number[] = []; // each holds absolute cents sum
function build(i: number, acc: number){
  if(i === generators.length){ combos.push(acc); return; }
  const g = generators[i];
  for(let k=0; k<g.count; k++){
    const rel = (k - g.rootIndex) * genCents[i];
    build(i+1, acc + rel);
  }
}
build(0, 0);
```

### Step 4: Wrap & Deduplicate
For each centsAbs in combos:
- posCents = wrap(centsAbs, periodCents)
- Bucket by `round(posCents * 1000)` (milli-cent) or tolerance epsilon (0.5c) to merge duplicates.
- Track provenance: which (k₁,k₂,...) contributed (optional for UI).

### Step 5: Tone Object
If we adopt stable IDs now:
```ts
tone.id = generators.map((g, i)=>`k${i}${k_i}`).join('-');
tone.indexVector = [k₀,...]; // new field for multi-dim indexing
tone.displayIndex = maybe a lexical / incremental order (1..N) separate from raw vector.
```
If we stay interim: still store `indexVector` and create a flattened monotonic display number.

Compute base frequency:
- Base reference for posCents relative to refNoteCents (still 0).
- freqHz = centsToHz(posCents - refNoteCents, refHz).

### Step 6: Sorting
Sort tones by posCents ascending for rendering & consistent listing.

---
## Event Bus Changes
Add / modify events to carry full generator configuration.

```ts
'mg/update': { coll: ToneCollection; state: MultiGeneratorState } // replaces 'scale/update' later OR coexists
'generator/add': { generator: GeneratorConfig }
'generator/remove': { id: string }
'generator/change': { generator: GeneratorConfig }
```
For backward compatibility we can continue emitting 'scale/update' with merged collection until all views ported.

---
## UI / DOM Design
### Generator Cards (Vertical Stack)
Each card:
```
[≡ drag]  Generator n   [Remove ×]
Interval: [ text input ] [ slider 0..period ]
Count:    [ number input ]   Mode Root: [ select 0..count-1 ]
```
- Slider updates text in cents form while dragging (throttled rebuild).
- Interval input accepts ratio or cents like existing parser.
- Count change triggers rebuild; adjust rootIndex select bounds.
- Removing a card rebuilds collection.
- Add Generator button (at bottom or header).
- Reordering (optional in MVP) via drag handle.

### State Persistence
- Keep generator configs in memory; optionally serialize to URL hash / localStorage.

### Slider Value Normalization
- Display / accept interval > period? Clamp to `mod(period)` for generator role.
- Underlying generator step size uses actual interval as provided (for mode semantics?), or only modded version – choose consistent: use canonical wrapped interval for generator semantics to keep pitch classes invariant.

---
## Mode Root Semantics Examples
If generator is 3/2 (≈702c), count=8, rootIndex=3:
- Raw steps cents: 0, 702, 1404, 2106, 2808, 3510, 4212, 4914
- Subtract step 3 * 702 = 2106 from all steps → centered sequence: -2106, -1404, -702, 0, 702, 1404, 2106, 2808 (then period wrap).
This effectively sets the 4th raw step as the new 1/1.

---
## Performance / Scaling Considerations
Let G = number of generators, average count = C.
- Raw combos = C^G (worst-case if all equal). Guidance: warn when > 5000.
Mitigations:
1. Live combo estimate displayed (update as user edits).  
2. Hard cap with message: "Reduce counts or generators (max 10k combinations)."
3. Option (future): switch to progressive merge algorithm.

Progressive merge idea:
- Start with tone set from generator 0.
- For each additional generator i, for each existing tone and each step in generator i, create new tone; merge/dedupe immediately (shrinks growth).

---
## Incremental Migration Strategy (Revised)

### Phase 0 – Scaffolding
1. Add `domain/multiGen.ts` with types (`GeneratorConfig`, `MultiGeneratorState`), `estimateComboCount` stub, and placeholder `buildMultiGeneratorCollection`.
2. Introduce feature flag detection (`multiGenEnabled`) via URL hash (`#mg`) or query parameter.

### Phase 1 – Core Algorithm & Parity
3. Implement full Cartesian builder (with safety cap, e.g. 10k combos).
4. Add epsilon dedupe (0.5c default) after wrap.
5. Implement parity harness comparing legacy `buildScale` vs new builder for 1 or 2 generators; log mismatches.
6. Emit `mg/update` (plus legacy `scale/update`) when flag enabled.

### Phase 2 – Transitional Integration
7. If flag active, use new builder fed by legacy UI (mapping existing inputs to 1–2 generator configs).
8. Maintain legacy path when flag not set.

### Phase 3 – Dynamic Generator UI
9. Create `app/generatorsUI.ts` managing generator cards (interval input+slider, count, rootIndex, remove).
10. Replace second generator toggle with Add Generator button; enforce at least one generator.
11. Wire card edits to rebuild via new builder.

### Phase 4 – Identity & Selection Stability
12. Introduce vector-based IDs + `indexVector` meta; maintain mapping to legacy ids for active notes during transition.
13. Update renderers (should work with new ids if treated opaquely; add tooltips for vector if desired).

### Phase 5 – Cleanup & Deprecation
14. Remove legacy dual-generator code (`buildScale`, second generator UI) once parity validated.
15. Adjust event bus: deprecate reliance on legacy `Params` generator field; provide shim for any unported listeners.

### Phase 6 – Enhancements & Guard Rails
16. Add progressive merge alternative for large sets.
17. Add combo estimate UI + warning banner; enforce hard cap.
18. Persist state (URL/localStorage) with schema version.
19. Generator color labels & optional ordering / drag reordering.

### Phase 7 – Ratio Handling & Optimization
20. Ratio retention: only keep ratios if all generators ratios; else omit for consistency.
21. Micro-optimizations: cache per-generator cents arrays; incremental rebuild on single generator change.

Exit Criteria: Multi-generator UI stable; parity with legacy for 1–2 generators; runtime acceptable (<100ms typical); docs updated.

---
## API Helpers
```ts
function buildMultiGeneratorCollection(state: MultiGeneratorState, epsilonCents=0.5): ToneCollection & { meta: { indexVectors: number[][] } };
function estimateComboCount(generators: GeneratorConfig[]): number;
```

Approx ratio reuse: use existing approximation on wrapped `posCents`.

---
## Event Handling Adjustments
- On any generator change, emit mg/update (and legacy scale/update) after building collection.
- Renderers subscribe to mg/update (fallback to scale/update while transition).
- Selection / note events unchanged initially (still referencing array index) — but stable tone IDs recommended soon.

---
## UI Edge Cases & Validation
| Case | Handling |
|------|----------|
| rootIndex ≥ count | Clamp rootIndex to count-1 on count change |
| Interval empty | Revert to last valid or default (e.g. 3/2) |
| Count < 1 | Force to 1 |
| Large counts cause huge combos | Block & show capped message |
| Removing last generator | Keep at least one (disable remove) |

---
## Styling Consistency
Reuse existing control styles. Group generator cards inside scrollable container with subtle separators. Add color badges (G1, G2, G3...) for quick visual mapping (future lattice coloring synergy).

---
## Testing Checklist
- Add / remove generators updates collection size correctly.
- Mode root shifts reference (0c) and changes wrapped ordering while preserving pitch classes.
- Frequencies respond to Ref Hz & period shift unchanged.
- Dedupe still prevents near-duplicate pitch classes.
- Performance acceptable (<100ms rebuild for typical configs).

---
## Future Enhancements (Deferred)
- Direction: support negative steps (symmetrical around root) with separate counts (up/down) instead of single count + root.
- Weighting or tagging generators (e.g., color-coding nodes by contributions) for advanced visuals.
- Saving / loading generator presets.
- Constraint solving: auto-simplify overlapping generators.

---
## Open Questions
1. Should mode rooting allow non-integer root offsets (e.g., fractional mode pivots)? (Not initially.)
2. Display of index: show flattened ordinal vs multi-index tuple? (Start with flattened + optional tooltip with vector.)
3. Wrap all generator intervals into [0,Period) for stacking? (Yes for consistency; store original raw for display.)

---
## Acceptance Criteria
- UI allows adding ≥3 generators, editing all three parameters, and removing any (except must keep at least one).
- Mode root selection demonstrably re-bases unison.
- Collection rebuild reflects combined generators; matches legacy behavior for 1 or 2 generators when configured equivalently.
- Combo explosion protection present.
- Documentation updated.

---
Prepared for implementation. Update after deciding stable ID adoption timing.
\n## Status Notes (2025-08-23)
- No multi-generator Cartesian logic yet; only two-stack merge.
- Rotation logic (root shifting) available for adaptation.
- Immediate next task: scaffold `domain/multiGen.ts` (Phase 0) & feature flag.
