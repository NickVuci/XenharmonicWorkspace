/**
 * Global constants and configuration values for the Xenharmonic Workspace
 */

// =============================================================================
// KEYBOARD CONFIGURATION
// =============================================================================

/**
 * The sequence of keys used for keyboard input mapping.
 * Maps to consecutive scale degrees starting from the first tone.
 */
export const KEYBOARD_KEY_SEQUENCE = 'zxcvbnm,./asdfghjkl;qwertyuiop[]' as const;

/**
 * Special keyboard keys for application control
 */
export const KEYBOARD_CONTROL_KEYS = {
  PANIC: '`',
  SUSTAIN_PEDAL: 'Shift',
  PERIOD_SHIFT_UP: 'ArrowUp',
  PERIOD_SHIFT_DOWN: 'ArrowDown',
} as const;

/**
 * HTML element tag names that should block keyboard input
 */
export const INPUT_BLOCKING_ELEMENTS = {
  INPUT: 'INPUT',
  SELECT: 'SELECT',
} as const;

/**
 * HTML attributes that should block keyboard input
 */
export const INPUT_BLOCKING_ATTRIBUTES = {
  CONTENTEDITABLE: 'contenteditable',
  CONTENTEDITABLE_VALUE: 'true',
} as const;

// =============================================================================
// AUDIO AND MUSIC CONSTANTS
// =============================================================================

/**
 * Mathematical and audio-related constants
 */
export const AUDIO_CONSTANTS = {
  /** Tolerance for floating-point cent comparisons */
  CENT_TOLERANCE: 1e-6,
  /** Cents per octave conversion factor */
  CENTS_PER_OCTAVE: 1200,
} as const;

/**
 * Special tone identifiers
 */
export const TONE_IDS = {
  ROOT: '0',
  PERIOD: 'period',
} as const;

// =============================================================================
// EVENT SYSTEM
// =============================================================================

/**
 * Event types used throughout the application
 */
export const EVENT_TYPES = {
  TONE_SELECT: 'tone/select',
  TONE_NOTE_ON: 'tone/noteOn',
  TONE_NOTE_OFF: 'tone/noteOff',
  TONE_UPDATE_FREQ: 'tone/updateFreq',
  SCALE_UPDATE: 'scale/update',
} as const;

// =============================================================================
// WINDOW PROPERTIES
// =============================================================================

/**
 * Global window property names used for state persistence
 */
export const WINDOW_PROPERTIES = {
  SUSTAIN_PEDAL: 'sustainPedal',
  PEDAL_MOUSE_IDS: '__pedalMouseIds',
  PERIOD_SHIFT: 'periodShift',
} as const;

// =============================================================================
// PERIOD SHIFT / TUNING SHIFTING
// =============================================================================

/**
 * Numerical constants related to period shifting (transposing by whole periods).
 */
export const PERIOD_SHIFT_CONSTANTS = {
  /** Base of the exponential for computing frequency multiplier (2^n * periodCents/1200) */
  EXP_BASE: 2,
} as const;

// =============================================================================
// UI / VIEW CONSTANTS
// =============================================================================

/** Common DOM event names */
export const DOM_EVENTS = {
  CHANGE: 'change',
  INPUT: 'input',
  BLUR: 'blur',
  KEYDOWN: 'keydown',
  POINTERDOWN: 'pointerdown',
  POINTERUP: 'pointerup',
  CLICK: 'click',
} as const;

/** CSS display values used for toggling visibility */
export const UI_DISPLAY = {
  NONE: 'none',
  DEFAULT: '', // rely on stylesheet / natural flow
} as const;

// =============================================================================
// SLIDER / INPUT CONTROLS
// =============================================================================

/**
 * Timing constants for slider and input field interactions
 */
export const SLIDER_TIMING = {
  /** Throttle interval for primary generator slider rebuilds (ms) */
  PRIMARY_REBUILD_THROTTLE_MS: 75,
  /** Debounce delay for typing in input fields (ms) */
  TYPING_DEBOUNCE_MS: 120,
} as const;

/**
 * Precision and formatting constants for sliders
 */
export const SLIDER_PRECISION = {
  /** Number of decimal places for cents display */
  CENTS_DECIMAL_PLACES: 3,
  /** Fine adjustment step for arrow key micro-nudges (cents) */
  MICRO_NUDGE_STEP: 0.001,
  /** Coarse adjustment step for arrow keys (cents) */
  COARSE_STEP: 1,
  /** Fine adjustment step for up/down arrows (cents) */
  FINE_STEP: 0.1,
} as const;

/**
 * Special keyboard keys for slider controls
 */
export const SLIDER_KEYS = {
  ENTER: 'Enter',
  ARROW_LEFT: 'ArrowLeft',
  ARROW_RIGHT: 'ArrowRight', 
  ARROW_UP: 'ArrowUp',
  ARROW_DOWN: 'ArrowDown',
} as const;

/**
 * Data attributes and HTML properties for sliders
 */
export const SLIDER_ATTRIBUTES = {
  /** Data attribute to track if slider is already bound */
  GEN_BOUND: 'genBound',
  /** Value indicating slider is bound */
  GEN_BOUND_VALUE: '1',
  /** HTML max attribute for slider range */
  MAX: 'max',
} as const;

/**
 * String constants for slider input parsing and formatting
 */
export const SLIDER_STRINGS = {
  /** Suffix for cents values */
  CENTS_SUFFIX: 'c',
  /** Ratio separator character */
  RATIO_SEPARATOR: '/',
  /** Decimal point character */
  DECIMAL_POINT: '.',
} as const;

/**
 * Regular expressions for input validation
 */
export const SLIDER_REGEX = {
  /** Pattern for numeric input (with optional decimal) */
  NUMERIC_PATTERN: /^[0-9]*\.?[0-9]+$/,
} as const;

// =============================================================================
// MOS PANEL CONFIGURATION
// =============================================================================

/**
 * MOS (Moment of Symmetry) detection and visualization constants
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
