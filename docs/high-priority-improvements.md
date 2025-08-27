# High Priority Improvements

Date: August 27, 2025
Priority: **CRITICAL** - Address Immediately

## Overview
These improvements address critical issues that impact code quality, reliability, and developer productivity. They should be tackled first as they provide foundation for other improvements.

## 1. Extract Constants and Configuration

### Problem
Magic numbers and configuration scattered throughout codebase making it hard to maintain and modify.

### Current Issues
```typescript
// Magic numbers everywhere
const r = Math.max(2, Math.min(4, 600/period));
ctx.fillStyle = '#203156';
const MAX_CAP = 1024;
const EPS = 1e-9;
```

### Solution
Create centralized configuration system:

```typescript
// config/constants.ts
export const RENDERING = {
  POINT_RADIUS: { min: 2, max: 4, scale: 600 },
  COLORS: {
    SELECTED_BG: '#203156',
    GRID: '#22324a',
    BACKGROUND: '#0b1020'
  },
  ANIMATION: {
    FRAME_RATE: 60,
    TRANSITION_DURATION: 200
  }
} as const;

export const COMPUTATION = {
  MAX_STEPS: 1024,
  EPSILON: 1e-9,
  MIN_DISTANCE: 1e-5
} as const;
```

### Implementation Steps
1. Create `src/config/` directory
2. Extract all magic numbers to themed constant files
3. Replace usage throughout codebase
4. Add TypeScript const assertions for type safety

### Estimated Effort: 1-2 days
### Impact: High - Improves maintainability significantly

---

## 2. Add Error Boundaries and Input Validation

### Problem
Application can crash or behave unexpectedly due to invalid inputs or runtime errors.

### Current Vulnerabilities
- No validation on ratio parsing (`3/0`, `abc/def`)
- Canvas context can be null
- Mathematical operations can produce NaN/Infinity
- User inputs not sanitized

### Solution Implementation

#### Input Validation Layer
```typescript
// utils/validation.ts
export class ValidationError extends Error {
  constructor(public field: string, message: string) {
    super(`${field}: ${message}`);
  }
}

export function validateRatio(input: string): { n: number; d: number } {
  const match = input.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!match) throw new ValidationError('ratio', 'Invalid format');
  
  const n = parseInt(match[1], 10);
  const d = parseInt(match[2], 10);
  
  if (d === 0) throw new ValidationError('ratio', 'Denominator cannot be zero');
  if (n <= 0 || d <= 0) throw new ValidationError('ratio', 'Must be positive');
  
  return { n, d };
}
```

#### Error Boundary Component
```typescript
// ui/ErrorBoundary.ts
export class ErrorBoundary {
  private errorElement: HTMLElement;
  
  constructor(private container: HTMLElement) {
    this.errorElement = this.createErrorDisplay();
  }
  
  wrap<T>(operation: () => T, fallback?: T): T {
    try {
      return operation();
    } catch (error) {
      this.handleError(error);
      return fallback as T;
    }
  }
  
  private handleError(error: Error): void {
    console.error('Application Error:', error);
    this.showErrorMessage(error.message);
  }
}
```

### Implementation Steps
1. Create validation utilities for all input types
2. Add error boundary wrapper for UI operations
3. Implement graceful fallbacks for canvas/audio
4. Add user-friendly error messages
5. Add error logging and reporting

### Estimated Effort: 2-3 days
### Impact: High - Prevents crashes and improves user experience

---

## 3. Split Large Modules

### Problem
`mosPanel.ts` (~500 lines) and other large files violate single responsibility principle.

### Current Structure Issues
```typescript
// mosPanel.ts - does everything
export function initMosPanel() {
  // DOM queries (50 lines)
  // State management (100 lines)
  // Event handling (100 lines)
  // Rendering logic (150 lines)
  // Business logic (100 lines)
}
```

### Proposed Refactoring

#### Split into Focused Modules
```typescript
// mosPanel/MosPanelController.ts
export class MosPanelController {
  constructor(
    private dom: MosPanelDOM,
    private state: MosPanelState,
    private renderer: MosPanelRenderer
  ) {}
}

// mosPanel/MosPanelDOM.ts
export class MosPanelDOM {
  constructor(private root: HTMLElement) {}
  
  get levelInput(): HTMLInputElement { /* cached */ }
  get tableBody(): HTMLTableSectionElement { /* cached */ }
  // ... other DOM elements
}

// mosPanel/MosPanelState.ts
export class MosPanelState {
  private _current: MosCandidate[] = [];
  private _selected: MosCandidate | null = null;
  
  get current(): readonly MosCandidate[] { return this._current; }
  setCurrent(candidates: MosCandidate[]): void { /* with validation */ }
}

// mosPanel/MosPanelRenderer.ts
export class MosPanelRenderer {
  renderTable(candidates: MosCandidate[], selected: string | null): void {}
  renderHorogram(candidates: MosCandidate[], selected: string | null): void {}
}
```

### Implementation Strategy
1. Extract DOM management first (least risky)
2. Extract state management second
3. Extract rendering logic third
4. Create controller to coordinate
5. Migrate event handling last

### Estimated Effort: 3-4 days
### Impact: High - Dramatically improves code organization

---

## 4. Add TypeScript Strict Mode

### Problem
Loose TypeScript configuration allows runtime errors that could be caught at compile time.

### Current tsconfig.json Issues
```json
{
  "compilerOptions": {
    "strict": false,           // Should be true
    "noImplicitAny": false,    // Should be true
    "strictNullChecks": false  // Should be true
  }
}
```

### Implementation Plan

#### Phase 1: Enable Strict Checks
```json
{
  "compilerOptions": {
    "strict": true,
    "noImplicitAny": true,
    "strictNullChecks": true,
    "strictFunctionTypes": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true
  }
}
```

#### Phase 2: Fix Type Issues
Common patterns to fix:
```typescript
// Before: implicit any
function handleEvent(event) {
  event.target.value = '';
}

// After: explicit types
function handleEvent(event: Event): void {
  const target = event.target as HTMLInputElement;
  target.value = '';
}

// Before: loose null checks
const element = document.getElementById('my-id');
element.innerHTML = 'content'; // Could be null!

// After: null safety
const element = document.getElementById('my-id');
if (!element) throw new Error('Element not found');
element.innerHTML = 'content';
```

#### Phase 3: Add Generic Constraints
```typescript
// Before: loose generics
function processArray<T>(items: T[]): T[] {
  return items.filter(item => item.isValid); // No type safety on isValid
}

// After: constrained generics
interface Validatable {
  isValid: boolean;
}

function processArray<T extends Validatable>(items: T[]): T[] {
  return items.filter(item => item.isValid);
}
```

### Implementation Steps
1. Enable strict mode in tsconfig.json
2. Fix compilation errors in order of severity
3. Add explicit return types to all functions
4. Add null checks for DOM operations
5. Replace `any` with specific types
6. Add generic constraints where appropriate

### Estimated Effort: 2-3 days
### Impact: High - Catches errors at compile time, improves IDE support

---

## Success Metrics

### Before Implementation
- [ ] Magic numbers: ~50+ scattered throughout code
- [ ] Runtime errors: Multiple per session
- [ ] File sizes: Several files >300 lines
- [ ] TypeScript errors: ~100+ when strict mode enabled

### After Implementation
- [ ] Constants centralized: <5 constant files covering all magic numbers
- [ ] Error handling: Graceful fallbacks for all error conditions
- [ ] File sizes: No files >200 lines, clear single responsibility
- [ ] TypeScript strict: Zero compilation errors with strict mode

### Quality Gates
1. All constants moved to config files
2. Error boundary catches and handles all errors gracefully
3. No file exceeds 200 lines
4. TypeScript compiles with strict mode enabled
5. Core functionality still works after refactoring

---

## Risk Mitigation

### Potential Risks
1. **Breaking changes during refactoring**
   - Mitigation: Incremental changes with testing at each step
2. **Performance regression from new abstractions**
   - Mitigation: Benchmark before/after, optimize hot paths
3. **Team resistance to new patterns**
   - Mitigation: Document patterns, provide examples

### Rollback Plan
- Keep original implementations until new ones are proven
- Use feature flags for new error handling
- Gradual migration rather than big-bang approach

---

*Next: Review [Medium Priority Items](./medium-priority-improvements.md) after completing these critical improvements.*
