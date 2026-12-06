# Pacer Lab Notes (`webapp/proto/pacer/`)

Three self-contained HEAT POSTER breathing pacers built and iterated across three visual/performance rounds for the 1440×900 pitch projector and 390×844 phone viewports:

1. `ripple-print.html` — two-plate off-register letterpress concentric ink rings on warm bone paper (`#FBF5E6`) paired with a solid `--heat-blue` (`#1F3FE0`) cadence block.
2. `ripple-water.html` — real 256×256 2D damped wave-equation height field driven by the breath, shaded as a sunlit duotone relief print with SDF anti-aliased elevation contours.
3. `ripple-type.html` — enormous condensed `IN` / `OUT` display typography breathing inside architectural rings over an expanding saturated-blue circular tide, built for back-row / peripheral legibility.

All three default to **6 breaths/min** (5 and 10 selectable, plus arbitrary rates via API or `?rate=`), use a calm **45% inhale / 55% exhale** raised-cosine envelope (4.5 s in / 5.5 s out at 6/min), include a **SIMULATED** (`.chip--sim`) 30-second heart-rhythm trace showing physiological respiratory sinus arrhythmia alongside the pacer wave, respect `prefers-reduced-motion: reduce` (and `?motion=reduce`) with a slow non-overlapping opacity cross-fade, and expose the identical `window.pacer` API.

---

## 1. What works (and what each is best for)

| Prototype | Strongest quality | Weakest quality | Best use case |
|---|---|---|---|
| **`ripple-print.html`** | Feels the most native to Even Keel's printed HEAT POSTER grammar (two-plate cobalt + ink registration on warm paper, zero visual fatigue over a full minute, lowest frame cost). Polarity is unmistakable without reading: solid blue core + thick swelling ink + clockwise blue arc on inhale vs. open bone paper + thinning ink + drifting outward echo rings on exhale. | Less visceral "water" surprise than `ripple-water.html`; subtle at 40 feet if someone only glances for half a second. | **Safest everyday Breathe screen** — calmest to stare at for a full 3-minute (6 × 30 s) session. |
| **`ripple-water.html`** | Highest creativity and room-stopping presence on a 1440×900 projector. The 2D wave PDE creates genuine physical inertia: a rich cobalt/indigo dome gathers on inhale with sunlit cream contours, then releases an outward circular gravity wave across warm bone paper on exhale. Visually echoes the topographic relief map on Now. | Highest CPU work (~1.3 ms/frame, still well inside 16.6 ms). At 10 breaths/min (6 s cycle), residual waves from the prior breath briefly overlap the next inhale dome. | **Strongest 3-minute hackathon pitch hero** — immediately memorable when a room full of judges watches for 60 seconds. |
| **`ripple-type.html`** | Unbeatable across a dark auditorium or in peripheral vision. Even squinting from the back row, saturated blue + giant cream `IN` widening vs. warm bone paper + giant black `OUT` narrowing is instant. | Feels slightly more poster-signage than "water ripple"; to hold 60 fps under software paint, Round 3 replaced per-frame variable `wdth` shaping with compositor `scale(sx, sy)` (slight horizontal stroke-weight change at wide extremes). | **Best accessibility / distance mode** (or optional "Large Type" toggle on the Breathe screen). |

### Recommendation for tonight's demo
- **Lead with `ripple-water.html` or `ripple-print.html`** (pick `ripple-water.html` if you want maximum projector wow-factor paired with Now's relief map; pick `ripple-print.html` if you want pure Swiss print calm).
- **Or offer a 1-click view switch (`Water` / `Ink` / `Type`)** backed by the exact same clock engine — all three renderers share the identical phase contract so swapping or toggling takes ~50 lines of glue in `breathe.js`.

---

## 2. Measured frame cost & API verification

Measured in headless Chrome 1440×900 (`--live`, `--disable-gpu` software rasterizer, real time over 2.8 s at 6 breaths/min) via `window.pacer.stats()` and CDP evaluation:

| File | Measured FPS (software `--disable-gpu`) | JS work avg | JS work p95 | JS work max | Clock drift vs `performance.now()` (500 ms check) | `stop()` freeze | `onBreath()` at 120/min (1.15 s) |
|---|---:|---:|---:|---:|---:|---|---|
| `ripple-print.html` | **59.6 fps** | **0.215 ms** | **0.3 ms** | 4.1 ms | **0.000 ms** | Pass | 2 callbacks |
| `ripple-water.html` | **60.0 fps** | **1.291 ms** | **1.5 ms** | 5.0 ms | **0.000 ms** | Pass | 2 callbacks |
| `ripple-type.html` (Round 3) | **58.2 fps** | **0.263 ms** | **0.4 ms** | 3.3 ms | **0.000 ms** | Pass | 2 callbacks |

### Key performance findings across iterations
- **Why `ripple-type.html` was 31.5 fps in Round 2 and jumped to 58.2 fps in Round 3:** animating CSS `font-variation-settings: "wdth"` + `clip-path: circle()` + SVG `<circle r="...">` forced Chrome's text shaper and software rasterizer to repaint the ~860×780 stage every frame even though JS took only 0.44 ms. Switching the tide disc, rings, and giant `IN`/`OUT` words to strictly compositor-only `transform` + `opacity` eliminated per-frame paint and doubled the real frame rate.
- **Why `ripple-water.html` runs at 60 fps without WebGL:** using a 256×256 `Float32Array` ping-pong PDE (zero per-frame heap allocations), a circular radial absorbing sponge (prevents rectangular wall reflections), and a precomputed 256-entry RGB duotone LUT with inline SDF contour anti-aliasing runs in ~1.3 ms/frame on CPU and works identically with `--disable-gpu` (unlike WebGL, which can fail or fall back unpredictably in headless/projector drivers).
- **Clock architecture (zero drift):** never accumulate `dt`. Every prototype anchors continuous cycles to `performance.now()`:
  ```js
  totalCyclesAt(now) = running ? baseCycles + (now - anchorMs) / periodMs : baseCycles
  phase()            = ((totalCyclesAt(performance.now()) % 1) + 1) % 1
  ```
  `setRate(bpm)` snapshots `baseCycles = totalCyclesAt(now); anchorMs = now;` before updating `periodMs = 60000 / bpm`, keeping phase continuous with zero visual jump and zero accumulated floating-point drift over long sessions.

---

## 3. Contract: `window.pacer`

Every prototype exposes the exact same interface on `window.pacer`:

- `setRate(breathsPerMinute)` — accepts any finite positive rate (5, 6, 10 highlight the toolbar buttons; custom rates still work and update the cadence display and period cleanly without phase jump).
- `start()` — starts or resumes from the current phase anchored to `performance.now()`. Idempotent if already running.
- `stop()` — pauses and locks `baseCycles`, cancelling `requestAnimationFrame` after painting the settled frame.
- `phase()` — returns exact breath phase in `[0, 1)` against `performance.now()` (`0..0.45` inhale, `0.45..1.0` exhale).
- `onBreath(cb)` — registers a callback fired once on each completed breath boundary (`Math.floor(totalCycles)` increment); returns an `unsubscribe()` function.
- `stats()` *(non-breaking diagnostic helper)* — returns `{ fps, avgWorkMs, p95WorkMs, maxWorkMs, frames, rate, running, reduced }`.

---

## 4. How to graft into `webapp/js/screens/breathe.js`

The main app already loads `css/tokens.css`, `css/base.css`, `css/components.css` (including `.btn`, `.chip--sim`, `.num`, `body::after` paper grain), `js/ui/heat.js`, `js/ui/motion.js`, `js/ui/receipt.js`, and `js/sb/pacer.js`. Do **not** duplicate `@font-face`, tokens, or `body::after` grain when grafting into `breathe.js`.

### Step A — Extract the shared clock + renderer modules
Create a small ES module (e.g. `webapp/js/ui/pacer-visual.js`) exporting `createPacerClock({ rate, onFrame, onBreath })` plus your chosen renderer factory (`mountPrintPacer`, `mountWaterPacer`, or `mountTypePacer`):

```js
// Inside webapp/js/screens/breathe.js
import { h } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { heat } from "../ui/heat.js";
import { motion } from "../ui/motion.js";
import { receiptTab } from "../ui/receipt.js";
import { pacer_score, pacer_session, THRESHOLD_5PCT_DEV } from "../sb/pacer.js";

export default {
  title: "Breathe",
  css: "css/screens/breathe.css",
  render(root, ctx) {
    const off = [];
    const t = ctx.state.thresholds; // pacer_windows: 6, pacer_window_s: 30, pacer_min_pass: 4, pacer_window_score: 0.1868
    const initRate = [5, 6, 10].includes(Number(ctx.query.rate)) ? Number(ctx.query.rate) : 6;

    // 1. Mount chosen renderer into a square-ruled stage container (.breathe-stage)
    //    - Print: copy drawPrintPlate() + .rm-stage markup/CSS
    //    - Water: copy GRID/stepWaveField/shadeFieldToImage/drawWaterDisplay + .rm-stage
    //    - Type:  copy .type-stage DOM (.tide-disc, .ring--*, .giant-word--*) + transform logic
    // 2. Wire ctx.motion instead of standalone matchMedia:
    //    - Read `motion.reduced` each frame (handles system setting, ?motion=reduce, AND headless settle!)
    //    - Register `off.push(motion.onChange(() => syncReduced()))`
    //    - Register `off.push(motion.onSettle(() => pacer.stop()))` so non-live stock screenshots settle cleanly
    // 3. Persist rate to URL via `ctx.setQuery({ rate: String(bpm) })` inside rate button handlers
    // 4. Expose `window.pacer = api` while mounted and delete/stop it in cleanup:
    //    off.push(() => { api.stop(); ro.disconnect(); if (window.pacer === api) delete window.pacer; });

    return () => off.forEach(fn => fn());
  },
};
```

### Step B — Wire real / replayed beats into the trace and window score
The prototype's `drawTrace()` plots a rolling 30-second window matching `t.pacer_window_s` (30 s):

1. **Keep the `.chip.chip--sim` (`SIMULATED` or `REPLAYED`) chip** whenever feeding synthetic beats or replaying one of the 6 recordings in `ctx.state.recordings`. Never imply a live band connection unless live RR intervals are actually arriving.
2. **Swap `simBeats` for a beat buffer `{ t, rr_ms, bpm }`**:
   - For **simulated demo mode**: keep `seedSimBeats` / `advanceSimBeats` cleanly behind a `SIMULATED` badge.
   - For **recording replay mode** (the 6 real band recordings in `ctx.state.recordings`): step through `rec.rr_ms` using cumulative interval timestamps so beats appear in real time (or fast-forward), and pass each completed 30 s slice `windowRR` into `pacer_score(windowRR, rate)` from `js/sb/pacer.js`.
3. **Six 30 s window boxes**: render a 6-cell ruled strip directly beneath the trace (`t.pacer_windows = 6`), lighting each completed 30 s cell solid `--heat-blue` if `score > THRESHOLD_5PCT_DEV[30]` (`0.1868`), and announcing `"Following"` only when `n_pass >= t.pacer_min_pass` (`4` in `state.json`, or `3` per `RESULTS.md` default).
4. **Proof & wording discipline**: attach `receiptTab("pacer")` inside a `.claim` block next to the window strip, and follow `features/RESULTS.md`'s do-not-claim list (never claim the check has been verified on the band itself, never claim 20 s windows separate 5 from 6 breaths/min, and note that ~26% of people with a natural 0.1 Hz rhythm also trigger it).

### Step C — Grafting notes specific to each prototype
- **`ripple-print.html`**: Zero extra assets; move CSS for `.plate-wrap` / `.rm-stage` / `.heat-block` into `css/screens/breathe.css` and `drawPrintPlate()` into a helper. Canvas resizes via `ResizeObserver` (remember to call `ro.disconnect()` in `breathe.js` cleanup!).
- **`ripple-water.html`**: Allocate `hPrev`, `hCurr`, `hNext`, `coreKernel`, `ringKernel`, `dampField`, and `simCanvas` inside `mountWaterPacer()` (or module-scoped and zeroed on mount) so navigating away from `/breathe` releases ~1.5 MB cleanly. Call `warmUpWave(performance.now())` once on mount so the water already has live ripples on frame 1. Note: the PDE step loop clamps `elapsed > 250 ms` to a single step so backgrounding the tab never causes a catch-up stutter.
- **`ripple-type.html`**: Pure DOM + CSS transforms; `contain: strict` on `.type-stage` requires an explicit height/aspect-ratio from CSS grid/flex. Do **not** re-introduce `font-variation-settings` or `clip-path` animation per frame unless targeting guaranteed GPU-composited hardware only.

---

## 5. Honest gaps & things not yet verified

- **No physical laptop GPU / projector run yet**: FPS was measured under headless Chrome with `--disable-gpu` (software rasterizer), which is a *harder* test than a hardware-accelerated laptop GPU, but human perception of motion smoothness, brightness, and contrast on a washed-out projector still needs a live eye check tonight.
- **No physical phone test**: 390×844 layouts were verified via Chrome DevTools device emulation, not on a real phone touch screen.
- **Synthetic heartbeats only**: the heart-rhythm trace uses a deterministic physiological RSA model labeled `SIMULATED`; it is not wired to live band recordings or `pacer_score()` yet (that belongs in `webapp/js/screens/breathe.js`).
- **No sound / haptic cue**: breathing cues are purely visual.
- **`ripple-type.html` horizontal scale trade-off**: switching from live `font-variation-settings: "wdth"` to GPU `scale(sx, sy)` doubled software frame rate (31.5 → 58.2 fps) and eliminated kerning micro-jitter, at the cost of slight horizontal thickening of vertical stems at maximum expansion.
