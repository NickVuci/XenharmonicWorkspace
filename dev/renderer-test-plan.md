# Renderer Refactor Test Plan

## Scope
Validate functional parity and absence of regressions after Phases 1–4 (shared helpers, interaction extraction, drawing helpers, unified label pass) for `line` and `circle` renderers.

## Areas Covered
1. Data translation (tone -> position mapping) unchanged.
2. Label text correctness for:
   - Single generator
   - Multi-generator with different roots
   - Merged duplicate tones (mergedIds stacking)
   - Unison and period labels.
3. Label stacking order (baseline vs offsets) consistent.
4. Interaction semantics:
   - Pointer down plays note and highlights.
   - Dragging without sustain only keeps newest note.
   - Sustain retains previous notes until pointer up + release.
   - Period shift modifies emitted frequency multiplier.
5. Highlight rendering (active IDs) still produces drawn rings.
6. No exceptions thrown during draw on various scale sizes.

## Non-Goals
- Pixel-perfect snapshot diff (future enhancement possible with image diff).
- Performance benchmarking (manual observation only—collections small).

## Test Strategy
Because no test framework is currently installed, implement a lightweight runtime harness:
- Use an offscreen `canvas` (via `document.createElement('canvas')`).
- Fabricate synthetic `ToneCollection` objects with controlled scenarios.
- Monkey-patch global `emit`/`on` bus to capture events.
- Exercise both `mountLine` and `mountCircle` with scenarios and assert invariants.

If future needs grow, consider adding Vitest + jsdom; current approach keeps footprint minimal.

## Scenarios
1. Single generator, steps=4, unison root at index 0.
2. Multi generator: two collections merged (simulate by crafting tone ids g1-x / g2-x) with different root indices (roots metadata).
3. Merged duplicates: create a tone with `mergedIds` = ['g2-0','g3-0'] sharing same pos.
4. Sustain interaction: set `window.sustainPedal=true`, trigger pointerDown sequence; ensure multiple noteOn events accumulate.
5. Period shift: set `window.periodShift=1`; capture emitted noteOn freqHz ≈ base*2^(periodCents/1200).
6. Rotation / root shift simulation: change roots meta and redraw; labels update signed offsets.

## Assertions (Representative)
- Every tone (excluding period synthetic) yields exactly one dotGeom entry after draw; unison & period added if unison present.
- Label set contains expected texts (e.g., '+0' vs '0' normalization rules) and counts (including merged).
- Active highlight adds ring without throwing.
- Interaction controller respects sustain semantics.

## Manual Visual Smoke
Open app in dev mode, rotate generators, toggle sustain, confirm visuals similar pre-refactor memory.

## Future Enhancements
- Add Vitest and snapshot pixel hash per dot bounding box.
- Integrate ESLint + type tests for helper functions.
