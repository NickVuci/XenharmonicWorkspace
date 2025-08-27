/**
 * Slider and input control constants
 */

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
