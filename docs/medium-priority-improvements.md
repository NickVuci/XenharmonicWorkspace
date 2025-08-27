# Medium Priority Improvements

Date: August 27, 2025
Priority: **IMPORTANT** - Address After High Priority Items

## Overview
These improvements will significantly enhance the application's architecture, performance, and maintainability. They should be implemented after the critical high-priority issues are resolved.

## 1. Implement Proper State Management

### Problem
Current state management relies on DOM elements as the source of truth, leading to synchronization issues and complex event handling.

### Current Issues
```typescript
// State scattered across DOM
const generatorValue = (document.getElementById('generatorInput') as HTMLInputElement).value;
const periodValue = (document.getElementById('periodInput') as HTMLInputElement).value;

// Manual synchronization
function syncGeneratorSlider() {
  const input = document.getElementById('generatorInput') as HTMLInputElement;
  const slider = document.getElementById('generatorSlider') as HTMLInputElement;
  slider.value = input.value; // Easy to forget or get out of sync
}
```

### Proposed Solution: Centralized State Store

#### State Structure
```typescript
// state/AppState.ts
interface AppState {
  generators: GeneratorState[];
  period: IntervalInput;
  selectedGenerator: number;
  mos: MosState;
  tuning: TuningState;
  ui: UIState;
}

interface GeneratorState {
  id: string;
  value: IntervalInput;
  enabled: boolean;
}

interface MosState {
  candidates: MosCandidate[];
  selected: string | null;
  levels: number;
  tolerance: number;
}
```

#### Store Implementation
```typescript
// state/Store.ts
export class Store<T> {
  private _state: T;
  private subscribers: Set<(state: T) => void> = new Set();
  
  constructor(initialState: T) {
    this._state = { ...initialState };
  }
  
  get state(): Readonly<T> {
    return this._state;
  }
  
  setState(updater: (state: T) => Partial<T>): void {
    const updates = updater(this._state);
    this._state = { ...this._state, ...updates };
    this.notifySubscribers();
  }
  
  subscribe(callback: (state: T) => void): () => void {
    this.subscribers.add(callback);
    return () => this.subscribers.delete(callback);
  }
  
  private notifySubscribers(): void {
    this.subscribers.forEach(callback => callback(this._state));
  }
}
```

#### State Actions
```typescript
// state/actions.ts
export const actions = {
  setGenerator: (index: number, value: IntervalInput) => (state: AppState) => ({
    generators: state.generators.map((gen, i) => 
      i === index ? { ...gen, value } : gen
    )
  }),
  
  setMosCandidates: (candidates: MosCandidate[]) => (state: AppState) => ({
    mos: { ...state.mos, candidates }
  }),
  
  selectMosCandidate: (id: string | null) => (state: AppState) => ({
    mos: { ...state.mos, selected: id }
  })
};
```

### Implementation Steps
1. Design state schema
2. Implement store with TypeScript generics
3. Create action creators for all state mutations
4. Add state persistence (localStorage)
5. Migrate components to use store instead of DOM
6. Add development tools (state inspector)

### Estimated Effort: 4-5 days
### Impact: High - Eliminates sync issues, enables time travel debugging

---

## 2. Add Unit Tests for Core Domain Logic

### Problem
No automated testing makes refactoring risky and bugs hard to catch early.

### Testing Strategy

#### Test Structure
```
tests/
├── domain/
│   ├── mos.test.ts
│   ├── intervals.test.ts
│   ├── tuning.test.ts
│   └── equalDivisions.test.ts
├── utils/
│   ├── ratioApprox.test.ts
│   └── validation.test.ts
└── integration/
    ├── mosPanel.integration.test.ts
    └── rendering.integration.test.ts
```

#### Example Test Implementation
```typescript
// tests/domain/mos.test.ts
import { describe, test, expect } from 'vitest';
import { detectMOS, MosCandidate } from '../../src/domain/mos';

describe('MOS Detection', () => {
  test('detects 12-TET as equal division', () => {
    const candidates = detectMOS({
      generator: '700c', // Exactly half octave
      period: '1200c',
      maxSteps: 12,
      toleranceCents: 0.1
    });
    
    const ed12 = candidates.find(c => c.length === 12);
    expect(ed12?.isEqualDivision).toBe(true);
    expect(ed12?.largeSize).toBeCloseTo(100, 1);
    expect(ed12?.smallSize).toBeCloseTo(100, 1);
  });
  
  test('detects standard 7-note diatonic pattern', () => {
    const candidates = detectMOS({
      generator: '3/2',
      period: '2/1',
      maxSteps: 7
    });
    
    const diatonic = candidates.find(c => c.length === 7);
    expect(diatonic?.pattern).toBe('LLsLLLs');
    expect(diatonic?.lCount).toBe(5);
    expect(diatonic?.sCount).toBe(2);
  });
  
  test('handles invalid generator input', () => {
    expect(() => detectMOS({
      generator: 'invalid',
      period: '2/1',
      maxSteps: 7
    })).toThrow('Unrecognized pitch input');
  });
});
```

#### Testing Utilities
```typescript
// tests/helpers/mosHelpers.ts
export function createMockCandidate(
  length: number, 
  isED: boolean = false
): MosCandidate {
  return {
    length,
    pattern: isED ? '='.repeat(length) : 'LLsLLLs'.slice(0, length),
    largeSize: isED ? 100 : 200,
    smallSize: isED ? 100 : 100,
    lCount: isED ? 0 : Math.floor(length * 0.7),
    sCount: isED ? 0 : Math.ceil(length * 0.3),
    stepSequence: new Array(length).fill(isED ? 100 : 200),
    cumulative: new Array(length).fill(0).map((_, i) => i * 100),
    generatorCents: 700,
    periodCents: 1200,
    deviationSummary: { max: 0.1, rms: 0.05 },
    rotationIndex: 0,
    id: `test-${length}-${isED ? 'ed' : 'mos'}`,
    isEqualDivision: isED
  };
}
```

### Implementation Steps
1. Set up testing framework (Vitest or Jest)
2. Write tests for pure functions first (domain logic)
3. Add integration tests for complex workflows
4. Set up test coverage reporting
5. Add tests to CI/CD pipeline
6. Create testing guidelines for team

### Estimated Effort: 3-4 days
### Impact: Medium-High - Enables safe refactoring, catches regressions

---

## 3. Optimize Canvas Rendering Pipeline

### Problem
Canvas redraws are inefficient, causing performance issues during interaction.

### Current Performance Issues
```typescript
// Every input change triggers full redraw
function onGeneratorChange() {
  runDetect(); // Expensive MOS calculation
  renderAll(); // Full canvas redraw
}

// No frame rate limiting
function renderHorogram() {
  resizeHorogram(); // Every time!
  ctx.clearRect(0, 0, W, H); // Full clear
  // Redraw everything from scratch
}
```

### Optimization Strategy

#### Render Pipeline Architecture
```typescript
// rendering/RenderPipeline.ts
export class RenderPipeline {
  private requestId: number | null = null;
  private dirty = new Set<string>();
  private lastFrameTime = 0;
  private readonly targetFPS = 60;
  
  requestRender(component: string): void {
    this.dirty.add(component);
    
    if (this.requestId === null) {
      this.requestId = requestAnimationFrame(this.render.bind(this));
    }
  }
  
  private render(timestamp: number): void {
    const deltaTime = timestamp - this.lastFrameTime;
    
    if (deltaTime >= 1000 / this.targetFPS) {
      this.renderComponents();
      this.dirty.clear();
      this.lastFrameTime = timestamp;
    }
    
    this.requestId = null;
    
    if (this.dirty.size > 0) {
      this.requestId = requestAnimationFrame(this.render.bind(this));
    }
  }
}
```

#### Canvas Layer System
```typescript
// rendering/CanvasLayers.ts
export class LayeredCanvas {
  private layers: Map<string, HTMLCanvasElement> = new Map();
  private contexts: Map<string, CanvasRenderingContext2D> = new Map();
  
  createLayer(name: string, zIndex: number): CanvasRenderingContext2D {
    const canvas = document.createElement('canvas');
    canvas.style.position = 'absolute';
    canvas.style.zIndex = zIndex.toString();
    
    this.container.appendChild(canvas);
    this.layers.set(name, canvas);
    
    const ctx = canvas.getContext('2d')!;
    this.contexts.set(name, ctx);
    return ctx;
  }
  
  clearLayer(name: string): void {
    const ctx = this.contexts.get(name);
    const canvas = this.layers.get(name);
    if (ctx && canvas) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
}
```

#### Selective Rendering
```typescript
// rendering/HorogramRenderer.ts
export class HorogramRenderer {
  private backgroundLayer: CanvasRenderingContext2D;
  private pointsLayer: CanvasRenderingContext2D;
  private selectionLayer: CanvasRenderingContext2D;
  
  private lastCandidates: string = '';
  private lastSelection: string = '';
  
  render(candidates: MosCandidate[], selected: string | null): void {
    const candidatesHash = this.hashCandidates(candidates);
    const selectionHash = selected || '';
    
    // Only redraw background if candidates changed
    if (candidatesHash !== this.lastCandidates) {
      this.renderBackground();
      this.renderPoints(candidates);
      this.lastCandidates = candidatesHash;
    }
    
    // Only redraw selection if selection changed
    if (selectionHash !== this.lastSelection) {
      this.clearLayer('selection');
      if (selected) {
        this.renderSelection(candidates, selected);
      }
      this.lastSelection = selectionHash;
    }
  }
}
```

### Implementation Steps
1. Create render pipeline with frame rate limiting
2. Implement canvas layer system
3. Add dirty checking for selective updates
4. Cache expensive calculations (period grids, point positions)
5. Add render profiling tools
6. Optimize hot paths identified by profiling

### Estimated Effort: 4-5 days
### Impact: Medium - Significantly improves interaction responsiveness

---

## 4. Create Component Abstractions

### Problem
Repeated UI patterns are copy-pasted instead of abstracted into reusable components.

### Common Patterns to Abstract

#### Slider-Input Synchronization
```typescript
// components/SyncedInput.ts
export class SyncedInput {
  constructor(
    private textInput: HTMLInputElement,
    private rangeInput: HTMLInputElement,
    private options: {
      min?: number;
      max?: number;
      step?: number;
      parser?: (value: string) => number;
      formatter?: (value: number) => string;
    } = {}
  ) {
    this.setupSynchronization();
  }
  
  private setupSynchronization(): void {
    this.textInput.addEventListener('input', () => {
      try {
        const value = this.options.parser?.(this.textInput.value) ?? parseFloat(this.textInput.value);
        this.rangeInput.value = value.toString();
        this.emit('change', value);
      } catch (error) {
        this.emit('error', error);
      }
    });
    
    this.rangeInput.addEventListener('input', () => {
      const value = parseFloat(this.rangeInput.value);
      this.textInput.value = this.options.formatter?.(value) ?? value.toString();
      this.emit('change', value);
    });
  }
}
```

#### Generator Panel Component
```typescript
// components/GeneratorPanel.ts
export class GeneratorPanel {
  private container: HTMLElement;
  private syncedInput: SyncedInput;
  
  constructor(private config: {
    label: string;
    initialValue: string;
    min: number;
    max: number;
    onChange: (value: string) => void;
  }) {
    this.container = this.createDOM();
    this.setupBehavior();
  }
  
  private createDOM(): HTMLElement {
    const container = document.createElement('div');
    container.className = 'generator-panel';
    container.innerHTML = `
      <label>${this.config.label}</label>
      <input type="text" class="generator-input" value="${this.config.initialValue}">
      <input type="range" class="generator-slider" 
             min="${this.config.min}" 
             max="${this.config.max}" 
             value="${this.config.initialValue}">
    `;
    return container;
  }
  
  private setupBehavior(): void {
    const textInput = this.container.querySelector('.generator-input') as HTMLInputElement;
    const rangeInput = this.container.querySelector('.generator-slider') as HTMLInputElement;
    
    this.syncedInput = new SyncedInput(textInput, rangeInput, {
      parser: this.parseGeneratorValue.bind(this),
      formatter: this.formatGeneratorValue.bind(this)
    });
    
    this.syncedInput.on('change', this.config.onChange);
  }
}
```

#### Data Table Component
```typescript
// components/DataTable.ts
interface TableColumn<T> {
  key: keyof T;
  header: string;
  render?: (value: any, row: T) => string;
  width?: string;
}

export class DataTable<T> {
  constructor(
    private container: HTMLElement,
    private columns: TableColumn<T>[],
    private options: {
      selectable?: boolean;
      onSelect?: (row: T) => void;
      rowKey?: (row: T) => string;
    } = {}
  ) {
    this.render();
  }
  
  setData(data: T[]): void {
    this.data = data;
    this.renderBody();
  }
  
  private renderBody(): void {
    const tbody = this.container.querySelector('tbody')!;
    tbody.innerHTML = this.data.map(row => this.renderRow(row)).join('');
    this.attachRowListeners();
  }
  
  private renderRow(row: T): string {
    const cells = this.columns.map(col => {
      const value = row[col.key];
      const content = col.render ? col.render(value, row) : String(value);
      return `<td>${content}</td>`;
    }).join('');
    
    const key = this.options.rowKey?.(row) ?? '';
    return `<tr data-key="${key}">${cells}</tr>`;
  }
}
```

### Implementation Steps
1. Identify repeated patterns in existing code
2. Create abstract base components
3. Implement specific component variants
4. Migrate existing code to use components
5. Create component documentation and examples
6. Establish component testing patterns

### Estimated Effort: 5-6 days
### Impact: Medium - Reduces code duplication, improves consistency

---

## Implementation Timeline

### Week 1: State Management
- Days 1-2: Design and implement store
- Days 3-4: Create actions and migrate components
- Day 5: Add persistence and dev tools

### Week 2: Testing & Performance
- Days 1-2: Set up testing framework and write core tests
- Days 3-4: Implement canvas optimization
- Day 5: Performance profiling and optimization

### Week 3: Component Abstraction
- Days 1-3: Identify patterns and create base components
- Days 4-5: Migrate existing code and document components

### Success Metrics
- [ ] Single source of truth for all application state
- [ ] >80% test coverage for domain logic
- [ ] 60 FPS during all interactions
- [ ] <50% code duplication in UI patterns
- [ ] Zero state synchronization bugs

---

*Next: Review [Low Priority Items](./low-priority-improvements.md) for future enhancements.*
