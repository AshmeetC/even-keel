# Round 3 Pre-Judge Review — Even Keel

**Reviewer stance:** Wearable-company judge, pitch #11 of the night.  
**Rehearsed against:** `SUBMISSION/pitch.md` on the live local server (`http://127.0.0.1:8770/`) at `1440x900` (`--live`, every scripted tab, fallback, and interactive state) and `390x844` (2x DPR, every main destination), cross-checked against `webapp/data/SCHEMA.md` and `features/RESULTS.md`.  
**Scope:** 15 findings that still matter tonight, ordered most damaging first. Verified zero console/JS errors on initial loads of all 7 pitch tabs and verified that the earlier idle-live chip defect (solid `BAND, LIVE` while waiting for the phone) is fixed (`WAITING FOR THE PHONE` yellow-striped chip), `exportlab.json` parity is refreshed (`2,516/2,516`), and the `?audit=1` dark-band `Receipt` contrast hit is a false positive caused by `.receipt-tab::before` painting the cream till paper.

---

## Findings (most damaging first)

### 1. Tab 3 (`#/lab?section=failed`): scripted Page Down hides `0.65`, `0.35 to 0.81`, and the coin-flip bar below 900 px — and bisects text on both arrival and Page Down
- **Category:** `pitch.md` mismatch + clipped hero on stage (0:55–1:25)
- **URL:** `http://127.0.0.1:8770/#/lab?section=failed` (`1440x900`, on arrival and after pressing `Page Down` once at 1:03 per `SUBMISSION/pitch.md:111–121`)
- **File and selector / function:** `webapp/css/screens/lab.css` (`.lab-failed h2`, `.lab-failed__slam.stamp`, `.lab-failed__lede`, `.lab-lead`, `.lab-lead__poster`, `.lab-lead__paper`, `.lab-lead__fig .num`); `webapp/js/screens/lab.js` (`leadReceipt()`, `jump()`); `SUBMISSION/pitch.md` lines 111–126
- **What breaks:** On initial load at `1440x900`, `.lab-failed__slam` (`STOPPED`) clips the period of `IT.`, and the third line of `.lab-failed__lede` is horizontally sliced in half at `y = 900 px`. After pressing `Page Down` once at 1:03, the top edge shows a stray clipped corner of the previous `STOPPED` stamp poking under the sticky bar, `"Stopped by its own go/no-go rule..."` is sliced through the middle of its letters at `900 px`, `0.58` barely fits (`bottom: 885 px`), and **every other figure the speaker reads aloud — `0.65`, `0.35 to 0.81`, the interval bar (`top: 998 px`), and `"The range includes a coin flip"` (`top: 1054 px`) — sits below the 900 px fold.** The 1:17 packets-of-five finding (`1.4 ms` vs `35 ms`) is even further below the fold.
- **Exact fix:** Tighten vertical sizing inside `.lab-failed` in `webapp/css/screens/lab.css` (`.lab-failed h2 { font-size: clamp(3rem, 0.6rem + 8.4vw, 8.2rem); }`, `.lab-failed__lede { margin-top: var(--s5); }`, `.lab-lead__poster { font-size: clamp(2.75rem, 0.8rem + 5.2vw, 5.5rem); }`, `.lab-lead__paper { padding: 24px 32px 28px; gap: var(--s4); }`, `.lab-lead__fig .num { font-size: clamp(6rem, 2.5rem + 7.5vw, 9.5rem); }`) so landing shows the entire lede cleanly and a single `Page Down` frames `WE WANTED THIS ONE TO WORK.`, `0.58`, `0.65`, `0.35 to 0.81`, and the yellow coin-flip bar inside `900 px`. Alternatively, add a `#/lab?section=failed-lead` target scrolling directly to `.lab-lead` so the operator does not rely on viewport-dependent `Page Down` math.

### 2. Tab 7 (`#/bench?close=1`): the closing frame pushes `0 OF 14` and `"the bench."` into the 900 px bottom cutoff, and scripted `F5` risks flashing `"Reading the bench."`
- **Category:** Clipped closing slide + live stage reliability (2:40–3:00)
- **URL:** `http://127.0.0.1:8770/#/bench?close=1` (`1440x900`)
- **File and selector / function:** `webapp/css/screens/bench.css` (`.bn-head`, `.bn-tally`, `.bn-tally__paper`, `.bn-tally__row`, `.bn-close-stamp` lines 22–56, 169–171, 187); `webapp/js/screens/bench.js` (`build()`, lines 75–76); `SUBMISSION/pitch.md` lines 45, 188–190
- **What breaks:** Tab 5 (`#/bench`) fits `0 OF 14` cleanly inside `900 px`. On Tab 7 (`?close=1`), `.bn-close-stamp` (`font-size: 2.5rem; margin: 14px auto 4px;`) stretches `.bn-tally__paper` by ~74 px, pushing `.bn-head` past `836 px` (`900 - 64`). Because `.bn-head__words` uses `align-content: space-between`, the bottom of the hero `0`, `OF 14`, and `"the bench."` collide with/clip at the `900 px` projector edge. Separately, scripting `Ctrl+7` then `F5` with 18 seconds left reloads the full SPA and JSON payloads, creating a visible `"Reading the bench."` flash right on the closing line.
- **Exact fix:** Under `@media (min-width: 1024px)` in `webapp/css/screens/bench.css`, tighten `.bn-tally` (`padding: var(--s4) var(--gutter) var(--s5)`), `.bn-tally__paper` (`padding: 16px 20px 22px`), `.bn-tally__row` (`min-height: 23px; padding: 1px 0`), and `.bn-close-stamp` (`font-size: 2rem; margin: 6px auto 0`) so `.bn-head` stays `<= 836 px` with `?close=1` active. In `bench.js`, replay `.bn-close-stamp`'s animation on `document.addEventListener("visibilitychange", ...)` when `document.visibilityState === "visible"` and `close` is true, so `Ctrl+7` triggers the slam cleanly with no `F5` reload.

### 3. Tab 1 (`#/?proof=nightly`): Night Card receipt violates `SCHEMA.md` by printing the per-person mean (`0.21`) and splits `"5 of 14"` across two lines
- **Category:** Overclaim / rule violation against `webapp/data/SCHEMA.md` + broken receipt wrap
- **URL:** `http://127.0.0.1:8770/#/?proof=nightly` (or `#/` clicking `RECEIPT DESCRIPTIVE`)
- **File and selector / function:** `webapp/js/screens/now/nightcard.js` (`offUsualReceipt()`, lines 183–187); `webapp/css/components.css` (`.receipt__row > span:last-child`, line 125)
- **What breaks:** `webapp/data/SCHEMA.md:419` explicitly states: *`Quote the off-usual rate as "14 of 59 nights", not the per-person mean.`* While `nights/receipts.js` complies, `nightcard.js:184` prints `": a mean rate per person of 0.21 (95% interval 0.14 to 0.29), about one night in 5."` In the same receipt, the row `"flags where only heart rate and variation moved"` wraps the right-hand value onto two lines (`5 of` / `14`) because `.receipt__row > span:last-child` can wrap and shrink.
- **Exact fix:** In `webapp/js/screens/now/nightcard.js:183–184`, delete the `fr.mean_rate_per_person` branch so the sentence ends at ``It fired on ${fmt.int(fr.flags)} of ${fmt.int(fr.nights_judged)} judged nights among ${fmt.int(fr.people)} band wearers.`` In `webapp/css/components.css:125`, add `white-space: nowrap; flex: none;` to `.receipt__row > span:last-child`.

### 4. Tab 2 (`#/breathe?source=live&rate=6`): finished receipt overlaps `3:00 of 3:00` on desktop, hardcodes `"Not yet tried end to end"` / `"First paced session"` after a real phone run, and hides the verdict off-screen on phone
- **Category:** Clipped/overlapping pitch beat (1:58–2:15) + inaccurate post-rehearsal wording + phone UX break
- **URL:** `http://127.0.0.1:8770/#/breathe?source=live&rate=6` (also `?source=replay&rate=6&speed=10` and `?source=sim&rate=6&speed=10&follow=1`) at `1440x900` and `390x844`
- **File and selector / function:** `webapp/css/screens/breathe.css` (`.br-ticket` line 316, `.br-ticket__stamp` lines 304–311, `.br-water[data-done="1"]` lines 313/319); `webapp/js/screens/breathe.js` (`CALM_LIVE` line 283, `paintVerdict()` lines 298–299 & 335, `paintSource()` line 545, `paintTag()` line 586); `SUBMISSION/pitch.md` line 96
- **What breaks:**
  1. At `1440x900`, `.br-ticket` sits at `margin-top: 58px` (`top: 118 px` with `-1.2deg` tilt) while `.br-time` (`3:00 of 3:00`) ends at `bottom: 121 px`, so the top sawtooth edge of the receipt collides directly with the `3:00` clock on live, replay, and simulated finishes. (Line 358 already bumped `margin-top: 72px` for `max-height: 820px`, missing `1440x900`.) Also `.br-ticket__stamp` lacks `word-spacing: var(--ws-display)` at `font-stretch: 66%` (`NOT PICKED UP`).
  2. In `breathe.js`, even after a real rehearsal sets `phoneSeen = true`, `paintVerdict()` (lines 298–299) and `paintSource()` (line 545) still hardcode `"Not yet tried end to end."` / `"The phone route has not yet been tried end to end."`, and `CALM_LIVE` (line 283) hardcodes `"First paced session from this band"` on every subsequent run (mirroring `pitch.md:96`, `"Until tonight nobody had recorded paced breathing on this band"`, which becomes false after pre-show rehearsal). Meanwhile `paintTag()` keeps incrementing the top-left chip (`BAND, LIVE · 201 BEATS`) after `finished = true` while the frozen receipt reads `196 beats relayed`.
  3. At `390x844`, when a live session finishes, the blue water panel keeps its empty yellow disc and shows only `DONE. START AGAIN ON THE PHONE`, while the verdict and receipt sit two screens down (`top: 1540 px`).
- **Exact fix:** In `webapp/css/screens/breathe.css`, raise `@media (min-width: 1024px) { .br-ticket { margin-top: 74px; } }` and add `word-spacing: var(--ws-display);` to `.br-ticket__stamp`. In `webapp/js/screens/breathe.js`, guard `"Not yet tried end to end."` with `!phoneSeen` in lines 298–299 and 545; change `CALM_LIVE` to `"Live paced session from this band: the check's numbers come from one public study, not from this band."` when `loadLog().some(counts)`; freeze `beatsIn()` in `paintTag()` once `finished` is true; on `< 1024px`, call `verdict.scrollIntoView({ behavior: calm ? "instant" : "smooth", block: "nearest" })` inside `finish()`.

### 5. Tab 6 (`/proto/dutycycle/?focus=code`): slices `DOWNLOAD THE HEADER` at 900 px, underlines it, and pushes both C decision functions below the fold
- **Category:** Clipped CTA + missing firmware logic on stage (2:28–2:40)
- **URL:** `http://127.0.0.1:8770/proto/dutycycle/?focus=code` and `http://127.0.0.1:8770/proto/dutycycle/` (`1440x900`)
- **File and selector / function:** `webapp/proto/dutycycle/dc.css` (`.dc-code__side` lines 137–165, `.dc-dl` line 154, `.dc-code__pre` line 157, `.dc-hero__words` lines 13–27); `webapp/proto/dutycycle/dc.js` (`panel()` lines 97–101, `code()` lines 244–265); `webapp/css/components.css` (`.btn` line 4)
- **What breaks:** At `1440x900` on `?focus=code`, `.dc-code__side` overflows `844 px`, slicing the bottom of the yellow `DOWNLOAD THE HEADER` button right at the `900 px` edge, and `<a class="btn dc-dl">` renders with a default link underline. In the code pane, the 24-line comment header stops the visible viewport at `sb_duty_absdiff`, hiding both actual C decision functions (`sb_duty_decide_hr` and `sb_duty_decide_guarded`) below the fold during the 8–10 second pitch hold. On the top hero (`/proto/dutycycle/`), the `PROTOTYPE` stamp and caveat clip at `900 px`, and the grey `NO VALUE` box collides with the red HR-rule squares on the Breathing Rate chart.
- **Exact fix:** Add `text-decoration: none;` to `.btn` in `webapp/css/components.css:4`. In `webapp/proto/dutycycle/dc.css`, tighten `.dc-code__side` (`padding: var(--s5) var(--s6) var(--s5) var(--gutter); gap: var(--s3);`), `.dc-code__side h2` (`font-size: clamp(2.5rem, 1rem + 3.2vw, 4.4rem)`), and `.dc-code__pre` (`line-height: 1.32; font-size: 0.78rem;`) so `DOWNLOAD THE HEADER` clears `900 px` and `sb_duty_decide_guarded` is visible inside the viewport. Tighten `.dc-hero__words` spacing so the top `PROTOTYPE` stamp clears `900 px`, and position `dc-none` at `x0 = m.l + 6; by = y(22)` (or to the left of the HR-rule curve) in `dc.js:97–101`.

### 6. `#/rhythm`: clicking either above-the-line marker expands `.rh-slip.is-held` straight across the middle prose column, leaving bisected words sticking out
- **Category:** Broken interactive desktop layout on a main app destination
- **URL:** `http://127.0.0.1:8770/#/rhythm` (click `NOV 26, 1:46 PM` or `NOV 29, 4:35 PM`, `1440x900`)
- **File and selector / function:** `webapp/css/screens/rhythm.css` (`.rh-hero__top` line 135, `.rh-slip.is-held` line 141); `webapp/js/screens/rhythm.js` (`hero()` / `print()`)
- **What breaks:** `.rh-slip.is-held` uses `position: absolute; right: 0; top: 0; width: min(660px, 100%)` over a 3-column grid whose right column is `320 px` wide. Expanding `340 px` leftward covers the right two-thirds of `.rh-hero__words`, leaving broken text fragments (`This screen`, `within 3 ho`, `ABOUT 1`, `from 6 ban`, `watch picks`) sticking out along its left border.
- **Exact fix:** In `webapp/js/screens/rhythm.js` (`print()`), toggle `top.classList.toggle("has-held", i !== null)` on `.rh-hero__top`, and in `webapp/css/screens/rhythm.css` under `@media (min-width: 1024px)` hide the middle copy cleanly while the expanded receipt is open (`.rh-hero__top.has-held .rh-hero__words { visibility: hidden; pointer-events: none; }`) — or render the selected reading inside `openSheet()`.

### 7. Tab 1 (`#/`): `"sleep from the Sensor Bio API, heartbeats from the raw export"` (`pitch.md` 0:04) is not shown on the first screen, and `LATEST FULL READING · 78 BPM` crowds `NO READINGS`
- **Category:** `pitch.md` mismatch + map label crowding on the opening slide (0:00–0:22)
- **URL:** `http://127.0.0.1:8770/#/` (`1440x900`)
- **File and selector / function:** `webapp/js/screens/now/nightcard.js` (`nightCard()`, lines 119–132); `webapp/js/screens/now.js` (`hero()`, line 147); `webapp/css/components.css` (`.thermal__tag` lines 181–182); `SUBMISSION/pitch.md` lines 52–53
- **What breaks:** At 0:04 the script says `"sleep from the Sensor Bio API, heartbeats from the raw export"`, but nothing visible in the `1440x900` opening viewport names those two data sources (they sit five screens down in `<footer>.now-sources`). On the map directly underneath, `gapAt: 0.38` places `NO READINGS` ~2 px from the black `LATEST FULL READING · 78 BPM` tag, which also touches the dark coastline of the Dec 3–4 island.
- **Exact fix:** Add one compact provenance line to the Night Card till slip in `webapp/js/screens/now/nightcard.js:122` (`row("sources", "Sensor Bio API + raw export")`). In `webapp/js/screens/now.js:147`, shift `gapAt` when `cardAbove` is true from `0.38` to `0.30`, and raise `.thermal__tag` in `webapp/css/components.css:181–182` to `top: -40px; right: 20px;` so it sits cleanly in striped open sea.

### 8. Tab 2 (`#/breathe?source=sim` & `?source=replay`): simulated receipt paper lacks an unmistakable `SIMULATED` banner, and the replay `<select>` truncates `"pacing not recorded"`
- **Category:** Simulated-could-be-mistaken-for-live risk + truncated pitch-fallback control
- **URL:** `http://127.0.0.1:8770/#/breathe?source=sim&rate=6&speed=10&follow=1` and `http://127.0.0.1:8770/#/breathe?source=replay&rate=6&speed=10` (`1440x900`)
- **File and selector / function:** `webapp/js/screens/breathe.js` (`paintTicket()` lines 363–377, `recLabel()` line 412); `webapp/css/screens/breathe.css` (`.br-select` line 172)
- **What breaks:** On `?source=sim` when finished, the till receipt paper itself prints `EVEN KEEL / BREATHE` and a bold `FOLLOWING` rubber stamp, with `Simulated` buried in small 13 px mono on row 2 (`heart rhythm from ... Simulated`) — if photographed or glanced at by a judge, the receipt itself reads identically to a real run. On `?source=replay` (the exact no-phone fallback at 0:22), `.br-select` (`max-width: 25rem`) truncates the recording label to `"Thu, Nov 19, 10:59 PM, 174 s, pacing not r..."`.
- **Exact fix:** In `webapp/js/screens/breathe.js:364`, when `info.stripe` is true (`sim`, `replay`, `fake`, `unknown`), render a striped `.chip.chip--sim` header banner inside `.br-ticket__paper` (e.g., `SIMULATED — NOT A PERSON` or `REPLAY — SAVED RECORDING`) right above the stamp. In `webapp/css/screens/breathe.css:172`, widen `.br-select` to `max-width: 34rem` (or shorten `recLabel()` in `breathe.js:412` to `"unpaced"`).

### 9. Tab 4 (`#/lab?section=cards` & `&tamper=1`): clips `0.753 [0.544, 0.918]` at 900 px once tampered, pushes `VOID` and `RESTORE` off the phone screen, and orphans `"S WINDOWS"`
- **Category:** Clipped pre-registered primary on Tab 4 (1:25–1:58) + broken phone tamper payoff
- **URL:** `http://127.0.0.1:8770/#/lab?section=cards&tamper=1` (`1440x900` & `390x844`) and `http://127.0.0.1:8770/#/lab?section=cards` (`390x844`)
- **File and selector / function:** `webapp/css/screens/lab-chapters.css` (`.lc-cards h2` line 28, `.lc-cards__grid` lines 42/176, `.lc-slip__paper` line 50, `.lc-void` lines 104–115); `webapp/js/ui/receipt.js` (`PLAIN`, lines 89–90)
- **What breaks:** On `1440x900`, clicking a digit inserts `.lc-tamper`, pushing `0.753 [0.544, 0.918]` (explicitly flagged in `pitch.md:147–148` for judges to point at) onto the `900 px` bottom edge where its bottom half is sliced off. On `390x844`, `.lc-proves` above the card pushes the `VOID` stamp, `SIGNATURE FAILS`, `20 OF 21`, and `RESTORE THE DIGIT` completely below the `844 px` fold (leaving only `SIGNED 0.863 · YOU MADE IT 0.864 ·` peeking above the tab bar), and `"30 s windows"` wraps with `S WINDOWS` orphaned on its own line.
- **Exact fix:** In `webapp/css/screens/lab-chapters.css`, tighten `@media (min-width: 1024px) { .lc-cards__grid { margin-top: var(--s4); } .lc-slip__paper { padding: 18px 22px 24px; } }` so `0.753 [0.544, 0.918]` clears `900 px` even in voided state. On `@media (max-width: 719px)`, compact `.lc-cards h2` and move `.lc-proves` below `.lc-cards__grid` (`order: 3`) so `0.864`, `VOID`, and `RESTORE THE DIGIT` fit in the first phone viewport. In `webapp/js/ui/receipt.js:89–90`, change `"30 s windows"` / `"20 s windows"` to `"30\u00A0s windows"` / `"20\u00A0s windows"`.

### 10. `#/band?sample=1` throws an uncaught `ResizeObserver loop completed with undelivered notifications.` error on resize
- **Category:** Live runtime browser error
- **URL:** `http://127.0.0.1:8770/#/band?sample=1` (same pattern also present on `http://127.0.0.1:8770/#/rhythm`)
- **File and selector / function:** `webapp/js/screens/band/field.js` (`field()`, lines 158–160); `webapp/js/screens/rhythm.js` (line 428)
- **What breaks:** Resizing the viewport on `#/band?sample=1` triggers an uncaught `ResizeObserver loop completed with undelivered notifications.` error because `new ResizeObserver(run)` synchronously calls `box.replaceChildren(draw(W))`, mutating height inside the observer callback (unlike `now.js:182`, which wraps `fit` in `requestAnimationFrame`).
- **Exact fix:** Replace `const ro = new ResizeObserver(run);` in `webapp/js/screens/band/field.js:159` and `webapp/js/screens/rhythm.js:428` with `let raf = 0; const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(run); });` and call `cancelAnimationFrame(raf)` in each cleanup handler.

### 11. `#/band` on `390x844` slices the primary CTA (`SCORE THE SYNTHETIC SAMPLE`) behind the fixed bottom navigation bar
- **Category:** Clipped primary action on phone
- **URL:** `http://127.0.0.1:8770/#/band` (`390x844`)
- **File and selector / function:** `webapp/css/screens/band.css` (`.bd .screen__head--poster h1` line 5, `.bd .bd-labstat` lines 10–13, `.bd-zone` lines 55–61)
- **What breaks:** On `390x844`, the stacked `YOUR BAND` heading, `PROTOTYPE` stamp, `2,680 READINGS` yellow box, lede, and `DROP YOUR BAND'S EXPORT` heading push `SCORE THE SYNTHETIC SAMPLE` directly behind the fixed bottom tab bar so the button text is cut horizontally in half and `CHOOSE THE FILE` is hidden off-screen.
- **Exact fix:** Under `@media (max-width: 719px)` in `webapp/css/screens/band.css`, compact `.bd .bd-labstat` (or move `.bd-labstat` below `.bd-zone` on phones) and tighten `.bd-zone__title` to `clamp(2.5rem, 11vw, 3.5rem)` and `.bd-zone__btn` `min-height: 50px` so both action buttons sit cleanly above the bottom bar.

### 12. `#/breathe?source=live&rate=6` on `390x844` overlaps the `WAITING FOR THE PHONE` button onto the giant `OUT` cue text
- **Category:** Overlapping UI controls on phone
- **URL:** `http://127.0.0.1:8770/#/breathe?source=live&rate=6` (`390x844`)
- **File and selector / function:** `webapp/css/screens/breathe.css` (`.br-cue` lines 40–44, `.br-go` lines 47–55); `webapp/js/screens/breathe.js` (`paintGo()`, lines 590–601)
- **What breaks:** Both `.br-cue` (`left: var(--s4); bottom: var(--s3); font-size: clamp(4.75rem, 29cqw, 12.5rem)`) and `.br-go:disabled` (`right: var(--s4); bottom: var(--s4);` holding `WAITING FOR THE PHONE`) occupy the bottom edge of the 390 px water panel, so the button sits squarely on top of the `T` in `OUT`.
- **Exact fix:** In `webapp/js/screens/breathe.js:599`, set `water.dataset.wait = push() && !flowing() && !finished ? "1" : "0";`, and in `webapp/css/screens/breathe.css` add `.br-water[data-wait="1"] .br-cue { visibility: hidden; }` (or shrink `.br-cue` on `< 560px` to `clamp(3rem, 19cqw, 4.5rem)` and shorten the idle label to `"Wait for phone"`).

### 13. `#/lab` hero headlines `3 STOPPED` while `What failed` displays 4 stopped ideas, with `+1 more stopped` clipped below 900 px
- **Category:** Confusing / self-contradictory headline count
- **URL:** `http://127.0.0.1:8770/#/lab` (`1440x900`)
- **File and selector / function:** `webapp/js/screens/lab.js` (`hero()` lines 137–151, `beatsStopped()` lines 366–377); `webapp/css/screens/lab.css` (`.lab-roll`)
- **What breaks:** The giant hero summary prints **`3 STOPPED`** (counting only `evidence.json`), while the footnote `"+1 more stopped. 2 of the stopped never reached a sealed test: see What failed."` falls below `900 px` at the bottom of `.lab-roll`. A judge who inspects `#/lab` sees `3 STOPPED` at the top and then 4 `STOPPED` items in `What failed` (Night breathing-events screen, Nightly what-if, Life events, Recovering heartbeats from optical signal).
- **Exact fix:** In `webapp/js/screens/lab.js:140–159`, once `beats_stopped.json` resolves with `status === "STOPPED"`, update the hero `STOPPED` numeral to `4` and append a `"Recovering beats from optical"` (`STOPPED`) row to `.lab-roll__rows` (keeping the footnote noting 2 of 4 stopped in open development before any sealed test) — or print `"+1 open dev"` directly beside the hero `3 STOPPED` row above the fold.

### 14. Standalone `/proto/dutycycle/?focus=code` has no fetch retry on cold load, and `#/bench`, `#/rhythm`, `#/nights` ship <44 px phone touch targets
- **Category:** Stage load fragility + phone tap-target failures
- **URL:** `http://127.0.0.1:8770/proto/dutycycle/?focus=code` (`1440x900`) and `http://127.0.0.1:8770/#/bench`, `#/rhythm`, `#/nights` (`390x844`)
- **File and selector / function:** `webapp/proto/dutycycle/dc.js` (lines 16–28); `webapp/css/screens/bench.css` (`.bn-tally__row` line 35, `.bn-jumps a` line 119); `webapp/css/screens/rhythm.css` (`.rh-flag` line 89, `.rh-beat__find`); `webapp/css/screens/nights.css` (ledger night buttons)
- **What breaks:** Unlike `webapp/js/app.js:204–210` (which retries failed loads once), `dc.js:17–20` performs a single un-retried `Promise.all` fetch — on our first cold capture, Tab 6 hung on `"Loading the study..."` past 5.5 s with no script error until retried. On `390x844`, `?audit=1` flags `.bn-tally__row` (`32 px`), `.bn-jumps a` (`36 px`), `.rh-beat__find` (`34 px`), and Nights' 10 night-selector buttons (`32 px`) below the `44 px` touch-target floor.
- **Exact fix:** Wrap the two fetches in `webapp/proto/dutycycle/dc.js:17–20` with a 5 s `AbortController` timeout and one automatic retry (plus a `Reload` button in the catch fallback). Under `@media (max-width: 1023px)`, set `min-height: 44px` on `.bn-tally__row`, `.bn-jumps a`, `.rh-beat__find`, and Nights' night-picker buttons.

### 15. 17 unnamed `<input type="radio">` controls on `#/breathe` and `#/nights`, plus 18 condensed Archivo labels missing `word-spacing` on `/proto/dutycycle/`
- **Category:** Accessibility (`?audit=1`) + condensed-display legibility (`DESIGN.md` rule)
- **URL:** `http://127.0.0.1:8770/#/breathe`, `http://127.0.0.1:8770/#/nights?section=test`, and `http://127.0.0.1:8770/proto/dutycycle/` (`1440x900` & `390x844`)
- **File and selector / function:** `webapp/js/screens/breathe.js` (`seg()`, lines 394–396); `webapp/js/screens/nights.js` (`builder()`, lines 439–440); `webapp/proto/dutycycle/dc.css` (`.dc-panel figcaption b` line 40, `.dc-cell__none` line 89, `.dc-led__lbl` line 117, `.dc-honest__list b` line 174, `.dc-strip__k` line 186, `.dc-strip__v` line 191)
- **What breaks:** `?audit=1` reports all 11 radio inputs in `breathe.js` and all 6 radio inputs in `nights.js` without accessible names (and `nights.js` radio boxes measure `1x1 px`). On `/proto/dutycycle/`, 18 condensed Archivo (`64%–75%` stretch) labels (`Heart-rate rule`, `Guarded rule`, `LED on 35.0 s`, `A simulation by truncation`, `No value`) render with `word-spacing: 0px`, making word boundaries collapse at projector distance.
- **Exact fix:** Add `aria-label: o.label` (or matching `id` + `for`) to the radio `<input>` elements in `webapp/js/screens/breathe.js:394` and `webapp/js/screens/nights.js:440`. In `webapp/proto/dutycycle/dc.css`, add `word-spacing: var(--ws-display);` to `.dc-panel figcaption b, .dc-cell__none, .dc-led__lbl, .dc-honest__list b, .dc-strip__k, .dc-strip__v`.

---

## Closing Assessment

### What will this panel remember tomorrow
A team that came to build a night breathing-events screen, wrote a `0.65` go/no-go rule before looking at data, scored `0.58`, and killed their own flagship feature on stage instead of hiding it.
Tapping one digit on a signed result receipt (`0.863` to `0.864`) and watching a red `VOID` stamp slam across the card in under a millisecond inside the browser.
A live wrist heartbeat stream on Sensor Bio's SDK running through a six-window breathing check that prints `"not picked up"` or `"not enough signal"` just as loudly as `"following"`.
A generated C firmware header (`sensorbio_duty_policy.h`) showing `-22%` LED-on time that refuses to oversell itself — stamped `PROTOTYPE · ONE WEARER, SIMULATED · NEVER FLASHED TO A BAND`.
The closing stance on the bench tally (`0 OF 14 TESTED`): *"three true things, not ten comforting ones,"* standing out sharply after ten decks promising effortless AI health scores.

### What is the weakest thirty seconds of the pitch and how to fix it without building anything
**2:15 to 2:45 (Tab 5 Bench -> Tab 6 C header -> Tab 7 Bench + `F5`)** is the weakest thirty seconds: three rapid tab switches plus a live `F5` reload dilute the live breathing verdict that just landed.
On Tab 6 (`/proto/dutycycle/?focus=code`), eight seconds is too brief to parse a comment block when the actual C decision functions sit below 900 px and `DOWNLOAD THE HEADER` is clipped, so it can read as a rushed detour.
On Tab 7 (`#/bench?close=1`), pressing `F5` with 18 seconds left risks flashing `"Reading the bench."` just to replay a 600 ms stamp animation, while the stamp pushes `0 OF 14` into the bottom edge.
**Zero-code fix:** drop `F5` on Tab 7 entirely (let `0 OF 14 TESTED` sit already stamped on `Ctrl+7`, as `pitch.md:190` allows), trim five seconds off Tab 5, and spend those seconds holding Tab 6 steadily while pointing directly at `-22% LED-ON TIME` and `"One wearer, simulated"`.
Also make **one Page Down plus three wheel notches** the default 1:03 move on Tab 3 (not "if needed"), so `0.65`, `0.35 to 0.81`, and `"THE RANGE INCLUDES A COIN FLIP"` are actually visible when you read them aloud.

### What single sentence should open the two minutes of questions if nobody asks one
*"If you put this on fifty of your own wearers next month, the first thing we'd test is the 35-second guarded LED cut — because saving 22% optical light is the one piece here that pays for itself in battery life before any algorithm earns clinical trust."*
A wearable-company judge on pitch #11 immediately wakes up for battery-life math and firmware validation, turning awkward silence straight into the most concrete engineering conversation in the room.
It unifies both halves of the pitch — the pre-registered discipline proved on `0.58` / `VOID` and the hardware awareness on Tab 6 — without overclaiming a single untested figure.
It naturally invites the exact three deep follow-ups your team owns: the packets-of-five timestamp finding (`1.4 ms` vs `35 ms`), how `sb_duty_decide_guarded` behaves under real motion and LED warm-up, and what a 50-wearer prospective protocol would test.
Even if a judge cares strictly about consumer UX rather than firmware, it pivots effortlessly into why `"0 of 5 moved"` and `"not an all-clear"` cut alert fatigue and support liability compared with opaque daily readiness scores.
