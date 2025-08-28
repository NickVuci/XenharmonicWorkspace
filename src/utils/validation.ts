// Input validation utility functions

/**
 * Validate and parse a number with optional constraints
 */
export interface NumberValidationOptions {
  min?: number;
  max?: number;
  integer?: boolean;
  defaultValue?: number;
}

export function validateNumber(
  input: string | number,
  options: NumberValidationOptions = {}
): number | null {
  let value: number;
  
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed === '') return options.defaultValue ?? null;
    
    value = parseFloat(trimmed);
    if (isNaN(value)) return null;
  } else {
    value = input;
  }
  
  if (options.integer && !Number.isInteger(value)) {
    value = Math.round(value);
  }
  
  if (options.min !== undefined && value < options.min) {
    return null;
  }
  
  if (options.max !== undefined && value > options.max) {
    return null;
  }
  
  return value;
}

/**
 * Validate and parse an integer with optional constraints
 */
export function validateInteger(
  input: string | number,
  min?: number,
  max?: number,
  defaultValue?: number
): number | null {
  return validateNumber(input, { min, max, integer: true, defaultValue });
}

/**
 * Validate that a string is not empty after trimming
 */
export function validateNonEmptyString(input: string): string | null {
  const trimmed = input.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Validate an interval string (ratio or cents)
 */
export function validateInterval(input: string): { type: 'ratio' | 'cents' | 'invalid'; value: string } {
  const trimmed = input.trim();
  
  // Check for cents notation
  if (trimmed.endsWith('c')) {
    const centsStr = trimmed.slice(0, -1);
    const centsValue = parseFloat(centsStr);
    if (!isNaN(centsValue)) {
      return { type: 'cents', value: trimmed };
    }
  }
  
  // Check for ratio notation
  if (trimmed.includes('/')) {
    const parts = trimmed.split('/');
    if (parts.length === 2) {
      const num = parseInt(parts[0], 10);
      const den = parseInt(parts[1], 10);
      if (!isNaN(num) && !isNaN(den) && num > 0 && den > 0) {
        return { type: 'ratio', value: trimmed };
      }
    }
  }
  
  // Check for simple number (treat as ratio numerator with denominator 1)
  const numValue = parseInt(trimmed, 10);
  if (!isNaN(numValue) && numValue > 0) {
    return { type: 'ratio', value: `${numValue}/1` };
  }
  
  return { type: 'invalid', value: trimmed };
}

/**
 * Validate array bounds for safe access
 */
export function validateArrayIndex<T>(array: T[], index: number): boolean {
  return index >= 0 && index < array.length;
}

/**
 * Validate that a value is within an inclusive range
 */
export function validateRange(value: number, min: number, max: number): boolean {
  return value >= min && value <= max;
}

/**
 * Validate canvas context availability
 */
export function validateCanvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const context = canvas.getContext('2d');
  if (!context) {
    console.warn('Canvas 2D context not available');
    return null;
  }
  return context;
}

/**
 * Validate and sanitize HTML element ID
 */
export function validateElementId(id: string): string {
  // Remove invalid characters and ensure it starts with a letter
  const sanitized = id.replace(/[^a-zA-Z0-9_-]/g, '');
  return sanitized.match(/^[a-zA-Z]/) ? sanitized : `id_${sanitized}`;
}

/**
 * Type guard for checking if a value is a number
 */
export function isNumber(value: unknown): value is number {
  return typeof value === 'number' && !isNaN(value) && isFinite(value);
}

/**
 * Type guard for checking if a value is a positive number
 */
export function isPositiveNumber(value: unknown): value is number {
  return isNumber(value) && value > 0;
}

/**
 * Type guard for checking if a value is a non-negative number
 */
export function isNonNegativeNumber(value: unknown): value is number {
  return isNumber(value) && value >= 0;
}
