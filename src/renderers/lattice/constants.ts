// Phase 1: extracted constants & basic enums for lattice renderer refactor.
// (Further phases will move additional logic out of the legacy lattice.ts.)

export enum GeometryMode { Square = 'square', Triangular = 'triangular' }

// Simplified input modes: 'generator' (any generator lattice) or 'equal-division'.
export type InputMode = 'generator' | 'equal-division';

// Label selection union mirrors current dropdown possible values.
export type LabelSelection =
  | 'ratio'
  | 'cents'
  | 'coords'
  | 'steps'
  // Equal-division prefixed internal variants
  | 'ed-cents'
  | 'ed-steps'
  | 'ed-coords';

// Sizing & visual constants (centralizing magic numbers used in legacy file)
export const BASE_CELL = 70;              // base lattice cell size before zoom & dpr scaling
export const ZOOM_MIN = 0.4;
export const ZOOM_MAX = 4.0;
export const ZOOM_STEP = 1.25;            // multiplicative zoom increment
export const OFFSET_MIN = -128;
export const OFFSET_MAX = 128;
export const OFFSET_UI_MIN = -64;         // current UI numeric input min
export const OFFSET_UI_MAX = 64;          // current UI numeric input max
export const ED_DIV_MIN = 2;
export const ED_DIV_MAX = 720;
export const ED_HSTEP_MIN = 1;
export const ED_HSTEP_MAX = 719;          // clamped to divisions-1 at runtime
export const LABEL_CELL_THRESHOLD = 55;   // hide labels when cell < threshold (matches legacy logic)
export const TRIAD_HIT_ENABLED = true;    // feature flag for future chord plugin extraction
