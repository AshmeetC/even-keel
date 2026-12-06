# Even Keel design system: HEAT POSTER

**Concept.** Even Keel is a printed poster that moves: warm bone paper, enormous condensed black type, and one loud block of saturated heat color per section, drawn from the wearer's own data. Proof is a literal till receipt (mono type, torn edges, a grade stamp) lying on that paper.

Rules that make it this and not a dashboard: no grey, no rounded cards, no soft grey shadows, no hairline charts. Everything is cut square, ruled with 3px ink, and either flat paper or a solid color field.

## Color (css/tokens.css)
| Token | Hex | Use |
|---|---|---|
| `--paper` / `--paper-hi` / `--paper-lo` | #F2E8D3 / #FBF5E6 / #E6D9BE | page / lifted control / recess and "no readings" |
| `--receipt` | #FFFCF2 | till paper only |
| `--ink` / `--ink-2` / `--ink-3` | #0C0A08 / #3B3328 / #5F5444 | text and rules; `--ink-3` (6.2:1) is the lightest text allowed |
| `--on-ink` / `--on-ink-2` | #FBF5E6 / #CFC3AA | text on black blocks |
| `--heat-deep, -blue, -violet, -pink, -red, -orange, -yellow, -pale` | #101C7A #1F3FE0 #8A2BD1 #E0218A #FF3D2E #FF8A1F #FFD21F #FFF8D6 | the heat scale, and the only colors |
| `--stamp-held` / `--stamp-weak` / `--stamp-stopped` | #0B6B41 / #8F5200 / #C8170F | grade stamps and receipt-tab grades only |

**Heat is data first.** `js/ui/heat.js` pins each stop to a heart rate (40, 50, 58, 65, 73, 82, 95, 120 bpm), so sleep is blue, the waking day pink to orange, exertion yellow, and a color means the same heart rate on every screen. Use `heat(bpm)`, `heatRGB`, `heatLUT`, `heatGradient(dir)`, `inkOn(bpm)`, `heatFromRR(ms)`. As flat blocks, give each section one tone on purpose (Now uses blue, pink, yellow for the three ranges, orange for Tonight, blue for breathing, black for a refusal). Text on blue or black is `--on-ink`; on pink, red, orange, yellow it is `--ink`. Never violet as a block, never a gradient outside the heat map and its legend.

## Type
- Display `--font-display`: Archivo variable (local), always condensed (`font-stretch` 62 to 75%), weight 800 to 900, upper case. Falls back to Bahnschrift. Used for h1 to h3, numerals (`.num`), nav, buttons.
- Text `--font-text`: Atkinson Hyperlegible (local), sentence case. Mono `--font-mono`: Inconsolata (local): receipts, axis ticks, `.micro` captions.
- Scale: `--fs-mega` (the one hero numeral, 152 to 336px), `--fs-num` (section numerals), `--fs-1` (section titles, 44 to 100px, line-height 0.86), `--fs-hero` (h1), `--fs-2` (h3), `--fs-3` body 17/18px, `--fs-4` `.small`, `--fs-5` `.micro`.
- Numerals are the heroes: every section leads with one number set in `.num` at `--fs-num` or larger, unit in `.unit`.

## Space, shape, depth
- Space `--s1..--s9`: 4 8 12 16 24 32 48 72 112. `--gutter` 20 (phone) / 40 (laptop). Sections are separated by a 3px ink rule (`.section`).
- Radius 0 everywhere; circles only for dots and the slider thumb.
- Depth is printed, not blurred: `--e-print` (5px 5px 0 ink) under color blocks; paper slips use two `drop-shadow`s (a hairline plus a hard 3 to 5px offset); the map's land has a hard offset shadow and hillshade. `body::after` multiplies one tiled grain over the whole page: keep it.

## Motion (js/ui/motion.js; tokens `--ease-out`, `--ease-in-out`, `--ease-drawer`, `--ease-overshoot`, `--t-press` 120, `--t-fast` 180, `--t-move` 260, `--t-sheet` 460, `--t-enter` 700)
| Effect | Where | How |
|---|---|---|
| Mask rise | hero numeral | CSS `num-rise` 760ms `--ease-out` from first frame; the value is in the markup |
| Print wipe (mask transition) | map fill, charts | `animate(el, clip-path inset)` 1050ms, or `wipe(el, {duration})` |
| Line draw | contour lines, low to high | `pathLength=1` + `stroke-dashoffset`, 1150ms each, 70ms stagger |
| Light sweep, ripple | living map | CSS loops `thermal-sweep` (11s) and `thermal-ripple` (4.2s), paused off screen |
| Receipt print, typewriter | slip, receipt body | `steps()` clip-path; `typewriter(el, text, {delay, cps})` |
| Stamp (overshoot) | grades | scale 1.8 to 1, `--ease-overshoot` 260 to 300ms |
| Block and mark entrance | each section's one visual | add class `reveal`, call `reveal(el)`; CSS decides (rise 18px, bars grow, dots pop) |
| Count-up | optional | `countUp(el, value)`: writes the true value first, then runs up from 60% of it |
| Press | every control | `:active` translate(2px, 2px) or scale .97, 120ms |
First three seconds on Now: 0ms numeral rises; 80ms fill prints across; 300ms coast and 520ms+ lines draw; 1900ms slip prints; 2050ms latest marker pops and ripples; 2500ms the slip's last line types. Text is never delayed.
Rules: transform, opacity, clip-path (line draw is the one paint exception, once). Hover only inside `@media (hover: hover) and (pointer: fine)`. `html[data-motion="reduce"]` (system setting, `?motion=reduce`, or no frames being drawn) shows everything settled: check `motion.reduced` before any hand-written loop. `motion.onSettle(fn)` runs if frames stop (headless capture, background tab), and `#/?t=1200` holds every animation at 1.2s for review.

## Layout
- **390**: `.bar` (brand, last reading), one column, 20px gutter, black bottom tab bar (62px plus safe area, current tab yellow). Now: numeral row, h1, then the map with days across and hours down, bleeding off the right edge.
- **1440**: `.bar` is the navigation (current section a black block). Use the whole width, no max-width: Now's hero is words (300px+) beside a map sized from the viewport height; section heads are `.now-head` (title 1.5fr, lede 1fr); bodies are 2 or 3 columns divided by 3px rules. Breakpoints: 720 (map orientation), 1024 (bar nav, columns).
- Skeleton: `.screen` (made by the router) > `header.screen__head` (h1 `tabindex="-1"`, one lede) > `section.section` blocks, each starting with an h2.

## Components (class names are the contract)
| Component | Markup / call |
|---|---|
| Thermal map | `thermalMap({grid, transpose, step, rowLabel, colLabel, rowTicks, colTicks, describe, mark, gapLabel, gapAt, inset, select, intro, label})` -> `{el, select(r, c), destroy()}` (js/ui/thermal.js). `largestEmptyRect(grid)` -> `{r, c, rows, cols}`. Field maths: `smoothField(grid, k)`, `contourLines(grid, level)`, `SEA` (js/ui/contour.js) |
| Heat legend | `.legend-heat` > `span`, `.legend-heat__bar`, `.legend-heat__ticks > span[style=left]` |
| Receipt tab | `receiptTab(key, {label})` -> `button.receipt-tab`; put it in `<div class="claim">` after the sentence it proves |
| Receipt | `openReceipt(key)`, `buildReceipt(key)` -> `article.receipt`, `receiptEntries()`, `findReceipt(key)` (js/ui/receipt.js). Keys: pacer, breath, breath-learned, arousal, rhythm, baseline, bursts, neg-heart-whatif, neg-night-breathing, neg-life-events, fingerprint |
| Stamp | `stamp(gradeOrKey, {small})` -> `span.stamp[data-grade]`; add `.stamp--xl` for a section-size stamp; set `--stamp-bg` on a dark parent. `gradeFor(key)` |
| Sheet | `openSheet(node, {label, onClose})` -> `{close(), el}`; `data-sheet-grab`, `data-sheet-close` |
| Range bar | `rangeBar({label, unit, decimals, tone: "blue"|"pink"|"yellow"|"orange", usual: {value, lo80, hi80}, points: [{value, date, expected}]})` -> `div.rangebar.reveal`, then `reveal(el)` |
| Buttons, chips | `.btn`, `.btn--quiet`, `.btn.is-busy`; `.chip`, `.chip--sim` (anything simulated or replayed must wear `.chip--sim`) |
| Slider | `input.slider[type=range]`, set `--fill` to the percentage |
| Readout | `tip.show(nodes, clientX, clientY)`, `tip.hide()` (js/ui/tooltip.js) |
| Color block | pattern, not a class: background one heat tone, `box-shadow: inset 0 0 0 3px var(--ink), 7px 7px 0 var(--ink)`, a `.num` inside (see `.now-tonight__block`, `.now-breath__block`) |
| Refusal | `section.now-refusal` > `.now-refusal__stamp` + `.now-refusal__words`: black, with a `.stamp--xl` |
| Placeholder | `div.empty` (black block, yellow print shadow) |
Helpers: `h(tag, attrs, ...kids)`, `s(tag, attrs, ...kids)` (dom.js); `fmt.*` (format.js: every number goes through it); `scaleLinear, extent, pad, niceTicks, linePath, areaPath, quantile, median, histogram, autosize` (chart.js); `animate, wipe, typewriter, motion` (motion.js); `reveal` (reveal.js); `countUp` (countup.js).

## How to draw a chart in this language
1. Size it with `autosize(el, width => svgNode)` so text keeps its true size; build marks with `s()`.
2. Structure in ink: `.chart__axis` (2.5px baseline), `.chart__grid` (dotted, few), `.chart__tick` and `.chart__label` (mono).
3. One solid block of heat color for the range or the group that matters: `.chart__band` (yellow by default; set `fill` per section). Never hatching, never transparency.
4. Data in ink on top: `.chart__line` 4px, `.chart__dot` r 6 or more with a paper ring; bars are solid with a 2px ink stroke. The selected mark turns red or yellow and grows.
5. One printed value where it matters (a `.num` beside the chart), a readout line with `aria-live`, a text alternative (`role="img"` + `aria-label`, or an `.sr-only` list), arrow keys on anything pointer-driven.
6. Entrance: add `reveal` to the chart's main mark or container and call `reveal(el, {onIn})`; draw lines with `wipe()`, grow bars with `transform: scaleY` from the baseline.
7. Gaps stay paper: never interpolate across missing readings (`smoothField` masks them; `linePath` breaks on null).

## How to add a screen
1. Replace `js/screens/<name>.js` (routes are in `ROUTES` in js/app.js: `/`, `/breathe`, `/rhythm`, `/lab`). Export
   `export default { title: "Breathe", css: "css/screens/breathe.css" /* optional, loaded before render */, render(root, ctx) { ...; return cleanup; } }`.
2. `ctx`: `state`, `evidence`, `program` (the three JSON files, already loaded), `path`, `query` (object from `#/path?key=value`), `setQuery(patch)` (updates the URL without re-rendering: call it whenever the user changes a state worth linking), `navigate(path, query)`, `motion`, `api` (`{available, busy}`), `fresh` (`{lastMs, stale, ago, built}`).
3. Read initial state from `ctx.query` so every state is reachable by URL (Now: `?cell=2026-11-25T14`, `?hours=7.5`; everywhere: `?receipt=<key>`, `?motion=reduce`, `?t=<ms>`).
4. Return a cleanup function that stops observers, timers and animations (push the functions `reveal()` and `autosize()` return).
5. Compose: `header.screen__head`, then `section.section` blocks. Give each section one number, one color block or one chart, and one claim with its receipt tab. Compute with `js/sb/*`; never hard-code a value.

## Seeing it
`tools/shot.py URL OUT.png --w 1440 --h 900 --scale 1 --wait 6000`. At 520px and wider it uses Chrome's virtual clock, which draws no frames: the app detects that and shows its settled state. Below 520px, or with `--live`, it drives Chrome over the debugging port with an exact viewport and real time, prints script errors, and can catch an entrance mid-way (`--live --wait 1200`).
