# Performance & Caching Polish – Cost/Benefit Analysis (2025-08-21)

This document ranks and details proposed optimizations for the Xenharmonic Applet. Each item lists:
- Summary
- Benefit (what improves & impact surface)
- Cost (implementation + maintenance + runtime risks)
- Mitigations (reducing cost / risk)
- Overkill When (signals to defer / drop)
- Effort (S=small, M=medium, L=large)
- Benefit Class (H=high, M=medium, L=low)
- ROI Tier (1=best quick win … higher number = later)
- Status

## ROI Ordered List (Low Cost / High Benefit First)
1. Pitch Table Row Diff/Patch
2. Frequency Recalc Optimization (extend current multiplier usage)
3. Slider Drag rAF Coalescing (replace time throttle)
4. Ratio Approximation Cache (IMPLEMENTED)
5. Profiling Hooks Expansion
6. BigInt Generator Power Cache
7. Spiral Geometry Cache
8. Event Dispatch Batching
9. Lazy Second Generator Incremental Merge
10. Object Pool / Export Representation

---

### 1. Pitch Table Row Diff/Patch
**Summary:** Reuse existing `<tr>` nodes and only update changed cells (primarily Hz on shift, plus ratio/cents only when scale rebuilds), instead of wholesale `innerHTML` rebuild.

| Attribute | Detail |
|-----------|--------|
| Benefit | Reduces DOM churn & layout recalcs; smoother slider drags and period shifts; scales with tone count (O(changed) vs O(n)). |
| Cost | Slight complexity: maintain keyed map `tone.id -> row`; need a reconcile step on rebuild (add/remove rows; reorder if necessary). |
| Mitigations | Use stable order (already sorted by `posCents`) so diff is mostly identity; simple linear diff algorithm is enough. Fall back to full rebuild if count delta > threshold. |
| Overkill When | Scale size ≤ 12 tones (DOM cost negligible). |
| Effort | M |
| Benefit Class | H |
| ROI Tier | 1 |
| Status | Pending |

### 2. Frequency Recalc Optimization (Extend Multiplier Use)
**Summary:** Keep base unshifted `freqHzBase` per tone; on period shift only multiply displayed Hz (already done for table cells via `updatePitchTableHz`). Extend to audio triggering & any future displays to avoid recomputation of logarithms/pow.

| Attribute | Detail |
| Benefit | O(n) simple mult instead of pow/log; consistent Hz without floating drift by using a single multiplier; cheaper on repeated shifts. |
| Cost | Need to store `baseFreqHz` explicitly; ensure rebuild resets it; risk of misuse if code later mutates `freqHz` directly. |
| Mitigations | Freeze tone objects or document `freqHz` immutability; derive displayed frequency lazily in UI helpers. |
| Overkill When | Period shifts are infrequent (< a few per session) or tone count < 10. |
| Effort | S |
| Benefit Class | H |
| ROI Tier | 2 |
| Status | Partially leveraged in table (multiplier path); extend scope. |

### 3. Slider Drag rAF Coalescing
**Summary:** Replace fixed 75ms throttle with `requestAnimationFrame` batching so at most one rebuild per animation frame. Flush immediately on pointerup.

| Attribute | Detail |
| Benefit | Smoother perception, eliminates jitter from fixed interval; can reach ~60fps if cheap, or gracefully drop if heavy. |
| Cost | Slight scheduling complexity; must guard against overlapping rAF requests; potential latency up to 1 frame (~16ms). |
| Mitigations | Immediate rebuild on idle (no drag for > one frame) & on pointerup/Enter; cancel pending rAF when parameters change drastically. |
| Overkill When | Rebuild is already <1ms and user interaction minimal. |
| Effort | S |
| Benefit Class | M-H |
| ROI Tier | 3 |
| Status | Pending (current time-based throttle). |

### 4. Ratio Approximation Cache (Implemented)
**Summary:** Memoizes approximate rational for pitch-class cents (0.1c quantization) to avoid repeated search loops.

| Attribute | Detail |
| Benefit | Cuts approximation CPU during rapid rebuild / selection updates; stable outputs. |
| Cost | Memory for map entries; potential staleness if algorithm/precision changes. |
| Mitigations | Namespaced key includes `maxDen`; provide `flushApproxRatioCache()` (DONE); add stats (DONE). |
| Overkill When | Very small scales w/ infrequent rebuilds. |
| Effort | S |
| Benefit Class | M |
| ROI Tier | 4 |
| Status | DONE (with stats via `approxRatioStats()`). |

### 5. Profiling Hooks Expansion
**Summary:** Add lightweight timing around rebuild, renderers, table diff, audio scheduling; expose aggregated averages.

| Attribute | Detail |
| Benefit | Objective data to prune future micro-optimizations; supports regression detection. |
| Cost | Slight overhead (Date.now or performance.now calls) and potential console noise. |
| Mitigations | Gate with `if (window.__perf)` flag; sample one in N runs; batch log summary. |
| Overkill When | Manual dev tools profiling is sufficient for current scope. |
| Effort | S |
| Benefit Class | M |
| ROI Tier | 5 |
| Status | Partial (ratio cache stats only). |

### 6. BigInt Generator Power Cache
**Summary:** Cache `ratioPow(generatorRatio, k)` results for k within active step range to reuse across rebuilds when only secondary parameters (like steps2 or shift) change.

| Attribute | Detail |
| Benefit | Avoid repeated BigInt exponentiation & reduction; helps with higher step counts (k up to 64). |
| Cost | Memory storing BigInts (n,d) pairs; must invalidate when generator or period ratio changes. |
| Mitigations | Store arrays keyed by generator ratio hash; soft cap (e.g., max 256 entries) and LRU eviction. |
| Overkill When | Step count small (<16) or generator frequently changes (cache thrash). |
| Effort | M |
| Benefit Class | M-H when large k |
| ROI Tier | 6 |
| Status | Pending |

### 7. Spiral Geometry Cache
**Summary:** Memoize spiral coordinate mapping and control points per tone index for current scale + canvas size; reuse for redraw/hover.

| Attribute | Detail |
| Benefit | Reduces repeated trig & easing computations; minor GPU/CPU savings; could enable richer highlight effects without cost spike. |
| Cost | Additional arrays; invalidation on resize, period change, or tone count change. |
| Mitigations | Key cache by `(toneCount|radius|periodCentsHash)`; fallback recompute if mismatch. |
| Overkill When | Spiral redraw cost already trivial (<0.2ms) vs rest of frame budget. |
| Effort | M |
| Benefit Class | L-M |
| ROI Tier | 7 |
| Status | Pending |

### 8. Event Dispatch Batching
**Summary:** Batch multiple tone events (e.g., panic noteOffs) into a single bus payload `{ ids: [...] }` or a specialized event.

| Attribute | Detail |
| Benefit | Reduces EventTarget overhead & GC pressure for large simultaneous releases. |
| Cost | Requires listeners to handle both single & batched forms; bus typing update. |
| Mitigations | Introduce new event `'tones/noteOffMany'` while keeping single events for normal flow. |
| Overkill When | Typical active notes small (<8) and panic rare. |
| Effort | M |
| Benefit Class | L-M |
| ROI Tier | 8 |
| Status | Pending |

### 9. Lazy Second Generator Incremental Merge
**Summary:** Maintain two sorted arrays and perform binary insertion when one generator’s step count changes instead of rebuild+full merge.

| Attribute | Detail |
| Benefit | Reduces rebuild cost from O(n log n) to amortized O(log n) + minimal allocations for incremental adjustments. |
| Cost | More complex merging logic; must handle deletes when step count reduced; risks subtle ordering bugs. |
| Mitigations | Fallback to full recompute when delta > small threshold; comprehensive unit tests for add/remove path. |
| Overkill When | User seldom tweaks second generator or tone count small. |
| Effort | L |
| Benefit Class | M (context-dependent) |
| ROI Tier | 9 |
| Status | Pending |

### 10. Object Pool / Export Representation
**Summary:** Reuse Tone objects + maintain canonical export snapshot for future save/share without per-rebuild allocations.

| Attribute | Detail |
| Benefit | Lowers GC churn for very frequent rebuilds; facilitates fast exports; predictable memory. |
| Cost | Increases code complexity (resetting fields); potential accidental state leakage if not fully reset. |
| Mitigations | Provide `resetTone(tone, data)` helper; assert invariants in dev mode; only pool when tone count > threshold. |
| Overkill When | Rebuild frequency modest or heap not pressure-limited. |
| Effort | L |
| Benefit Class | M (only at scale) |
| ROI Tier | 10 |
| Status | Pending |

---

## Recommended Implementation Sequence (Practical)
1. (1) Table diff/patch
2. (2) Frequency multiplier extension
3. (3) rAF slider coalescing
4. (5) Profiling hooks (to measure impact of remaining)
5. (6) BigInt power cache (if step counts grow)
6. (7) Spiral cache (after profiling proves hotspot)
7. (8) Event batching (if panic or chord usage grows)
8. (9) Lazy merge (only after multi-gen UX solid)
9. (10) Object pool (only if profiler shows GC as bottleneck)

## Rollback Strategy
Each optimization should be introduced behind a tiny runtime flag (e.g., `window.__opt.tableDiff = true`) enabling quick disable for regression isolation. Keep baseline path intact until stability confirmed.

## Metrics to Track
- Rebuild time (ms)
- Slider drag frame time (ms) & dropped frames
- Table update duration (ms)
- Cache hit rates (ratio + future BigInt power cache)
- Memory diff (heap snapshots) pre/post heavy interaction session

## Definitions
- *Overkill*: Effort or complexity not justified by measurable user-facing performance improvement or current scale size.
- *ROI*: Relative ordering combining (Benefit * Frequency) / Effort.

---

_Last updated: 2025-08-21_
