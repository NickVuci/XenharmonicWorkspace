/**
 * Keyboard input configuration constants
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
