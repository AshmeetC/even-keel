# Hero Lab Notes: Three "Heat Poster" Map Prototypes

Three self-contained prototypes built under `webapp/proto/hero/`, each fetching `/data/state.json`, keeping the Heat Poster bone-paper print grammar (`#F2E8D3` paper, `#0C0A08` ink, exact `heat.js` stops from 40 to 120 bpm, local Archivo / Inconsolata / Atkinson Hyperlegible fonts), showing real `state.latest.bpm` (`78`) in the HTML markup from first paint, marking missing hours honestly as hatched paper (`no readings`), and honoring `prefers-reduced-motion` (`?motion=reduce`).

| Prototype | URL | Core idea | Measured GPU frame cost (1440x900) | Idle cost at rest | Best pitch fit |
|---|---|---|---|---|---|
| 1. `relief-light.html` | `/proto/hero/relief-light.html` | WebGL moving raking light + misregistered CMY riso plates + halftone shadow grain + pivoting coastline cast shadow | **0.02 ms** JS / frame (p95 0.10 ms, 240 fps; 60 fps even under `--disable-gpu` SwiftShader) | Continuous rAF (~0.02 ms/frame); 0 frames under `reduced` or when off-screen | Living printed poster that stays alive through the whole 3-minute pitch |
| 2. `ink-draw.html` | `/proto/hero/ink-draw.html` | 3.0 s plotter-then-press sequence: black contours + pen carriage on bone paper (0–1.28 s), then 5 bpm terraces flood with wet capillary ink (1.18–2.62 s), then full rest; click or `R` replays | **0.16 ms** / frame during 3 s run (p95 0.20 ms, 240 fps); 63 ms one-off synchronous settle | **0 ms / frame** (rAF stops at 3.0 s; `idleDelta = 0`) | Dramatic opening beat for the first 3 seconds on the projector, zero battery/GPU draw after |
| 3. `strata.html` | `/proto/hero/strata.html` | 17 pre-baked fibrous cut-paper sheets (one per 5 bpm) with blade-cut bevels, cast shadows, over-bleed shadow-box frame, elevated latest pin, and true 2.5D pointer/tilt parallax | **0.31 ms** / frame during active pointer sweep (p95 0.40 ms, 240 fps) | **0 ms / frame** (spring auto-sleeps; `idleDelta = 0`) | Most visually unmistakable silhouette on a projector and most tactile on interaction |

Benchmark environment: headless Chrome 1440x900 (`scale=1`, 240 Hz compositor) via CDP `window.__perf` (`relief-light` tested both GPU and `--disable-gpu`; `ink-draw` tested over 4.2 s + 1.0 s idle window; `strata` tested with 45 synthetic pointer sweeps + 1.2 s idle window; all tested with `?motion=reduce`, zero console or script errors).

---

## 1. `relief-light.html` — Moving Raking Light & Misregistered Riso Plates

### What works
- **Genuinely physical print texture.** Separating the `heat.js` lookup into subtractive CMY ink plates over warm bone paper keeps every interior terrace 100% color-accurate to `heat.js` while creating authentic cyan and yellow riso overprint fringes (`+3.1, -2.1 px` and `-2.9, +2.3 px`) along the coastline and steep 5 bpm ridges.
- **Unmistakable moving light without looking like glossy 3D.** The WebGL fragment shader blends the smooth Catmull-Rom surface gradient with an embossed 5 bpm terrace bevel and a pivoting coastline cast shadow (`7.5 px` opposite the light vector). Comparing `?angle=225` and `?angle=45` flips both the terrain shading and the cast shadow cleanly while keeping bone-paper texture and angled shadow-flank halftone dots.
- **Negligible runtime cost.** One textured full-screen quad draw per frame (`0.02 ms` JS submit, `240 fps` with GPU, `60 fps` even under `--disable-gpu` SwiftShader), with a matched `create2DRenderer` fallback if WebGL context creation returns `null`.
- **Clean inspection UX.** Moving the pointer or using arrow keys snaps a printed reticle to the exact `(day, hour)` cell, announces the real unsmoothed cell value (e.g., `111.3 bpm`, `Sat Nov 21, 8 PM to 9 PM`) in both the inline sidebar readout (`aria-live="polite"`) and floating ink tooltip, and gently leans the light 20% toward the pointer.

### What does not / caveats
- **Subtle at projector distance if standing still.** In a single still photo, `relief-light` is closest to the current `thermal.js` hero; its payoff is seeing the raking light and coastline shadow slowly turn across the mountains in real time. On a low-contrast projector, the 3 px CMY misregistration fringes may soften slightly unless viewed close up.
- **Continuous loop cost when visible.** Unlike `ink-draw` and `strata`, the light orbits continuously (~20 s period) whenever visible and not under `prefers-reduced-motion`. Grafting into `now.js` should keep `thermal.js`'s `IntersectionObserver` so rAF pauses the moment the user scrolls below the hero.
- **2D fallback is slower on very high DPR.** If a machine has no WebGL at all (rare, since even SwiftShader works), `create2DRenderer` caps backing DPR to `1.25` and recomputes lighting in JS; that fallback was verified in code and visually matched, though Chrome on this laptop ran WebGL even under `--disable-gpu`.

### Exact grafting guide into `now.js` / `thermal.js`
You do **not** need to replace `hero()` in `webapp/js/screens/now.js` except for optional readout wiring:
1. **In `webapp/js/ui/thermal.js`**:
   - Replace static `SH` precomputation (lines 78–83) and `paint(w, hgt)` (lines 90–113) with `createWebGLRenderer(canvas, f, LUT)` + `create2DRenderer(canvas, f, LUT)` from `relief-light.html`.
   - Remove the CSS `.thermal__sweep` div (line 44) and `.thermal__land` CSS `filter: drop-shadow(...)` (now drawn dynamically and pivoted inside the shader!).
   - Inside `layout()` (lines 116–145), call `renderer.resize(W, H, dpr)` and `renderAt(performance.now())` synchronously, then start `requestAnimationFrame(loop)` only when `!motion.reduced && isIntersecting`.
   - Hook `IntersectionObserver` (line 195) to pause/resume the rAF loop when scrolled off-screen, and call `renderer.destroy()` inside `destroy()` (line 199).
   - Keep `thermal.js`'s existing `select(r, c)` / `tip.show()` / `hit` keyboard handlers intact; optionally feed normalized pointer coords `(nx, ny)` into `pointerBiasX, pointerBiasY`.
2. **In `webapp/js/screens/now.js`**:
   - No structural change required to `hero(ctx, off)` (lines 32–126) if using the existing `tip.show()` readout. If you want the inline `LIGHT 225°` compass dial, pass an `onLightAngle(deg)` callback into `thermalMap({...})` at lines 95–105 and mount the `.compass` pill inside `.now-hero__foot` (line 122).
3. **In `webapp/css/components.css`**:
   - Move `box-shadow: inset 0 0 0 2px var(--ink)` from `.thermal__plot` onto `.thermal__plot::after` (`z-index: 12; pointer-events: none`) so the ink frame stays crisp over the WebGL canvas.

---

## 2. `ink-draw.html` — 3-Second Plotter & Terrace-by-Terrace Ink Flood

### What works
- **Unforgettable first three seconds.** From `0.05 s` to `1.28 s`, the coastline and every 5 bpm contour plot themselves in crisp black ink on clean un-inked warm bone paper inside the landmass (while missing hours stay hatched parchment outside — keeping `"hatched = no readings"` semantically true at every millisecond!), escorted by hairline drafting rails and a red plotter nib.
- **Rhythmic terrace-by-terrace ink press.** From `1.18 s` to `2.62 s`, each 5 bpm band floods in order from deepest sleep blue (`40–45`) up to golden exertion peaks (`95–120`) with a grainy capillary paper-tooth front, while contours under flooded ink smoothly invert to warm cream + dark ink casing, and the 16-pass ink swatch strip in the sidebar fills in lockstep.
- **Zero cost after 3 seconds.** At `t = 3.0 s`, the rAF loop terminates cleanly (`idleDelta = 0`, `0 ms/frame`). Clicking anywhere on the map, clicking `REPLAY PRINT`, or pressing `R` replays the sequence on demand for a live demo pitch.
- **Bulletproof headless / reduced-motion behavior.** Paints the full settled print synchronously on layout, and only rewinds to `t = 0` once 3 consecutive real rAF callbacks confirm an advancing clock (`dt >= 1.5 ms`, tested across both 60 Hz and 240 Hz displays and Chrome `--virtual-time-budget`).

### What does not / caveats
- **Settled state looks close to the baseline map.** Once the 3-second sequence finishes, the resting poster is nearly identical to the current `thermal.js` static map (minus the CSS light sweep). Its magic is temporal — if a judge looks away during load, you have to click to replay it.
- **One-time pixel-bake cost on resize (~55–85 ms).** Building the per-band pixel index arrays (`bandPixels[0..15]`) and capillary `sweepPos` table runs once per layout/resize (also reflected in the `63.6 ms` single-frame reduced-motion settle). During live playback itself, each frame only touches the 1–3 currently flooding bands (`0.16 ms/frame` average, `240 fps`).
- **SVG `stroke-dashoffset` still repaints vector strokes during Phase 1.** It runs for only ~1.2 s and held 240 fps on this machine, though on a very low-power laptop with 2x Retina display it is slightly heavier than pure canvas transforms.
- **Click-to-replay vs tap-to-inspect on touch.** On mobile touchscreens, tapping a cell inspects it *and* triggers replay (since `click` fires after `pointerdown`). If grafted into production, mobile should restrict replay to the explicit `Replay print` button while letting taps on the map inspect cells undisturbed.

### Exact grafting guide into `now.js` / `thermal.js`
1. **In `webapp/js/ui/thermal.js`**:
   - Replace `paint(w, hgt)` (lines 90–113) with `bakePixels(w, hgt)` from `ink-draw.html` (produces `bandPixels`, `paperR/G/B`, `dstR/G/B/A`, `sweepPos`).
   - Replace `intro(drawn, coastPath, lab)` (lines 148–165) with the unified timeline driver `renderAt(tMs)` + `startSequence()` + `runPlayback()`.
   - In `buildSVG` (inside `layout()`, lines 121–144), emit paired `inkPath` + `floodPath` contour elements and the 3 plotter carriage primitives (`railH`, `railV`, `nibDot`).
   - Expose `replay()` on the returned handle `{ el, select, replay, destroy }` (line 199), and pass `motion.reduced` / `motion.onSettle(() => renderAt(3000))` from `js/ui/motion.js` instead of the standalone probe.
   - Remove `.thermal__sweep` (no longer needed; the map intentionally rests after 3 s).
2. **In `webapp/js/screens/now.js`**:
   - Inside `hero(ctx, off)` (lines 32–126), wire a compact `.btn` (`Replay print`) in `.now-hero__foot` (line 122) to `map.replay()`, and optionally swap `.legend-heat` (lines 113–115) for the 16-cell `.swatches` ink-pass strip driven by an `onProgress(t, floodedCount)` callback from `thermalMap`.

---

## 3. `strata.html` — Stacked Cut-Paper Topographic Layers with Parallax

### What works
- **Immediately unforgettable even in a static frame.** Pre-baking 17 discrete dyed rag-paper sheets (one per 5 bpm, from base land up to 120 bpm) with sliced top-left paper-core bevels, dark cut edges, fibrous grain, and stepped cast shadows turns the fortnight into an architectural paper-sculpture diorama. You read the deep blue sleep basin and stacked golden daytime peaks from across a lecture hall.
- **True 2.5D parallax at 240 fps, 0 fps at rest.** Compositing 17 pre-baked offscreen canvases + shadow canvases takes `0.31 ms/frame` (`p95 0.40 ms`, `240 fps`) during rapid pointer sweeps, and the damped spring stops rAF completely once settled (`idleDelta = 0`).
- **Over-bleed shadow-box framing + floating pin.** Over-bleeding each baked sheet by `34 px` (desktop) / `20 px` (phone) under the `::after` ink shadow-box mat frame prevents any edge gap even at extreme tilt (`?tilt=-0.85,0.6`). The `"LATEST"` pin rides at its exact stratum height (`78.1 bpm` -> sheet 8) with a vertical pin stem anchored to the base board, and index numerals (`50, 60, 70, 80, 90`) move in parallax without ever being half-clipped by upper sheets.
- **Active stratum highlighting.** Hovering or stepping with arrow keys lights up the entire 5 bpm sheet rim (`activeLayerIdx`) and lifts the matching chip on the 16-step strata bar, letting the wearer instantly see every other hour in the fortnight that sat in the same heart-rate tier.

### What does not / caveats
- **Initial layout bake cost & offscreen canvas memory.** Pre-baking `17 × 3` offscreen canvases (`sheet`, `shadow`, `highlight`) at `1.5x` DPR with over-bleed padding takes roughly `180–280 ms` once on load/resize and uses ~50–80 MB of GPU/bitmap memory on a 1440px screen. Resizing the window continuously would re-bake; in production, debounce `ResizeObserver` by ~150 ms.
- **Parallax shifts visual peaks slightly off their grid cell coordinates.** At maximum tilt (`±28 px` on the highest 120 bpm peaks), the top yellow summits shift ~0.6 cells away from the flat axis grid underneath. Cell hit-testing stays aligned with the anchored base board (`z = 0`), which is predictable for reading axes, though clicking the tip of a tilted summit selects the base cell slightly beneath it. Keeping rest tilt modest (`0.32, -0.24`) and capping `maxShift` around `24–28 px` keeps the offset intuitive.
- **iOS `DeviceOrientationEvent` permission.** Android Chrome and desktop browsers need no prompt, but iOS Safari requires `DeviceOrientationEvent.requestPermission()` inside a user gesture before firing tilt events. On iOS without a tap-to-enable prompt, `strata` falls back cleanly to touch-drag parallax.

### Exact grafting guide into `now.js` / `thermal.js`
1. **In `webapp/js/ui/thermal.js`**:
   - Keep `largestEmptyRect(grid)` (lines 27–34), axis markup (lines 52–55), gap label (lines 58–63), receipt `inset` (line 73), and `hit` / `cursor` / `tip.show()` interaction (lines 168–192).
   - Replace `SH`, `levels`, `coast`, `paint(w, hgt)`, SVG `<path>` creation, `.thermal__sweep`, and DOM `.thermal__mark` with `bakeStrata(w, hgt)` and `composite()` from `strata.html` (drawing the elevated `"LATEST"` pin + parallax numerals on the single `<canvas>`).
   - Add a `150 ms` debounce around `ResizeObserver` -> `layout()` so window drags don't re-bake 17 sheets every pixel.
   - Hook `motion.reduced` (from `js/ui/motion.js`) to snap `curX = restX; curY = restY` and skip the spring rAF loop; keep pointer hover cell highlighting working cleanly even under reduced motion.
   - Clean up offscreen canvases (`bakedLayers.length = 0`) and remove the `deviceorientation` listener in `destroy()` (line 199).
2. **In `webapp/js/screens/now.js`**:
   - In `hero(ctx, off)` (lines 32–126), pass `mark: { r, c, bpm: latest.bpm, label: "Latest" }` (adding `bpm` at line 68 so the pin knows its stratum height).
   - Optionally replace `.legend-heat` (lines 113–115) with `.strata-key` (16 stepped 5 bpm chips) and expose `onSelectLayer(bpm)` from `thermalMap` to lift the active chip.
3. **In `webapp/css/components.css`**:
   - Replace `.thermal__plot`'s `box-shadow` with `.thermal__plot::after { box-shadow: inset 0 0 0 2.5px var(--ink), inset 5px 5px 0 rgba(12, 10, 8, 0.14); z-index: 12; }` to create the shadow-box cut-paper mat frame.

---

## Director Recommendation for Tonight's Pitch

- **Strongest visual hero for the projector (1440x900):** **`strata.html`**. It looks genuinely unlike any health app on earth from the very first frame (even frozen on a slide!), keeps 100% Heat Poster bone-paper print craft, and gives an audible "whoa" when the presenter glides the mouse across the screen at 240 fps.
- **Best hybrid if you have 30 minutes to combine two ideas:** Graft **`strata.html`** as the hero surface, and optionally add a crisp 1.2 s bottom-to-top sheet stacking entrance (one 5 bpm paper sheet dropping into place every 55 ms) inspired by `ink-draw.html` — giving both the opening theater of `ink-draw` and the unforgettable physical sculpture of `strata`.
