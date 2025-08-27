/**
 * Event system constants
 */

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

/**
 * Global window property names used for state persistence
 */
export const WINDOW_PROPERTIES = {
  SUSTAIN_PEDAL: 'sustainPedal',
  PEDAL_MOUSE_IDS: '__pedalMouseIds',
  PERIOD_SHIFT: 'periodShift',
} as const;
