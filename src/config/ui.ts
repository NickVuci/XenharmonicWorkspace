/**
 * UI and DOM interaction constants
 */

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
