// MOS (Moment of Symmetry) detection constants

export const MOS_DETECTION_CONSTANTS = {
  /** Default period in cents for MOS detection */
  DEFAULT_PERIOD_CENTS: '1200c',
  /** Epsilon for floating point comparisons */
  EPSILON: 1e-9,
  /** Quantization factor for cent precision */
  QUANT_FACTOR: 1e10, // 1e-10 cent grid
  /** Internal tolerance base value */
  INTERNAL_TOL_BASE: 1e-8,
  /** Internal tolerance relative factor */
  INTERNAL_TOL_FACTOR: 1e-11,
  /** Position tolerance base value */
  INTERNAL_POS_TOL_BASE: 1e-8,
  /** Position tolerance relative factor */
  INTERNAL_POS_TOL_FACTOR: 1e-11,
  /** Maximum terms for continued fraction expansion */
  MAX_TERMS: 64,
  /** Convergence threshold for continued fractions */
  CF_CONVERGENCE_THRESHOLD: 1e-12,
  /** Safety multiplier for maximum length checks */
  MAX_LENGTH_SAFETY_FACTOR: 10,
  /** Parsing base for integer conversion */
  PARSE_BASE: 10,
} as const;

export const MOS_PATTERN_CONSTANTS = {
  /** Pattern symbols for large and small steps */
  LARGE_STEP_SYMBOL: 'L',
  SMALL_STEP_SYMBOL: 's',
  /** Default denominator for ratio parsing */
  DEFAULT_RATIO_DENOMINATOR: 1,
} as const;

export const MOS_TEST_CASES = {
  /** Well-known MOS examples for testing */
  DIATONIC: {
    generator: '3/2',
    period: '1200c',
    maxSteps: 16,
    expectedLengths: [7, 12],
  },
} as const;
