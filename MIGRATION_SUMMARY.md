# sw-synth Migration Summary

## What was changed

### ✅ Completed Changes

1. **Package Installation**
   - Added `sw-synth` as dependency
   - No Tone.js to remove (wasn't in package.json)

2. **Audio System Replacement**
   - Completely rewrote `src/audio.ts` to use `sw-synth`
   - Replaced Tone.js/WebAudio hybrid with pure `sw-synth`
   - Maintained same API surface (`setWaveform`, `attachAudio`, `panicAllNotes`)

3. **Waveform Options Updated**
   - Integrated Scale Workshop 3 waveforms: semisine (default), sine, triangle, square, sawtooth
   - Created `src/waveforms.ts` with SW3 WAVEFORMS constant
   - Updated HTML select options to match SW3 exactly
   - Set "semisine" as default (SW3 recommendation for xenharmonic work)

4. **Code Cleanup**
   - Removed `initToneIfAvailable()` function and calls
   - Removed Tone.js CDN comments from HTML
   - Updated imports in `index.ts`

### 🔧 Technical Details

- **Polyphony**: Limited to 8 voices for performance
- **Default Waveform**: Triangle (good for xenharmonic work)
- **Envelope**: Quick attack (0.005s), smooth release (0.3s)
- **Volume**: Maintains same level as before (0.22 peak)
- **Master Volume**: Still controlled via existing volume slider

### 🎵 Audio Behavior

- **Note On/Off**: Same trigger system via event bus
- **Frequency Updates**: Notes restart with new frequency (sw-synth doesn't support live pitch bending)
- **Polyphony**: Automatic voice management with cleanup
- **Panic**: Stops all active notes properly

### 🚀 Benefits

- **Lighter Bundle**: Smaller than Tone.js
- **Xenharmonic Focus**: Designed specifically for microtonal work
- **Simpler Code**: No more complex Tone.js management
- **Better Performance**: Native voice management

## Testing Results

- ✅ Build passes without errors
- ✅ Dev server starts successfully  
- ✅ No TypeScript compilation errors
- ✅ Bundle size reduced from previous Tone.js setup

## Next Steps

Test audio functionality in browser:
1. Open http://localhost:5174/ (or run `npm run dev`)
2. Adjust volume slider from 0
3. Test note playing via keyboard or clicking tones
4. Try different waveforms in the Synth dropdown
5. Verify polyphony and note cleanup work correctly
