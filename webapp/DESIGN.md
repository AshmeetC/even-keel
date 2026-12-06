# Even Keel design system: THERMAL NIGHT

**Concept.** A deep blue-black night where the data is the only light: the heat ramp (indigo, violet, magenta, orange, yellow-white) glows out of the dark, and the hero is the wearer's fortnight as a thermal map with true contour lines. Proof is the counterpoint: warm thermal-printer paper (receipts, receipt tabs, stamps, refusals) printed over the dark interface, thermal paper against a thermal map.

Three materials, and nothing else:
- **Night** (page, `body`): never flat grey. Far-off fields of heat plus grain sit fixed behind everything (`body::before/::after`).
- **Glass** (`.panel`): dark molded panels with a hairline gradient edge, lit by the data inside them. Few and large; never a grid of identical cards.
- **Paper** (`.receipt`, `.receipt-tab`, `.stamp`, `.refusal`, `.now-slip`, `.on-paper`): warm, grainy, torn edges, monospace, real drop shadow.

## Tokens (css/tokens.css)
| Token | Value | Use |
|---|---|---|
| `--night-0..3` | #03040C #070918 #0C0F25 #161A3A | behind data / page / panel base / raised control |
| `--ink` `--ink-2` `--ink-3` | #F5F2FC #C3C0DE #9794BA | text; `--ink-3` (6.5:1) is the dimmest allowed |
| `--rule` `--rule-strong` | 14% / 30% lavender | hairlines, chart grid / axes |
| `--heat-0..6`, `--heat-ramp`, `--heat-ramp-up` | #2A2CC4 #5F2CE0 #B226C4 #F2357C #FF6B2C #FFB42E #FFF4BE | the light |
| `--glass`, `--glass-edge`, `--glass-blur` | gradients | panel fill, hairline edge, backdrop blur for floating chrome |
| `--paper` `--paper-2` `--paper-ink` `-2` `-3` `--paper-rule` | #F4EDDC #E8DEC8 #1B1930 #46425E #686380 | paper and its inks (`-3` is 4.9:1) |
| `--stamp-held/weak/stopped` | #0C7449 #8F5800 #C0281A | grades only, only on paper |
| `--ok` `--warn` | #57E3A4 #FFB42E | sync state dots only |
| `--grain` `--grain-soft` `--grain-ink` | inline SVG noise | map / panels / paper |

**Heat rule.** Cool is less, hot is more. On the map heat is heart rate on the fixed domain `HEAT_DOMAIN` = 45 to 105 bpm (`js/ui/heat.js`); values outside take the end colors and the legend says "or less / or more". On a chart the ramp runs along the value axis (`heatGradient()`), so it always points toward "more". Text is never heat-colored: text wears ink tokens. Dark on the map means no readings.

## Type
- Display `--font-display`: Archivo variable (local woff2; falls back to Bahnschrift, Segoe UI). Headings at width 104%, weight 640, tracking -0.03em.
- **Numerals are the heroes**: `.num` is Archivo condensed (width 72%), weight 760, tabular. `--fs-mega` (136 to 240 px) once per screen; `--fs-num` (60 to 100 px) once per section. Units use `.unit` inside `.num`.
- Text `--font-text`: Atkinson Hyperlegible (local). Mono `--font-mono`: Inconsolata (local, Consolas fallback), **paper only**.
- Scale: `--fs-1` 32..56 screen title, `--fs-2` 28..44 section heading, `--fs-3` 17/18 body, `--fs-4` 15/16 `.small`, `--fs-5` 13/14 `.micro`. Sentence case; upper case only on paper. No eyebrow labels.

## Space, radius, depth
- Space `--s1..--s9`: 4 8 12 16 24 32 48 72 112. Sections are `--s9` apart on a laptop, `--s8` on a phone. `--gutter` 20 / 48, content width `--wrap` 1296.
- Radius: glass `--r-glass` 26, controls `--r-ctl` 14 or `--r-pill`, paper `--r-cut` 2 with zigzag masks.
- Depth: `--e-glass` (panels), `--e-float` (chrome, tooltip), `--e-paper` (a `filter`, because paper is masked), `--glow-hot` (hover). Light comes from data: glow with `drop-shadow` on marks, bloom behind the map.

## Motion (js/ui/motion.js, tokens `--ease-*`, `--t-*`)
| Effect | Where | How |
|---|---|---|
| Mask reveal | heat spreads from the latest reading | `animate(el, clip-path circle)`, 1500 ms, cubic-bezier(.3,.7,.2,1) |
| Line draw | contour lines, low levels first; a chart line on reveal | `run()` on canvas, 320..2900 ms; `wipe(path)` 1100 ms `--ease-in-out` |
| Count-up | the hero numeral | `countUp(el, v, {duration: 950})`; the element already holds the real value |
| Print (steps) + typewriter | slip, receipt body, refusal | CSS `steps()` 720..850 ms; `typewriter(el, text)` |
| Overshoot | stamp, range-bar dots | `--ease-overshoot`, 280..460 ms |
| Light sweep | once across the map at 1.75 s | `.thermal__sweep`, 1300 ms |
| Ripple, bloom, breathing rings | the latest reading; the map; the wearer's own breathing pace | CSS loops, opacity and scale only |
| Parallax | lines against field (pointer), map against words (scroll) | rAF, transform only, fine pointers / laptop |
| Rise | a panel entering view | `.reveal-rise` + `reveal(el)`, 620 ms `--ease-out` |
| Press / sheet | every control / receipts | scale .97 in 120 ms / `--ease-drawer` 480 ms in, 300 ms out, drag 1:1 |

First three seconds on Now: numeral and words are there at first paint (count 0.15..1.1 s); heat spreads 0..1.5 s; lines draw 0.3..2.9 s; labels fade 1.1 s; slip prints 1.25..2.1 s and types its line 2.15..3.0 s; sweep 1.75..3.05 s; then only the ripple, the bloom and pointer parallax live on.
Rules: transform, opacity, clip-path only. Hover only inside `@media (hover: hover) and (pointer: fine)`. Headings and body text never move. Slider values update instantly. Reduced motion (`prefers-reduced-motion` or `?motion=reduce`) sets `html[data-motion="reduce"]`: everything is in its final state, loops stop; the helpers handle it, so check `motion.reduced` before any hand-written loop.
**Settle.** One-shot entrances must not be the only way to reach the final state. `animate()`, `run()`, `countUp()`, `typewriter()` finish by timer; `reveal()` adds `.is-settled` 1.6 s after `.is-in`; `app.js` adds `.is-settled` to `.screen` 3.3 s after render; `openSheet()` does the same for sheets. List every new CSS entrance under the SETTLE block at the end of components.css. Never hide an element with `clip-path` on itself and then `reveal()` it (it never reports as in view): clip a child or `::before`.

## Layout
- **390 px.** Brand and sync pill float over the top of the screen (`.bar`, absolute); `.nav` is a floating glass tab bar fixed at the bottom (4 tabs, 44 px targets, safe-area aware). One column. A full-bleed block is a direct child of `.screen` with class `bleed`; every other child is centered at `min(--wrap, 100% - 2 gutters)`. Now hero: map from the top bar down (16 rows of about 29 px), numeral overlapping its dark lower-left, then reading time, title, key, slip.
- **1440 px.** No sidebar: three floating glass pills (brand, nav, sync) fixed over the page. The Now hero is the whole first viewport (`100svh`); words, key and slip sit along its bottom. Sections use two columns (`5fr 7fr`, gap `--s8`): words left, glass panel right; wide instruments span both.
- Screens that are not full-bleed start with `.screen__head` (it clears the bar).

## Components (class = contract)
| Class | What | JavaScript |
|---|---|---|
| `.thermal` | lit heat field + contour lines + readout | `thermalMap({rows, days, step, unit, latest: {r, x, value}, select: {r, c}}) -> {el, select(r, c), destroy()}` (ui/thermal.js); set `--map-top` / height on `el` |
| `.panel` (`.panel--pad`) | glass surface (`.window` is an alias) | none |
| `.receipt-tab` | paper tab that opens a receipt | `receiptTab(key, {label, onOpen})` |
| `.receipt` in `.sheet` | the printed proof | `openReceipt(key)`, `buildReceipt(key)`, `findReceipt(key)`, `receiptEntries()`; `openSheet(node, {label, onClose})` |
| `.stamp` (`--sm`, `--xl`) | grade stamp, on paper only | `stamp(gradeOrKey, {small})`, `gradeFor(key)` (ui/grades.js) |
| `.refusal` (+ `.reveal`) | a stopped idea: paper, `.refusal__words`, `.refusal__mark` with a `.stamp--xl` and a tab | `reveal(el)` |
| `.rangebar` | usual 80% range with nights | `rangeBar({label, unit, decimals, usual: {value, lo80, hi80}, points: [{value, date, expected}]})` then `reveal(el)` |
| `.claim` | sentence + receipt tab | none |
| `.slider` | thermal range input; set `--fill` in % | native `<input type="range">` |
| `.chart` + `.chart__grid/axis/tick/label/line/line--glow/band/dot` | SVG chart furniture | `autosize`, `scaleLinear`, `extent`, `pad`, `niceTicks`, `linePath`, `areaPath`, `quantile`, `median`, `histogram` (ui/chart.js) |
| `.legend-heat`, `.chip` (`--fresh`, `--sim`, `--label`), `.btn` (`--quiet`), `.seg`, `.tip`, `.empty` | key, facts, controls, hover readout, placeholder | `tip.show(nodes, x, y)`, `tip.hide()` |
| `.reveal-rise`, `.reveal-fade` | one-shot entrances for panels / marks | `reveal(el, {threshold, onIn, settle})` |
Helpers: `h(tag, attrs, ...kids)` / `s(tag, attrs, ...kids)` (ui/dom.js, never innerHTML with data), `fmt.*` (ui/format.js: every number on screen goes through it), `heat(bpm)`, `heatRGB`, `heatAt(t)`, `heatFromRR(ms)`, `heatGradient([x1, y1, x2, y2], {from, to}) -> {url, node}`, `motion.reduced`, `animate`, `run(fn, totalMs)`, `wipe`, `typewriter`, `countUp`.

## Drawing a chart in this language
1. Put it in a `.panel`, in a `div.chart`; draw at real pixel size with `autosize(el, W => svg)` so text stays 13 px.
2. Grid and axes are hairlines (`.chart__grid`, `.chart__axis`); ticks `.chart__tick` in `--ink-3`.
3. The main line is light: `const g = heatGradient([0, bottom, 0, top])`, append `g.node` in `<defs>`, then `s("path", {class: "chart__line chart__line--glow", style: {"--line": g.url}})`. (CSS wins over a `stroke` attribute, hence `--line`.) Ranges are the same gradient as a soft area (`.chart__band`, `fill: g.url`), never hatching. Run the gradient along the value axis.
4. Points are dark dots ringed in ink (`.chart__dot`); the active one turns `--heat-6` (`.is-active`). Comparison marks are hollow shapes in `--ink-2`.
5. One strong idea per section; a numeral (`.num`, `--fs-num`) states the answer and the chart supports it. Give every chart an `aria-label` sentence with the numbers, keyboard stepping where points can be read, and a readout line (`aria-live`).
6. Entrance: `.reveal-rise` on the panel; optionally `wipe()` the line in `onIn`. Simulated data carries `.chip--sim`.

## Adding a screen
- File `js/screens/<name>.js`, default export `{ title, css?: "css/screens/<name>.css", render(root, ctx) { ...; return cleanup; } }`. Register the route in `ROUTES` in `js/app.js` (the four exist; replace the placeholder file).
- `root` is `div.screen[data-screen="/path"]`. Start with `header.screen__head > h1[tabindex=-1] + p`, then `section.section` blocks; use `bleed` for full-width blocks.
- `ctx`: `state`, `evidence`, `program` (the three JSON files, already loaded), `path`, `query`, `navigate(path, query)`, `setQuery(patch)`, `motion`, `api`, `fresh {lastMs, ageMs, stale, ago, built}`. Feature code is `js/sb/index.js`.
- URL states: `#/path?key=value`. Read `ctx.query` in `render`; when a control changes state the screen already shows, call `ctx.setQuery({key: value})` (no re-render; `null` removes the key). `?receipt=<key>` opens a receipt and `?motion=reduce|full` forces motion on any screen. Now uses `?hours=7.5` and `?cell=2026-11-25T14`.
- Return a cleanup function that stops observers, timers and loops (collect them in an `off` array as now.js does).
- Truth: every number comes from the three JSON files or is computed from them; health wording stays "flags a candidate", never "detects" or "diagnoses"; American spelling; no names.
- Look at it: `python tools\shot.py URL out.png --w 390 --h 844 --scale 2 --wait 6000` (under 500 px wide the tool shows the page through `tools/frame.html`, because Chrome cannot make a narrower window).
