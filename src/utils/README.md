# Utilities Documentation

This directory contains utility functions organized by domain. These utilities are designed to be reusable across the entire application and provide common functionality.

## Structure

```
src/utils/
├── index.ts          # Barrel export for all utilities
├── math.ts           # Mathematical utility functions
├── dom.ts            # DOM manipulation and canvas utilities
├── validation.ts     # Input validation and type guards
└── formatting.ts     # String and number formatting utilities
```

## Math Utilities (`math.ts`)

### Core Functions
- `wrap(x, modulus)` - Wrap number to range [0, modulus)
- `clamp(value, min, max)` - Constrain value to range [min, max]
- `lerp(a, b, t)` - Linear interpolation
- `mapRange(value, fromMin, fromMax, toMin, toMax)` - Map value between ranges

### Precision & Comparison
- `roundToDecimalPlaces(value, places)` - Round to decimal places
- `isApproximatelyEqual(a, b, tolerance)` - Fuzzy equality comparison

### Geometry
- `distance2D(x1, y1, x2, y2)` - 2D distance calculation

### Number Theory
- `gcd(a, b)` - Greatest common divisor
- `isPrime(n)` - Prime number test
- `smallestPrimeFactor(n)` - Find smallest prime factor

## DOM Utilities (`dom.ts`)

### Canvas Support
- `getDevicePixelRatio()` - Get DPR with fallback
- `setupHighDPICanvas(canvas)` - Configure canvas for high-DPI displays
- `clientToCanvasCoords(clientX, clientY, canvas)` - Convert client to canvas coordinates

### Element Selection
- `requireElement<T>(selector, parent?)` - Type-safe querySelector (throws if not found)
- `findElement<T>(selector, parent?)` - Type-safe querySelector (returns null if not found)

### Event Management
- `addEventListener(element, type, listener, options?)` - Returns cleanup function
- `addWindowEventListener(type, listener, options?)` - Window events with cleanup

### Performance
- `throttle(func, delay)` - Throttle function execution
- `debounce(func, delay)` - Debounce function execution

## Validation Utilities (`validation.ts`)

### Number Validation
- `validateNumber(input, options?)` - Parse and validate numbers with constraints
- `validateInteger(input, min?, max?, default?)` - Integer-specific validation

### String Validation
- `validateNonEmptyString(input)` - Non-empty string validation
- `validateInterval(input)` - Musical interval string validation

### Type Guards
- `isNumber(value)` - Check if value is valid number
- `isPositiveNumber(value)` - Check if value is positive number
- `isNonNegativeNumber(value)` - Check if value is non-negative

### Range & Array Validation
- `validateRange(value, min, max)` - Check if value in range
- `validateArrayIndex(array, index)` - Safe array index validation

## Formatting Utilities (`formatting.ts`)

### Number Formatting
- `formatDecimal(value, places)` - Fixed decimal places
- `formatSmartDecimal(value, maxPlaces)` - Remove trailing zeros
- `formatPercentage(value, places)` - Percentage formatting
- `formatLargeNumber(value)` - Format with K/M/B suffixes

### Musical Formatting
- `formatFrequency(hz)` - Hz/kHz formatting
- `formatCents(cents, precision)` - Cents with ¢ symbol
- `formatRatio(numerator, denominator)` - Ratio formatting
- `formatInterval(num, den, cents?)` - Complete interval formatting

### String Utilities
- `padString(str, length, char, padStart?)` - String padding
- `capitalize(str)` - Capitalize first letter
- `camelToKebab(str)` / `kebabToCamel(str)` - Case conversion
- `truncateText(text, maxLength, ellipsis?)` - Text truncation

### Specialized Formatting
- `formatDuration(ms)` - Human-readable time duration
- `formatHSL(h, s, l, a?)` - CSS HSL color strings
- `formatMOSPattern(pattern, largeSymbol?, smallSymbol?)` - MOS pattern display

## Usage Examples

```typescript
import { 
  wrap, 
  clamp, 
  setupHighDPICanvas, 
  validateNumber, 
  formatFrequency 
} from '../utils';

// Math utilities
const wrapped = wrap(-10, 360); // 350
const clamped = clamp(150, 0, 100); // 100

// DOM utilities
const { width, height, dpr } = setupHighDPICanvas(canvas);

// Validation
const validNum = validateNumber("42.5", { min: 0, max: 100 }); // 42.5

// Formatting
const freqStr = formatFrequency(440.123); // "440.12Hz"
```

## Integration

These utilities replace many scattered inline functions throughout the codebase:

- **Replaced in `core/tuning.ts`**: `wrap`, `isPrime`, `spf` functions
- **Replaced in `domain/extrapolate.ts`**: `wrap` function  
- **Replaced in `renderers/line.ts`**: Canvas DPI handling, coordinate conversion
- **Replaced in `renderers/shared.ts`**: Number formatting, ratio formatting

This centralization improves code reusability, maintainability, and reduces duplication across the application.
