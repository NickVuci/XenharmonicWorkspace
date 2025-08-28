// String and number formatting utility functions

/**
 * Format a number with a specified number of decimal places
 */
export function formatDecimal(value: number, places: number = 2): string {
  return value.toFixed(places);
}

/**
 * Format a number with smart decimal places (removes trailing zeros)
 */
export function formatSmartDecimal(value: number, maxPlaces: number = 2): string {
  const formatted = value.toFixed(maxPlaces);
  return formatted.replace(/\.?0+$/, '');
}

/**
 * Format a frequency value in Hz with appropriate units
 */
export function formatFrequency(hz: number): string {
  if (hz >= 1000) {
    return `${formatSmartDecimal(hz / 1000, 3)}kHz`;
  }
  return `${formatSmartDecimal(hz, 2)}Hz`;
}

/**
 * Format cents value with appropriate precision
 */
export function formatCents(cents: number, precision: number = 1): string {
  return `${formatDecimal(cents, precision)}¢`;
}

/**
 * Format a ratio as a string
 */
export function formatRatio(numerator: number | bigint, denominator: number | bigint): string {
  return `${numerator}/${denominator}`;
}

/**
 * Format a percentage with specified decimal places
 */
export function formatPercentage(value: number, places: number = 1): string {
  return `${formatDecimal(value * 100, places)}%`;
}

/**
 * Format a time duration in milliseconds to human-readable format
 */
export function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${Math.round(ms)}ms`;
  }
  
  const seconds = ms / 1000;
  if (seconds < 60) {
    return `${formatDecimal(seconds, 1)}s`;
  }
  
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}m ${formatDecimal(remainingSeconds, 0)}s`;
}

/**
 * Format a large number with appropriate units (K, M, B)
 */
export function formatLargeNumber(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  
  if (abs >= 1e9) {
    return `${sign}${formatSmartDecimal(abs / 1e9, 1)}B`;
  }
  if (abs >= 1e6) {
    return `${sign}${formatSmartDecimal(abs / 1e6, 1)}M`;
  }
  if (abs >= 1e3) {
    return `${sign}${formatSmartDecimal(abs / 1e3, 1)}K`;
  }
  
  return `${sign}${formatSmartDecimal(abs, 0)}`;
}

/**
 * Pad a string to a specified length with a character
 */
export function padString(str: string, length: number, char: string = ' ', padStart: boolean = true): string {
  if (str.length >= length) return str;
  
  const padding = char.repeat(length - str.length);
  return padStart ? padding + str : str + padding;
}

/**
 * Capitalize the first letter of a string
 */
export function capitalize(str: string): string {
  if (str.length === 0) return str;
  return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
}

/**
 * Convert camelCase to kebab-case
 */
export function camelToKebab(str: string): string {
  return str.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/**
 * Convert kebab-case to camelCase
 */
export function kebabToCamel(str: string): string {
  return str.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

/**
 * Truncate text to a maximum length with ellipsis
 */
export function truncateText(text: string, maxLength: number, ellipsis: string = '...'): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - ellipsis.length) + ellipsis;
}

/**
 * Format a musical interval string for display
 */
export function formatInterval(numerator: number, denominator: number = 1, cents?: number): string {
  if (cents !== undefined) {
    return `${formatRatio(numerator, denominator)} (${formatCents(cents)})`;
  }
  return formatRatio(numerator, denominator);
}

/**
 * Format a generator step label
 */
export function formatGeneratorStep(generatorNum: number, step: number): string {
  return `g${generatorNum}-${step}`;
}

/**
 * Parse and format a pattern string for MOS display
 */
export function formatMOSPattern(pattern: string, largeSymbol: string = 'L', smallSymbol: string = 's'): string {
  return pattern.replace(/L/g, largeSymbol).replace(/s/g, smallSymbol);
}

/**
 * Format array of numbers as a comma-separated string
 */
export function formatNumberArray(numbers: number[], precision: number = 2): string {
  return numbers.map(n => formatDecimal(n, precision)).join(', ');
}

/**
 * Format HSL color values to CSS string
 */
export function formatHSL(hue: number, saturation: number, lightness: number, alpha?: number): string {
  const h = Math.round(hue) % 360;
  const s = Math.round(Math.max(0, Math.min(100, saturation)));
  const l = Math.round(Math.max(0, Math.min(100, lightness)));
  
  if (alpha !== undefined) {
    const a = Math.max(0, Math.min(1, alpha));
    return `hsla(${h}, ${s}%, ${l}%, ${a})`;
  }
  
  return `hsl(${h}, ${s}%, ${l}%)`;
}
