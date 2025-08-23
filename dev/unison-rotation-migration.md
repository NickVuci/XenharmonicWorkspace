# Universal Unison & Non-Destructive Rotation Migration Plan (Option A)

Date: 2025-08-23  
Status: Draft (authoring phase)  
Owner: (assign)  
Target Branch Strategy: Incremental PRs (small, reviewable, behind temporary feature flag where helpful)

---
## 1. Objectives
- Introduce a single *universal* unison (1/1) tone shared across all generators.
- Eliminate destructive rotation (no mutation of tone positions during rotation).
- Represent rotations as metadata offsets; geometry (posCents) stays stable.
- Provide clearer step labeling: absolute index, rotation-relative index, and minimal signed (g±s) form.
- Preserve existing external behaviors until final activation (gradual rollout, minimal disruption).

## 2. Current Behavior (Summary of Issues)
| Aspect | Current | Problem |
|--------|---------|---------|
| Unison representation | Only primary generator includes `k=0` when `includeUnison=true` | Unison identity tied to primary generator; disappears if includeUnison changes |
| Rotation | `rotateCollection` rewrites `cents`, `posCents`, `freqHz` | Breaks stable identifiers; moves the conceptual unison |
| IDs | `g{n}-{k}` after rotation still reflect original `k` even though musical role changed | Label semantics drift from underlying meaning |
| Multi-gen consistency | Other generators have no explicit unison reference | Harder to interpret cross-generator relationships |
| Ratio normalization | Chooses (rotated) primary root as base | Normal form can jump with rotation |

## 3. Target Architecture Overview
```
ScaleCollection {
  periodCents: number
  anchor: Tone { id: 'unison', ratio: 1/1, posCents: 0, freqHz: refHz }
  periodAnchor?: Tone { id: 'period', posCents: periodCents, (optional) }
  generators: GeneratorStack[]
  tones: Tone[]  // (flattened view including anchor; or derive on demand)
  rotation: { [idPrefix: string]: number } // rotation offsets (0..steps)
}

GeneratorStack {
  idPrefix: 'g1' | 'g2' | ...
  interval: Interval
  steps: number         // max forward step index
  includeUnison: false  // all stacks omit unison (we supply one global)
  tones: Tone[]         // k in 1..steps (or 0..steps if we decide to keep local 0; prefer 1..steps for clarity)
}

// Derived labeling helpers (no storage):
computeAbsoluteIndex(tone) -> k (original generation index)
computeRotatedIndex(prefix, k) -> (k - rotation[prefix]) mod (steps+1)
computeSignedIndex(rotated) -> shortestSignedDistance(rotated, 0)
```

## 4. Data Model Changes
| Item | Change | Impact |
|------|--------|--------|
| `stackGenerator` | Always called with `includeUnison:false` | Remove k=0 tone from generator stacks |
| New anchor tone | Inject once per build | UI/renderers need to draw it separately |
| Rotation state | Replace destructive rotate with metadata map | Modify keyboard, views, analytics |
| Tone IDs | Keep existing `g{n}-{k}` (k>=1) for backward compatibility | Add anchor id `unison`; optionally deprecate `g1-0` usage |
| Normalization | Always normalize ratios relative to anchor | Stable ratios across rotations |

## 5. Phased Migration Plan
### Phase 0 – Baseline Snapshot
- Add a feature flag: `FEATURE_NON_DESTRUCTIVE_ROTATION = false` (central constants module).
- Ensure tests / sample scales captured for before/after comparison.

### Phase 1 – Introduce Anchor (Read-Only)
- Create anchor tone (unison) & inject into merged collection *without* removing existing approach.
- Tag anchor with metadata (e.g., `role:'anchor'`).
- Render anchor (distinct style) but keep current rotation logic.
- Add logging / debug panel toggle to show anchor & rotation state.

### Phase 2 – Parallel Rotation Metadata
- Introduce `rotationOffsets` map and update UI controls to modify offsets *in addition to* calling old `rotateCollection` (dual path) when flag disabled.
- Provide a dev UI toggle to switch between destructive & metadata application for visual verification.

### Phase 3 – Non-Destructive Rendering Path
- Implement helper: `getToneDisplayOrder(prefix, tones, rotationOffsets[prefix])` returning rotated ordering without changing positions.
- Refactor line & circle renderers to consult helper when flag enabled.
- Adapt keyboard step mapping: interpret pressed step via rotated ordering under the flag.

### Phase 4 – Remove Destructive Rotation
- Guard call sites of `rotateCollection`; when flag ON, skip destructive mutation.
- Mark `rotateCollection` deprecated (comment) and keep only for fallback.
- Adjust merging & normalization to use anchor; remove ratio renormalization based on rotated root.

### Phase 5 – Labeling Enhancements
- Add labeling utilities:
  - `absoluteIndex(t)`
  - `relativeIndex(prefix,k)`
  - `signedIndex(relative, steps)`
  - `formatStep(prefix, k, mode)` returns string (e.g., `g1+3`, `g1-2`, or plain `3`).
- Update pitch analysis table to optionally show columns: Abs | Rel | Signed.
- Provide UI toggle (dropdown) to choose labeling mode.

### Phase 6 – Cleanup & Flag Removal
- Remove `rotateCollection` code path.
- Set flag default to true; after soak period, delete flag.
- Update docs & README.

## 6. Detailed Task Breakdown by File
| File | Change Tasks |
|------|--------------|
| `core/tuning.ts` | Add optional creation of generator stack without unison; expose helper to build anchor; ensure no assumptions about k=0. |
| `domain/multiScaleBuilder.ts` | Inject anchor pre-merge; skip unison per stack; remove/guard rotation mutation; add metadata object to result. |
| `index.ts` | Manage rotationOffsets state; change rebuild path to choose non-destructive branch; update period shift retune to include anchor & period. |
| `app/keyboard.ts` | Use rotationOffsets to map user step -> absolute generator index; avoid frequency recalculation for rotation. |
| `app/views.ts` & renderers (`line.ts`, `circle.ts`) | Replace reliance on mutated posCents ordering with helper ordering arrays. |
| `pitchAnalysis.ts` | Include new labeling modes; anchor stable row at top. |
| `dev/` docs | Add design notes and migration progress tracking. |

## 7. Helper APIs (Proposed)
```ts
interface RotationState { [prefix: string]: number } // each in [0..steps]

function buildAnchor(periodInterval: Interval, refHz: number): Tone {
  return { id:'unison', index:0, posCents:0, cents:0, freqHz: refHz, ratio: { n:1n, d:1n } };
}

function rotatedOrder(k: number, rotation: number, span: number): number {
  // span = steps+1 (including implicit unison slot)
  return (k - rotation + span) % span;
}

function shortestSigned(rel: number, span: number): number {
  // rel in [0, span-1]
  const half = span/2;
  if(rel === 0) return 0;
  if(rel <= half) return rel;
  return rel - span; // negative side
}
```

## 8. Label Semantics
| Mode | Example (steps=6, rotation=2, raw k=5) | Explanation |
|------|----------------------------------------|-------------|
| Absolute | `k=5` | Original generation index |
| Relative | `(5 - 2) mod 7 = 3` | Position after rotation offset |
| Signed | `3` (if <=3) else negative mapping | Minimal distance to anchor step (0) |
| g±s | `g1+3` | Prefix + signed positive |

> NOTE: If we treat anchor as conceptual k=0, generator stack real indices begin at 1; span = steps+1. Absolute index `k` refers to generator exponent count.

## 9. Backward Compatibility / Transitional Behavior
| Concern | Mitigation |
|---------|------------|
| External code referencing `g1-0` | Provide alias: anchor id `unison` and (temporarily) add synthetic tone `g1-0` referencing same object while flag false. |
| Visual difference confusion | Dev toggle to switch rotation mode; side-by-side debug list. |
| Ratio normalization shift | Document stable anchor normalization; allow optional legacy mode for comparison until final removal. |

## 10. Testing Strategy
### Unit Tests
- `stackGenerator` without unison: ensure no k=0 tone.
- Rotation math: for each k in range, verify bijection under rotatedOrder.
- Signed index minimality: ensure |signed| <= floor(span/2).
- Anchor invariance: rotation does not alter anchor posCents or freqHz.
- Ratio normalization identical across rotations.

### Integration / UI Tests (manual or automated)
- Rotate primary generator: check unison dot immobile; other points reorder labels only.
- Add secondary & dynamic generators: verify each respects its own rotation offset and shares the same unison.
- Collapse tolerance merging: anchor never merged away.
- Period shift: anchor and all tones retune consistently.

### Regression Snapshots
Capture JSON of tone arrays (id,posCents,cents,ratio?) pre/post enabling flag (excluding order differences). Compare sets to confirm only ordering changes.

## 11. Risks & Mitigations
| Risk | Impact | Mitigation |
|------|--------|-----------|
| Hidden reliance on mutated posCents ordering | Mis-rendering or keyboard mismatch | Introduce ordering helper early; refactor incrementally |
| Performance hit from repeated ordering computations | Lag on large step counts | Cache rotated ordering per generator per rebuild; invalidate on rotation change |
| Confusion over dual labeling | User friction | Provide mode toggle & concise legend |

## 12. Rollout Checklist
- [ ] Phase 1 anchor injected (flag off by default)
- [ ] Visual debug showing both systems
- [ ] Phase 2 metadata rotation running in parallel
- [ ] Phase 3 renderers switched when flag on
- [ ] Phase 4 destructive rotation disabled under flag
- [ ] Phase 5 labeling modes integrated
- [ ] Phase 6 flag default flipped
- [ ] Remove deprecated code & finalize docs

## 13. Timeline (Indicative)
| Week | Milestone |
|------|-----------|
| 1 | Phases 1–2 (anchor + dual rotation) |
| 2 | Phase 3 (renderer + keyboard) |
| 3 | Phase 4 (remove destructive rotation) |
| 4 | Phase 5 (labeling UI) + soak |
| 5 | Phase 6 (cleanup) |

## 14. Open Questions
1. Should generator stacks keep a local k=0 element (duplicate anchor) for arithmetic convenience? (Current plan: no.)
2. Expose negative steps explicitly (generate inverse tones) or derive on-the-fly only for labeling? (Plan: derive only.)
3. Display period anchor? (Optional; maybe in lattice view.)
4. Persist rotation offsets in URL / localStorage? (Probably yes.)

## 15. Acceptance Criteria
- Rotating any generator leaves positional geometry unchanged (numeric equality check of posCents arrays) except ordering representation.
- Anchor tone id stable (`unison`) and present exactly once.
- Ratios stable across rotations (string form of each tone’s ratio unchanged).
- Label mode switch updates UI without rebuild (pure presentation change).

## 16. Minimal Pseudocode for New Rotation Handling
```ts
function getDisplaySequence(gen: GeneratorStack, rotation: number): Tone[] {
  const span = gen.steps + 1; // +1 for anchor conceptual slot
  // Conceptual slot 0 (anchor) not in gen.tones array; treat tones indexed 1..steps
  // Build array of virtual indices including anchor for ordering concerns
  const ordered: Tone[] = [];
  // Anchor slot
  ordered.push(anchor);
  // Map each tone to rotated order
  const pairs = gen.tones.map(t => {
    const k = t.index; // 1..steps
    const rel = rotatedOrder(k, rotation, span); // 0..span-1
    return { rel, t };
  });
  pairs.sort((a,b)=> a.rel - b.rel);
  return [anchor, ...pairs.map(p=>p.t)];
}
```

## 17. Implementation Do's / Don'ts
| Do | Don't |
|----|-------|
| Introduce feature flag early | Rewrite everything in one giant PR |
| Keep rotation math pure & side-effect free | Mutate tone arrays for rotation |
| Add thorough logging during transition | Over-optimize prematurely |
| Write helper tests first | Assume UI changes are trivial |

## 18. Glossary
- **Anchor (Unison)**: Canonical 0 step tone (1/1).
- **Absolute Index (k)**: Original generator exponent count (>=1 for generator stacks; 0 is anchor).
- **Rotation Offset (r)**: Logical shift applied when presenting or mapping steps.
- **Relative Index**: (k - r) mod (steps+1) treating anchor slot.
- **Signed Index**: Minimal signed distance from anchor (range ~[-floor(N/2), +floor(N/2)]).

---
## 19. Next Action
Proceed to Phase 1: introduce anchor + feature flag scaffolding.

(End of document)
