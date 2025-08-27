/**
 * MOS (Moment of Symmetry) panel configuration constants
 */

// =============================================================================
// MOS PANEL CONFIGURATION
// =============================================================================

/**
 * MOS detection and visualization constants
 */
export const MOS_CONSTANTS = {
  /** Maximum safety cap for deep MOS level detection */
  MAX_DETECTION_CAP: 1024,
  /** Default reference frequency for MOS scale building (Hz) */
  DEFAULT_REF_HZ: 440,
  /** Default generator interval for MOS detection */
  DEFAULT_GENERATOR: '3/2',
  /** Default period interval */
  DEFAULT_PERIOD: '2/1',
  /** Initial maxSteps for MOS detection */
  INITIAL_MAX_STEPS: 2,
} as const;

/**
 * MOS panel DOM element IDs and selectors
 */
export const MOS_ELEMENT_IDS = {
  ROOT: 'mos-panel',
  GEN_SELECT: '#mos-gen-select',
  LEVELS_INPUT: '#mos-levels',
  TOLERANCE_INPUT: '#mos-tol',
  DETECT_BTN: '#mos-detect-btn',
  BUILD_BTN: '#mos-build-scale-btn',
  TABLE_BODY: '#mos-results tbody',
  HOROGRAM_CANVAS: '#mos-horogram-canvas',
  HOROGRAM_CONTAINER: '#mos-horogram',
  VISUAL_REGION: '#mos-visual-region',
  VIS_MODE_SELECT: '#mos-vis-mode',
  GENERATOR_INPUT: 'generatorInput',
  GENERATOR2_INPUT: 'generator2Input',
  PERIOD_INPUT: 'periodInput',
  GENERATOR_SLIDER: 'generatorSlider',
  GEN2_WRAP: 'gen2-wrap',
  EXTRA_GENERATORS: 'extra-generators',
  VIEW_MOS_CHECKBOX: 'view-mos',
} as const;

/**
 * MOS tone ID prefixes and patterns
 */
export const MOS_TONE_IDS = {
  /** Root tone ID */
  ROOT: '0',
  /** Prefix for MOS-generated tone IDs */
  MOS_PREFIX: 'm',
} as const;

/**
 * MOS visualization mode values
 */
export const MOS_VIS_MODES = {
  NONE: 'none',
  GRAPH: 'graph',
  HOROGRAM: 'horogram',
} as const;

/**
 * MOS table styling and formatting
 */
export const MOS_TABLE = {
  /** Cell padding style */
  CELL_PADDING: '2px 4px',
  /** Selected row background color */
  SELECTED_BG: '#203156',
  /** Default row background color */
  DEFAULT_BG: 'transparent',
  /** Cursor style for clickable rows */
  CURSOR: 'pointer',
} as const;

/**
 * MOS horogram visualization constants
 */
export const MOS_HOROGRAM = {
  /** Default background color CSS variable */
  BG_CSS_VAR: '--bg',
  /** Fallback background color */
  FALLBACK_BG: '#0b1020',
  /** Grid line color for graph mode */
  GRID_COLOR: '#22324a',
  /** Grid line width */
  GRID_WIDTH: 1,
  /** Grid spacing in cents */
  GRID_SPACING: 100,
  /** Minimum period threshold for showing grid */
  MIN_PERIOD_FOR_GRID: 500,
  /** Base point radius calculation factor */
  POINT_RADIUS_FACTOR: 600,
  /** Minimum point radius */
  MIN_POINT_RADIUS: 2,
  /** Maximum point radius */
  MAX_POINT_RADIUS: 4,
  /** Selected point radius multiplier */
  SELECTED_RADIUS_MULT: 1.4,
  /** Uniform point radius for horogram mode */
  UNIFORM_POINT_RADIUS: 3,
  /** Ring stroke color */
  RING_STROKE_COLOR: '#24354d',
  /** Ring stroke width */
  RING_STROKE_WIDTH: 1,
  /** Minimum ring radius */
  MIN_RING_RADIUS: 14,
  /** Ring radius scaling factor */
  RING_RADIUS_SCALE: 0.18,
  /** Ring border padding */
  RING_BORDER_PADDING: 6,
} as const;

/**
 * MOS visualization color scheme
 */
export const MOS_COLORS = {
  /** Non-selected candidate hue */
  DEFAULT_HUE: 200,
  /** Non-selected candidate saturation */
  DEFAULT_SAT: 60,
  /** Non-selected candidate lightness range */
  DEFAULT_LIGHT_MIN: 30,
  DEFAULT_LIGHT_MAX: 65,
  /** Color adjustment factor based on deviation */
  DEVIATION_COLOR_FACTOR: 4,
  /** Selected candidate hue */
  SELECTED_HUE: 42,
  /** Selected candidate saturation */
  SELECTED_SAT: 90,
  /** Selected candidate lightness */
  SELECTED_LIGHT: 60,
  /** Selected stroke color */
  SELECTED_STROKE: 'rgba(255,190,80,0.8)',
  /** Selected stroke width */
  SELECTED_STROKE_WIDTH: 0.9,
  /** Horogram selected candidate lightness */
  HORO_SELECTED_LIGHT: 58,
  /** Horogram non-selected saturation */
  HORO_DEFAULT_SAT: 65,
  /** Horogram lightness range */
  HORO_LIGHT_MIN: 35,
  HORO_LIGHT_MAX: 70,
  /** Horogram deviation factor */
  HORO_DEVIATION_FACTOR: 4,
} as const;

/**
 * MOS mathematical constants
 */
export const MOS_MATH = {
  /** Angle offset for horogram positioning (radians) */
  ANGLE_OFFSET: -Math.PI / 2,
  /** Full circle in radians */
  FULL_CIRCLE: Math.PI * 2,
} as const;
