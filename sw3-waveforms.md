# Using Scale Workshop 3 Waveforms in Your Project

Scale Workshop 3 defines its available synth waveforms in `src/synth.ts`.  
They are simple string identifiers that get passed into the [`sw-synth`](https://github.com/xenharmonic-devs/sw-synth) engine.

---

## 🎛 Waveform List

```ts
export const WAVEFORMS = [
  "sine",
  "triangle",
  "square",
  "sawtooth",
  "semisine",
];
```

The **`semisine`** waveform is Scale Workshop’s default for auditioning notes, since it produces a cleaner sound for microtonal tuning than triangle or sawtooth.

---

## 🚀 How to Use Them

1. **Create a local file** in your project, e.g. `waveforms.ts`:

```ts
// waveforms.ts
export const WAVEFORMS = [
  "sine",
  "triangle",
  "square",
  "sawtooth",
  "semisine",
];
```

2. **Reference them in your synth setup**:

```ts
import { Synth, defaultParams } from "sw-synth";
import { WAVEFORMS } from "./waveforms";

const context = new AudioContext();
const synth = new Synth(context, context.destination);

const params = defaultParams();
params.waveform = WAVEFORMS[4]; // "semisine"
synth.voiceParams = params;

// Play a test note
const off = synth.noteOn(440, 0.3);
setTimeout(() => off(), 1000);
```

---

## 🎹 Optional: UI Dropdown for Waveforms

```html
<select id="waveform"></select>
<script type="module">
import { WAVEFORMS } from "./waveforms.js";

const select = document.getElementById("waveform");
WAVEFORMS.forEach(wf => {
  const opt = document.createElement("option");
  opt.value = wf;
  opt.textContent = wf;
  select.appendChild(opt);
});
</script>
```

This will generate a dropdown menu where users can select `"sine"`, `"triangle"`, `"square"`, `"sawtooth"`, or `"semisine"` as the active waveform.

---

## 📚 References
- [Scale Workshop 3 `synth.ts`](https://github.com/xenharmonic-devs/scale-workshop/blob/main/src/synth.ts)  
- [sw-synth GitHub](https://github.com/xenharmonic-devs/sw-synth)  
- [sw-synth npm package](https://www.npmjs.com/package/sw-synth)

