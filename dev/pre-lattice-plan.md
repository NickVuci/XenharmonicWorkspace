# Pre-Lattice Plan (Foundations Before 2D Lattice View)
Date: 2025-08-21
Status: Draft (actionable)
Owner: You

---
## 1. Goal
Establish the minimal stable data + API surface needed to implement an interactive 2D lattice (generator grid) that stays in sync with existing views (line, circle, pitch table) and supports multi‑generator expansion without large rewrites.

---
## 2. Current State (Snapshot)
- Single or dual generator supported (primary + optional second) via ad‑hoc merge inside `rebuild()`.
- Stable tone ids (e.g. `g1-0`, `g2-3`) already exist.
- Pitch table & renderers synchronize highlighting via bus events (`tone/noteOn`, `tone/noteOff`, `tone/select`).
- Period shift multiplier logic central (`periodMultiplier()`).
- Ratio propagation for generator stacks works (exact ratios when interval kind is `ratio`).
- No explicit multi‑dimensional index vector stored (just `index` per tone referencing generator step number within its own stack).
- No canonical pitch-class dedupe structure beyond positional merging (~0.5c threshold).

---
## 3. Required Prerequisites (Must Have Before Lattice MVP)
1. **Unified Multi‑Generator Builder**  
   Function `buildMultiGeneratorCollection({ periodInterval, generators: Interval[], steps: number[], includeUnison: boolean, ref: RefPitch }): MultiGeneratorCollection` returning:
   - `periodCents` (number) 
   - `tones: Array<Tone & { vector: number[] }>` where `vector[i]` = count of generator i applications (kᵢ)
   - Tones sorted by wrapped position.

2. **Canonical Pitch-Class Deduping**  
   Provide `dedupePitchClasses(tones, periodCents, eps = 0.5)` returning:
   - `canonical: Tone[]` (representatives)
   - `bucketMap: Map<number, Tone[]>` where key is an integer bin index (e.g. `Math.round(posCents * 1000)`).
   - `toneToCanonical: Map<string, Tone>` for quick lookup.

3. **Enhanced Scale Update Event**  
   Extend or replace `scale/update` with payload:  
   ```ts
   {
     coll: { periodCents: number; tones: ToneWithVector[] },
     generators: { cents: number; interval: Interval }[],
     bucket: { canonical: ToneWithVector[]; toneToCanonical: Record<string,string> }
   }
   ```

4. **Tone Vector Exposure**  
   Each tone must know its lattice coordinates (k₁,k₂) for 2 generators (generalizable to N). 

5. **Deterministic Period Tone Handling**  
   Decide: lattice shows period node? Recommendation: exclude; handle period shift externally (still playable via keyboard) to avoid duplicate 1/1 alignment confusion.

6. **Consistent Identity Contracts**  
   - Keep existing ids (`g1-k`, `g2-k`) for continuity.
   - Provide derived composite key for lattice nodes: `vector.join(',')` or hashed if >2 dims later.

---
## 4. Strongly Recommended (Reduces Future Churn)
7. **Generic Generator Array** even if max 2 now; code paths treat `generators[]` uniformly.
8. **Lattice State Container**  
   Interface:
   ```ts
   interface LatticeState {
     basis: 'rect' | 'tri'; // tri = 60° / hex packing
     range: { k1: [number, number]; k2: [number, number] }; // inclusive bounds
     zoom: number; // scaling factor
     pan: { x: number; y: number }; // in canvas units
     showLabels: boolean;
     snapActive: boolean; // drag snap to nearest canonical node
   }
   ```
9. **Central Derived Math Helpers** (avoid duplication):
   - `wrapCents(c, periodCents)`
   - `vectorToWrappedCents(vector, generatorCents[], periodCents)`
   - `pickCanonical(cents, structures)` referencing dedupe maps.

10. **Bus Namespace for Lattice** e.g. `lattice/configChange`, enabling UI decoupling from rendering.

---
## 5. Optional / Defer (Not Needed for MVP)
- Prime vector / factorization utilities (only for ratio labeling enhancements).
- BigInt generator power caches beyond existing ratioPow (not performance‑critical yet).
- Table diff/patch optimization (orthogonal).
- Advanced selection gestures (marquee, multi‑range).
- Export / serialization of lattice state.

---
## 6. Data Model Specifications
### 6.1 `ToneWithVector`
```ts
interface ToneWithVector extends Tone {
  vector: number[]; // length = generators.length
}
```

### 6.2 Multi‑Generator Builder Sketch
```ts
function buildMultiGeneratorCollection(params: {
  periodInterval: Interval;
  generators: Interval[];         // length 1..N
  steps: number[];                 // per generator
  includeUnison: boolean;
  ref: RefPitch;
  mergeEpsCents?: number;          // e.g. 0.5
}): { periodCents: number; tones: ToneWithVector[] } {
  // 1. Stack each generator independently -> arrays Gi
  // 2. Form initial union: for each generator i, each step k produce tone vector v with v[i]=k
  // 3. Compute posCents for each vector (sum k_i * gen_i_cents, wrap) with optional exact ratio folding when ratios.
  // 4. Merge by wrapped position within eps (choose earliest generator priority or lowest cents absolute diff).
  // 5. Sort and return.
}
```

### 6.3 Pitch-Class Dedupe
```ts
function dedupePitchClasses(tones: ToneWithVector[], periodCents: number, eps=0.5){
  const bins = new Map<number, ToneWithVector[]>();
  for(const t of tones){
    const b = Math.round(t.posCents * 1000); // milli-cent bin
    const list = bins.get(b) || [];
    list.push(t); bins.set(b, list);
  }
  const canonical: ToneWithVector[] = [];
  const toneToCanonical = new Map<string,string>();
  for(const [_, group] of bins){
    // choose representative (pref: has ratio; else lowest magnitude vector length; else first)
    group.sort((a,b)=> (a.ratio?0:1)-(b.ratio?0:1) || vectorWeight(a)-vectorWeight(b));
    const rep = group[0];
    canonical.push(rep);
    group.forEach(t=> toneToCanonical.set(t.id, rep.id));
  }
  return { canonical, toneToCanonical };
}
```

---
## 7. Lattice Coordinate Systems
### 7.1 Rectangular (MVP)
For 2 generators (k₁,k₂):
```
X = k₁
Y = -k₂
```
Scaled later by zoom and basis matrix.

### 7.2 Triangular / Hex Packing (Follow-on)
Use 60° basis: e₁=(1,0), e₂=(0.5, -√3/2):
```
X = k₁ + 0.5 k₂
Y = -(√3/2) k₂
```
(This provides more compact visual clustering of related intervals.)

---
## 8. Interaction Model (MVP)
Action | Behavior
-------|---------
Left click node | Toggle note on/off (emits tone events)
Hover | Highlight + show tooltip (cents, ratio, vector)
Scroll wheel | Zoom (clamped min/max)
Drag background | Pan
Shift + drag node | (Optional) future reposition / anchor (defer)

---
## 9. Implementation Order
A. Implement `buildMultiGeneratorCollection` (N-aware, use existing single stack logic internally).  
B. Replace current dual-gen merge in `rebuild()` with new builder (feature parity).  
C. Add vector field to all tones; adjust id generation unchanged.  
D. Add `dedupePitchClasses`; attach results to scale/update payload.  
E. Add lattice canvas container + scaffold module (`renderers/lattice.ts`).  
F. Subscribe lattice renderer to enhanced scale/update; build internal point list.  
G. Implement rectangular plot: map each canonical tone’s vector within configured range (initial: min/max of present vectors ± padding).  
H. Add interaction (click -> emit events; highlight via active ids).  
I. Add zoom/pan.  
J. Expose debug helpers (dump point count, vector ranges).  
K. (Optional) Triangular basis toggle.

---
## 10. Readiness Checklist
Category | Item | Status
---------|------|-------
Collection | Generic multi-gen builder | [ ]
Collection | Tone vectors included | [ ]
Collection | Merge + dedupe integrated | [ ]
Events | Enhanced scale/update payload | [ ]
Events | Lattice subscribes | [ ]
Rendering | Lattice canvas scaffold | [ ]
Rendering | Rect mapping implemented | [ ]
Interaction | Click -> note events | [ ]
Interaction | Active highlight sync | [ ]
Interaction | Zoom & pan | [ ]
Polish | Tooltip / labels | [ ]
Polish | Triangular basis toggle | [ ]

---
## 11. Risks & Mitigations
Risk | Impact | Mitigation
-----|--------|-----------
Floating rounding merges distinct tones | Incorrect canonical mapping | Use milli-cent bins + eps, surface conflicts in console when >1 ratio group.
Vector explosion if large steps | Performance / clutter | Default ranges clipped to ±(steps[i]-1); add density cap.
Event payload bloat | Higher GC / bus cost | Store only ids + small numeric arrays; avoid copying large tone objects per emission.
Zoom performance | Jank on wheel | Throttle wheel events, use requestAnimationFrame for redraw.

---
## 12. Future Extensions
- 3+ generator projection controls (choose 2-of-N basis at a time).
- Prime lattice (prime vector axes instead of generator axes).
- Adaptive collision avoidance / smart label placement.
- Export lattice snapshot (SVG/PNG + JSON spec).

---
## 13. Minimal Code Stubs (Reference)
```ts
// buildMultiGeneratorCollection.ts (stub signature)
export function buildMultiGeneratorCollection(args: BuildArgs): MultiGeneratorCollection { /* ... */ }

// events.ts additions (type idea)
interface ScaleUpdatePayload { /* as specified above */ }
```

---
## 14. Next Action
Start with (A): implement `buildMultiGeneratorCollection` and swap into existing rebuild flow; then tick off readiness checklist top-down.

