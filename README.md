# XenharmonicWorkspace

Interactive exploration toolkit for xenharmonic / alternative tuning structures (Moment of Symmetry scales, equal divisions, generators, visual lattices, and horograms) built with TypeScript + Vite.

## Features (current status)

- Generator-based MOS detector (exact two step sizes or equal divisions) with internal high‑precision quantization.
- Equal division (ED / EDO) identification surfaced alongside MOS levels (pattern column shows `ED[1200c]`).
- Graph and radial (horogram) visual modes with clockwise angular progression of pitch classes.
- Dynamic level limiting and filtering (balanced two‑step patterns suppressed in favor of unbalanced + ED).
- High precision cent parsing: supports forms like `702c`, `3/2`, numeric cents.
- Internal continued‑fraction helper (`detectMOSViaCF`) for fast predicted MOS length enumeration (not yet fully wired to UI).
- Docs: design of centralized equal division snapping in `docs/equal-division-quantization.md`.

## Getting Started

Install dependencies:

```
npm install
```

Dev server (hot reload):

```
npm run dev
```

Build production bundle (outputs to `dist/`):

```
npm run build
```

Preview production build:

```
npm run preview
```

Open `index.html` via dev server (do not edit files in `dist/` directly; they are generated).

## Directory Overview

- `src/` core TypeScript sources
	- `domain/mos.ts` MOS detection logic
	- `app/mosPanel.ts` UI panel logic & visual rendering
	- `renderers/` drawing utilities (circle, lattice, etc.)
- `docs/` design and technical reference
- `dev/` planning / roadmap notes
- `dist/` build artifacts (git‑ignored)

## MOS & Equal Division Logic

`mos.ts` enumerates candidate lengths up to a configured `maxSteps`. Each candidate passes one of two tests:
1. Exactly two distinct step sizes (after internal epsilon merge) → tagged with pattern of `L` / `s`.
2. All steps equal (within an internal tiny threshold) → equal division candidate (`isEqualDivision=true`).

Balanced two‑step patterns (L count == s count) are filtered out in the panel to surface more structurally distinct sequences and the next ED.

## Planned / Next Steps

- Central `equalDivision.ts` module (snapping & hysteresis as per design doc) and refactor numeric helpers out of `mos.ts`.
- UI toggle for continued-fraction prediction vs brute enumeration.
- Optional display of filtered balanced patterns.
- Export / save scale definitions (JSON) for reuse.

## Contributing / Notes

`dist/` is already listed in `.gitignore` (no action required). Commit only source, docs, and config files. When refining numeric thresholds, prefer updating constants in a centralized numeric utility (future refactor) rather than scattering literals.

## License

TBD (add a LICENSE file if you plan to publish).

---
Generated baseline README reflecting project state as of current iteration.