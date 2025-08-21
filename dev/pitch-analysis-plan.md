# Pitch Analysis Panel Revamp Plan
Date: 2025-08-21

## Goal
Replace the current "Selected Tone" infobox with a richer, always-present "Pitch Analysis" panel that:
- Shows a concise summary for the current selection (single or multi) — reduced compared to today.
- Below that, displays an ordered list (table / list) of **all pitches in the current collection**, ending with an explicit line for the period.
- Each pitch row shows: Position (within period), Index (generator step / second gen), Absolute Cents, Ratio (exact or approximated), and Live Frequency (Hz) that updates when Ref Hz or period shift change.

## High-Level UX / Layout
```
Pitch Analysis
────────────────────────────
Selection:
  (none)  |  Single tone: idx, pos, ratio?, freq
          |  Multi: list indices + pairwise interval summary (optional later)

Scale Pitches:
  #  Pos (c)   Idx   Abs Cents   Ratio      Hz (live)
  1  0.000     0     0.000       1/1        392.000
  2  203.910   1     203.910     ~9/8       441.200
  ...
  n  1100.123  7     4513.671    15/8       768.553
  ──────────────────────────────────────────────────
  Period → 1200.000 c (2/1)  (mult ×2^shift displayed)
```
Recommendations:
- Use a scrollable container if pitch count large (max-height with CSS overflow auto).
- Left-align numeric columns with tabular-nums font feature (already using `font-variant-numeric: tabular-nums`).
- Optional: color-code second generator rows subtly (re-use gradient distinction from canvases).

## Data Model Considerations
Current weakness: tone identity is array index. (See `ghost-notes-analysis.md`). While revamp does **not strictly require** refactor, adopting stable IDs now prevents future churn.

Suggested interim path (if deferring full ID refactor):
- Continue using `coll.tones` ordered list.
- Derive display row number from iteration order.
- Use existing `tone.index` (with +1000 offset meaning second generator) for Index column.

Future (preferred) path:
- Add `tone.id`, `tone.step`, `tone.source` ('g1' | 'g2') to disambiguate.

## Columns Definition
| Column | Source | Notes |
|--------|--------|-------|
| # (row) | iteration counter | 1-based display order.
| Pos (c) | `tone.posCents` | Wrapped inside period. Fixed 3 decimals.
| Idx | `tone.index` (or `tone.step`) | Show second-gen with marker (e.g. `2:5` or `5*`). For now keep existing subtraction of 1000 for label if >=1000.
| Abs Cents | `tone.cents` | Unwrapped absolute; may grow with steps. Consider modulo display toggle later.
| Ratio | If `tone.ratio` future; else approximation via existing `approxRatioFromCents()` using either `tone.cents % period` or `tone.posCents` (decide below). | Distinguish approximations with `~` prefix when generator input was in cents.
| Hz | Live recomputed frequency factoring period shift & Ref Hz. | Use formula below.

### Which cents to approximate for ratio?
- For harmonic identity inside a single period, prefer `tone.posCents` (mod period) so that 1200c maps to 1/1 again.
- For Abs Cents column keep the true unwrapped value.

## Live Frequency Update Logic
Current frequency stored (`tone.freqHz`) assumes base ref & no period shift. Introduce helper:
```ts
function effectiveFreqHz(t: Tone, periodShift: number, periodCents: number){
  const mult = Math.pow(2, (periodShift * periodCents)/1200);
  return t.freqHz * mult;
}
```
Update triggers:
- `scale/update` (re-render list)
- Ref Hz changes (already causes a rebuild → `scale/update`)
- Period shift (ArrowUp/Down) — currently only updates the numeric indicator; we additionally re-render the list.

Hook: after `octaveShift` mutates, dispatch a lightweight event (e.g. `period/shift`) or reuse existing mechanism by calling a new `emit('scale/redraw', …)`; simplest: call `renderPitchTable()` directly in `updatePeriodShiftUI()`.

## Rendering Strategy
### Option A: Pure DOM rebuild per trigger
- Maintain `<tbody>`; on each trigger, clear and rebuild rows.
- Simplicity > micro-optimizations (tone counts likely modest).

### Option B: Diff/patch
- Only update changed Hz cells on period shift; overkill early.

Recommendation: Start with Option A.

## Panel DOM Changes
1. Rename heading from `Selected Tone` → `Pitch Analysis`.
2. Wrap existing selection key-value grid in a `<section class="selection-summary">`.
3. Add new `<section class="pitch-table">` containing a `<table>` (or semantic `<ol>`). Table easier for column alignment.
4. Add classnames for future theming.

### Skeleton Markup (incremental additions)
```html
<aside class="legend" id="pitch-analysis">
  <h2>Pitch Analysis</h2>
  <div class="selection-summary" id="selectionSummary">(none)</div>
  <div class="pitch-table-wrap">
    <table id="pitchTable">
      <thead>
        <tr>
          <th>#</th><th>Pos (c)</th><th>Idx</th><th>Abs (c)</th><th>Ratio</th><th>Hz</th>
        </tr>
      </thead>
      <tbody></tbody>
      <tfoot>
        <tr><td colspan="6" id="periodRow"></td></tr>
      </tfoot>
    </table>
  </div>
</aside>
```

## Selection Summary Simplification
Current info shows: Index, Position, Abs cents, Ratio, Freq, Intervals. Requested: "show less information" (details TBD). Interim proposal:
- Single tone: Pos (c), Abs (c), Ratio, Hz.
- Multi-tone: Indices list + (optional) count; defer pairwise intervals until clarified.
Implementation: adapt `refreshKV()` into `renderSelectionSummary(coll, activeIndices)`.

## Style Additions
- `.pitch-table-wrap { max-height: 320px; overflow:auto; margin-top:8px; }`
- Use striped rows: `.pitch-table-wrap tbody tr:nth-child(even){ background:#121c33; }`
- Muted period row style.

## Ratio Approximation
Reuse `approxRatioFromCents()` with cap `maxDen=64`. Consider caching results keyed by rounded cents (e.g. to 0.001) to avoid recompute storms during rapid generator slider drags.

Simple cache:
```ts
const ratioCache = new Map<number,string>();
function approxRatioWrapped(c: number){
  const key = Math.round(c*1000); // milli-cent resolution
  let r = ratioCache.get(key); if(!r){ r = approxRatioFromCents(c).ratio; ratioCache.set(key,r); }
  return r;
}
```

## Update Hooks Summary
| Event / Action | Function to call |
|----------------|------------------|
| scale/update | rebuildSelectionSummary + rebuildPitchTable |
| refHz input change | triggers rebuild → same as scale/update |
| period shift (Arrow keys) | updatePeriodShiftUI + refresh Hz column via `updatePitchTableHz()` |
| generator slider drag (throttled) | scale/update already fired (if we keep current behavior) |

If slider rebuilds feel heavy, we can split: during drag update only selection & generator readout, postpone full table rebuild until release; but start simple.

## Functions to Add (Incremental Plan)
1. `renderPitchTable(coll: ToneCollection)` — builds all rows.
2. `updatePitchTableHz()` — iterates table body rows updating only Hz column and (optionally) Period row multiplier.
3. `renderSelectionSummary()` — replaces `refreshKV()` usage.
4. Wire into existing event listeners & shift logic.

## Performance Considerations
- Typical scales (< 200 tones): trivial cost.
- If large (1000+), consider: requestAnimationFrame batch creation, fragment append, or virtualization (not now).
- Avoid forcing layout: build rows in a detached `DocumentFragment`.

## Accessibility
- Use `<table>` semantics for columnar data.
- Add `<caption>Current Scale Pitches</caption>` (visually hidden if desired).
- Ensure focusable scroll region & keyboard scroll (native overflow does this).

## Incremental Implementation Order
1. Add new markup & styles (keep old selection box temporarily).
2. Migrate selection rendering to new summary; remove old KV grid.
3. Implement pitch table generation on scale/update.
4. Hook period shift to frequency refresh.
5. Remove legacy code paths (`refreshKV`, etc.).
6. (Optional) Introduce stable tone IDs.

## Future Enhancements (Not in initial pass)
- Column sort toggles.
- Export (copy to clipboard / CSV).
- Filter (e.g., show only second generator or highlight duplicates < threshold).
- Inline ratio accuracy indicator (error in cents vs. chosen approximation).
- Click row to audition tone (emitting noteOn/noteOff briefly).

## Risks / Gotchas
- Must keep frequency row in sync with sustain / active notes highlight (optional visual synergy: highlight active row background).
- Rebuild storms during rapid generator slider movement; mitigate with throttle already present.
- If ID refactor happens later, ensure row dataset attributes changed from `data-array-index` to `data-tone-id`.

## Acceptance Checklist
- Panel heading reads "Pitch Analysis".
- Selection summary shows simplified view; empty when no active notes.
- Complete ordered pitch list appears with correct counts & sorted by `posCents`.
- Final row shows period (value in cents and ratio text if parseable) and indicates period shift multiplier (e.g., `Period 2/1 (1200.000 c) × 2^shift = freq mult xX.XXX`).
- Changing Ref Hz updates table (via rebuild).
- Pressing Arrow Up/Down (period shift) updates only Hz-related cells without full recompute (after implementing `updatePitchTableHz`).

---
Prepared for implementation. Modify as requirements for "less information" finalize.
