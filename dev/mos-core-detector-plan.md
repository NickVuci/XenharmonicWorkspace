# MOS Core Detector Plan

This document captures the implementation plan for the Moment of Symmetry (MOS) core detector.

## Goal (MVP)
Given a generator g (ratio or cents) and a period P (default 1200c) and a max step count N, list MOS scale lengths k with:
- Pattern string of two step sizes (e.g. LsLsLLs)
- Step size cents (large / small)
- Counts L, s
- Step sequence (ordered around period)
- Cumulative pitch positions within [0,P)
- Deviation metrics (max, rms) vs cluster means

## Inputs
```ts
interface MosDetectOptions {
  generator: string | number;  // '3/2', '702c', 702 (cents)
  period?: string | number;    // default 1200c
  maxSteps: number;            // inclusive upper bound for k
  toleranceCents?: number;     // default 0.5
}
```

## Output
```ts
interface MosCandidate {
  length: number;              // k
  pattern: string;             // e.g. 'LsLsLLs'
  largeSize: number;           // cents
  smallSize: number;           // cents
  lCount: number;
  sCount: number;
  stepSequence: number[];      // ordered step sizes in cents
  cumulative: number[];        // ascending pitch positions (0..P)
  generatorCents: number;
  periodCents: number;
  deviationSummary: { max: number; rms: number };
  rotationIndex: number;       // where canonical pattern begins
  id: string;                  // stable hash
}
```

## Algorithm Outline
1. Normalize generator & period to cents.
2. For k from 2..maxSteps:
   - Build positions: i*g mod P for i=0..k-1, include 0.
   - Sort positions ascending.
   - Derive steps: differences between successive positions (wrap final).
   - Cluster steps into two groups within tolerance (reject if >2 distinct groups or only 1 group).
   - Determine large vs small by mean size.
   - Build raw pattern mapping each step to L or s.
   - Canonical rotation: choose rotation that lexicographically minimizes pattern string (stable identity).
   - Compute deviation metrics vs cluster means.
   - Keep candidate.
3. Return sorted candidates (by length ascending, then L/s evenness).

## Edge Cases
- Equal division (single step size) omitted.
- Collisions (duplicate positions) collapsed if <1e-6 cents apart.
- Generator near 0 or >= period rejected.

## Complexity
O(N * k log k) worst; for N<=64 trivial.

## Future (Not in MVP)
- Myhill property rigorous check.
- Visual spiral / horoscope animation.
- Editing step sizes with re-projection.
- Caching repeated queries.

## Test Cases
- Pythagorean (3/2, 1200c) expects k=7,12 among results.
- Non-octave: (period 1902c) generator 3/2 should still produce MOS set.
- Reject equal divisions (e.g. generator = period/k exactly).

## Next Steps
1. Implement parser & detector in `src/domain/mos.ts`.
2. Provide manual test harness `mosTest()` for console use.
3. (Later) Integrate into UI panel.
