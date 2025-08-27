# MOS → Equal Division (ED) Transition Display Spec

Author: (auto-generated plan)
Date: 2025-08-26

## Goal
Augment the MOS panel so that when any MOS level collapses to a uniform step size (all intervals equal), that row is rendered as an Equal Division (ED) of the current period. While a level is ED, all *deeper* (larger length) MOS levels beneath it are temporarily hidden until the generator leaves the ED condition. When the generator changes and the row returns to a two-step MOS, the hidden rows reappear.

## Definitions
- MOS Candidate: Existing `MosCandidate` from `src/domain/mos.ts`.
- Equal Division (ED): A candidate where all `stepSequence` values are (within internal epsilon) identical. Flagged via `isEqualDivision` (already implemented in `mos.ts`).
- Period: `periodCents` for the candidate. Displayed inside the ED tag.

## Current State (As of commit / branch `snap-ed`)
Detection layer (`mos.ts`):
- Sets `isEqualDivision` and marks pattern as `'====...'` (internally) when all steps equal.
- Provides `largeSize` and `smallSize` (equal in ED case) and counts (`lCount`, `sCount` both 0 for ED).

Presentation layer (`mosPanel.ts`):
- Already branches on `isEqualDivision` to render pattern cell via `formatPatternCounts` and merges the L / s size cells into one colspan cell if ED (lines ~30–60).
- Does **not yet** implement: hiding deeper rows beneath the first ED, nor changing the pattern text to the requested `ED[period]` format (currently `ED[${per}c]`). Also does not blank below rows—only stops once level limit is reached.

## Required UI Behavior Changes
1. Pattern Column
   - For ED: Replace `Lx sy` / rotated pattern with: `N ED[P]` OR `ED[P]`? (User example states: size column stays numeric (e.g. `12`), pattern column changes to `ED[period]`.)
   - Keep the size (# notes) column unchanged (already first data column after row index).
   - Period tag format: `ED2` per example or `ED[2]`? User wording: "becomes 12ED2" where format seems `<size>ED<period>`. Implementation choice:
     - Size column = `12`
     - Pattern cell = `ED2` (not `ED[1200c]`). We'll map period ratio input (likely 2/1) → denominator label `2`.
   - Need a function to derive short period label: if period input text is a ratio `n/d`, show `n/d` reduced? If 2/1, show `2`. If entered in cents (e.g., 1902c), show `ED1902c`. For simplicity of first pass: if source period string included a `/`, derive numeric ratio -> display numerator (e.g., `2/1` -> `2`). Else, use rounded cents with `c` suffix.

2. Step Size Columns
   - Merge the two existing numeric columns (Large / Small) into a single "Step" column with the step size (cents, maybe to 2 decimals) whenever ED.
   - Already partially done via colspan logic; just ensure header adapts.

3. Hiding Deeper Rows
   - Identify the **first** (smallest length) candidate (within the rendered set) that is ED.
   - Suppress rendering of any candidates with greater length (rows below). They become blank (i.e., not present in `<tbody>` at all) until no ED exists above them.
   - If multiple EDs appear (rare but possible if generator exactly yields several equal divisions at multiples), still hide all below the first; show all ED rows up to and including the first? Decision: show only the first ED row (others suppressed as "below"). Simpler rule: Stop rendering after first ED.

4. Reappearance
   - When generator or period changes and no ED is present among earlier levels, full MOS list re-renders per normal detection.

## Detection / Logic Changes
Minimal additional detection needed: `isEqualDivision` already present. Only need UI filtration step prior to mapping candidates to HTML.

Pseudo-code for filtering:
```ts
const ordered = [...current]; // already length-ascending
let cutIndex = ordered.findIndex(c => c.isEqualDivision);
if (cutIndex >= 0) {
  ordered = ordered.slice(0, cutIndex + 1); // keep through first ED only
}
const visible = ordered.slice(0, levelLimit);
```

Edge: If levelLimit smaller than index of ED, unaffected. If levelLimit exceeds ED index, deeper rows still suppressed.

## Deriving Period Label for ED Tag
Source period user input accessible via `currentPeriod()` (returns the raw string). We'll implement:
1. If matches ratio `n/d`: reduce fraction (gcd) and:
   - If denominator is 1 → label `n`.
   - Else label `n/d` (e.g., `3/2` period, though uncommon, becomes `3/2`).
2. Else if ends with `c` or purely numeric (cents): parse number, use integer if within 0.01 of integer else 2-dec. Append `c` (e.g., `1902c` → `1902c`).
3. Final pattern cell content: `ED` + label (no brackets) e.g., `ED2`, `ED1902c`.

## Table Header Adjustments
Current header likely static in HTML. Need to dynamically set headers for step columns when an ED row is present at top of visible set:
- If any ED in visible set: for ED row, we already use `colspan="2"`. Keep header as `Large` / `Small` for non-ED rows.
- No structural change required unless we choose to rename header when ED present; optional improvement (rename to `Step`). Low priority; can defer.

## Transition Visual Feedback (Optional Future)
- Could highlight the ED row background (e.g., subtle accent) to emphasize collapse event.
- Not required in first implementation; add as enhancement.

## Edge Cases / Considerations
1. Floating precision: Internal quantization ensures stable `isEqualDivision`. Display should round but not alter detection.
2. Generator exactly multiple-of-period leading to unison: guard already throws; no action.
3. Simultaneous ED in multiple lengths (e.g., generator equals period/n). We intentionally show only the shortest length ED to avoid redundant lines.
4. Level limit smaller than ED index: user scrolls generator; when ED rises into visible window, deeper rows vanish (expected).
5. Period not 2/1: e.g., period 3/1 ⇒ label `3`. Works uniformly.
6. Multi-generator mode: logic still based on selected generator's candidate set; unaffected.

## Implementation Steps
1. (DONE) Replace legacy `formatPatternCounts` logic with new `formatMosPattern` to emit `ED<periodLabel>` (e.g., `ED2`, `ED1902c`). Old bracketed form `ED[###c]` removed.
2. (DONE) Added helper `periodShortLabel(raw: string, periodCents: number): string` inside `initMosPanel` to derive compact period label.
3. (DONE) Apply slicing after first equal division via `applyEdVisibilityRule` before level limiting.
4. (DONE) Clear selection if it falls outside the post-ED-slice visible set; ED row remains selectable.
5. (OPTIONAL / DEFERRED) Header adjustment for merged step column when ED present.
6. (IN PROGRESS – manual) QA: generator sweep tests around equal-division points (e.g., ~700c for 3/2) to validate row collapse & restoration.

## Acceptance Criteria
- When a candidate's steps all equal, its pattern cell shows `ED2` (assuming period 2/1) and its two step-size columns unify to one numeric value.
- All longer-length rows (previously shown below) are removed from the table until ED condition ceases.
- Returning to two-step MOS restores lower rows with original patterns and two size columns.
- No JavaScript errors during rapid generator slider motion.
- Non-ED rows remain unaffected.

## Test Scenarios
Manual (initial):
1. Generator sweep around 702c (approx 3/2) with period 2/1 and levels = 5.
   - Observe lengths: typically 2,3,5,7,12 for deeper search. At ~700c exactly, length-12 row becomes ED2 and rows length 7+12? Spec wants last (largest) row 12 to become ED; (example says row 5 size 12). Implementation: confirm correct candidate ordering vs expectation; ensure hide logic triggered after the ED row (only 12 visible after 2,3,5,7? Actually spec wants rows below ED to vanish; since 12 is the last, nothing below—still valid.)
2. Adjust generator so length-5 row collapses; ensure rows 7 & 12 vanish.
3. Move off exact ED; rows 7 & 12 reappear.
4. Period changed to 1902c; ED label updates to `ED1902c`.

Automated (future): add small harness verifying filtering logic with synthetic candidate array.

## Future Enhancements (Deferred)
- Visual highlight of ED transition (color fade or icon).
- Animation when rows hide/show.
- Tooltip explaining why rows hidden ("Higher levels hidden: generator yields pure equal division at length N").
- Option toggle to still show deeper rows (grayed) for analytic context.

## Risk / Complexity
Low: Purely presentational slice & label derivation; core detection untouched.

## Rollback Plan
If issues arise, revert changes to `mosPanel.ts` or guard new logic behind a feature flag variable to allow quick disable.

---
Implementation ready. Proceed with code changes next step after stakeholder confirmation.
