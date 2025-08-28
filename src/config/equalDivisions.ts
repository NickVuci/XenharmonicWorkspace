/**
 * Equal divisions configuration constants
 */

// =============================================================================
// EQUAL DIVISION CONSTANTS
// =============================================================================

/**
 * Equal division interpolation kinds
 */
export const EQUAL_DIVISION_KINDS = {
  /** Classic equal temperament (logarithmic in frequency) */
  LOG: 'log',
  /** Arithmetic in frequency (linear Hz steps) - O-tonal */
  OTONAL: 'otonal',
  /** Arithmetic in reciprocal frequency (linear 1/Hz steps) - U-tonal */
  UTONAL: 'utonal',
} as const;

/**
 * Default values for equal division options
 */
export const EQUAL_DIVISION_DEFAULTS = {
  /** Default reference note cents offset within system */
  REF_NOTE_CENTS: 0,
  /** Default ID prefix for equal division tones */
  ID_PREFIX: 'ed',
  /** Precision multiplier for rounding period labels */
  LABEL_PRECISION: 10,
  /** Default minimum divisions */
  MIN_DIVISIONS: 1,
} as const;

/**
 * ID prefixes for different equal division types
 */
export const EQUAL_DIVISION_PREFIXES = {
  /** Equal Division of Octave (logarithmic) */
  EDO: 'edo',
  /** Equal Frequency Otonal */
  EFO: 'efo', 
  /** Equal Frequency Utonal */
  EFU: 'efu',
  /** Generic equal division */
  ED: 'ed',
  /** Otonal ID prefix component */
  OTONAL: 'otonal',
  /** Utonal ID prefix component */
  UTONAL: 'utonal',
} as const;

/**
 * Label formatting constants for equal divisions
 */
export const EQUAL_DIVISION_LABELS = {
  /** Backslash separator for step notation */
  STEP_SEPARATOR: '\\',
  /** Equal division suffix */
  ED_SUFFIX: 'ed',
  /** Otonal division suffix */
  OTONAL_SUFFIX: 'od',
  /** Utonal division suffix */
  UTONAL_SUFFIX: 'ud',
  /** Cents suffix */
  CENTS_SUFFIX: 'c',
} as const;

/**
 * Special tone properties for equal divisions
 */
export const EQUAL_DIVISION_METADATA = {
  /** Property name for ED mode information */
  ED_MODE_PROP: '__edMode',
  /** Property name for ED info on individual tones */
  ED_INFO_PROP: '__edInfo',
} as const;
