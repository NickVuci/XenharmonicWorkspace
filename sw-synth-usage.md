# Using `sw-synth` in Your Project

[`sw-synth`](https://github.com/xenharmonic-devs/sw-synth) is a lightweight Web Audio–based synthesizer designed for xenharmonic and microtonal applications. It provides a simple API for real-time pitch playback, polyphony, and configurable voice parameters.

---

## 📦 Installation

```bash
npm install sw-synth
```

---

## 🚀 Quick Start

```ts
import { Synth, defaultParams } from "sw-synth";

// Create an AudioContext
const context = new AudioContext({ latencyHint: "interactive" });

// Create the synth, connecting it to the destination
const synth = new Synth(context, context.destination);

// Configure synth
synth.maxPolyphony = 6;
synth.voiceParams = defaultParams();

// Play a note (frequency in Hz, velocity 0.0–1.0)
const noteOff = synth.noteOn(440, 0.2);

// Stop the note later
noteOff();
```

---

## 🎹 Example: Keyboard Mapping

Map computer keyboard keys to notes:

```ts
const noteOffs = new Map<string, () => void>();

window.addEventListener("keydown", (e) => {
  if (noteOffs.has(e.key)) return;

  const pitch = parseInt(e.key, 36) % 24; // crude mapping
  const freq = 440 * 2 ** (pitch / 12);   // 12-EDO step

  noteOffs.set(e.key, synth.noteOn(freq, 0.2));
});

window.addEventListener("keyup", (e) => {
  noteOffs.get(e.key)?.();
  noteOffs.delete(e.key);
});
```

---

## ⚙️ Voice Parameters

`voiceParams` controls waveform and envelope. Start with `defaultParams()` and customize:

```ts
import { defaultParams } from "sw-synth";

const params = defaultParams();
params.waveform = "sine";     // or "triangle", "square", "sawtooth", "semisine"
params.attack = 0.01;
params.release = 0.3;

synth.voiceParams = params;
```

The **`semisine`** waveform is recommended for tuning work because it reduces higher harmonics while staying more musical than a pure sine.

---

## 🔗 Integration Tips

- Use generator/period logic from your tuning system to compute frequencies:
  ```ts
  const freq = baseHz * 2 ** (cents / 1200);
  synth.noteOn(freq, velocity);
  ```
- Always keep the `noteOff` function returned by `noteOn` to release voices properly.
- For MIDI input, pair `sw-synth` with [`xen-midi`](https://github.com/xenharmonic-devs/xen-midi).

---

## 📚 References

- [sw-synth on GitHub](https://github.com/xenharmonic-devs/sw-synth)
- [npm package](https://www.npmjs.com/package/sw-synth)
- Example usage from [Scale Workshop 3](https://github.com/xenharmonic-devs/scale-workshop)
