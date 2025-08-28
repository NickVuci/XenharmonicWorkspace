// Mathematical utility functions

/**
 * Wrap a number to a range [0, modulus)
 */
export function wrap(x: number, modulus: number): number {
  return ((x % modulus) + modulus) % modulus;
}

/**
 * Clamp a number between min and max values
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Round a number to a specified number of decimal places
 */
export function roundToDecimalPlaces(value: number, places: number): number {
  const factor = Math.pow(10, places);
  return Math.round(value * factor) / factor;
}

/**
 * Check if two numbers are approximately equal within a tolerance
 */
export function isApproximatelyEqual(a: number, b: number, tolerance: number = 1e-9): boolean {
  return Math.abs(a - b) < tolerance;
}

/**
 * Linear interpolation between two values
 */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Map a value from one range to another
 */
export function mapRange(value: number, fromMin: number, fromMax: number, toMin: number, toMax: number): number {
  const normalizedValue = (value - fromMin) / (fromMax - fromMin);
  return toMin + normalizedValue * (toMax - toMin);
}

/**
 * Compute distance between two 2D points
 */
export function distance2D(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Compute the greatest common divisor of two numbers
 */
export function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b !== 0) {
    const temp = b;
    b = a % b;
    a = temp;
  }
  return a;
}

/**
 * Check if a number is prime
 */
export function isPrime(n: number): boolean {
  if (n < 2) return false;
  if (n === 2) return true;
  if (n % 2 === 0) return false;
  
  const sqrt = Math.floor(Math.sqrt(n));
  for (let i = 3; i <= sqrt; i += 2) {
    if (n % i === 0) return false;
  }
  return true;
}

/**
 * Find the smallest prime factor of a number
 */
export function smallestPrimeFactor(n: number): number {
  if (n % 2 === 0) return 2;
  
  const sqrt = Math.floor(Math.sqrt(n));
  for (let i = 3; i <= sqrt; i += 2) {
    if (n % i === 0) return i;
  }
  return n;
}
