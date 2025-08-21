# Tuning Core Expansion & Refactor Plan

Status: draft
Owner: (you)
Target scope: enrich interval notations, ensure exact arithmetic where possible, propagate JI info, mitigate floating error, and outline refactor options.

---
## 1. Current Capabilities (Baseline)
File: `src/core/tuning.ts`
- Interval discriminated union supports two kinds:
  1. `ratio` (exact bigint reduced fraction)
  2. `cents` (floating number)
- `Period` is just an `Interval`.
- Generator stacking: multiplies generator in cents space (floating), wraps within period, derives frequencies from reference note.
- Ratio utilities: `toRatio`, `ratioMul`, `ratioDiv`, `ratioToCents`.
- Exact ratio information is NOT propagated into `Tone.ratio` (always undefined currently).
- No alternate interval notation (e.g., decimal ratio input, PrimeVector / prime exponent vector, EDO steps, etc.).

Key limitations already noted:
- Only two notations accepted.
- Loss of exactness when stacking ratios because multiplication happens in cents (float) domain.
- `Tone.ratio` unused => cannot show exact JI labels.
- No validation for pathological periods (0, negative).
- No negative generator handling semantics defined (descending intervals).
- Floating accumulation error for large `steps`.
- No canonicalization / dedup inside one period (e.g., if generator and period share a rational relation, multiple steps map to same pitch class; we only sort but not merge).
- Prime utilities unused; no PrimeVector support.

---
## 2. New Interval Notations to Add
We will expand `Interval` union to support four additional forms (some can normalize into existing `ratio`):
1. `decimalRatio` — user supplies a decimal like 1.5 or 2.997. We approximate to a rational within tolerance.
2. `PrimeVector` (prime-exponent vector) — e.g., `[0,1,-1]` meaning 3/5, relative to implicit prime basis `[2,3,5,...]`.
3. (Optional / future) `edoSteps` — step count k plus division N => k/N of an octave or specified period.
4. (Optional / future) `frequency` — absolute Hz ratio relative to reference pitch (less needed if others cover cases).

For this immediate scope: implement (1) and (2); document (3) & (4) as future.

### Updated Type Shape
```ts
export type Interval =
  | { kind: 'ratio'; ratio: Ratio }
  | { kind: 'cents'; cents: number }
  | { kind: 'decimalRatio'; value: number; maxDen?: bigint; tolCents?: number }
  | { kind: 'PrimeVector'; exponents: bigint[] };
```
Notes:
- `decimalRatio` will be converted eagerly to an internal `ratio` (store resolved rational + original value for traceability?). After normalization, downstream code can treat it as `ratio`.
- `PrimeVector` is exact. Convert to `ratio` via prime list; store both if helpful.
- To keep runtime branching minimal, we can add an internal helper `normalizeInterval(i: Interval): NormalizedInterval` that returns a structure with optional `ratio` and always `cents` (lazy computing cents from ratio only when needed to avoid repeated `log` calls).

### Prime Basis for PrimeVectors
- Maintain a shared prime list: `[2n,3n,5n,7n,11n,13n,17n,19n,...]` truncated to length matching `exponents`.
- Provide utility: `PrimeVectorToRatio(exps: bigint[]): Ratio` computing numerator and denominator by multiplying powers (careful about big exponent magnitude; use fast exponentiation and gcd reduce once at end). Potential for overflow is limited by BigInt capacity (fine unless exponents huge).

### Decimal Ratio Approximation (Rationalization)
Offer two strategies:
- Continued fraction expansion with max denominator (default e.g. 1_000_000n) or until cent error < tolerance (default maybe 0.1¢).
- Fallback to scaling to power-of-ten then reducing (fast path for terminating decimals).

Return structure:
```ts
interface DecimalResolution { original: number; ratio: Ratio; errorCents: number; }
```
Expose optional utility `decimalToRatio(value: number, opts?: { maxDen?: bigint; tolCents?: number }): DecimalResolution`.

Edge cases:
- value <= 0 => reject.
- Infinity / NaN => reject.
- Very close to 1 (e.g., 0.9999999997) => treat as 1 within tolerance.

---
## 3. Exact Ratio Propagation in `stackGenerator`
Current stacking multiplies generator in cents domain. We want ratio propagation when:
- `generator` normalized has a `ratio`.
- We track cumulative ratio^k (modulo period ratio if both generator & period exact?).

### Plan
1. Normalize `period` and `generator` to (maybe) have ratios.
2. If generator has ratio, keep a running ratio accumulator `curr = ratioPow(generator.ratio, k)`.
3. If period also has ratio `P`, we can reduce `curr` modulo `P` to get a wrapped pitch-class ratio within the period:
   - Find integer m s.t. `curr / P^m` lies in [1, P) (for P>1). For octave (2/1) it's simply divide out powers of 2.
   - General method: while curr >= P, curr /= P; while curr < 1, curr *= P. (Where comparison of ratios uses cross-multiplication to avoid floats.)
4. Store both absolute unwrapped ratio (for labeling maybe) and wrapped pitch-class ratio.
5. Compute cents from the wrapped ratio for `posCents` (exact until final float log).

### Ratio Power Utility
Implement `ratioPow(r: Ratio, k: number): Ratio` with fast exponentiation (square-and-multiply). For large k numeric; note k fits JS number; convert to bigint for loops if needed.

### Avoiding Repeated Log Calls
Cache `ratioToCents(r)` with a Map keyed by `r.n + '/' + r.d` for performance.

### Tone Structure Extensions
```ts
interface Tone {
  // ...existing
  ratio?: Ratio;          // wrapped ratio (pitch class) if derivable
  absRatio?: Ratio;       // unwrapped generator^k ratio if we keep it
  // maybe: degree?: number // generator step index already covers
}
```
Minimize footprint if not needed; we can store only wrapped `ratio`.

---
## 4. Handling Negative / Descending Intervals
Allow negative generator steps or negative cents in intervals:
- Decide semantics: negative ratio intervals are invalid (ratios > 0). So support descending only via negative step count or negative generator cents for `cents` kind.
- Proposed: keep ratio intervals strictly positive; if user wants descending, they can specify negative steps or a negative generator in cents; ratio path remains positive (descending handled by sign applied after cents conversion). Simpler: restrict `steps` to >=1, but allow `generatorSign: -1|1` in options; or just let user pass negative generator.
- Action: Document policy; add guard `if (periodCents <= 0) throw`.

---
## 5. De-duplication / Pitch-Class Uniqueness
Currently duplicates may appear if generator and period are commensurate.
Options:
1. Keep all generated steps (simple, preserves lineage of stacking) — current behavior.
2. Provide optional flag `dedupePitchClasses?: boolean` that merges tones with identical wrapped ratio (or within tolerance in cents), keeping the smallest absolute step index or a list of indices.

Data model if deduping:
```ts
interface Tone {
  indices?: number[]; // all contributing step indices
}
```
But complicates drawing; default off.

---
## 6. Floating Point Error Mitigation
Sources:
- Repeated addition of `genCents` (not currently; we multiply k * genCents — fine) but `genCents` itself may be approximate if derived from ratioToCents.
- `ratioToCents` uses double precision logs -> unavoidable final noise (~1e-12 relative). Acceptable.
Mitigations:
- Prefer integer/ratio path until final `ratioToCents` conversion.
- Avoid wrap done on float with huge magnitude by always computing wrapped ratio first then computing its cents (i.e., wrap in ratio domain instead of cents domain when possible).

---
## 7. Validation & Guards
Add:
- `if (!Number.isFinite(value) || value <= 0)` in decimal ratio normalization.
- `if (periodCents <= 0) throw new Error('Period must be positive');` after normalization.
- Option: clamp `steps` upper bound, or at least warn when > e.g. 10000.

---
## 8. Proposed Utility Additions
Functions:
- `normalizeInterval(i: Interval, ctx?: PrimeBasisCtx): Normalized` returning `{ cents: number; ratio?: Ratio; source: Interval }`.
- `decimalToRatio(value, opts?)`.
- `PrimeVectorToRatio(exps: bigint[], primes?: bigint[])`.
- `ratioPow(r: Ratio, k: number)`.
- `ratioCompare(a: Ratio, b: Ratio): number` (cross multiply to avoid float).
- `ratioNormalizeWithinPeriod(r: Ratio, period: Ratio): Ratio`.
- Caching: `ratioCacheGetCents(r)`.
- `wrapRatio(r: Ratio, period: Ratio): Ratio` (dividing out powers; generic algorithm with loop using `ratioCompare`).

---
## 9. Revised `stackGenerator` Algorithm (Pseudo-code)
```ts
function stackGenerator(periodI: Interval, generatorI: Interval, opts: StackOptions, ref: RefPitch): ToneCollection {
  const periodN = normalizeInterval(periodI);
  if (periodN.cents <= 0) throw new Error('Invalid period');
  const genN = normalizeInterval(generatorI);

  const useExact = !!genN.ratio; // (we could also require periodN.ratio for wrapping in ratio domain)

  const tones: Tone[] = [];
  const start = opts.includeUnison === false ? 1 : 0;
  let genPow: Ratio | undefined = useExact ? toRatio(1n,1n) : undefined;

  for (let k=start; k<opts.steps; k++) {
    if (useExact && genPow) {
      // increment power
      genPow = k === start ? genN.ratio! : ratioMul(genPow, genN.ratio!);
      let wrappedRatio = genPow;
      if (periodN.ratio) wrappedRatio = wrapRatio(genPow, periodN.ratio);
      const posCents = ratioCacheGetCents(wrappedRatio); // from ratio
      const centsAbs = genN.cents * k; // still available
      const freqHz = centsToHz(posCents - ref.refNoteCents, ref.refHz);
      tones.push({ index:k, posCents, cents:centsAbs, freqHz, ratio: wrappedRatio /* absRatio: genPow */ });
    } else {
      const centsAbs = k * genN.cents;
      const posCents = wrap(centsAbs, periodN.cents);
      const freqHz = centsToHz(posCents - ref.refNoteCents, ref.refHz);
      tones.push({ index:k, posCents, cents:centsAbs, freqHz });
    }
  }
  tones.sort((a,b)=>a.posCents-b.posCents);
  return { periodCents: periodN.cents, tones };
}
```

---
## 10. API Change Impact
Breaking changes:
- Extending `Interval` union: existing code with exhaustive switches may break (need default case or added branches).
- Potential renaming or new exports (e.g., `normalizeInterval`).
- Optional new fields on `Tone` (`absRatio`).

Mitigations:
- Keep old `ratio` & `cents` forms unchanged.
- Provide migration notes in README.

---
## 11. Testing Strategy
Add tests (framework TBD — maybe Vitest / Jest) for:
1. `decimalToRatio` simple terminating decimals: 1.5 => 3/2, 1.25 => 5/4.
2. Repeating decimal approximation: 1.333333 => 4/3 within < 0.5¢.
3. PrimeVector conversion: exponents `[1n, -1n]` => 2/3.
4. Ratio wrapping with octave period: generator 3/2 for 8 steps yields correct wrapped ratios (3/2, 9/8, 27/16 -> wrap, etc.).
5. Mixed: period as cents, generator as ratio still supplies ratio pitch classes (only partial if we choose to allow without period ratio).
6. Dedupe option (if implemented) merges duplicates.
7. Negative generator cents (if allowed) produce descending positions (validate wrap correctness).

Edge tests:
- Very large numerator/denominator reduction.
- Decimal close to 1 (0.9999999999).
- PrimeVector with zeros and negative exponents.

---
## 12. Performance Considerations
- BigInt power & multiplication: fine for modest exponents (< 1000). Provide early exit if exponent grows causing magnitude > threshold (document).
- Caching ratio cents avoids repeated logs (Map size bounded by number of unique ratios encountered in a session).
- Rationalization of decimals via continued fractions is O(k) where k is length of expansion; seldom large for musical intervals.

---
## 13. Refactor Strategy Options
### Option A: Incremental Augmentation (Minimal Intrusion)
- Keep single file `tuning.ts`.
- Add new helpers below existing code.
Pros: low churn, easy diff review.
Cons: file bloat, mixed responsibilities, harder future extension.

### Option B: Modular Decomposition
Split into:
- `interval.ts` (Interval types, normalization, conversions, caches)
- `ratio.ts` (ratio arithmetic & rationalization, PrimeVector support)
- `stack.ts` (stackGenerator & related logic)
- `primes.ts` (prime list & helpers)
Pros: separation of concerns, easier testing.
Cons: more imports, slight overhead in reorganizing path references.

### Option C: Object-Oriented Interval Class Hierarchy
Define classes `RatioInterval`, `CentsInterval`, `PrimeVectorInterval`, each implementing an `IInterval` interface with methods `toCents()`, `toRatio()`, etc.
Pros: polymorphism, discoverable API.
Cons: More boilerplate; potential overhead; less ergonomic for simple data.

### Option D: Functional Core, Data Last (Normalization Pipeline)
All user inputs pass through a `buildInterval()` pipeline returning normalized structure. Stacking only consumes a single internal `NormalizedInterval` shape.
Pros: Consistent; facilitates caching & memoization.
Cons: Must document strongly; less flexibility if advanced users want raw forms.

### Option E: Hybrid (Adopt B + D)
- Decompose files (Option B) but keep pure functional pipeline (Option D).
Pros: Clean & scalable; testable.
Cons: Largest initial refactor cost.

Recommended: Option E (long-term cleanliness) with incremental steps (start with A migrating toward B/D) to keep PR review manageable.

---
## 14. Implementation Phases
1. Phase 1: Add rationalization & PrimeVector utilities + tests (no API break). Provide `normalizeInterval` but keep old behavior default path.
2. Phase 2: Integrate exact ratio propagation into `stackGenerator` (populate `Tone.ratio`). Maintain original function signature.
3. Phase 3: Add optional dedupe & negative handling policy (flag-driven).
4. Phase 4: Modularize file structure (Option E initial split) + update imports.
5. Phase 5: Documentation pass (README & examples) + release notes.

---
## 15. Risk & Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| BigInt growth from PrimeVectors | Memory / perf | Limit vector length; document recommended bounds |
| Breaking exhaustive switches | Compile errors | Ship codemod notes; semantic version bump |
| Incorrect wrapping with non-octave periods | Wrong pitch classes | Add tests using e.g. 3/1 period |
| Decimal rationalization overfitting | Unexpected large denominators | Provide maxDen default & expose errorCents |
| Cache memory leak | Growing Map | Optionally cap size or use LRU if needed (likely unnecessary) |

---
## 16. Open Questions
- Should period wrapping for arbitrary ratio periods use division by greatest power of period less than ratio, or modular arithmetic via logs? (Current proposal: iterative divide/multiply loop; efficient enough for small k.)
- Provide direct frequency output from ratio against reference ratio? (Could treat reference pitch as 1/1 and multiply frequency by ratioToCents each time; existing approach sufficient.)
- Should PrimeVector basis be configurable globally or per interval? (Probably per interval with fallback to global default.)

---
## 17. Example Usage (Future API Sketch)
```ts
const period = { kind: 'ratio', ratio: toRatio(2n,1n) };
const generator = { kind: 'PrimeVector', exponents: [0n, 1n, -1n] }; // 3/5
const ref: RefPitch = { refHz: 440, refNoteCents: 0 };
const coll = stackGenerator(period, generator, { steps: 12, includeUnison: true }, ref);
coll.tones.forEach(t => console.log(t.index, t.ratio?.n + '/' + t.ratio?.d, t.posCents));
```

---
## 18. Summary Checklist
- [ ] Add new Interval kinds (decimalRatio, PrimeVector)
- [ ] Implement decimal -> ratio rationalization
- [ ] Implement primeVector -> ratio conversion
- [ ] Normalization pipeline returning ratio + cents lazily
- [ ] Exact ratio propagation in stacking
- [ ] Ratio wrapping modulo period ratio
- [ ] Optional dedupe flag
- [ ] Guards & validation improvements
- [ ] Tests for new utilities & stacking correctness
- [ ] Modular refactor (phase based)
- [ ] Documentation + release notes

---
## 19. Immediate Next Steps (Actionable)
1. Implement utilities (`decimalToRatio`, `PrimeVectorToRatio`, `normalizeInterval`).
2. Add caching for `ratioToCents`.
3. Update `stackGenerator` with conditional exact path.
4. Add tests verifying ratio propagation (choose a test harness; add dev dependency in `package.json`).
5. Prepare small README section with examples.

Feel free to edit, annotate, or prioritize before coding begins.
