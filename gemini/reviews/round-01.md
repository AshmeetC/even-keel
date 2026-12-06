# Even Keel — Outsider Design & Judging Review (Round 01)

**Reviewer stance:** Design director + sceptical hackathon judge seeing the app cold on a 1440×900 pitch projector, 820×1100 tablet, and 390×844 phone.  
**Routes inspected:** `#/` (Now), `#/breathe` (Breathe), `#/rhythm` (Rhythm), `#/lab` (Lab), plus interactive and URL states (`?audit=1`, `?fps=1`, `?t=1200`, `?motion=reduce`, `?asof=night`, `?sync=preview-*`, `?receipt=*`, `?cell=*`, `?slip=footer`, `?state=locked|broken|done`, `?source=replay|live`, `?reading=1427|2033`, `?view=beats`, `?section=signature`, `?navtest=6`).  
**Snapshot observed:** `state.json` built `2026-12-06 05:23` (`2,680` readings, `10` nights, `13` days, `6` recordings, `2` rhythm flags, `7` arousal flags). Zero uncaught JS errors across all routes and click-through tests; measured entrance frame counts (`?fps=1`) were 120–177 frames in 3 s.

## Plainly Unfinished / In-Progress Work Observed
Other agents are actively building alongside this review. Noted here so unfinished seams are separated from defects in finished screens:
- **Lab extension chapters (`webapp/js/screens/lab/ext.js:11-16`):** Four slots (`Signed cards`, `Your own band`, `The privacy study`, `The long view`) have `render: null` and remain hidden, even though `cards.json`, `privacy.json`, `longview.json`, and `exportlab.json` are already copied into `webapp/data/`.
- **Computed data not yet surfaced (`webapp/data/state.json`, `webapp/build_state.py:392-419`):** `readings.arousal_flag` (7 flags), `readings.breath_ppg`, `nightly` matched-window metrics, and `habits` exist in `state.json` with no UI screen showing them yet.
- **Navigation slots 5–6 (`webapp/js/app.js:8-14, 161-164`):** `Sleep` and `Trends` exist only as `?navtest=6` stubs (the 6-tab bar layout itself holds cleanly at 1440px and 390px).
- **No paced band recording yet (`webapp/data/state.json`):** All 6 recordings in `state.recordings` have `paced_bpm: null`, so Breathe cannot yet replay a real paced session from the band.
- **Live relay server state:** Early in this review `/api/live/status` returned `404` (stale server process); after a mid-review server restart it answered `200` and Breathe's `Band live` moved to `"Waiting for the phone."` Confirm the current `server.py` is the one running before the pitch.

---

## Findings (Most Damaging First — 34 of 40 max)

### 1. Rhythm's till slip prints the literal string `"false"` whenever any ordinary reading is clicked
- **Where:** `webapp/js/screens/rhythm.js:112-137` (`hero()` -> `print()`).
- **Why a judge marks it down:** Clicking any of the 2,673 below-the-line dots on the Rhythm field (tested via `#/rhythm?reading=1427`) prints a bare line reading `false` right above `AN ORDINARY MARK ON THE FIELD.` `Element.prototype.replaceChildren()` does not drop falsy values the way `h()` does, so `over && near !== null && row(...)` coerces `false` into a text node `"false"`. The same trap sits on lines 116, 117, 130, 131, and 135 (`A.expected`, `A.closest`, `hr`, `n`, `exemplarAt`). That looks broken in two seconds during a live demo.
- **Exact change (`webapp/js/screens/rhythm.js:112-137`):** Filter falsy entries before `replaceChildren`:
  ```js
  paper.replaceChildren(...[
    h("span", { class: "rh-slip__row rh-slip__row--head" }, h("b", {}, "Reading"), h("span", {}, dayTime(r.t_ms[i]))),
    row("score", fmt.num(v, 2)),
    row("the line", fmt.num(A.thr, 2)),
    row("so", over ? `above by ${fmt.num(v - A.thr, 2)}` : "below the line"),
    row("you were", stateOf(r, i)),
    has(r.hr[i]) && row("heart rate", `${fmt.num(r.hr[i])} bpm`),
    has(r.n[i]) && row("beats in it", fmt.int(r.n[i])),
    over && near !== null && row("nearest other crossing", span(near)),
    h("span", { class: "rh-slip__line" }, over ? "One reading alone is never an alert." : "An ordinary mark on the field."),
    h("span", { class: "rh-slip__acts" },
      exemplarAt.has(r.t_ms[i]) && h("button", { class: "rh-slip__btn", type: "button", onclick: goBeats }, "See its beats"),
      h("button", { class: "rh-slip__btn", type: "button", onclick: () => select(null) }, "Back to the count")),
  ].filter(Boolean));
  ```
  Apply the same `.filter(Boolean)` to the default-count `paper.replaceChildren(...)` on lines 112–119.

### 2. Rhythm's confidence-interval scale puts `100%` inside (or to the left of) the `70–92%` bar
- **Where:** `webapp/css/screens/rhythm.css:202, 212` (`.rh-ci__track`, `.rh-ci__scale`); `webapp/css/base.css:35` (`p { max-width: 62ch; }`).
- **Why a judge marks it down:** `.rh-ci__scale` is a `<p>` element, so it inherits `max-width: 62ch` from `base.css` while `.rh-ci__track` (a `<div>`) spans the full column width. At 1440×900, the `100%` label lands at ~78% directly under the middle of the pink bar, making `92` and `90` stick visibly past `100%`. At 820×1100, `100%` sits at ~68%, completely to the *left* of the entire `70–92%` validation bar. In addition, `repeating-linear-gradient(90deg, ... 10%)` clips the 100% end-tick. Any data judge will assume the chart math is broken.
- **Exact change (`webapp/css/screens/rhythm.css:202, 212`):**
  ```css
  .rh-ci__track { border-right: 2px solid var(--ink); } /* add right-edge 100% tick */
  .rh-ci__scale { grid-column: 2; display: flex; justify-content: space-between; max-width: none; color: var(--ink-2); }
  ```

### 3. Breathe's `SIMULATED` / `REPLAY` chip in the verdict bar is unreadable cream-on-yellow (`1.33:1` contrast)
- **Where:** `webapp/css/components.css:22-23` (`.chip`, `.chip--sim`), `webapp/css/screens/breathe.css:126` (`.br-verdict`), `webapp/js/screens/breathe.js:209`.
- **Why a judge marks it down:** `.br-verdict` sets `color: var(--on-ink)` (`#FBF5E6`), and `.chip` does not declare `color: var(--ink)`. Every `SIMULATED` and `REPLAY, UNPACED RECORDING` badge in Breathe's black verdict bar renders `#FBF5E6` text on `#FFD21F` yellow (`1.33:1` contrast — completely washed out on a projector). `audit.js:12` missed it because `.chip--sim` uses a `repeating-linear-gradient` background image. (Notice `.br-water__top .chip` and `.syncpanel__k .chip` already had to patch around this same missing declaration.)
- **Exact change (`webapp/css/components.css:22`):**
  ```css
  .chip { display: inline-flex; align-items: center; min-height: 26px; padding: 0 9px; font: 700 var(--fs-5)/1 var(--font-mono); letter-spacing: 0.06em; text-transform: uppercase; background: var(--paper-hi); color: var(--ink); box-shadow: inset 0 0 0 1.5px var(--ink); }
  ```

### 4. Now's first screen contradicts itself three ways on time (`7:05 PM`, `8:15 PM`, and a `Dec 4` island below `LATEST`)
- **Where:** `webapp/build_state.py:375-387, 429-430`; `webapp/js/app.js:54-60` (`freshness()`); `webapp/js/screens/now.js:43, 55, 59, 64-66, 74-77` (`hero()`).
- **Why a judge marks it down:** On the very first 1440×900 slide: (a) the giant `78 BPM` hero says `THU, DEC 3, 7:05 PM`; (b) the top bar and hero status copy four lines below say `Thu, Dec 3, 8:15 PM`; and (c) the headline reads `NOV 19 TO DEC 4` with colored terrain on `Dec 4` (`73.2` and `37.6 bpm`) sitting *below* the `LATEST` pin on `Dec 3`. Cause: `build_state.py:384` skips partial Dec 4 REST rows (`hrv=0, brpm=0`) when choosing `latest`, yet keeps those partial rows in `hr_grid`, while `freshness()` takes `Math.max(last_rest_reading_ms, last_reading_ms)`. A sceptical judge immediately asks which timestamp is real.
- **Exact change:** Either exclude partial-only rows (`not (hrv or brpm)`) from `hr_grid` as well in `webapp/build_state.py:376` so `hr_grid` and `latest` share the exact same cutoff, **or** keep Dec 4 in `hr_grid` and label the hero reading `"Latest full reading (Thu, Dec 3, 7:05 PM; partial rows on Dec 4)"` while aligning `now-hero__status` with `latest.t_ms` (and clarifying when `last_reading_ms` comes from beat-to-beat raw exports vs REST).

### 5. Now's `Sleep score` range bar shows 0 of 10 nights inside its `"8 nights in 10"` yellow block
- **Where:** `webapp/js/screens/now.js:247-260` (`usual()`), `webapp/js/ui/rangebar.js:27, 58` (`rangeBar()`).
- **Why a judge marks it down:** This wearer's 10 nights are starkly bimodal (5 short nights scoring 50–64 on the left; 5 long nights scoring 85–95 on the right). Because `usual_range.sleep_score` (`67 to 82`) is a symmetric band around the unadjusted mean `74.1`, the yellow block is **completely empty (0 of 10 dots)** while two sentences directly above it insist `"Each block of color is where 8 nights in 10 are expected to land"` and `"Your usual. 8 nights in 10 land from 67 to 82."` Furthermore, because `x1 - x0 <= 150`, the yellow block silently drops its `"8 NIGHTS IN 10"` inner label while Resting HR and HRV keep theirs. A judge sees a blatant contradiction between the label and the dots.
- **Exact change (`webapp/js/ui/rangebar.js:27, 58`):** Count how many of the plotted nights actually landed inside `[lo80, hi80]` and print it honestly:
  ```js
  const nIn = pts.filter(p => p.value >= usual.lo80 && p.value <= usual.hi80).length;
  h("p", { class: "micro" }, `Your usual. Model expects 8 in 10 from ${fmt.range(usual.lo80, usual.hi80, decimals)} (${nIn} of ${pts.length} nights here).`)
  ```
  And in `now.js:247`, add a one-line note when `nIn === 0` pointing to the Tonight section (`"Your nights split into short and long; see Tonight below."`).

### 6. Lab's Signature interval axis overlaps `0` directly on top of `chance 0.125` at 390px phone
- **Where:** `webapp/js/screens/lab/interval.js:63-68` (`intervalAxis()`), `webapp/css/screens/lab.css:105-108` (`.iv__axis`).
- **Why a judge marks it down:** Confirmed in the 390px screenshot of `#/lab?section=signature`: `0` at `left: 0%` and `chance 0.125` centered at `left: 12.5%` collide into `⊜hance 0.125`. The same crowding occurs on `Personal baseline` (`aim 0.8` near `1`).
- **Exact change (`webapp/js/screens/lab/interval.js:63-68` & `webapp/css/screens/lab.css:105-108`):** Put named marks on a dedicated second line or shift low/high marks inward instead of centering blindly:
  ```js
  const align = p => (p < 22 ? "is-start" : p > 78 ? "is-end" : "");
  // hide endpoint 0 if a mark sits within 18% of 0, or render marks in a second `.iv__marks` row
  ```
  Even cleaner in `lab.css`: render `.iv__axis` endpoints (`0`, `1`) on row 1 and `.iv__marks` (`chance 0.125`, `aim 0.8`, `needed 0.65`) on a separate `height: 1.2em` row beneath, with `.is-start { transform: none; }` when `x < 0.2`.

### 7. Now's `Resting heart rate` range bar draws a night dot directly over `"8 NIGHTS IN 10"` at 820px tablet
- **Where:** `webapp/js/ui/rangebar.js:58, 67-70` (`rangeBar()`).
- **Why a judge marks it down:** At 820px, `.now-usual__bars` switches to 3 columns (`W ≈ 230px < 340px`), shrinking block height `BH` from `150` to `112`. The label `"8 NIGHTS IN 10"` sits at `y = top + 22`, while the beeswarm places dots all the way up to `top + 6` (`if (y - r < top + 6 ...)`). Result: a black night dot covers the letters of `"8 NIGHTS IN 10"` on tablet.
- **Exact change (`webapp/js/ui/rangebar.js:58, 69`):**
  ```js
  const hasIn = x1 - x0 > 150;
  const minY = top + (hasIn ? 30 : 6);
  // inside dodge loop:
  if (y - r < minY || y + r > top + BH - 6) continue;
  ```
  (Or place `"8 nights in 10"` inside the bottom-left corner / above the block instead of inside the beeswarm zone.)

### 8. Now's `Tonight` headline (`4 H 00 MIN`) contradicts its own caption (`4 h 06 min`)
- **Where:** `webapp/js/screens/now.js:275-276, 367` (`tonight()`).
- **Why a judge marks it down:** `clampH` rounds the latest night's `4.1` hours (`4 h 06 min`) down to the nearest 15-minute step (`4 h 00 min`), so the giant orange block shouts `4 H 00 MIN` directly beside `"The slider starts at your latest, 4 h 06 min on Sun Nov 29."`
- **Exact change (`webapp/js/screens/now.js:367`):** Change the caption to:
  ```js
  `Dots are your nights. The slider starts at ${fmt.hours(hours)}, nearest quarter hour to your latest (${fmt.hours(lastNight.hours_asleep)} on ${fmt.day(lastNight.date)}).`
  ```

### 9. Rhythm's 100px poster verdict `"NOTHING THAT NEEDS A SECOND LOOK."` conflicts with `RESULTS.md`'s ban on reassurance
- **Where:** `webapp/js/screens/rhythm.js:94` (`hero()`).
- **Why a judge marks it down:** `features/RESULTS.md:53` explicitly forbids claiming `"reassurance from a low score"`, and the screen itself admits `"It has never been shown a real case on the band."` Printing **`NOTHING THAT NEEDS A SECOND LOOK.`** in 100px black display type delivers visual reassurance in the first three seconds that a 15px mono sub-line (`"A quiet field is not an all-clear"`) cannot undo.
- **Exact change (`webapp/js/screens/rhythm.js:94, 119`):** Make the verdict a strictly factual count statement:
  ```js
  const verdict = A.persistent ? "Two crossings within 3 hours." : nx ? "No persistent pattern." : "No crossings above the line.";
  ```
  Update line 119's slip footer to match (`"= no persistent pattern"`).

### 10. Now's `This morning` Rule 2 (`?asof=night` / fresh short night) issues a sleep-duration prescription (`"SLEEP 5 H 15 MIN OR MORE TONIGHT"`)
- **Where:** `webapp/js/screens/now.js:172-174, 184-187` (`morning()`).
- **Why a judge marks it down:** Two problems at once: (a) `features/RESULTS.md:63` says `Do not claim: ... that sleeping longer causes a better score or a healthier heart`, yet `"ONE THING WORTH DOING"` -> **`SLEEP 5 H 15 MIN OR MORE TONIGHT`** + **`SET TONIGHT TO 5 H 15 MIN`** frames an association as a causal prescription; (b) solving for the lowest quarter-hour hitting `lo80` (`67`) outputs a clinically unhealthy **`5 h 15 min`** sleep target for a short-sleeping wearer, which will raise eyebrows with any health judge.
- **Exact change (`webapp/js/screens/now.js:173, 185-187`):** Reframe Rule 2 as an observational benchmark rather than advice, and clamp the suggested comparison to at least `Math.min(cap, Math.max(need, 6.5))` or label it strictly descriptively:
  ```js
  title = `Check ${fmt.hours(need)} on Tonight`;
  text = `Last night was ${fmt.hours(night.hours_asleep)}. On your nights so far, ${fmt.hours(need)} has gone with a sleep score near ${fmt.num(Math.min(100, pred.value))}, inside your usual ${fmt.range(score.r.lo80, score.r.hi80)} (association, not a target or a cause).`;
  ```

### 11. Now's `Night breathing` celebrates a `0.9` brpm spread at `11.6` brpm — outside the slow-rate zone where accuracy holds
- **Where:** `webapp/js/screens/now.js:448-468` (`breathing()`).
- **Why a judge marks it down:** `features/RESULTS.md:18-23` reports `0.9` brpm error *only* at slow rates (`<= 9` brpm), `3.2` brpm error overall, and states `Do not claim: Accuracy at normal or fast breathing`. This wearer's asleep breathing is `11.6` brpm (normal rate, above `9`), yet the section leads with `11.6` and `Night by night it stays between 11.1 and 12.0` (`"that steadiness is the finding"`) without flagging that `11.6` is outside the `<= 9` slow-rate regime where the `0.9` brpm MAE applies.
- **Exact change (`webapp/js/screens/now.js:467-468`):** Add one explicit sentence in `.now-breath__claim`:
  ```js
  `Your ${fmt.num(med, 1)} breaths a minute sits above the slow-breathing zone (9 or under), so the wider ${fmt.num(fa.value, 1)}/min overall error applies here — and it has never been checked against a reference on the band.`
  ```

### 12. Pacer Check receipts headline `"67 validation, 64 final"` when only `9` and `8` people were actually paced
- **Where:** `webapp/js/ui/receipt.js:50, 73, 78-80` (`headcount()`, `buildReceipt()`), `webapp/js/screens/lab/interval.js:10`, `webapp/js/screens/lab.js:169, 174`.
- **Why a judge marks it down:** On `Pacer check`, `n_people_split` is `67` / `64` (including unpaced negative subjects), while `people` reads `paced people: 9 val, 8 final`. Printing **`Never-seen people: 67 validation, 64 final`** two lines above `paced people: 9 val, 8 final` (on both Lab's Evidence Wall and the open receipt modal) looks like inflating positive sample size by 7.5×.
- **Exact change (`webapp/js/ui/receipt.js:78-80` & `webapp/js/screens/lab.js:174`):** When `first.people` contains a specific subgroup count (`/\d+/` and differs from `nVal`/`nFinal`), print `"Split total: 67 validation, 64 final (see each row for subgroup size)"` instead of implying all 67/64 were tested on every metric.

### 13. `Personal baseline` gets the same green `HELD UP` stamp despite `"final pending"` and `0.000` heart skill
- **Where:** `webapp/js/ui/grades.js:13` (`GRADES.baseline`), `webapp/js/screens/lab.js:349`.
- **Why a judge marks it down:** Lab promises `"A finalist gets one run on the final test, and that number is the one the app prints."` Yet `Personal baseline` has `final: "final pending"` on all four metrics and `0.000` skill on resting HR, while wearing the exact same green `HELD UP` badge as methods that survived the one-time final test.
- **Exact change (`webapp/js/ui/grades.js:5, 13`):** Either introduce a `"val"` / `"partial"` label (`"Val only"` in `--stamp-weak` or `--ink`) for `baseline` until its final test runs, or suffix its receipt header chip with `"val only — final pending"` so judges see the distinction immediately.

### 14. Lab's Evidence Wall says `"7 receipts, one for each thing the app can tell you"` — 3 of those 7 aren't in the app
- **Where:** `webapp/js/screens/lab.js:193, 252` (`wall()`), `webapp/build_state.py:321, 442`.
- **Why a judge marks it down:** Hanging right under `"7 receipts, one for each thing the app can tell you"` are: (1) `Breathing rate, learned (Python only)`, whose own grade text says `"this app does not use it"`; (2) `Arousal step score`, which no screen displays; and (3) `Burst cutter`, an internal stream splitter. Separately, `build_state.py:321` pre-computes recording pacer verdicts with `min_pass = 3` while `thresholds.pacer_min_pass` (line 442) is `4`.
- **Exact change (`webapp/js/screens/lab.js:252` & `webapp/build_state.py:321`):** Change Lab's lede to `"7 receipts — every feature we built and tested, including offline models and fixed rules."` Pass `4` (or a shared constant `PACER_MIN_PASS = 4`) to `sb.pacer_session(w30, r, 30, PACER_MIN_PASS)` in `build_state.py:321`.

### 15. Breathe's first three seconds look like an engineering test harness, not a HEAT POSTER
- **Where:** `webapp/js/screens/breathe.js:50, 145-153, 439-519`; `webapp/css/screens/breathe.css:18-33, 62-82, 103-105`.
- **Why a judge marks it down:** Compared to Now's thermal relief map and Lab's stamped poster, landing cold on `#/breathe` feels merely tidy and dead: (a) it opens on `SIMULATED` with `0 OF 6 WINDOWS FOLLOWED` and an empty tape whose pacer sine wave (`.br-rib` `#E6D9BE` on `#F2E8D3`, `1.16:1`) is virtually invisible on a projector; (b) the blue water's center disc is two flat black-stroked rings on cream — it reads as a target/donut, not water; (c) **11 rectangular radio buttons** stack in two rows (`HEART RHYTHM FROM`, `BREATHS A MINUTE`, `SPEED`, `SIMULATED BREATHING`) right in the hero; and (d) scrolling below hits two massive empty sections (`--` × 5 in Breathing Rate; `0` and `"Nothing printed yet"` in Session Log). Note how dramatically better `#/breathe?state=locked` reads once the golden windows and live trace are populated!
- **Exact change:**
  1. `webapp/css/screens/breathe.css:103-105`: Give `.br-rib` clear contrast (`fill: rgba(31, 63, 224, 0.16); stroke: var(--heat-blue); stroke-width: 1.5;`) so the target breathing wave is legible from the back row before pressing Start.
  2. `webapp/js/screens/breathe.js:508-516` & `breathe.css:62-82`: Fold `Rate`, `Speed`, and `Sim follow/off-pace` into a single tight bar (or disclose advanced demo switches behind a `"Demo options"` toggle) so the hero leads with the water, one bold `Start` action, and the tape.
  3. `webapp/js/screens/breathe.js:460-470`: Keep `Breathing rate` compact until the first 45 s stretch lands (or pre-populate an optional `"Preview a locked session"` button right in the hero when idle).

### 16. Rhythm's field hides its legend below the 900px projector fold, drops `Dec 3` from the x-axis, shows cryptic `-5` / `0` y-ticks, and lets `Nov 29`'s red dot sink half-below the line
- **Where:** `webapp/js/screens/rhythm.js:189, 205-207, 224-239, 264-265` (`field()`), `webapp/css/screens/rhythm.css:56, 75`.
- **Why a judge marks it down:** On the 1440×900 first viewport: (a) the legend (`Asleep`, `Awake`, `Above the line`) is clipped off below 900px, leaving a stranger staring at hundreds of unexplained white dots and yellow rings on blue; (b) the y-axis prints `0` and `-5` with no explanation of negative scores and never prints the threshold value (`1.28`) on `THE LINE`; (c) the x-axis ends at `Nov 30`, leaving the rightmost Dec 3 blue sliver unlabelled even though the copy says `Latest reading scored Thu, Dec 3`; and (d) because `Nov 29` (`1.315`) is only `0.039` above `1.276`, its 22px red dot sits half-submerged *below* the 6px black line, looking like it did not cross.
- **Exact change (`webapp/js/screens/rhythm.js`):**
  - Line 189: Reserve space for `.rh-field__foot`: `Math.min(400, window.innerHeight - boxTop - skyH - 96)` so the legend fits inside 900px.
  - Line 265: Print the cutoff number on the line label: `h("b", {}, `The line (${fmt.num(thr, 2)})`)`.
  - Line 238: Force a label on the last segment even when `xx > ax + plotW - 24` by right-aligning (`text-anchor: end`) the final `fmt.dateOf(segs.at(-1).t1)` tick.
  - Line 275: Visually clamp crossed dots above the 6px line (`const dotTop = Math.min(skyH - 13, py[i]);`) so every crossing visibly clears the threshold.

### 17. Rhythm's `3 hours` vs `75 hours` strip swallows the 3-hour black bar behind the 32px red dot
- **Where:** `webapp/css/screens/rhythm.css:171-174` (`.rh-gap__win`, `.rh-gap__dot`), `webapp/js/screens/rhythm.js:437-441` (`rule()`).
- **Why a judge marks it down:** On all three viewports (especially 390px and 820px), the black 3-hour window (`width: 4%`) sits directly underneath the 32px red circle + 7px yellow halo (46px total), reducing the visual anchor of `"3 hours vs 75 hours"` to two tiny black nubs poking above and below the red dot.
- **Exact change (`webapp/css/screens/rhythm.css:171-174`):** Put the 3-hour window bar *above* the line and shrink the dots slightly, or anchor `.rh-gap__win` cleanly to the right of the dot's center with a bracket:
  ```css
  .rh-gap__track { position: relative; height: 64px; margin: 0 12px; }
  .rh-gap__win { top: 0; bottom: 50%; min-width: 10px; border-left: 3px solid var(--ink); } /* sits cleanly above the horizontal axis */
  .rh-gap__dot { width: 20px; height: 20px; margin: -10px 0 0 -10px; box-shadow: 0 0 0 3px var(--ink), 0 0 0 5px var(--heat-yellow); }
  ```

### 18. Rhythm's `Beat against beat` Poincaré squares have no axis numbers or direction labels
- **Where:** `webapp/js/screens/rhythm.js:388-396` (`beats()`).
- **Why a judge marks it down:** Four bold colored squares show dot clouds in different corners (blue in top-right, orange in bottom-left) with zero axis labels inside or beside the boxes. A stranger cannot tell whether top-right means fast or slow unless they read the footnote below (`300 to 1,400 milliseconds`).
- **Exact change (`webapp/js/screens/rhythm.js:391-393`):** Add tiny corner axis markers in `svg` (`lo` at bottom-left `x=3, y=97`, `hi` at bottom-right `x=97, y=97` and top-left `x=3, y=8` in `--tone-ink` at `font-size: 6px` mono) and a tiny `"slower ↗"` label along the diagonal.

### 19. Now's `Night breathing` bar chart loses all numbers on 390px phone, uses a circle icon for bars, orphans its legend swatch, and hides the band's tick marks in the bar border
- **Where:** `webapp/js/screens/now.js:407-420, 464` (`breathing()`), `webapp/css/screens/now.css:146-147, 251-253`.
- **Why a judge marks it down:** (a) On 390px (`bw < 44`), `labels` becomes empty and there is no y-axis, leaving 10 identical-height blue/yellow bars with zero numeric scale; (b) `.key-dot` is a blue circle (`border-radius: 50%`) leftover from Wave 1's dot plot even though the chart is now bars; (c) `.now-breath__key` puts bare text nodes inside a `flex-wrap: wrap` `<p>` (also capped at `62ch`), stranding the white band swatch at the end of line 1 while `"the band's own figure, for comparison only"` wraps onto line 2 across *every* viewport; and (d) the white horizontal band ticks sit flush on top of the black bar tops, blending into the borders.
- **Exact change:**
  - `webapp/js/screens/now.js:464`: Wrap each swatch+label pair in `h("span", { class: "now-breath__keyitem" }, ...)` and add `.now-breath__key { max-width: none; gap: 6px 18px; }` + `.now-breath__keyitem { display: inline-flex; align-items: center; gap: 8px; }`.
  - `webapp/css/screens/now.css:147`: Change `.key-dot` to `width: 14px; height: 14px; border-radius: 0;` (a square bar swatch).
  - `webapp/js/screens/now.js:415-417`: Draw a minimal y-axis (`0` and `top`) when `bw < 44`, and draw the band's figure as a distinct centered diamond (`rhombus`) or `--heat-orange` marker with ink casing so it separates visually from the top border of each blue bar.

### 20. Now's thermal map contour labels `100` and `90` collide on every viewport
- **Where:** `webapp/js/ui/thermal.js:138-143` (`layout()`).
- **Why a judge marks it down:** On 1440×900, 820×1100, and 390×844, `100` overlaps and chops the `9` in `90` on the steep upper-right peak because every index line places its label blindly at `Math.floor(pts.length * 0.5)`.
- **Exact change (`webapp/js/ui/thermal.js:137-143`):** Add a 5-line collision guard before pushing a label:
  ```js
  const placed = [];
  for (const { L, lines } of levels) {
    if (L % (step * 2) || !lines.length || lines[0].length < 46) continue;
    const pts = lines[0];
    for (const frac of [0.5, 0.32, 0.68, 0.2, 0.8]) {
      const m = Math.floor(pts.length * frac), lx = pts[m][0] * sx, ly = pts[m][1] * sy;
      if (placed.some(([px, py]) => Math.hypot(px - lx, py - ly) < 30)) continue;
      placed.push([lx, ly]);
      // ... compute angle & push text ...
      break;
    }
  }
  ```

### 21. Lab's Evidence Wall floats row-2 yellow clothespins in empty air and leaves a ~900px empty blue hole on the right
- **Where:** `webapp/css/screens/lab.css:124, 138` (`.lab-wall__rail`, `.lab-rcpt::before`), `webapp/js/screens/lab.js:203, 214-222` (`wall()`).
- **Why a judge marks it down:** At 1440px (4 columns) and 820px (2 columns), only the very top of `.lab-wall__rail` has the black hanging wire, so every second-row receipt (`Personal baseline`, `Irregular rhythm score`, `Burst cutter`) wears a yellow clothespin clipped to nothing. Meanwhile, 7 tall/short receipts in 4 columns put two long receipts in Col 1 (`~1950px`) and only `Arousal step score` in Col 4 (`~1080px`), leaving a huge dead blue void on the lower right.
- **Exact change (`webapp/css/screens/lab.css:138` & `webapp/js/screens/lab.js:203`):**
  1. Restrict the hanging clothespin to the top wire: `.lab-wall__col > .lab-rcpt:not(:first-child)::before { top: -14px; width: 12px; height: 12px; margin-left: -6px; border-radius: 50%; }` (a brass push-pin for lower receipts, clothespin only on the wire).
  2. Cap `.lab-wall__rail` at `3` columns on `1440px` (`mqs[0]` at `1680px` instead of `1360px`), giving 3+2+2 balanced columns with wider, more readable interval strips and eliminating the lower-right void.

### 22. Lab's `The signature` spiral lacks a heart-rate color legend and pushes `6 PM` / `6 AM` against the 390px screen edge
- **Where:** `webapp/js/screens/lab.js:386-390` (`signature()`), `webapp/js/screens/lab/signature.js:22, 58-64` (`signatureMark()`), `webapp/css/screens/lab.css:331` (`.lab-mark__ticks text`).
- **Why a judge marks it down:** Anyone opening `#/lab?section=signature` (or scrolling 8,000px past Now) has no color scale showing what heart rate blue vs magenta vs yellow means. On 390px phone, bumping `.lab-mark__ticks text` to `27px` pushes `6 PM` and `6 AM` outside the `720×720` viewBox right to within 2px of the viewport border, breaking the 20px page gutter.
- **Exact change (`webapp/js/screens/lab/signature.js:22, 32` & `lab.js:389`):** Reduce `r1` from `size * 0.425` to `size * 0.375` (or expand `viewBox` to `"-56 -40 832 800"`) so `6 PM` / `6 AM` sit comfortably inside the gutter at 390px, and append a compact `.legend-heat` strip inside `fig` right above `figcaption`.

### 23. Raw internal metric slugs and developer bug notes leak onto public-facing receipts and Lab wall
- **Where:** `webapp/js/ui/receipt.js:44, 82, 88`, `webapp/js/screens/lab/interval.js:11, 76`, `webapp/js/screens/rhythm.js:513`, `webapp/js/screens/lab/path.js:25, 54-55`.
- **Why a judge marks it down:** The app's copywriting elsewhere is wonderfully crisp and human, then the receipts abruptly dump raw pipeline strings: `WRONG RATE FLAG FRACTION W30`, `MAE SLOW (BREATHS/MIN, REFERENCE <= 9)`, `TEMPORAL AUROC STRESS VS REST`, `ppg_fusion keeps its author's clean_rr time-axis bug`, and `(threshold_from_unseen_wearers), refit as wearers grow, report its spread; never reuse dev 0.38`. In `The Signal Path`, listing `Object.keys(sb)` exposes helper names (`pacer_window_passes`, `arousal_flags`, `threshold_from_unseen_wearers`) as `"11 functions, frozen before the sealed tests."`
- **Exact change:** Add a small plain-language label lookup in `webapp/js/screens/lab/interval.js` and `webapp/js/ui/receipt.js` for metric keys (e.g., `sensitivity_w30` -> `"Paced 30 s windows recognized"`, `wrong_rate_flag_fraction_w30` -> `"Off-pace windows passed by mistake"`), and in `lab/path.js:25` filter to the 7 primary exported feature names (`["personal_baseline", "breath_rate", "pacer_score", "pacer_session", "rhythm_score", "rhythm_score_learned", "arousal_step_scores", "cut_bursts"]`).

### 24. `--ink` on `--heat-pink` (`#0C0A08` on `#E0218A`) fails WCAG AA (`4.47:1 < 4.5:1`), as does cream on pink (`4.17:1`)
- **Where:** `webapp/css/tokens.css:27` (`--heat-pink`), `webapp/css/components.css:202` (`.rangebar[data-tone="pink"]`), `webapp/js/ui/heat.js:5, 33` (`inkOn()`).
- **Why a judge marks it down:** `#0C0A08` on `#E0218A` measures `4.47:1` — failing AA for `< 18.66px bold` text such as `"8 NIGHTS IN 10"` (12px) inside Now's HRV range bar, and `inkOn(65)` around the magenta stop picks `#FFF8E6` (`4.17:1`, also below AA). `audit.js` skipped the SVG text so it went unnoticed.
- **Exact change (`webapp/css/tokens.css:27` & `webapp/js/ui/heat.js:5`):** Shift `--heat-pink` slightly brighter to `#ED3498` (`5.14:1` with `--ink`) so both flat pink blocks and the heat scale stay punchy while clearing WCAG AA comfortably.

### 25. Lab's `What failed` interval chart draws a cream-white `needed 0.65` cutoff line across a bright yellow bar (`1.33:1`)
- **Where:** `webapp/css/screens/lab.css:101, 198` (`.iv__mark`, `.lab-failed .iv`).
- **Why a judge marks it down:** On `Night breathing-events screen` (`0.58 [0.35, 0.81]`), `.lab-failed .iv` sets `--iv-ink: var(--on-ink)` (`#FBF5E6`), making the vertical dashed `needed 0.65` threshold vanish right where it intersects the `#FFD21F` yellow bar — the exact visual proof of why the idea was stopped.
- **Exact change (`webapp/css/screens/lab.css:197-199`):** Mount `.lab-fail__plot` on a `--receipt` paper plate (matching `.lab-sig__plot` on pink) or darken the mark over the bar:
  ```css
  .lab-fail__plot { width: min(100%, 420px); display: grid; gap: 4px; padding: 12px 14px 10px; background: var(--receipt); color: var(--ink); box-shadow: inset 0 0 0 3px var(--ink); }
  .lab-fail__plot .iv { --iv-ink: var(--ink); }
  .lab-fail__plot .iv__axis { color: var(--ink-3); }
  ```

### 26. Sticky top bar (`64px`) covers section headers when scrolling to `#tonight` or `.syncpanel`
- **Where:** `webapp/css/base.css:44, 99` (`.bar`, `.section`), `webapp/css/components.css:285` (`.syncpanel`), `webapp/js/screens/now.js:374` (`bus.setTonight`).
- **Why a judge marks it down:** Clicking `Set Tonight to 5 h 15 min` (under `#/?asof=night` or a fresh short night) calls `section.scrollIntoView({ block: "start" })` on `#tonight`, which lands with the sticky `.bar` slicing across the top padding. Scrolling to `.syncpanel` completely hides its `BAND SYNC` + `SIMULATED` header behind `.bar`. (Only `.lab [data-chapter]` and `.rh-beats` currently define `scroll-margin-top`.)
- **Exact change (`webapp/css/base.css:99`):**
  ```css
  .section, .syncpanel { scroll-margin-top: calc(var(--bar-h) + env(safe-area-inset-top, 0px)); }
  ```

### 27. Top bar at `820px` tablet truncates `.syncbox__more` mid-timestamp (`Snapshot built 2026-12-06 0...`)
- **Where:** `webapp/css/base.css:140-148` (`@media (min-width: 720px) and (max-width: 1023px)`).
- **Why a judge marks it down:** On every route at 820×1100, turning on both `.brand__line` (`Shows its receipts.`) and `.syncbox__more` alongside the full `SYNC BAND` button leaves too little room, clipping the build time right in the middle of the hour (`0...`) and crowding the strapline.
- **Exact change (`webapp/css/base.css:143`):** Keep `.syncbox__more { display: none; }` at `720–1023px` (matching `1024–1279px` at line 158) so the tablet bar stays crisp and unclipped.

### 28. Breathe's black verdict bar fuses into the black bottom tab bar on `820px` tablet and phone
- **Where:** `webapp/css/base.css:73-76` (`.nav` at `max-width: 1023px`), `webapp/css/screens/breathe.css:126` (`.br-verdict`).
- **Why a judge marks it down:** On `820x1100` first viewport, `.br-verdict` (`background: var(--ink)`) lands directly above `.nav` (`background: var(--ink)`) with zero dividing border, visually welding the verdict numeral `0 OF 6 WINDOWS FOLLOWED` onto the navigation strip. The same clash occurs whenever a user scrolls past any black refusal band (Now's `STOPPED` section, Lab's `What failed`) on phone or tablet.
- **Exact change (`webapp/css/base.css:73-76`):** Add a crisp paper rule along the top edge of the fixed mobile/tablet tab bar:
  ```css
  .nav { border-top: 3px solid var(--paper); box-shadow: 0 -3px 0 var(--ink); }
  ```

### 29. Breathe's phone layout buries source/rate controls below the verdict and strips all y-axis cues from the trace
- **Where:** `webapp/css/screens/breathe.css:9-15` (`.br-controls`, `.br-src` order), `webapp/js/screens/breathe.js:140, 158` (`buildTrace()`).
- **Why a judge marks it down:** On 390×844, the first screen shows `SIMULATED` and `START` with no visible way to switch to `Band live` or `Recording` unless the user scrolls past the water, tape, black verdict, and lede (`order: 6`). Meanwhile, `narrow = width < 520` removes `FASTER` / `SLOWER` and the ms ticks completely, leaving an unlabelled line plot on phone.
- **Exact change:** Move `.br-controls` to `order: 3` (or place a compact source pill directly under `h1` at `order: 2`) on mobile, and in `breathe.js:158` render small inside-plot corner labels (`FASTER ↑` at `m.l + 6, m.t + 14` and `SLOWER ↓` at `m.l + 6, m.t + plotH - 6`) when `narrow` is true.

### 30. Breathe's 11 radio buttons fail accessibility checks (unnamed inputs, 39–42px targets) and its log bypasses `js/ui/store.js`
- **Where:** `webapp/js/screens/breathe.js:261-265` (`seg()`), `webapp/css/screens/breathe.css:68-70` (`.br-seg__opt span`), `webapp/js/screens/breathe/log.js:3-15`.
- **Why a judge marks it down:** (a) `?audit=1` flags all 11 `<input type="radio">` controls as `UNNAMED` (nested inside `<label>` without `aria-label` or `id`/`for`) and flags `5`, `6`, `10` at 39–42px wide (`< 44px`) at 820/1440px; (b) `breathe/log.js` writes directly to `localStorage["evenkeel.sessions.v1"]` instead of using `sessionLog` from `js/ui/store.js` (`evenkeel:breathe.sessions`), violating `DESIGN.md:110`, bypassing `store.clearAll()` and the 256 KB namespace cap, and skipping the `store.persistent === false` warning.
- **Exact change:**
  - `webapp/js/screens/breathe.js:262`: Add `"aria-label": `${label}: ${o.label}`` on each radio input.
  - `webapp/css/screens/breathe.css:69`: Add `min-width: 44px;` to `.br-seg__opt span`.
  - `webapp/js/screens/breathe/log.js`: Replace raw `localStorage` calls with `sessionLog.get()`, `sessionLog.push(entry)`, and `sessionLog.clear()` from `../../ui/store.js` (keeping `t_ms` alongside `when`).

### 31. Now's hero entrance takes 2.6–3.3 s to finish, `.now-latest__unit` ignores reduced motion, and clicking Rhythm flags flashes the slip blank
- **Where:** `webapp/js/ui/thermal.js:162-168` (`intro()`), `webapp/css/screens/now.css:18, 43, 79`, `webapp/js/screens/now.js:91`, `webapp/js/screens/rhythm.js:138`.
- **Why a judge marks it down:** (a) At `2000ms` after landing on `#/`, the `LATEST` dot (`2050ms` delay) and receipt slip (`1900ms` delay, typewriter ending ~`3250ms`) still haven't appeared — in a 3-minute pitch, 3.3 seconds feels sluggish; (b) `now.css:18` sets `animation: none` on `.now-latest__num` under `html[data-motion="reduce"]` but omits `.now-latest__unit`, leaving `BPM` animated (and sliced off when interrupted mid-animation, observed in full-page scroll capture); (c) clicking a red flag on Rhythm runs `clipPath: "inset(0 -20px 100% -20px)"` from frame 0, making the entire slip vanish blank before stepping back in.
- **Exact change:**
  - `webapp/js/ui/thermal.js:162-168`: Tighten curtain delays to `40ms / 180ms / 320ms` (`700–850ms` durations), labels at `750ms`, and `mark` at `950ms`.
  - `webapp/css/screens/now.css:18, 43`: Change line 18 to `html[data-motion="reduce"] .now-latest__num, html[data-motion="reduce"] .now-latest__unit { animation: none; }` and cut `.now-slip` delay from `1900ms` to `850ms` (`typewriter` delay `1250ms`).
  - `webapp/js/screens/rhythm.js:138`: Replace the full-hide `clipPath` flash on reading swap with a subtle `transform: translateY(-4px)` settle (`duration: 180ms`) so the receipt never disappears on click.

### 32. Receipt modal gives no visual cue that it scrolls past the serrated bottom edge, and prints `"final pending"` redundantly
- **Where:** `webapp/css/components.css:107` (`.receipt__roll`), `webapp/js/ui/receipt.js:47, 85` (`resultCell()`).
- **Why a judge marks it down:** On both 1440×900 and 390×844, long receipts (`Personal baseline`, `Arousal step score`) cut off cleanly at the bottom zigzag edge mid-sentence (`All the skill is sleep score, which is mostly the`) with no fade, arrow, or cue that `We never claim`, `Safe to say`, and the barcode are below. Also every row on `Personal baseline` prints `final test ...... final pending` instead of `pending` (unlike Lab's `interval.js:40`, which strips `"final "`).
- **Exact change:**
  - `webapp/js/ui/receipt.js:47`: `if (typeof r === "string") return r.replace(/^final\s+/i, "");`
  - `webapp/css/components.css:107`: Add a subtle scroll shadow on `.receipt__roll` (`background: linear-gradient(var(--receipt) 30%, transparent) top / 100% 32px local, linear-gradient(transparent, var(--receipt) 70%) bottom / 100% 32px local, linear-gradient(transparent, rgba(12,10,8,0.16)) bottom / 100% 14px scroll; background-repeat: no-repeat;`) so overflow reads immediately.

### 33. Layout awkwardness at tablet and desktop seams (`820px` hero desert, split `NOV / 19`, staggered Lab failure columns)
- **Where:** `webapp/css/screens/now.css:64-66`, `webapp/js/ui/format.js:20` (`dayShort()`), `webapp/css/screens/lab.css:186-211` (`.lab-failed__list`, `.lab-fail`).
- **Why a judge marks it down:** (a) At 820×1100, `78 BPM` and `YOUR HEART RATE...` stack on the left, leaving an empty 400×280px beige desert on the top right; (b) `Nov 19` splits across lines (`NOV` / `19`) in Now's `h1` at every width; and (c) in Lab's black `What failed` poster on 1440px, `LIFE EVENTS` (1-line heading) finishes ~250px higher than `NIGHT BREATHING-EVENTS SCREEN` (4-line heading), staggering the three `STOPPED` stamps and giant numerals (`0.000`, `0.58`, `p 0.3943`) out of horizontal alignment.
- **Exact change:**
  - `webapp/js/ui/format.js:20`: `dayShort(str) { return fmt.day(str, { day: "numeric", month: "short" }).replace(/ /g, "\u00A0"); }`
  - `webapp/css/screens/now.css:64-66`: Add `.now-hero__words` 2-column grid at `720–1023px` (`.now-latest` left, `h1` aligned right beside it) to eliminate the top-right void.
  - `webapp/css/screens/lab.css:207-208`: Use CSS `subgrid` across rows on `.lab-failed__list` (`grid-template-rows: auto auto auto auto auto auto auto;`) with `.lab-fail { grid-row: span 7; grid-template-rows: subgrid; }` so all three `STOPPED` stamps, giant numerals, and receipt tabs lock onto crisp horizontal baselines.

### 34. Lab's `The Signal Path` contradicts Breathe's live phone relay and orphans `6 RECORDINGS` onto a second row
- **Where:** `webapp/js/screens/lab/path.js:49, 59, 63-64` (`signalPath()`), `webapp/js/screens/lab.js:374`, `webapp/css/screens/lab.css:288-291` (`.lab-node__counts`).
- **Why a judge marks it down:** Right after seeing `Band live` in Breathe, a judge reading `The Signal Path` sees a dashed box feeding into **`THIS APP`** labelled `"Not live on this screen"` / `"Not part of this snapshot. Nothing on this screen is live."` — easily misread as "the app has no working live SDK route." In the black `THIS APP` box, `10 NIGHTS` and `13 DAYS` sit on row 1 while `6 RECORDINGS` drops alone onto row 2 with empty black space beside it.
- **Exact change (`webapp/js/screens/lab/path.js:49, 59` & `webapp/css/screens/lab.css:288`):** Change the SDK chip to `"Live on Breathe"` and Phone App note to `"Streams live beats to Breathe; not included in this static snapshot."` In `lab.css:288`, set `.lab-node__counts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }` (with `font-size: clamp(2.5rem, 1.6rem + 2.4vw, 4.25rem)` on `dd`) so `10`, `13`, and `6` lock into one clean three-column row.

---

## Five Changes That Would Raise the Score Most

1. **Eliminate the four instant-credibility glitches before the projector turns on (Findings #1, #2, #3, #4).** Fix `.replaceChildren(...filter(Boolean))` so Rhythm never prints `"false"` on click; add `max-width: none` to `.rh-ci__scale` so `100%` stops sitting inside the `70–92%` pink bar; add `color: var(--ink)` to `.chip` so Breathe's `SIMULATED` badge isn't `1.33:1` white-on-yellow; and reconcile `hr_grid`, `latest`, and `last_reading_ms` so Now's first slide doesn't show `7:05 PM`, `8:15 PM`, and `Dec 4` terrain below `LATEST`. *(Direct save on **Working Demo 20**, **Polish 20**, and **SDK & Biometric Data 25**.)*
2. **Upgrade `#/breathe` from a sterile test harness to a HEAT POSTER that wins in 3 seconds (Findings #15, #28, #29, #30).** Make the target pacer wave clearly visible on a projector, condense the 11-button control grid, give the cold-start screen immediate visual life (or a one-click 10× showcase), keep the current `server.py` live relay running, and if possible record one real paced session on the Sensor Bio band before tonight so `state.recordings` has a true `paced_bpm` demo. *(Biggest upside on **Creativity 35** and **Working Demo 20**.)*
3. **Make `#/rhythm` self-explanatory in the first viewport and strictly faithful to `RESULTS.md` (Findings #9, #16, #17, #18).** Fit the legend above the 900px fold, print `The line (1.28)` and `Dec 3`, lift the `Nov 29` red dot clear of the 6px line, swap `"NOTHING THAT NEEDS A SECOND LOOK."` for `"NO PERSISTENT PATTERN."`, uncover the 3-hour window bar from behind the red dot, and put `300` / `1,400 ms` corners on the four Poincaré squares. *(Major lift on **SDK & Biometric Data 25** and **Polish 20**.)*
4. **Harden scientific claims and humanize receipts against a sceptical judge's cross-examination (Findings #5, #10, #11, #12, #14, #23).** Acknowledge the `0 of 10` bimodal split on `Sleep score`, rewrite `"SLEEP 5 H 15 MIN OR MORE TONIGHT"` into non-prescriptive copy, note that `11.6` brpm sits above the `<= 9` slow-breathing zone, clarify `9 paced (of 67 total)` on Pacer Check, and map raw metric slugs / dev bug comments (`WRONG RATE FLAG FRACTION W30`, `threshold_from_unseen_wearers`, `clean_rr time-axis bug`) into plain English. *(Locks in **SDK & Biometric Data 25**.)*
5. **Tighten entrance pacing and fix the high-visibility visual polish defects (Findings #6, #7, #19, #20, #21, #26, #31).** Bring Now's `LATEST` pin and receipt slip in around `1 s` instead of `2.6–3.3 s` (and fix `.now-latest__unit` reduced motion), fix Lab's floating row-2 clothespins and 3-column wall balance, add `scroll-margin-top` for the sticky top bar, stop `100`/`90` contour and `0`/`chance 0.125` label collisions, and fix Night Breathing's orphaned legend swatch and phone y-axis. *(Closes out **Polish 20** and **Creativity 35**.)*

---

## Three Things Already Excellent That Must Not Be Touched

1. **Now's thermal relief map (`webapp/js/ui/thermal.js` + `webapp/js/ui/contour.js`).** A genuine hillshaded, 5-bpm terraced contour map with a marching-squares coastline around the hatched-paper `"NO READINGS"` sea, composite-only 3-layer curtain wipe, and the angled till receipt lying naturally in the empty sea. It destroys the "health dashboard of cards" cliché in the first half-second and is pure hackathon-winning craft. (Fix the `100`/`90` label collision and tighten the delay, but touch nothing about the map aesthetic or shader.)
2. **Lab's hero and `"WE TESTED THIS. IT FAILED. SO THE APP DOES NOT SHOW IT."` poster (`webapp/js/screens/lab.js` + `webapp/css/screens/lab.css`).** The `6 HELD UP / 1 WEAK / 3 STOPPED` distressed rubber stamps beside the interactive till roll over the split yellow field, followed by the jet-black refusal poster with red strikethroughs (`0.000`, `0.58`, `p 0.3943`), turns scientific rigor into unforgettable graphic design. Keep the exact composition, color cadence, and unapologetic voice.
3. **The literal till receipt sheet & evidence architecture (`webapp/js/ui/receipt.js` + `webapp/js/ui/sheet.js` + `webapp/js/ui/grades.js`).** Serrated till paper, dotted leader rows, deterministic barcode, overshoot-stamped grades, drag-to-dismiss `<dialog>` sheet, and URL-addressable `?receipt=<key>` links wired straight to sealed `evidence.json` numbers. Every claim opening to its proof is the heart of Even Keel — add a scroll-fade cue and clean up metric labels, but never flatten or replace the till receipt itself.
