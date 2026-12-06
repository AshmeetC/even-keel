# Signature Lab Prototypes — Integration Notes

Three self-contained, deterministic signature prototypes live under `webapp/proto/signature/` and are served at `http://127.0.0.1:8770/proto/signature/`:

1. **`seal.html`** — 24-Hour Heart Seal (radial notary stamp / vinyl label in `#0C0A08` ink and `#FF3D2E` heat red).
2. **`barcode.html`** — Fortnight Barcode (EAN-style thermal strip printed at the foot of a till receipt).
3. **`glyph.html`** — Range Monogram (Swiss geometric square mark built from the usual ranges, legible at 48 px and 600 px).

Each file fetches `/data/state.json` and `/data/evidence.json` at runtime, draws deterministically from `hr_grid`, `nights`, and `readings` (zero `Math.random()`), displays the Fingerprint finding with its 95% interval and chance level (`0.94 [0.81, 1.00]`, chance `0.125`, `8 people`, `p 0.0001`), and proves sensitivity to the data against three deterministic `PERTURBED` datasets (`Early riser`, `Higher baseline`, `Flat & fragmented`) using the exact `personal_baseline` formula from `webapp/js/sb/baseline.js`.

All three prototypes share the same FNV-1a checksum (`signatureCode(state)`) over `hr_grid`, `nights`, and `readings`, so the wearer and all three perturbed variants produce identical codes across all three views (`EK-164391`, `EK-5AACA5`, `EK-DAB253`, `EK-A20D63` on the current snapshot).

---

## What each prototype encodes

- **Seal (`seal.html`)**: The red ring plots your 24-hour heart rate around the clock (midnight at the top), inner arcs trace each night's sleep timing and HRV, hub ticks count sleeping breaths per minute, and rim notches mark flagged reading hours.
- **Barcode (`barcode.html`)**: Each column is one day: bar height is two-hour heart rate, thin and thick bars separate sleeping from waking readings with red top pips for flagged steps, and lower bricks record sleep length and HRV.
- **Glyph (`glyph.html`)**: The cross-beams shift with your 24-hour heart-rate cycle, the blue, pink, and yellow chambers cut your usual ranges for resting heart rate, HRV, and sleep score, and the paper bars count sleeping breaths per minute from your readings.

---

## How to graft each into `webapp/js/screens/lab.js`

Currently, `webapp/js/screens/lab.js` (Chapter 5, `function signature(ctx, off)`, lines 381–417) imports `signatureMark` from `./lab/signature.js` and calls:

```js
const made = signatureMark(ctx.state.hr_grid);
```

Because all three prototypes read `hr_grid`, `nights` (and `usual_range`), and `readings`, grafting any of them starts with passing the full `ctx.state` object instead of only `ctx.state.hr_grid`:

```js
const made = signatureMark(ctx.state);
```

Reuse existing app helpers (`s` from `../../ui/dom.js`, `fmt` from `../../ui/format.js`, `median` / `quantile` from `../../ui/chart.js`) when moving the generator function into `webapp/js/screens/lab/signature.js` to avoid duplicating math helpers.

---

### Option 1: Grafting `seal.html` (drop-in circular replacement)

`sealMark(state, { size = 640, compact = false, uid = "lab-seal" })` is the cleanest drop-in fit for the existing `.lab-sig__disc` slot in `lab.js` / `lab.css`.

1. **Module (`webapp/js/screens/lab/signature.js`)**:
   - Export `sealMark(state, { size = 640, compact = false, uid = "lab-seal" } = {})` (or replace `signatureMark` directly with it).
   - Swap `svgEl(...)` calls for `s(...)` from `../../ui/dom.js`, `fmtDayShort` for `fmt.dayShort`, and `median` / `quantile` for imports from `../../ui/chart.js`.
   - Keep the SVG self-contained: it uses only `#0C0A08`, `#FF3D2E`, `#FBF5E6`, `#F2E8D3`, `#5F5444`, `#CFC3AA`, and `var(--font-display)` / `var(--font-mono)`.
   - Guard `<defs>` `<path id="${uid}-top">` and `<path id="${uid}-bot">` with a unique `uid` so re-renders or multiple instances never collide.
2. **Screen (`webapp/js/screens/lab.js`, lines 381–392)**:
   - Change `signatureMark(ctx.state.hr_grid)` to `sealMark(ctx.state, { size: 640, uid: "lab-seal" })`.
   - Update `aria-label` and `<figcaption>` to use `made.code`, `made.minHr`, `made.maxHr`, `made.troughH`, `made.peakH`, `made.nightsCount`, and `made.totalFlags` with the one-sentence seal description.
   - Note: `sealMark` already puts `role="img"` and a complete `aria-label` on the `<svg>`, so drop `role="img"` on the outer `.lab-sig__disc` wrapper (or keep `aria-hidden="true"` on the SVG and set `aria-label` on `.lab-sig__disc`, matching existing `lab.js` conventions).
3. **Styles (`webapp/css/screens/lab.css`, lines 322–338)**:
   - The existing circular iris reveal on `.lab-sig__disc` (`clip-path: circle(0% at 50% 50%)` -> `circle(76% at 50% 50%)`) works out of the box with the circular notched seal.
   - Consider switching `.lab-sig__block` background from `var(--heat-pink)` to `var(--heat-red)` (keeping `color: var(--ink)`) so Chapter 5 obeys the HEAT POSTER one-heat-color-per-section rule alongside the vermilion seal.
   - Delete the old spiral-specific `.lab-mark__*` rules if replacing the spiral completely.

---

### Option 2: Grafting `barcode.html` (receipt-foot signature + Lab proof)

`barcodeMark(state, { width = 450, height = 148, showDayTicks = false })` can graft into **two** places: Chapter 5 of `lab.js`, and the foot of every till receipt in `webapp/js/ui/receipt.js`.

1. **Module (`webapp/js/screens/lab/signature.js` or `webapp/js/ui/barcode.js`)**:
   - Export `barcodeMark(state, { width = 450, height = 148, showDayTicks = false } = {})`.
   - Swap `daysBetween` and `fmtDayShort` for `fmt.daysBetween` and `fmt.dayShort` from `../../ui/format.js`, and `svgEl` for `s`.
   - Return `{ el, code, digits, activeDays, totalDays, nightsCount, totalFlags, first, last }` or `null` when `state.hr_grid.days` is empty.
2. **Screen (`webapp/js/screens/lab.js`, lines 381–392)**:
   - Render the Fingerprint receipt slip (`buildReceipt("fingerprint")` or a compact printed till slip with `.lab-rcpt__paper` styling) in `.lab-sig__mark`, with `barcodeMark(ctx.state, { width: 450, height: 148 })` printed at its foot, plus an optional enlarged strip (`showDayTicks: true`) underneath.
   - In `webapp/css/screens/lab.css`, replace `.lab-sig__disc`'s circular `aspect-ratio: 1; clip-path: circle(...)` with a receipt-printer vertical wipe (`clip-path: inset(0 0 100% 0)` -> `inset(0 0 0 0)` with `steps(14, end)`, matching `.lab-rcpt__paper` on line 145).
   - Switch `.lab-sig__block` background to `var(--heat-yellow)` (or keep black-and-receipt paper) so red flagged-reading pips in the barcode do not clash with pink.
3. **Bonus graft — real till receipts (`webapp/js/ui/receipt.js`, lines 52–61 & 107)**:
   - `receipt.js` already holds module-scoped `STATE` (set by `initReceipts({ evidence, state })` on line 15) and renders a decorative CSS mask `barcode(code)` on line 107.
   - Replace `barcode(code)` with `STATE?.hr_grid?.days?.length ? barcodeMark(STATE, { width: 400, height: 136 }).el : barcode(code)` so **every receipt in the entire app** carries the wearer's real fortnight barcode at its foot.

---

### Option 3: Grafting `glyph.html` (600 px poster mark + 48 px app emblem)

`glyphMark(state, { uid = "lab-glyph" })` works both as a monumental 600 px poster block in `lab.js` and as a 48 px identity badge anywhere in the shell.

1. **Module (`webapp/js/screens/lab/signature.js` or `webapp/js/ui/glyph.js`)**:
   - Export `glyphMark(state, { uid = "lab-glyph" } = {})`.
   - Import `personal_baseline` from `../../sb/baseline.js` as fallback when `state.usual_range` is absent, and `median` / `quantile` from `../../ui/chart.js`.
   - Always pass distinct `uid` strings (`"lab-glyph-600"`, `"lab-glyph-48"`, `"bar-glyph"`) because the SVG uses `<clipPath id="${uid}-c1..c4">` inside `<defs>`.
2. **Screen (`webapp/js/screens/lab.js`, lines 381–392)**:
   - Call `const made = glyphMark(ctx.state, { uid: "lab-glyph" });`.
   - Render `made.el` inside a square container (up to 600 px) without a redundant dark offset shadow (the monogram already has a 5-unit solid `#0C0A08` perimeter border; a black box-shadow creates uneven edge thickness).
   - Optionally place the 48 px scale proof (`glyphMark(ctx.state, { uid: "lab-glyph-48" })`) in the `<figcaption>` row so visitors see it works as both poster and icon.
3. **Styles (`webapp/css/screens/lab.css`, lines 322–324)**:
   - Change `.lab-sig__disc` reveal from `clip-path: circle(...)` (which clips square corners during transition) to a sharp print wipe: `clip-path: inset(0 100% 0 0)` -> `clip-path: inset(0 0 0 0)` with `transition: clip-path 900ms var(--ease-in-out)`.
   - Pair `.lab-sig__block` with `var(--heat-blue)` (`color: var(--on-ink)`) or `var(--ink)` (`color: var(--on-ink)`) so the blue/pink/yellow monogram sits beside a strong, unified heat block rather than repeating pink.
4. **Bonus graft — 48 px bar emblem (`webapp/js/app.js`)**:
   - After `state.json` loads, a 30 px or 48 px `glyphMark(state, { uid: "nav-glyph" })` can sit cleanly beside the wearer's sync readout or inside the Lab chapter index with zero loss of clarity (minimum SVG stroke/bar is 5 units on a 120-unit grid = 2 CSS px at 48 px).

---

## Recommendation for the 3-minute pitch

- **Strongest visual tie to the product thesis ("shows its receipts")**: **`barcode.html`** — printing the wearer's fortnight right at the foot of the Fingerprint till receipt turns an existing UI surface (`receipt.js`) into a biometric artifact without inventing a new metaphor.
- **Strongest standalone poster centerpiece on a 1440×900 projector**: **`seal.html`** for immediate physiological readability (you can point at the 4 AM–1 PM sleep bay and evening heart-rate crest), or **`glyph.html`** if you want one mark that doubles as a crisp 48 px wearer badge across screens.

---

## Visual iteration log & honest caveats

- **Round 1 -> Round 2**: Fixed clock-label collisions at 6 AM / 6 PM on `seal.html` by widening the clock band and rotating labels tangentially; tightened heart-rate radial scale to `44–98 bpm` and added vinyl groove guides and peak/trough markers; separated date labels and red flag pips on `barcode.html`, tightened bar scale to `42–96 bpm`, and added an EAN-style Week 1 / Week 2 twin center guard; removed the uneven black drop shadow around the black-framed `glyph.html` monogram, fixed `Early Riser` yellow-chamber circle clearance, and expanded the 48 px proof strip across paper, yellow tab, and dark bar contexts.
- **Round 2 -> Round 3**: Tightened vertical hero proportions on `barcode.html` so the enlarged strip fits completely above the fold at 1440×900 (and put the till receipt first on 390×844 phone screens); aligned perturbation data filtering (`Flat & fragmented` drops those 3 days from `readings` too) so all four checksums match identically across all three files; centered the 2-bar breathing stack in Chamber 4 of `glyph.html`; removed repeated numbers inside proof blocks and chained status bullets.
- **What still falls short**:
  - **Time-zone alignment**: Hourly binning of `readings.t_ms` (for flag notches in `seal.html` and asleep/awake weights in `barcode.html`) uses `new Date(t_ms).getHours()` in the browser's local time zone, just like `now.js`'s latest marker. If the pitch laptop is set to a different time zone than the machine that ran `build_state.py`, `readings` flags can shift relative to `hr_grid`.
  - **Low-data / first-day edge cases**: All three marks require at least 3 populated hours in `hr_grid` (or 1 day for `barcode.html`) and fall back to defaults when `nights` is empty; they were verified on the current 14-day / 10-night snapshot and its three perturbations, not on a 1-day brand-new wearer snapshot.
  - **No entrance animation in the standalone prototypes**: The prototypes paint immediately in settled state (verified under both `--live` and Chrome virtual-clock `--screenshot` modes). When grafting into `lab.js`, wire into `reveal()` and respect `html[data-motion="reduce"]` as described above.
  - **Fixed physiological clamps**: Using fixed domains (`44–98 bpm` in `seal.html`, `42–96 bpm` in `barcode.html`, `38–72 bpm` / `35–130 ms` in `glyph.html`) is deliberate so different wearers shift visibly in absolute size and position, at the cost of clipping extreme outliers (e.g. >100 bpm resting average or >140 ms HRV).
