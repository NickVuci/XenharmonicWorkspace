// Tuning system constants for generator stacking and calculations

export const TUNING_CONSTANTS = {
  /** Safeguard multiplier for period cents to prevent overflow */
  PERIOD_GUARD_MULTIPLIER: 16,
  /** Maximum exponent for ratio power calculations to prevent bigint overflow */
  EXPONENT_LIMIT: 64,
  /** Base for logarithmic calculations */
  LOG_BASE_2: 2,
  /** Starting value for prime checking loops */
  PRIME_CHECK_START: 3,
  /** Step size for odd number iteration in prime checking */
  PRIME_CHECK_STEP: 2,
  /** Minimum value for prime number candidacy */
  PRIME_MIN_CANDIDATE: 2,
} as const;

export const TUNING_DEFAULTS = {
  /** Default ID prefix for generator stacking */
  ID_PREFIX: 'g',
  /** Default reference note position (cents from unison) */
  REF_NOTE_CENTS: 0,
} as const;

export const TUNING_MATH = {
  /** Mathematical constants for ratio calculations */
  UNITY_NUMERATOR: 1n,
  UNITY_DENOMINATOR: 1n,
  /** Bitwise operations */
  BIT_MASK: 1n,
  BIT_SHIFT: 1n,
} as const;
