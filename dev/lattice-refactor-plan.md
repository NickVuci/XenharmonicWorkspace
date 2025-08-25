# Lattice Renderer Refactor & Streamlining Plan
Date: 2025-08-24

## Why Refactor Now
The current `src/renderers/lattice.ts` has rapidly grown (≈900+ LOC) combining UI creation, state management, geometry math, extrapolation logic, equal‑division synthesis, label mode switching, drawing, and interaction (including a bespoke chord / triad picker) in a single closure. This contrasts with the recently refactored `line` & `circle` renderers, which already externalize palettes, interaction, and drawing helpers. Consolidating patterns will:
- Reduce cognitive load & future bug surface.
- Enable adding new lattice features (pan/zoom, caching, multi-axis strategies) faster.
- Improve consistency of interaction (pointer + sustain) across views.
- Allow isolated testing of pure logic (data generation, labeling, extrapolation lattice mapping).

## High-Level Goals
1. Decompose monolith into focused modules with clear contracts.
2. Reuse existing shared helpers (`shared.ts`, `drawUtil.ts`, `interact.ts`, `extrapolate.ts`).
3. Introduce a data model (`LatticeNode`, `LatticeLayer`) enabling multi‑pass drawing (grid → extrapolated points → actual points → overlays).
4. Unify label selection logic (ratio/cents/coords/etc) into a strategy table.
5. Support pluggable geometry backends (square, triangular; pave path for future Wilson / skew bases) without branching explosion.
6. Harmonize pointer behavior with other renderers while preserving triangular triad chord picking as a small optional plugin.
7. Add lightweight performance guards & caching (only recompute lattice nodes when inputs change, not on every pan/zoom or label toggle).
8. Increase type clarity (extract discriminated unions for `InputMode`, `LabelMode`, etc.).
9. Prepare for testability (pure functions for coordinate transforms & node synthesis).

## Current Pain Points (Inventory)
| Concern | Issue in current file | Consequence |
|---------|-----------------------|-------------|
| UI construction | Inline HTML strings + event branching | Hard to modify / diff |
| Mode branching | Deep `if/else` for 5+ interlocked flags (inputMode, extrap, hasG2, equal-division, lattice mode) | Readability & hidden coupling |
| Label selection | Imperative dropdown rebuild, side effects to multiple flags | Hard to add a new label scheme |
| Data vs Draw | Node synthesis & drawing intertwined in nested loops | Prevents caching & testing |
| Interaction | Custom mousedown logic (noteOn) + triad detection; not using `attachPointerController` | Divergent behavior vs line/circle |
| Extrapolated playback | Inline synthetic tone creation (repeated) | Duplication & potential mismatch if tone shape changes |
| Equal division path | Fully separate code path with own loops | Hard to unify label formatting / highlighting |
| Highlighting | Spread across draw path with special-case ED logic | More branching |
| Geometry grid | Square and triangular grid drawing code inline | Hard to reuse / tune performance |
| Magic numbers | Cell size base (70), radii scaling, etc. | Hidden constants, not centrally documented |
| Type looseness | Many `any` casts (roots meta, extrap info) | Reduced IDE help |

## Target Architecture
```
renderers/
  lattice/
    constants.ts          # Shared enumerations & size constants
    state.ts              # Reactive-ish state container + invalidation flags
    ui.ts                 # Build & wire DOM controls (pure HOFs returning detach fns)
    geometry.ts           # Square & triangular basis transforms + grid line iterator
    data.ts               # Lattice node generation & caching (actual + extrapolated + ED)
    labels.ts             # Label strategy map; formatting helpers
    chords.ts             # Triad (triangle cell) detection plugin (triangular mode only)
    draw.ts               # Layered drawing pipeline (grid, nodes, labels, highlights)
    mount.ts              # Public `mountLattice(canvas)` orchestrating modules
```
(We can evolve gradually; initial phases may co-locate inside `lattice/` then prune the legacy `lattice.ts`).

### Core Data Interfaces (Proposed)
```ts
interface LatticeNodeBase {
  id: string;          // tone id OR synthetic 'x-gx_gy' OR 'ed-k'
  gx: number;          // lattice x coordinate (logical steps)
  gy: number;          // lattice y coordinate
  posCents: number;    // wrapped position
  centsAbs: number;    // unwrapped (for extrap)
  freqHz: number;      // playback frequency
  source: 'actual' | 'extrap' | 'ed';
  tone?: Tone;         // link to existing coll tone when source='actual'
}
interface LatticeNode extends LatticeNodeBase {
  screenX: number; screenY: number; r: number;
}
interface LatticeCacheKey {
  mode: GeometryMode;          // 'square' | 'triangular'
  inputMode: InputMode;        // 'auto' | 'single-gen' | 'pair-gen' | 'equal-division'
  axisX: string; axisY: string;
  showExtrap: boolean; labelMode: ExtrapLabelMode;
  edDivisions: number; edHorizStep: number; offsetSteps: number;
  gensHash: string;            // hash of generator intervals & roots relevant for recompute
}
```

### Label Strategy Table
Map from internal label selection value → function `(node, context) => string`. Allows adding future modes (e.g., frequency Hz) by appending an entry, reused across actual/extrap/ED nodes.

### Geometry Abstraction
```ts
interface GeometryBackend {
  id: 'square' | 'triangular';
  project(gx:number, gy:number, cell:number): { tx:number; ty:number }; // logical→grid units
  forGridLines(args: { w:number; h:number; cell:number; cb:(x1:number,y1:number,x2:number,y2:number)=>void }): void;
  triadsAt?(gx:number, gy:number): [ [number,number],[number,number],[number,number] ][]; // optional for chord plugin
}
```
`triangular` backend supplies triangle partitioning for triad detection (current code builds one on pointer-down per click; we can centralize).

### Separation of Concerns Matrix
| Layer | Responsibility | Inputs | Outputs | Testable Pure? |
|-------|---------------|--------|---------|----------------|
| state.ts | Manage current user state (modes, labels, zoom) + dirty flags | UI & scale events | Accessors & change subscriptions | Yes (minus DOM) |
| data.ts | Build lattice nodes arrays (actual, extrap, ed) | ToneCollection, state snapshot | Arrays of `LatticeNodeBase` | Yes |
| geometry.ts | Convert logical lattice coords to projected canvas coords & grid lines | geometry mode, cell size | project(), forGridLines() | Yes |
| draw.ts | Compose final screen nodes, choose radius, call `drawUtil` | nodes, zoom, palette, active set | None (side-effect: canvas) | No |
| chords.ts | Detect triads after click | geometry backend, node map | triad node IDs | Yes |
| ui.ts | Build DOM, emit state updates | initial state | detach fn | No |

## Phased Refactor
### Phase 0: Baseline Snapshot
- Record current lattice.ts LOC, bundle size impact (optional), and manual feature checklist.
- Enable a temporary global `window.__debugLattice = true` that logs draw mode transitions for regression checks.

### Phase 1: Extract Constants & Enums
- Create `lattice/constants.ts` with:
  - `enum GeometryMode { Square='square', Triangular='triangular' }`
  - `type InputMode = 'auto' | 'single-gen' | 'pair-gen' | 'equal-division'` (reuse existing union)
  - `type LabelSelection` (full union of current dropdown values)
  - Sizing constants: `BASE_CELL = 70`, `ZOOM_MIN/MAX`, `DOT_SIZE_MIN/MAX`.
- Replace inline literals in original file (surgical edits) — zero behavior change.

### Phase 2: UI Extraction
- Move UI creation (offset buttons, extrap toggle, label select, axis selectors, input panel, zoom controls, geometry toggle) into `lattice/ui.ts`.
- Expose a factory: `createLatticeUI(parent, initialState, handlers)` returning `updateControls(newCtx)` + `destroy()`.
- Lattice renderer now subscribes to control change events via callbacks setting state + `requestDraw()`.
- Keep triad detection & pointer logic still in original file for now.

### Phase 3: Geometry Backend Module
- Implement `geometry.ts` with the two backends replicating current grid drawing math.
- Replace in-file grid drawing code with call to backend `forGridLines`.
- Provide `project(gx,gy,cell)` used uniformly in node projection loops.
- Add unit-ish dev test: for a sample range ensure square vs triangular project distinct known coordinates.

### Phase 4: Data & Caching Layer
- Extract node synthesis into `data.ts`:
  - `buildActualNodes(coll, context)` → maps generator prefixes & selected axes to lattice coords.
  - `buildExtrapolatedNodes(coll, context)` → fills surrounding range (deriving Nx/Ny from canvas dimensions & cell).
  - `buildEqualDivisionNodes(context, rootFreq)` → ED lattice.
  - Combine into `computeLatticeNodes(snapshot)` returning (nodes[], actualIndexMap) + metadata (e.g., `hasG2`).
- Snapshot object incorporates flags needed to determine recomputation; derive a cheap integrity hash.
- Add simple memoization: if hash unchanged & only zoom/pan/label changed, skip rebuild.

### Phase 5: Label Strategy & Dropdown Simplification
- Implement `labels.ts` with a map from selection key → label generator.
- Convert existing `applyLabelSelection` & `updateLabelDropdown` logic into declarative rules referencing capabilities: (needs G2? needs extrap? isED mode?).
- Dropdown population = filter strategies by context booleans → baseline sort order.
- Node loop calls `labelStrategy.format(node, ctx)`; ED or ratio/cents differences handled internally.

### Phase 6: Interaction Unification + Triad Plugin
- Replace custom mousedown noteOn logic with `attachPointerController` for single-node playback.
- Triad detection:
  - On pointerdown (if geometry=triangular & modifier key? or same as current) compute containing triangle; gather 3 node IDs; batch noteOn.
  - Provide `playTriad(ids)` / `stopTriad()` in `chords.ts` to centralize chord lifecycle.
  - Ensure sustain semantics consistent (if sustain active, triad notes latch).
- Remove direct event bus emits from deep inside lattice loops — only via controller callbacks.

### Phase 7: Drawing Pipeline Modularization
- Add `draw.ts` implementing `drawLattice(ctx, drawCtx)` where `drawCtx` includes: canvas dims, geometry backend, nodes[], activeIDs, labelStrategy, config flags.
- Steps inside draw:
  1. Clear & background.
  2. Grid lines.
  3. Group nodes by source (actual/extrap/ed) for styling & layering.
  4. Draw dots (possibly using `drawToneDot` & palette per generator prefix).
  5. Label pass (single pass after dots to avoid clipping by halos).
  6. Highlights.
  7. (Optional) debug overlays (coords, bounding counts).
- Lattice `mount.ts` now only: gather state, compute nodes (maybe reused between frames), call `drawLattice` per rAF schedule.

### Phase 8: Performance & Polish
- Add pan (translate origin) & zoom wheel support (throttle to animation frame). Keep data coords stable (only transform screen projection).
- Add bounding clamp for Nx,Ny to prevent > ~2500 nodes; show subtle UI warning if exceeded.
- Micro-optimization: Pre-build label objects only if cell > threshold (as current code does) but controlled via constant.

### Phase 9: Type & Docs
- JSDoc all exported interfaces & strategies.
- Add a minimal dev test script (or markdown examples) verifying `extrapolateInterval` integration with lattice data functions (existing shared function reused).
- Remove residual `any` casts; create `GenMeta` type for `__genMeta` subset used.

### Phase 10: Legacy File Removal
- After each preceding phase compiles and manual regression passes, replace original `lattice.ts` with thin `export { mountLattice } from './lattice/mount';` (or keep same public API signature) to avoid touching import sites.

## Incremental Migration Strategy
| Commit | Changes | Expected Risk | Validation |
|--------|---------|---------------|------------|
| 1 | Phase 1 constants | Very low | Build + visual smoke |
| 2 | Phase 2 UI extraction | Low | Toggle all controls |
| 3 | Phase 3 geometry backend | Low/Med | Compare grid & node positions screenshot diff |
| 4 | Phase 4 data layer w/ caching | Med | Stress zoom & resize, ensure nodes persist |
| 5 | Phase 5 labels strategy | Med | Cycle through all dropdown options; ED vs non-ED |
| 6 | Phase 6 interaction unification | Med | Pointer drag, sustain, triads (triangular) |
| 7 | Phase 7 drawing pipeline modular | Med/High | Visual parity full matrix (modes × geometries) |
| 8 | Phase 8 performance features | Low | FPS observe; large Nx,Ny guard |
| 9 | Phase 9 types & docs | Low | Typecheck only |
| 10 | Phase 10 legacy removal | Low | Import path check |

## Acceptance Criteria
- Visual parity for: (square/triangular) × (auto, single-gen, pair-gen, equal-division) × (with & without extrap). Differences limited to minor anti-aliasing.
- All label selection modes present & functioning (ratio, cents, coords, ratio+coords, fullratio, ED variants).
- Triad chord playback unchanged (3 simultaneous noteOn) when clicking triangular cell interior.
- Sustained notes behave identically to line/circle (shared controller).
- CPU profile: draw frame cost not increased (> ~10–12 ms worst case with ~800 nodes on mid hardware).
- No global regressions (event bus interactions unchanged externally).
- LOC reduction in main lattice entry file ≥ 40% (after modularization) with improved cohesion.

## Risk & Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| Node mismatch after caching | Wrong highlights or playback | Include `gensHash` + all mode flags in key; log on debug mismatch |
| Triad detection regression | Chords fail to play | Dedicated unit-like test with synthetic coordinates; manual test |
| Dropdown option drift | Missing label mode | Central registry enumerated + exhaustiveness check (TypeScript union) |
| Performance regression due to extra allocations | Choppy interaction | Cache arrays & reuse objects where simple; measure before/after |
| ED & non-ED highlight parity | Inconsistent highlighting | Normalize active ID resolution through single highlight function |

## Testing Checklist
Manual matrix (minimal set):
1. Auto mode (2 gens) square + triangular with extrap on/off.
2. Pair-gen explicit axes (swap axes) ensure axis selectors reflect & persist.
3. Single-gen with offset steps negative & positive.
4. Equal-division: switch label modes (Steps, Cents, Coords, Cents+Coords) & adjust H Step + Div.
5. Zoom in/out extremes; ensure labels hide gracefully under small cell (< threshold currently ~55 px) then reappear.
6. Triangular triad chord test (click between three obvious nodes) sustains if pedal on.
7. Highlight sync after triggering tones in other views (line/circle) — bus events should mark lattice nodes.

## Additional Improvement Opportunities (Post-Refactor)
- Pan support (middle mouse / right drag) — store pan offsets.
- Inertia / kinetic panning for large lattices.
- Export lattice as SVG (pure geometry) for documentation.
- Multi-generator >2 projection: user selects any two among many (already partially supported) — formalize axis selection into separate state slice.
- Adaptive label density (hide non-axis nodes when clutter threshold exceeded).
- Optionally compress repeated ratio patterns (folding visualization).
- Debug overlay toggles (e.g., show cell indices, show hash key contents).

## Implementation Notes & Contracts
- `mountLattice(canvas)` remains the public API; internal modules return cleanup functions aggregated by `mount`.
- Avoid DOM layout reads inside hot draw loop; all sizing read once per frame.
- Use `requestAnimationFrame` orchestration with a dirty bit: `needsRebuild` vs `needsRedraw` (pan/zoom only triggers redraw).
- Use stable object identity for nodes when only screen projection changes: store logical nodes array & map to projected nodes each frame.
- For performance, consider small struct objects rather than class instances (current style already plain objects).

## Work Estimate (Rough)
| Phase | Dev Time (hrs) |
|-------|----------------|
| 0–1 | 0.5 |
| 2 | 1.0 |
| 3 | 1.0 |
| 4 | 2.0 |
| 5 | 1.0 |
| 6 | 1.5 |
| 7 | 2.0 |
| 8 | 1.0 |
| 9–10 | 0.5 |
| Buffer / QA | 1.5 |
| Total | ~12 hrs |

## Next Immediate Steps
1. Create `renderers/lattice/` directory & add `constants.ts` with enumerations.
2. Migrate magic numbers from current file; update imports.
3. Commit (Phase 1) and verify no visual diff.

---
Prepared for execution. Proceed with Phase 1 once approved.

## Validation
This section codifies required validation for each phase. Do not advance to the next phase until all Exit Criteria are satisfied. For quick reference each phase lists: Preconditions, Automated Checks, Manual Smoke, Exit Criteria, and a Regression Guard.

### Phase 1 – Constants & Enums
Preconditions: Original `lattice.ts` intact; only adding `constants.ts`.
Automated: TypeScript build passes; grep shows `BASE_CELL` used and literal `70` not present in logic; no new linter errors.
Manual: Open lattice view; exercise zoom, geometry toggle, label dropdown; confirm no functional change.
Exit: Zero behavioral diff; build clean.
Regression Guard: Future constants additions avoid reintroducing literals.

### Phase 2 – UI Extraction
Preconditions: Phase 1 merged; new `ui.ts` introduced.
Automated: Build passes; single instance of label select & zoom buttons (assert by querying DOM count in a debug snippet if desired).
Manual: Verify every control (zoom ±, geometry toggle, extrap toggle, offset ±, label selection, input mode switch, axis selectors, equal-division inputs). Unmount/remount (navigate away/back) leaves no orphan UI nodes.
Exit: Parity with legacy; no duplicate event firing.
Regression Guard: All future state changes use UI handle setters, not direct DOM mutation.

### Phase 3 – Geometry Backend
Preconditions: UI module stable; geometry math still inline prior to change.
Automated: Add small dev assertion comparing `project` outputs for sample (gx,gy) against pre-change snapshot; build passes.
Manual: Visual compare square vs triangular layouts (screenshot diff optional); grid lines align with node positions.
Exit: No position drift; grid drawing only via backend.
Regression Guard: No stray geometry formulas remain in main file after migration.

### Phase 4 – Data & Caching Layer
Preconditions: Geometry abstraction complete.
Automated: Log cache hits/misses; repeated zooms produce redraw-only (no rebuild) after first frame; build passes.
Manual: Rapid zoom / label changes show no stale nodes or flicker; toggling extrap / equal division triggers rebuild exactly once per change.
Exit: Distinct `needsRebuild` vs `needsRedraw` logic works; performance improved or unchanged.
Regression Guard: Any new structural state updates cache key; add assertion in dev mode if key fields missing.

### Phase 5 – Label Strategy
Preconditions: Data layer stable; existing label selection imperative code present pre-change.
Automated: Strategy map keys exhaustively cover `LabelSelection` union (TypeScript exhaustive check). Each formatter returns a string under diverse mock contexts.
Manual: Cycle all label modes under: (actual only, extrap on, equal division). Confirm dropdown filtering (e.g., extrap-only labels disappear when extrap disabled).
Exit: Adding/removing labels now table-driven; no runtime errors.
Regression Guard: Adding a new label mode requires union + map entry or compile fails.

### Phase 6 – Interaction & Triad Plugin
Preconditions: Label strategy live.
Automated: Instrument pointer events to count noteOn/noteOff calls—single click = 1, triad region click = 3 in triangular mode.
Manual: Sustain behavior matches line/circle; triads still trigger correctly; axis / mode switching does not break playback.
Exit: Unified pointer controller in place; triad functionality intact.
Regression Guard: Future draw changes keep hit test coordinate projection consistent.

### Phase 7 – Drawing Pipeline Modularization
Preconditions: Interaction unified; still using older drawing code before change.
Automated: Layer order check (grid before nodes before labels); build passes; optional pixel sample test for a known coordinate.
Manual: Full matrix visual parity: geometry (square/triangular) × input modes × extrap toggle × label modes.
Exit: Modular `draw` yields identical visuals; no performance regression.
Regression Guard: New features hook in via pipeline stages, not ad‑hoc in mount.

### Phase 8 – Performance & Pan/Zoom Enhancements
Preconditions: Modular draw established.
Automated: Profile frame time before/after (target <12ms for ~800 nodes); clamp triggers warning when node count exceeds threshold.
Manual: Pan + wheel zoom smooth; labels hide below threshold and return; large ranges do not freeze UI.
Exit: Performance meets or exceeds baseline; no instability.
Regression Guard: Dirty flag discipline maintained (no forced rebuild loops).

### Phase 9 – Types & Documentation
Preconditions: Functional refactor complete.
Automated: Type check passes with no unintended `any`; generated docs (or inline JSDoc) present for public interfaces.
Manual: Quick read-through of `labels.ts`, `data.ts`, `geometry.ts` clarifies responsibilities.
Exit: Clear types; documentation synced with actual exports.
Regression Guard: New modules adhere to documented contracts.

### Phase 10 – Legacy File Slimming
Preconditions: All new modules operating; old monolithic code unused.
Automated: Build passes after replacing `lattice.ts` body with thin re-export; dead code scan for orphaned helpers.
Manual: Lattice still mounts and functions end-to-end.
Exit: LOC reduction target (≥40%) achieved; only public mount API remains in entry file.
Regression Guard: Future edits occur in modular files; leave comment header guiding contributors.

### Cross-Phase Regression Checklist
- Mount/unmount always cleans DOM & event listeners (memory). 
- Label dropdown never presents modes invalid for current context (ED vs non-ED, extrap toggles). 
- Triad detection constrained to triangular geometry. 
- Cache key updated whenever structural inputs change (generators, axes, equal-division settings, extrap flag, geometry mode). 
- No direct DOM queries inside draw loop post Phase 4. 
- Debug mode (`window.__debugLattice`) logs rebuild vs redraw decisions.

### Quick Automation Ideas (Optional Later)
- Add a lightweight dev-only script that instantiates lattice in headless canvas, runs through a scripted set of state transitions, and asserts rebuild/redraw counters.
- Provide a screenshot test harness capturing PNG hashes for representative configurations pre/post changes.

