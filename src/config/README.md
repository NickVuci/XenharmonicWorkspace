# Configuration Constants

This directory contains application constants organized by theme and exported through a barrel pattern.

## Structure

- **`index.ts`** - Barrel export that re-exports all constants from themed modules
- **`keyboard.ts`** - Keyboard input mapping and control constants
- **`audio.ts`** - Audio, music theory, and period shifting constants
- **`events.ts`** - Event system and window property constants
- **`ui.ts`** - DOM events and UI display constants
- **`sliders.ts`** - Slider controls, timing, and input validation constants
- **`mos.ts`** - MOS panel configuration, colors, and visualization constants

## Usage

Import constants from the barrel:

```typescript
import { KEYBOARD_KEY_SEQUENCE, EVENT_TYPES, MOS_COLORS } from '../config';
```

## Design Principles

- **Themed Grouping**: Related constants are grouped by functional area
- **Type Safety**: All constants use TypeScript const assertions
- **Documentation**: Each constant group is well-documented
- **Maintainability**: Single source of truth for configuration values
- **Consistency**: Standardized naming conventions across modules
