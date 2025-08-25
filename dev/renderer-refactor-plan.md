# Renderer Refactor Plan (Circle & Line Views)

Date: 2025-08-23

> Status: Paused (merged work to date). Core extraction (shared helpers, interaction controller, drawing utilities) completed for lattice-focused refactors; remaining renderer improvements deferred to resume later.

## Goals
- Reduce duplication between `line.ts` and `circle.ts` (labeling, grouping, colors, interaction, active highlighting).
- Clarify responsibilities: data prep vs layout mapping vs drawing vs interaction.
- Make future renderer additions (e.g. lattice, spiral variants) faster to implement.
- Keep draw performance (collections are small; clarity > premature micro‑optimizations).

## Current Pain Points
1. Duplicated palette definitions (8 color objects) in both files.
2. Repeated logic for:
   - Determining multi‑generator mode.
   - Extracting generator root indices (`__genMeta.roots`).
   - Building overlap groups (rounded 0.001c) + mergedIds stacking.
   - Computing signed labels (root-relative +/‑ offsets, multi vs single gen formatting).
   - Pointer interaction (drag-to-sound, sustain semantics, hit test).
   - Unison & synthetic period drawing (white styling, highlight).
3. Verbose nested loops for merged label stacking (same pattern in both).
4. Hard-coded magic numbers scattered (label spacing, halo scale, dot radius multipliers).
5. Harder to adjust label logic or introduce new palettes without touching both renderers.

## Target Architecture

```
renderers/
  shared.ts          # Pure helpers (palette, grouping, label, roots, basic geometry utils)
  interact.ts        # Pointer + sustain controller factory (canvas-agnostic)
  drawUtil.ts        # Generic drawing helpers (dot, halo, labels, highlight rings)
  line.ts            # Layout -> x mapping, invokes shared + draw
  circle.ts          # Layout -> (x,y) spiral mapping, invokes shared + draw
```

### Shared Concepts
| Concern | Old | New |
|---------|-----|-----|
| Colors | In each file | `GEN_COLORS` constant |
| Multi-gen detection | Set scan inline | `isMultiGen(coll)` |
| Roots metadata | Inline | `getRootsMeta(coll)` |
| Label building | Recomputed manually | `computeLabel(tone, roots, multiGen)` |
| Overlap grouping | Copied loops | `buildGroups(coll)` -> `groupIndex` |
| Period tone creation | Inline derivation | `createPeriodTone(unison, periodCents)` |
| Hit test | Custom loop | `pickFromDots(dotGeom, client, canvas)` |
| Pointer handling | Duplicated | `createPointerController(...)` |

### Data Flow Per Draw (Both Renderers)
1. Acquire `coll`; bail if null.
2. Build groups: `{ groupIndex } = buildGroups(coll)`.
3. For each tone except unison: map logical position -> layout coords (line: x; circle: angle→x,y).
4. Draw dot + halo; compute stacking offset via `groupIndex`.
5. Draw stacked labels (main + merged) using shared label function.
6. Draw unison & synthetic period (always on top).
7. Draw active highlight rings.

### Constants (centralize)
```ts
export const DOT_BASE_R = 7;
export const LABEL_STACK_SPACING = 12;      // px (linear or radial inward)
export const HALO_SCALE = 2.2;
export const UNISON_OUTER_SCALE = 2.4;
export const PERIOD_OUTER_SCALE = 2.4;      // keep symmetrical
export const FIXED_HEIGHT_PX = 500;         // shared vertical size
```

## Phased Refactor Plan

### Phase 1 (Foundations)
- Add `shared.ts` with: `GEN_COLORS`, `isMultiGen`, `getRootsMeta`, `computeLabel`, `buildGroups`.
- Replace duplicated logic in `line.ts` & `circle.ts` minimally (no behavior change).

### Phase 2 (Interaction Extraction)
- Add `interact.ts` exporting `attachPointerController({ canvas, getColl, getDotGeom, onNoteOn, onNoteOff })`.
- Remove duplicated pointer state blocks; keep renderers providing only noteOnAt/pick logic.

### Phase 3 (Drawing Helpers)
- Add `drawUtil.ts`:
  - `drawToneDot(ctx, { x,y,r,palette,isUnison,isPeriod })`.
  - `drawHighlight(ctx, { x,y, radius })`.
  - `drawLabel(ctx, { x,y,text,alignBaseline })`.
  - Optionally `drawStackedLabels(ctx, base, entries, mode)`.
- Simplify renderer loops to one pass assembling an array of render instructions.

### Phase 4 (Label Pass Unification)
- Pre-build a `Map<toneId, LabelPlacement>` containing final label coordinates (handles stacking) then draw in a second pass — decouples layout from drawing order.

### Phase 5 (Optional Enhancements)
- Add accessibility hook (e.g., ARIA list of tones & keyboard nav focus).
- Support dynamic palette expansion or user-supplied palette.
- Add debug overlay toggling (angles, radians, cent markers).

## Risk & Mitigation
| Risk | Mitigation |
|------|------------|
| Regression in label stacking order | Add console assert that baseline (step 0 if present) has delta=0 after grouping. |
| Missed mergedIds behavior | Write a quick dev test: build multi scale with collapse off/on; compare label counts pre/post refactor. |
| Interaction timing differences | Keep pointer controller logic semantically identical; add logging flag for events. |
| Spiral coordinate mismatch | Snapshot coordinates for a known scale before/after (debug mode list). |

## Testing Strategy
- Manual: rotate generators, toggle collapse, verify labels adjust & no duplicates lost.
- Visual baseline: before snapshot screenshots (or copy canvas to dataURL) vs after.
- Active highlight: sustain pedal + drag should preserve highlights.
- Period & unison: verify always on top; ratio updates still reflected in pitch analysis (unchanged path).

## Rollout Steps
1. Commit Phase 1 (shared extraction) alone → diff review ensures no behavioral changes (except LOC reduction).
2. Commit Phase 2 (interaction) → verify pointer events & sustain work.
3. Commit Phase 3/4 together (drawing helpers + label pass) or split if large.
4. Add dev flag `window.__debugRender = true` gate for optional diagnostics.

## Post-Refactor Cleanup Ideas
- Type augmentation for `Tone` to include `mergedIds?: string[]` (remove casts).
- Add unit-ish test for `computeLabel` (pure function) with a mock roots map.
- JSDoc each shared helper for quick hover docs.

## Acceptance Criteria
- Both renderers function identically (visual + interaction) after Phase 1 & 2.
- Net duplication drop: at least 150 LOC removed across both renderer files.
- One canonical palette definition.
- Adding a new renderer uses only shared helpers + layout mapping code.

## Quick Reference (Functions)
```ts
// shared.ts
isMultiGen(coll): boolean
getRootsMeta(coll): Record<string, number>
computeLabel(tone, roots, multiGen): string
buildGroups(coll): { groupIndex: Map<toneId, { idx,size,base }>; groups: Map<bucketKey, Tone[]> }

// interact.ts (planned)
attachPointerController({ canvas, getColl, getDotGeom, noteOn(id), noteOff(id) }): () => void

// drawUtil.ts (planned)
drawToneDot(ctx, opts)
drawHighlight(ctx, opts)
drawLabel(ctx, opts)
```

## Open Questions
- Should period point be part of `coll` (synthetic) to unify logic? (Currently added ad-hoc.)
- Do we want label collision avoidance beyond simple stacking (e.g., arc bending on circle)? Future enhancement.
- Should grouping precision (0.001c) be configurable? (Might expose a debug slider.)

---
Prepared for implementation; proceed with Phase 1 when ready.

---
## Paused Summary (2025-08-25)

Completed / Incorporated:
- Shared helpers (`shared.ts`), pointer controller (`interact.ts`), drawing utils groundwork.
- Consistent palette + labeling path now also leveraged indirectly by lattice work.

Deferred Tasks (to pick up on resume):
1. Full label pass unification (Phase 4) – circle & line still partly inline.
2. Accessibility hook & debug overlay (Phase 5 ideas).
3. Period tone synthetic unification (decide whether to embed in collection).
4. Unit tests for `computeLabel` & grouping logic.
5. Configurable grouping precision & palette extension.

Merge Notes:
- No breaking API surface changes expected; existing views operate with current shared utilities.
- Debug hooks behind optional globals; safe for main branch.

Next Resume Entry Point:
- Start at Phase 4 with a focused branch: "renderer-label-pass" implementing two-pass label placement.
