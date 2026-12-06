# Your Band ("Try it with your own band") — Prototype & Grafting Notes

Standalone prototype served at `http://127.0.0.1:8770/proto/band/` (and `http://127.0.0.1:8770/proto/band/?sample=1` with the synthetic sample auto-loaded for screenshots and demos).

A judge from Sensor Bio can drop one or more raw `raw_bbi_temperature\<user id>.csv` exports onto the page and see their readings, thermal relief map, rhythm field, recordings with interactive pacer check, and engine assumptions — **read and scored in this browser; not uploaded**, with live `Performance API` resource counts printed in both the header and the till receipt.

---

## 1. Files in `webapp/proto/band/`

| File | Role |
|---|---|
| `index.html` | Standalone HEAT POSTER shell reusing `../../css/tokens.css`, `../../css/base.css`, `../../css/components.css`, and local fonts in `../../fonts/`. |
| `band.css` | Screen styles scoped under `.bd-*` (zero collisions with other screens; ready to copy to `webapp/css/screens/band.css`). |
| `screen.js` | Even Keel screen module exporting `createBandScreen(opts)` and default `{ title, css, render(root, ctx) }`. |
| `boot.js` | Thin standalone launcher for `index.html` (parses `?sample=1` and `?motion=reduce`, wires the live Performance API bar pill, mounts `screen.js`). |
| `lib/*.js`, `lib/models/rhythm_model.js` | Unmodified copies of `exportlab.js`, `exportlab_worker.js`, `bursts.js`, `breath.js`, `rhythm.js`, `arousal.js`, `pacer.js`, `_num.js`, `_sig.js`, `rhythm_learned.js`, and `models/rhythm_model.js` from `features/js/`. |
| `exportlab_sample.csv` & `exportlab_sample.csv.txt` | Unmodified copy of `appdata/exportlab_sample.csv` (1.93 MB synthetic export, `synthetic-sample`). The `.txt` copy exists because `webapp/server.py` currently rejects `.csv` with HTTP 404 (see §3 below). |
| `shots/` | Visual iteration screenshots across Rounds 1–4 (laptop 1440×900, stock virtual-time `shot.py`, full poster, 390×844 phone, 0-request own-file drop, and hostile zip refusal). |

---

## 2. How to Graft Into the Main App as a Screen Module

`screen.js` already follows the exact `webapp/DESIGN.md` screen contract (`export default { title, css, render(root, ctx) { ...; return cleanup; } }`). Grafting takes six small steps:

### Step 1 — Vendor the engine files into `webapp/js/sb/`
Copy from `features/js/` (or `webapp/proto/band/lib/`) into `webapp/js/sb/`:
- `exportlab.js`
- `exportlab_worker.js`
- `rhythm_learned.js`
- `models/rhythm_model.js` (keep the `models/` subfolder next to `rhythm_learned.js`)
- Confirm the sibling files already in `webapp/js/sb/` (`bursts.js`, `breath.js`, `rhythm.js`, `arousal.js`, `pacer.js`, `_num.js`, `_sig.js`) match `features/js/`.

### Step 2 — Copy the stylesheet and screen module
1. Copy `webapp/proto/band/band.css` → `webapp/css/screens/band.css`.
   - You can optionally drop the first `.bd-bar` / `.bd-back` / `.bd-netbar` standalone header rules (lines 8–35), since the main app shell already owns `.bar`.
2. Copy `webapp/proto/band/screen.js` → `webapp/js/screens/band.js` and update the relative imports at the top of `band.js`:
   ```js
   // Change ../../js/ui/* -> ../ui/*
   import { h, s } from "../ui/dom.js";
   import { fmt } from "../ui/format.js";
   import { heat, inkOn, HEAT_DOMAIN } from "../ui/heat.js";
   import { thermalMap } from "../ui/thermal.js";
   import { scaleLinear, niceTicks, linePath, median, quantile, histogram, autosize } from "../ui/chart.js";
   import { reveal } from "../ui/reveal.js";
   import { motion, wipe } from "../ui/motion.js";
   import { tip } from "../ui/tooltip.js";
   // Change ./lib/exportlab.js -> ../sb/exportlab.js
   import { pacer_for, parse_export, run_export, summarize, EXPECTED_COLUMNS } from "../sb/exportlab.js";
   ```
3. At the bottom of `webapp/js/screens/band.js`, configure the default export for app paths:
   ```js
   export default createBandScreen({
     css: "css/screens/band.css",
     workerUrl: new URL("../sb/exportlab_worker.js", import.meta.url),
     sampleUrls: ["data/exportlab_sample.csv", "data/exportlab_sample.csv.txt"],
   });
   ```

### Step 3 — Place the synthetic sample in `webapp/data/` & allow `.csv` in `webapp/server.py`
1. Copy `appdata/exportlab_sample.csv` → `webapp/data/exportlab_sample.csv`.
2. **Important `webapp/server.py` fix:** `TYPES` in `webapp/server.py` (lines 44–51) currently does **not** include `".csv"`, so `server.py` returns HTTP 404 for any `.csv` file. Add:
   ```python
   ".csv": "text/csv; charset=utf-8",
   ```
   to `TYPES` in `webapp/server.py` (otherwise keep a `.csv.txt` fallback).

### Step 4 — Wire the route in `webapp/js/app.js`
Add one line to `ROUTES` in `webapp/js/app.js`:
```js
const ROUTES = {
  "/": () => import("./screens/now.js"),
  "/breathe": () => import("./screens/breathe.js"),
  "/rhythm": () => import("./screens/rhythm.js"),
  "/lab": () => import("./screens/lab.js"),
  "/band": () => import("./screens/band.js"),
  "/kit": () => import("./ui/kit.js"),
};
```
URL deep links will then work automatically via `#/band`, `#/band?sample=1`, and `#/band?motion=reduce`.

### Step 5 — Add the navigation tab in `webapp/index.html`
Per `webapp/DESIGN.md`, the nav bar supports up to 6 destinations; keep the label to 7 letters or fewer (e.g., `Export` or `Band`):
```html
<a class="nav__item" href="#/band" data-route="/band">
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
    <path d="M12 15V4m0 0-4 4m4-4 4 4M4 15v4h16v-4"/>
  </svg>
  <span>Export</span>
</a>
```

### Step 6 — Optional app integration touches
- **Shared thresholds:** `screen.js` already checks `ctx.state?.thresholds` and forwards `arousal_step_bpm` and `rhythm_learned` to the worker so the grafted screen stays in lockstep with `state.json`.
- **Receipt drawers:** When running inside the main app (where `evidence.json` is loaded), you can optionally append `receiptTab("breath")`, `receiptTab("rhythm")`, and `receiptTab("pacer")` into the section caveat strips of `buildBreathing()`, `buildRhythm()`, and `buildRecordings()`.
- **Network proof inside the SPA:** Because `app.js` calls `GET data/*.json` and `GET api/health` on boot (and `POST api/sync` only if the user clicks Sync), `createNetTracker()` takes its baseline **after** the screen mounts and worker warmup completes (`markReady()`), so dropping a file inside `#/band` still proves **0 network requests during read & score** and **0 requests after screen ready**. Keep `preload` links for `js/sb/rhythm_learned.js` and `js/sb/models/rhythm_model.js` if you want boot warmup to be even faster.

---

## 3. Important Engineering & Scientific Guardrails Preserved

1. **Zero network requests on user file drop:** On boot, `screen.js` sends a 1-line silent warmup (`id: 0`) to `exportlab_worker.js` so `exportlab.js`'s lazy `import("./rhythm_learned.js")` and `models/rhythm_model.js` (218 KB) finish downloading *before* `net.markReady()` seals the `Performance API` baseline. Afterwards, dropping any user CSV triggers **0** entries in `performance.getEntriesByType("resource")`.
2. **Filename privacy:** Sensor Bio exports are named `raw_bbi_temperature\<user id>.csv`. `safeFileLabel()` detects opaque hex/UUID/numeric stems and replaces them on screen with `band-export.csv` so a judge's user id is never echoed onto a projector. `exportlab.js` itself only counts `user_id` values and never returns them.
3. **Required wording & refusals:**
   - Arousal flags from a raw export alone are explicitly labelled **"heart-rate steps (sleep and movement not known)"** with the warning that every worn reading is scored as awake and still; neither the "while you were still" wording nor the 5%-of-rest rate is reused.
   - Breathing rate explicitly states **"Breathing rate while asleep is not known"** (`meta.sleep_known: false`, `asleep readings: null`) in an ink-black refusal block beside what *is* known instead (all-worn median, middle half, and histogram), plus the `RESULTS.md` caveat.
   - Pacer session verdicts enforce the strict `n_pass >= out.thresholds.pacer_min_pass` (`4 of 6`) rather than `pacer_session`'s 3-of-6 `following` boolean, avoiding self-contradiction.
   - Rhythm keeps one uniform mark ("worn reading, sleep not known"), states that a quiet field is not reassurance and one reading is never an alert, and never says "detects" or "diagnoses".
4. **Hostile files:** Preflight + worker cover 0-byte empty files, header-only / temperature-only files, `.zip` archives, binary images/PDFs/executables, NUL-byte blobs, single-line blobs with no newlines, optical PPG CSVs, unrelated JSON/HTML, spreadsheet-rounded repeated timestamps (`1.79E+18`), and files above the 250 MB single-tab safety cap — plus `worker.onerror` recovery and an active `Cancel` button during long runs.
5. **Known upstream `_num.js` note:** `lib/_num.js` is kept as an exact unmodified copy of `features/js/_num.js`. As noted in `appdata/_feature_layer_report.json`, 1 of 2,516 wearer readings can trigger `hqr: too many iterations` in `breath_rate`; `exportlab.js` catches and counts it in `meta.input.score_errors` and `screen.js` displays any non-zero `score_errors` openly in Section 6 rather than hiding them. Apply the 2-line `hqr` fix to `features/js/_num.js` and `webapp/js/sb/_num.js` once the module owner approves.
6. **Headless virtual-clock compatibility (`shot.py` without `--live`):** Under stock Chrome `--virtual-time-budget`, virtual timers finish before a background Worker completes CPU scoring. `screen.js` hooks `motion.onSettle()` (which only fires when Chrome draws `< 3` frames in 500 ms) to finish `?sample=1` in-page using the exact same `parse_export` + `run_export` functions from `exportlab.js`. In real browsers and `--live` captures, all parsing and scoring always run off the main thread in `exportlab_worker.js`.
