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
| `--heat-deep, -blue, -violet, -pink, -red, -orange, -yellow, -pale` | #101C7A #1F3FE0 #8A2BD1 #EB3B9A #FF3D2E #FF8A1F #FFD21F #FFF8D6 | the heat scale, and the only colors. The data scale in heat.js keeps #E0218A at 65 bpm; the flat pink field is lifted to #EB3B9A so ink on it passes 4.5:1 |
| `--stamp-held` / `--stamp-weak` / `--stamp-stopped` | #0B6B41 / #8F5200 / #C8170F | grade stamps and receipt-tab grades only |

**Heat is data first.** `js/ui/heat.js` pins each stop to a heart rate (40, 50, 58, 65, 73, 82, 95, 120 bpm), so sleep is blue, the waking day pink to orange, exertion yellow, and a color means the same heart rate on every screen. Use `heat(bpm)`, `heatRGB`, `heatLUT`, `heatGradient(dir)`, `inkOn(bpm)`, `heatFromRR(ms)`. As flat blocks, give each section one tone on purpose (Now uses red for This morning, blue, pink, yellow for the three ranges, orange for Tonight, blue for breathing, black for a refusal; the sync band is yellow when out of date, black while running, blue when done, red when it failed). Text on blue or black is `--on-ink`; on pink, red, orange, yellow it is `--ink`. Never violet as a block, never a gradient outside the heat map and its legend.

## Type
- Display `--font-display`: Archivo variable (local), always condensed (`font-stretch` 62 to 75%), weight 800 to 900, upper case. Falls back to Bahnschrift. Used for h1 to h3, numerals (`.num`), nav, buttons.
- **Word spaces.** At 62 to 68% stretch with negative tracking the space between words nearly closes ("DRAWN ASLAND" reads as a typo on a projector). `--ws-display` (0.12em, tokens.css) puts it back: h1 to h3, `.display`, `.num` and the display classes listed in base.css carry `word-spacing: var(--ws-display)`, and it is inherited. **Any new class set in the display face adds `word-spacing: var(--ws-display)`** (or put it in base.css's list). Check before a pitch: walk every text node on the seven routes and list any element in Archivo below 80% stretch whose computed word-spacing is 0; the list must be empty. Long sentences (over about 60 characters) are never set in capitals in the display face: give them a short display lead and set the sentence in Atkinson.
- Text `--font-text`: Atkinson Hyperlegible (local), sentence case. Mono `--font-mono`: Inconsolata (local): receipts, axis ticks, `.micro` captions.
- Scale: `--fs-mega` (the one hero numeral, 152 to 336px), `--fs-num` (section numerals), `--fs-1` (section titles, 44 to 100px, line-height 0.9 so a comma never touches the line below), `--fs-hero` (h1), `--fs-2` (h3), `--fs-3` body 17/18px, `--fs-4` `.small`, `--fs-5` `.micro`.
- Numerals are the heroes: every section leads with one number set in `.num` at `--fs-num` or larger, unit in `.unit`.

## Space, shape, depth
- Space `--s1..--s9`: 4 8 12 16 24 32 48 72 112. `--gutter` 20 (phone) / 40 (laptop). Sections are separated by a 3px ink rule (`.section`).
- Radius 0 everywhere; circles only for dots and the slider thumb.
- Depth is printed, not blurred: `--e-print` (5px 5px 0 ink) under color blocks; paper slips use two `drop-shadow`s (a hairline plus a hard 3 to 5px offset); the map's land has a hard offset shadow and hillshade. `body::after` multiplies one tiled grain over the whole page: keep it.

## Motion (js/ui/motion.js; tokens `--ease-out`, `--ease-in-out`, `--ease-drawer`, `--ease-overshoot`, `--t-press` 120, `--t-fast` 180, `--t-move` 260, `--t-sheet` 460, `--t-enter` 700)
| Effect | Where | How |
|---|---|---|
| Mask rise | hero numeral | CSS `num-rise` 760ms `--ease-out` from first frame; the value is in the markup |
| Print wipe (mask transition) | charts | `wipe(el, {duration})` (clip-path inset) |
| Curtain (transform-only wipe) | map color, then coast and index lines, then fine lines | each layer sits in `.thermal__curtain` (overflow hidden); the curtain slides in from the edge while its content slides the opposite way by the same amount, so the content stands still and is uncovered. 1050 to 1250ms at 80, 300, 520ms. This replaced the `stroke-dashoffset` line draw, which repainted the SVG: frames drawn in the first 3 s of the entrance went from about 112 to about 144 of 180 in software-rendered headless Chrome (`#/?fps=1` writes the count to `<html data-fps>`) |
| Running stripes | sync in progress | CSS loop `sync-run`, linear, transform only; it shows work, never a percentage |
| Light sweep, ripple | living map | CSS loops `thermal-sweep` (11s) and `thermal-ripple` (4.2s), paused off screen |
| Receipt print, typewriter | slip, receipt body | `steps()` clip-path; `typewriter(el, text, {delay, cps})` |
| Stamp (overshoot) | grades | scale 1.8 to 1, `--ease-overshoot` 260 to 300ms |
| Block and mark entrance | each section's one visual | add class `reveal`, call `reveal(el)`; CSS decides (rise 18px, bars grow, dots pop) |
| Count-up | optional | `countUp(el, value)`: writes the true value first, then runs up from 60% of it |
| Press | every control | `:active` translate(2px, 2px) or scale .97, 120ms |
First three seconds on Now: 0ms numeral rises; 80ms color is uncovered left to right; 300ms coast and index lines follow; 520ms fine lines; 1900ms slip prints; 2050ms latest marker pops and ripples; 2500ms the slip's last line types. Text is never delayed.
Rules: transform, opacity, clip-path only (no paint exceptions left). Hover only inside `@media (hover: hover) and (pointer: fine)`. `html[data-motion="reduce"]` (system setting, `?motion=reduce`, or no frames being drawn) shows everything settled: check `motion.reduced` before any hand-written loop. `motion.onSettle(fn)` runs if frames stop (headless capture, background tab), and `#/?t=1200` holds every animation at 1.2s for review.

## Layout
- **390**: `.bar` (brand, "Newest reading / Fri Dec 4, 8 PM" on two lines, a 44px square sync button), one column, 20px gutter, black bottom tab bar (62px plus safe area, current tab yellow). Now: numeral row, h1, then the map with days across and hours down, bleeding off the right edge.
- **720 to 1023 (tablet)**: 32px gutter; the bar shows the strapline and the full sync line; the bottom tab bar stays (thumbs) but each tab is one line, icon beside label, divided by rules. Now: map with hours across, This morning rows three columns wide, range bars three across, Tonight and breathing two columns.
- **1440**: `.bar` is the navigation (current section a black block). Use the whole width, no max-width: Now's hero is words (300px+) beside a map sized from the viewport height; section heads are `.now-head` (title 1.5fr, lede 1fr); bodies are 2 or 3 columns divided by 3px rules. Breakpoints: 720 (map orientation, tablet), 1024 (bar nav, columns), 1280 (strapline and long sync line return).
- **Navigation: seven destinations in two groups.** The wearer's screens first: Now, Breathe, Rhythm, Nights. Then the proof: Your band (your own export, scored in the browser), Lab (what was tested and what failed), Bench (what is built but not yet tested). `.nav__item--proof` starts the second group with a printed rule (3px ink between the groups in the laptop bar; a yellow rule on the black tab bar), so seven tabs read as four and three. A destination is one entry in `ROUTES` (js/app.js: the module path, imported on first visit, retried twice on a failed fetch) plus one `<a class="nav__item" href="#/x" data-route="/x">` with a 24px stroke icon and a `<span>` label in index.html. At 390 seven tabs are 55px each, icon over an 11px label; "Your band" carries `.nav__long` and `.nav__short` ("Band") and shows the short one below 720. At 720 to 1023 each tab is icon over label. On a laptop the strapline gives way at five, and at 1024 to 1279 with seven the sync button becomes its icon. Keep labels to 7 letters, or give a short form. Not in the navigation: `#/kit` (shared patterns) and `#/cardcheck` (every receipt beside its signed card).
- Skeleton: `.screen` (made by the router) > `header.screen__head` (h1 `tabindex="-1"`, one lede) > `section.section` blocks, each starting with an h2.
- **Poster screen head** (the shared top for Breathe, Rhythm, Lab and the two to come): `screenHead({title, lede, kicker, stat: {value, unit, label, tone}})` from js/ui/screenhead.js -> `header.screen__head.screen__head--poster`: the title at up to 240px (titles over 9 letters get `.is-long`, up to 168px, and may wrap), the screen's one number in a `.screen__stat` block of heat color (`tone`: yellow, blue, pink, red, orange, ink), the lede beside it. Plain `header.screen__head` still works and is unchanged. See both at `#/kit`.

## Components (class names are the contract)
| Component | Markup / call |
|---|---|
| Thermal map | `thermalMap({grid, transpose, step, rowLabel, colLabel, rowTicks, colTicks, describe, mark, gapLabel, gapNote, gapAt, inset, select, intro, label})` (a band of two or more empty rows is lettered large, like a sea on a map, with `gapNote` as one small line above it) -> `{el, select(r, c), destroy()}` (js/ui/thermal.js). `largestEmptyRect(grid)` -> `{r, c, rows, cols}`. Field maths: `smoothField(grid, k)`, `contourLines(grid, level)`, `SEA` (js/ui/contour.js) |
| Heat legend | `.legend-heat` > `span`, `.legend-heat__bar`, `.legend-heat__ticks > span[style=left]` |
| Receipt tab | `receiptTab(key, {label})` -> `button.receipt-tab`; put it in `<div class="claim">` after the sentence it proves |
| Receipt | `openReceipt(key)`, `buildReceipt(key)` -> `article.receipt`, `receiptEntries()`, `findReceipt(key)` (js/ui/receipt.js). Keys: pacer, breath, breath-learned, arousal, rhythm, baseline, bursts, neg-heart-whatif, neg-night-breathing, neg-life-events, fingerprint. **Every receipt with a signed card prints its signature line** (`stampFor(cardStateFor(key))` from js/ui/cardcheck.js: "Signature checks out", the pinned key and SCHEMA.md's badge sentence; red when it fails; "cannot check in this browser" off localhost). **A receipt never prints a number its card does not carry**: the head count comes from the card's `n_people` for the first result (`headcountSentence(key)`, `cardHeadcount(key)`), final test first, validation named as the selection split; never `n_people_split`. Results print final test first. `sayEvidence(text)` is how any evidence.json sentence reaches the screen (American spelling; drops the Life events clause SCHEMA.md section 10 forbids) |
| Stamp | `stamp(gradeOrKey, {small})` -> `span.stamp[data-grade]`; add `.stamp--xl` for a section-size stamp; set `--stamp-bg` on a dark parent. `gradeFor(key)`. A grade that rests on validation alone (`pending: true` in grades.js: Personal baseline) also wears `pendingTag(key)` -> `span.stamp-pending` "Final pending"; receipt tabs add ", final pending" to the grade |
| Sheet | `openSheet(node, {label, onClose})` -> `{close(), el}`; `data-sheet-grab`, `data-sheet-close` |
| Range bar | `rangeBar({label, unit, decimals, tone: "blue"|"pink"|"yellow"|"orange", usual: {value, lo80, hi80}, points: [{value, date, expected, isNew}]})` -> `div.rangebar.reveal`, then `reveal(el)`. The range is one big printed block (150px tall from 340px wide, 112px below), nights are dots dodged into a small swarm, on the color or on the bare paper beside it; the newest carries a flag with its date and value; `isNew` nights are red. No axis line through the block, no median dash: it must not read as a box plot |
| Sync panel | `syncPanel(ctx)` -> `{el: section.syncpanel[data-phase=stale|fresh|busy|ok|fail], destroy()}` (js/ui/syncpanel.js). Says what a sync will do, shows a clock while it runs, then the outcome. Put it once on a screen and call `destroy()` in cleanup |
| Screen head | `screenHead({...})` (above) |
| Local store | `store.box(key, {version, fallback, migrate, max})`, `sessionLog`, `prefs` (js/ui/store.js, below) |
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
1. Replace `js/screens/<name>.js` (routes are in `ROUTES` in js/app.js: `/`, `/breathe`, `/rhythm`, `/nights`, `/band`, `/lab`, `/bench`). Export
   `export default { title: "Breathe", css: "css/screens/breathe.css" /* optional, loaded before render */, render(root, ctx) { ...; return cleanup; } }`.
2. `ctx`: `state`, `evidence`, `program` (the three JSON files, already loaded), `path`, `query` (object from `#/path?key=value`), `setQuery(patch)` (updates the URL without re-rendering: call it whenever the user changes a state worth linking), `navigate(path, query)`, `motion`, `api` (`{available, busy}`), `sync` (the same object as `api`, with more on it: see Sync), `fresh` (`{lastMs, heardMs, heardLabel, stale, ago, built, lastNight}`: `lastMs` is the newest scored reading to the minute; `heardMs`/`heardLabel` the newest hour with any heart rate on the map, e.g. "Fri, Dec 4, 8 PM hour", which is what the bar and the sync panel print; `ago` and `stale` follow `heardMs`; `built` is the snapshot time through `fmt.stamp`). A screen may scroll itself after render with `setTimeout`: the router calls `scrollTo(0, 0)` right after `render()`.
3. Read initial state from `ctx.query` so every state is reachable by URL (Now: `?cell=2026-11-25T14`, `?hours=7.5`, `?asof=night`, `?slip=footer`; everywhere: `?receipt=<key>`, `?motion=reduce`, `?t=<ms>`, `?sync=preview-busy|preview-ok|preview-new|preview-fail`, `?audit=1`, `?fps=1`, `?navtest=6`).
4. Return a cleanup function that stops observers, timers and animations (push the functions `reveal()` and `autosize()` return).
5. Compose: `header.screen__head`, then `section.section` blocks. Give each section one number, one color block or one chart, and one claim with its receipt tab. Compute with `js/sb/*`; never hard-code a value.

## Seeing it
`tools/shot.py URL OUT.png --w 1440 --h 900 --scale 1 --wait 6000`. Take pictures one at a time: parallel captures against the one local server can drop a module request (the router retries twice, then shows "This screen did not load"). Scrolled states (`?section=`) need `--live`. At 520px and wider it uses Chrome's virtual clock, which draws no frames: the app detects that and shows its settled state. Below 520px, or with `--live`, it drives Chrome over the debugging port with an exact viewport and real time, prints script errors, and can catch an entrance mid-way (`--live --wait 1200`).

## Sync (js/app.js, js/ui/syncpanel.js)
- The server is feature-detected after the first paint (`GET api/health`), so decide nothing about sync at render time: read `ctx.sync` when the user acts, and listen for `sync:change` on `document` (detail: the same object) to redraw.
- `ctx.sync`: `available`, `busy`, `phase` (`idle|busy|ok|fail`), `startedMs` (performance.now), `simulated`, `last` (`null | {ok, took_s, new_readings, new_nights, error, at_ms, simulated}`), `newNights` (dates the last sync added, e.g. `["2026-12-05"]`: mark those nights as new), `message` (one sentence), `run()`.
- A successful sync reloads the three JSON files and re-renders the current screen (scroll kept), so a screen needs no code to "come alive": it only has to read `ctx.sync.newNights` and `ctx.fresh`. A failed sync changes no data; the server's sentence is shown word for word.
- Any element with `data-sync-elapsed` has its text set to the seconds elapsed (`"6 s"`) four times a second while a sync runs.
- The bar shows it on every screen (`.syncbox[data-phase]`) as one line: "Newest reading Fri Dec 4, 8 PM", a date, never an age. "N hours ago" is said once, in Now's sync band; the snapshot time lives on the Lab tally and the sync band. After a sync the bar adds the short outcome ("Synced in 5 s. Nothing new from the band yet."), which may wrap to two lines and is never cut. On a rehearsal URL (`?sync=preview-*`) the button replays the preview and never calls the API. Now shows it large with `syncPanel(ctx)`.
- Pictures and rehearsal: `#/?sync=preview-busy|preview-ok|preview-new|preview-fail` runs the same code with a stand-in answer and no request; the panel and the bar (on every screen) wear `.chip--sim` "Simulated", and the bar reads "Simulated sync". `preview-new` marks the newest night already on file as new. Keep these off the projector.
- Stale and fresh are both designed: stale is a yellow band ("Newest reading 2 days ago") and Now's This morning says whose morning it really is; fresh is a quiet paper band.

## Now: This morning (js/screens/now.js `morning()`)
The newest night against `state.usual_range` (and `night.expected` when present, as a second sentence), one row per measure: a flag block (red with an arrow when outside the range, paper with two bars when inside), the value at numeral size, the plain-words verdict. Red means different, not better or worse, and the lede says so. "One thing worth doing" is one red block chosen by a rule printed inside the block, first line that fits wins: (1) newest night from before yesterday: sync first; (2) sleep score below the usual range after a short night: the fewest hours, in quarter hours up to `sleep_hours_cap`, at which `personal_baseline(nights, h).sleep_score.value` is back inside the range, with a button that sets the Tonight slider; (3) nothing outside: say so; (4) anything else: no suggestion, with the heart-measure refusal receipt. Never a claim or a forecast about heart measures. `#/?asof=night` shows it as it read on the morning after the newest night, labelled Replayed.
The map shows the newest 16 calendar days, so its 3:2 shape holds as nights arrive. While a band of days is empty the slip lies on that open paper and the band is lettered "NO READINGS" with its dates; once a sync fills it the slip moves to the colophon on a laptop and stays under the hero text on a phone (`#/?slip=footer` shows that).

## Local store (js/ui/store.js)
Namespaced `localStorage` (`evenkeel:<key>`), JSON in an envelope `{v, t, d}`, a version per box, and a 256 KB cap on the whole namespace. Nothing leaves the device.
- `sessionLog` (`breathe.sessions`, version 1, newest 200): `sessionLog.push({t_ms, dur_s, paced_bpm, n_pass, windows, following, source: "simulated" | "band"})`, `sessionLog.get()` (oldest first), `sessionLog.onChange(cb)` -> off. The Breathe screen owns the entry shape; keep `t_ms` and `source`, and show `source: "simulated"` entries with `.chip--sim`.
- `prefs` (`prefs`, version 1): one flat object. `prefs.update(p => ({...p, pace: 6}))`, `prefs.get().pace`.
- Your own box: `store.box("rhythm.seen", {version: 1, fallback: {}, migrate: (old, oldVersion) => next, max: null})` -> `{get, set, update, push, clear, onChange}`. `set` and `push` answer `false` when the value cannot be stored (over the cap, storage refused); `push` drops the oldest entries until it fits. A stored value with another version goes through `migrate`, or is replaced by the fallback.
- `store.persistent` is `false` when the browser refuses storage (the store then lasts for the visit: say so on screen); `store.usage()` -> `{bytes, cap}`; `store.clearAll()`.

## Measured access (js/ui/audit.js)
`#/?audit=1` measures the rendered page and writes `<html data-audit>` (read it with `tools/shot.py --live --dom`): every text whose contrast against its real background is under AA, every control under 44px, every control without a name, whether the page scrolls sideways, and the tab order. On Now at 390 and 1440: 122 and 126 texts measured, no AA failures (the one hit is a receipt tab whose paper is a pseudo-element, which the audit cannot see; its real contrast is ink on `--receipt`), no unnamed controls, no sideways scroll. Receipt tabs are 44px tall and reach 54px through their `::after` hit area. Tab order on Now: skip link, brand, the tabs, sync, map, slip, sync panel, This morning action and receipt, the three range bars, Tonight slider, receipts, breathing nights. Text over the map canvas, gradients and SVG shapes is not measured (it is counted as skipped): check those by eye.

## Lab (js/screens/lab.js, css/screens/lab.css, lab-chapters.css)
Chapters in order: the evidence wall (blue), Signed cards (yellow), What failed (black), The method (yellow block), The signal path, The signature (pink), The privacy study, Checking the long view. Extension chapters plug in through `js/screens/lab/ext.js` and arrive after their data loads; the Lab re-scrolls to a linked chapter when one arrives above it.
- **Evidence wall** hangs only the five methods the app shows (pacer, breath, rhythm, baseline, arousal), one row of five from 1300px, each with its first two results (plain names from `PLAIN` in lab/interval.js), "N more results on the full receipt", the first sentence of its caveat, its signature line and a Full receipt tab. The other kept methods stay on the hero's till roll.
- **What failed** leads with the one we wanted most: the night breathing-events screen as the largest STOPPED receipt, under the poster line "We wanted this one to work.", its numbers parsed from evidence.json (0.58, interval, the rule's 0.65, the head counts), "The range includes a coin flip" computed from the interval, the signature line of its development card, and "stopped by rule", never "shown not to work". Then the smaller STOPPED receipts, each with the plain question it asked, plus the newest stopped idea from `data/beats_stopped.json` (copied by build_state.py), and its "what we learned about the band" findings as a yellow poster of their own, printed as the file words them, each with its basis.
- **Signed cards**: `#/lab?section=cards&tamper=1` lands VOID under the edited digit and above the fold (`.lc-void` top: `min(66%, 27rem)`).
- **Privacy**: the upper bound ("could still be as high as 0.53, about one in 2: harder to pick out, not anonymous") sits inside the red before/after block, computed from `exact_hi`.
- URL states: `#/lab?section=wall|cards|failed|method|path|signature|privacy|longview-check`, `&tamper=1`, `&verify=unsupported`, `&cand=<id>`, `?receipt=<key>`, `?motion=reduce`.
- `--heat-pink` (#EB3B9A) with ink is 5.3:1, so small ink print on a pink field passes AA. Cream on pink does not: `inkOn(bpm)` picks whichever of ink and cream has the higher WCAG contrast, and on pink that is ink.
