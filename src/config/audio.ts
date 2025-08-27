/**
 * Audio and music theory constants
 */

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

/**
 * Numerical constants related to period shifting (transposing by whole periods).
 */
export const PERIOD_SHIFT_CONSTANTS = {
  /** Base of the exponential for computing frequency multiplier (2^n * periodCents/1200) */
  EXP_BASE: 2,
} as const;
