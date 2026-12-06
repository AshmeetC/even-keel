# Accessibility review of the new screens

This review checks the seven screens built today (`trials`, `twin`, `schedule`, `ask`, `account`, `connect`, `judge`), the guest poster and public styles in `webapp/css/public.css`, the navigation in `webapp/index.html`, and the shared styles and helpers they depend on (`webapp/css/tokens.css`, `webapp/css/base.css`, `webapp/css/components.css`, `webapp/js/app.js`, `webapp/js/ui/sheet.js`, `webapp/js/screens/twin/curves.js`, `webapp/js/screens/twin/receipts.js`, `webapp/js/schedule/ring.js`, `webapp/css/cardcheck.css`).

Every finding lists the exact file and line, what a person meets when using a phone, keyboard, screen reader, or reduced motion, and the exact code or CSS fix. Items are ordered by how many people they affect, starting with issues that hit every phone reader or every visitor on a screen and moving down to screen-specific keyboard and screen-reader blockers.

All contrast ratios were computed directly from the hex values in `webapp/css/tokens.css` and `webapp/css/screens/twin.css` against WCAG 2.1 thresholds: 4.5:1 for normal text, 3:1 for large display text (24 px regular or 18.66 px bold and up), and 3:1 for focus rings and chart graphics. The full table of checked pairs is at the end.

---

## 1. Text under 16 px on a phone across all seven screens and the navigation

- **Files and lines:**
  - `webapp/css/tokens.css:50-51` (`--fs-4: 0.9375rem` = 15 px; `--fs-5: 0.8125rem` = 13 px below 1024 px)
  - `webapp/css/base.css:200` (`.nav > .nav__item` = `0.75rem`, 12 px on phones), `240` (`.navsheet__close` = `0.875rem`, 14 px), `247` (`.navsheet__item span` = 13 px)
  - `webapp/css/components.css:31` (`.receipt-tab` = 14 px), `65` (`.stamp--sm` = 13 px), `89` (`.receipt` = 15 px), `116, 121, 131` (receipt meta/foot = 13 px), `353` (`.wtag` = `0.75rem`, 12 px)
  - `webapp/css/screens/trials.css:173` (`.tr-cell__st, .tr-cell__chk` = `0.5625rem`, **9 px** at 420 px and below), `59` (`0.6875rem`, 11 px), `107` (`.tr-slot` = 11 px), `57` (`.tr-cell__n` = 12 px), `31, 75, 88, 91, 93, 116, 120` (13 px), `18, 118, 133, 150` (14 px), `30, 71` (15 px)
  - `webapp/css/screens/account.css:69` (`.ac-chip` in the masthead = `0.625rem`, **10 px** at 520 px and below), `64` (11 px), `73` (`.ac-demo` = 12 px), `46, 48` (13 px), `42` (15 px)
  - `webapp/css/screens/twin.css:51` (`.tw-tile__stamp` = `0.6875rem`, **11 px**, carrying the "not a prediction for you" warning), `87` (`.tw-group__note` = 11 px), `12, 120` (13 px), `93` (13 px)
  - `webapp/css/screens/connect.css:75` (`.vtag` = `0.75rem`, 12 px), `46-47` (13 px), `30, 38` (15 px)
  - `webapp/css/public.css:78` (`.jg-slip__id` = `0.75rem`, 12 px), plus `--fs-5` (13 px) and `--fs-4` (15 px) on `.jg-slip__meta`, `.jg-log`, `.jg-slip__why`, `.jg-btn`, `.jg-more__a span`
  - `webapp/css/screens/ask.css:57, 64` (`.ak-line__chk`, `.ak-cite` = 13 px), `80` (`.ak-chip` = 15 px on phones)
  - `webapp/css/screens/schedule.css:18` (`.sc-ring__hour` = 15 px), `27` (`.sc-ring__small` = 13 px), `127` (13 px), plus `--fs-5` (13 px) and `--fs-4` (15 px) on `.sc-readout`, `.sc-legend`, `.sc-best__table`, `.sc-rules__list`, `.sc-model__say`
  - `webapp/css/cardcheck.css:18-19` (`.cardstamp__key`, `.cardstamp__note` = 13 px)
- **What a user meets:** On a 390 px phone, body-level explanations, receipt lines, warnings, navigation labels, and the masthead Sign-in chip drop well below 16 px. At 9 px to 11 px (`trials.css:173`, `account.css:69`, `twin.css:51`), people holding a phone at normal distance or anyone with mild vision loss have to pinch-zoom to read whether a night was measured, what the masthead button says, or the warning that a study is not a prediction. (Input fields themselves are 16 px or larger, so they do not trigger iOS zoom on focus.)
- **Exact fix:** Raise the base tokens on phones in `webapp/css/tokens.css:50-51` and lift the worst phone overrides to at least `1rem` (16 px):
  ```css
  /* webapp/css/tokens.css:50-51 */
  --fs-4: 1rem;       /* 16px on phones */
  --fs-5: 1rem;       /* 16px on phones, or at minimum 0.875rem only for short non-prose codes */
  ```
  ```css
  /* webapp/css/screens/trials.css:55, 169-174 (use 4 columns on phones so text fits at 16px) */
  @media (max-width: 420px) {
    .tr-cells { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
    .tr-cell__n, .tr-cell__st, .tr-cell__chk { font-size: 1rem; }
  }
  /* webapp/css/screens/account.css:69 */
  @media (max-width: 520px) { .ac-chip { font-size: 1rem; padding: 4px 10px; max-width: 10rem; } }
  /* webapp/css/screens/twin.css:51 */
  .tw-tile__stamp { font-size: 1rem; }
  /* webapp/css/screens/ask.css:57, 64, 80 */
  .ak-line__chk, .ak-cite { font-size: 1rem; }
  @media (max-width: 719px) { .ak-chip { font-size: 1rem; } }
  /* webapp/css/base.css:200 */
  @media (max-width: 719px) { .nav > .nav__item { gap: 4px; font-size: 1rem; letter-spacing: 0.02em; } }
  /* webapp/css/components.css:353 and webapp/css/screens/connect.css:75 and webapp/css/public.css:78 */
  .wtag, .vtag, .jg-slip__id { font-size: 1rem; }
  ```

---

## 2. Judge headline fails contrast even for large display text (2.90:1)

- **File and line:** `webapp/css/public.css:44` (`.jg-title__hot`, used in `webapp/js/screens/judge.js:47`)
- **What a user meets:** The highlighted last line of the main headline ("ITS RECEIPTS.") sets `--paper` (`#F2E8D3`) text on `--heat-red` (`#FF3D2E`). That ratio is **2.90:1**, which fails even the 3:1 WCAG AA minimum for large display type. On a phone in room glare or for anyone with low vision, the main phrase of the judge page washes out. `webapp/DESIGN.md:17` itself says text on red must be `--ink`.
- **Exact fix:** Change `color` in `webapp/css/public.css:44` from `var(--paper)` to `var(--ink)` (`#0C0A08` on `#FF3D2E` = **5.61:1**):
  ```css
  .jg-title__hot { color: var(--ink); background: var(--heat-red); justify-self: start; padding: 0.06em 0.12em 0; margin-top: 0.06em; box-shadow: var(--e-print); }
  ```

---

## 3. Guest poster red circle cuts text contrast to 2.21:1 and 2.66:1

- **File and line:** `webapp/css/public.css:29-33` (`.pg-poster::after` behind `.pg-kicker` and `.pg-title`, used in `webapp/js/ui/public/guest.js:22-26`)
- **What a user meets:** `.pg-poster::after` places a 180 px red circle (`#FF3D2E` at 0.95 opacity over `#0C0A08`, giving `#F33A2C`) in the top-right corner directly behind the text. On a 390 px phone, the kicker (`--on-ink-2` `#CFC3AA` = **2.21:1**; `--heat-yellow` `#FFD21F` = **2.66:1**) and the title (`--heat-yellow` = **2.66:1**; `--on-ink` `#FBF5E6` = **3.54:1**) overlap that circle and fail contrast.
- **Exact fix:** Move the decorative circle out from behind the headline and kicker, or hide it on narrow screens in `webapp/css/public.css:29`:
  ```css
  .pg-poster::after { content: ""; position: absolute; right: -60px; bottom: -60px; top: auto; width: 160px; height: 160px; background: var(--heat-red); border-radius: 50%; opacity: 0.95; }
  @media (max-width: 719px) { .pg-poster::after { display: none; } }
  ```

---

## 4. Sleep window low-point section small text fails 4.5:1 contrast (4.23:1)

- **File and line:** `webapp/css/screens/schedule.css:56-57` (`.sc-low .micro`) and `webapp/css/screens/schedule.css:62` (`.sc-strip__axis`), rendered by `webapp/js/screens/schedule.js:176-177`
- **What a user meets:** Both selectors set `color: var(--on-ink-2)` (`#CFC3AA`) on `background: var(--heat-blue)` (`#1F3FE0`). The computed contrast ratio is **4.23:1**, below the 4.5:1 minimum for 13 px / 14 px monospace text. Low-vision readers struggle to read the source caveat and the "early / middle / late / lowest at" axis header.
- **Exact fix:** Use `var(--on-ink)` (`#FBF5E6` on `#1F3FE0` = **6.78:1**) in `webapp/css/screens/schedule.css:57, 62`:
  ```css
  .sc-low .micro { color: var(--on-ink); }
  .sc-strip__axis { display: grid; grid-template-columns: 70px minmax(0, 1fr) 80px; margin: 0 0 6px; max-width: none; color: var(--on-ink); }
  ```

---

## 5. Touch targets under 44 px on phone controls, banners, clock arcs, and standalone links

- **Files and lines:**
  - `webapp/css/screens/ask.css:62-63` (`.ak-cite` citation buttons and links: `min-height: 32px`, spaced 6 px apart)
  - `webapp/css/screens/connect.css:76` (`.vtag button` Disconnect button on the fixed banner: `min-height: 32px`)
  - `webapp/css/components.css:351-354` (`.wtag--demo` link) and `webapp/css/screens/account.css:72-73` (`.ac-demo` link): ~32 px tall when text fits on one line
  - `webapp/js/schedule/ring.js:37, 60-62` (clickable `.sc-ring__night` SVG arcs: `strokeWidth` is `Math.max(3, Math.min(18, gap * 0.7))`, which drops to **3 px to 18 px** thick on a phone)
  - Standalone `<p><a>` links with ~25 px tap height: `webapp/js/screens/account.js:56-57` (`.ac-more p a`), `webapp/js/screens/connect.js:67-69` (`.cn-not p a`), `webapp/js/screens/schedule.js:309`
  - `webapp/css/base.css:222` (at 1024 to 1279 px, `.nav > .nav__item` has `padding: 0 7px; font-size: 0.875rem`, making 3-letter tabs like "Now", "Ask", and "Lab" roughly 34 px wide on touch laptops and landscape tablets)
- **What a user meets:** Phone users and anyone with hand tremor or motor difficulty mis-tap citation pills on Ask, miss the Disconnect button on the connected-band banner, hit the wrong stacked link on Account or Connect, or cannot tap a specific 3 px night arc on the Sleep window clock.
- **Exact fix:**
  ```css
  /* webapp/css/screens/ask.css:61-63 */
  .ak-line__src { display: flex; flex-wrap: wrap; gap: 8px; }
  .ak-cite { display: inline-flex; gap: 5px; align-items: center; min-height: 44px; padding: 8px 10px; ... }

  /* webapp/css/screens/connect.css:76 */
  .vtag button { min-height: 44px; padding: 0 12px; ... }

  /* webapp/css/components.css:354 and webapp/css/screens/account.css:72-73 */
  .wtag--demo, .ac-demo { min-height: 44px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }

  /* webapp/css/screens/account.css, connect.css, schedule.css (standalone link paragraphs) */
  .ac-more p a, .cn-not p a, .sc-model__head p a { display: inline-flex; align-items: center; min-height: 44px; }

  /* webapp/css/base.css:222 */
  @media (min-width: 1024px) and (max-width: 1279px) {
    .nav > .nav__item { min-width: 44px; justify-content: center; padding: 0 7px; font-size: 0.875rem; letter-spacing: 0.02em; }
  }
  ```
  For `webapp/js/schedule/ring.js` and `webapp/js/screens/schedule.js:93`, add visible Previous night / Next night `<button type="button">` controls (`min-height: 44px`) beside `.sc-readout` so touch users do not have to hit a 3 px arc.

---

## 6. Meaning carried by colour alone and low line contrast on Sleep window charts

- **Files and lines:**
  - `webapp/js/screens/schedule.js:310-312, 347-348` and `webapp/css/screens/schedule.css:41-42, 117` (alertness model chart: `.sc-model__usual` vs `.sc-model__prop`)
  - `webapp/js/schedule/ring.js:61` and `webapp/js/screens/schedule.js:85-91, 108` (24-hour clock ring resting heart rate)
- **What a user meets:**
  1. On the alertness chart, "After your usual window" (`#0C0A08`) and "After the proposed window" (`#FF3D2E`) are both solid 4 px lines with no dash pattern and no on-line label. The only difference in both the chart and its legend is colour. Worse, `#FF3D2E` on `--paper` (`#F2E8D3`) is **2.90:1**, failing the 3:1 non-text contrast threshold, and for red-blind (protanopia) readers the red line darkens to look almost identical to the black line.
  2. On the 24-hour clock ring, each night's resting heart rate is shown only by stroke colour (`heat(r.rhr)`), with no heart-rate colour legend on the screen, and `sayNight()` (`schedule.js:85-91`) never prints `r.rhr` in the readout. A colour-blind or screen-reader user has no way to read any night's resting heart rate on the clock.
- **Exact fix:**
  ```css
  /* webapp/css/screens/schedule.css:42, 117 */
  .sc-key--line-prop { height: 4px; margin-top: 8px; background: repeating-linear-gradient(90deg, var(--stamp-stopped) 0 8px, transparent 8px 13px); box-shadow: none; }
  .sc-model__prop { stroke: var(--stamp-stopped); stroke-dasharray: 10 5; }
  ```
  (`--stamp-stopped` `#C8170F` on `--paper` `#F2E8D3` is **4.81:1**.) Also add end-of-line `<text>` labels ("Usual" and "Proposed") in `drawModel()` (`webapp/js/screens/schedule.js:347-348`).
  In `webapp/js/screens/schedule.js:90`, add resting heart rate to `sayNight()`:
  ```js
  has(r.rhr) ? `Resting heart rate ${fmt.num(r.rhr, 0)} bpm. ` : "",
  ```
  And render the shared `.legend-heat` bar below `.sc-legend` on `schedule.js:112` so sighted users can decode the arc colours.

---

## 7. Invisible focus indicator on active phone/tablet nav tabs (1.00:1) and low-contrast focus on the fixed banner

- **Files and lines:**
  - `webapp/css/base.css:193` vs `webapp/css/base.css:107, 197` (`.nav__item[aria-current="page"]` and `.nav__more.is-current` below 1024 px)
  - `webapp/css/components.css:361` (`.wtag:focus-visible, .wtag__act:focus-visible`)
- **What a user meets:** Below 1024 px, the current bottom navigation tab has `background: var(--heat-yellow)` (`#FFD21F`), and `.nav__item:focus-visible` draws `outline: 3px solid var(--heat-yellow); outline-offset: -3px;` inside it. That is yellow on yellow (**1.00:1**), completely invisible to a keyboard user tabbing through the bottom bar. Separately, `.wtag:focus-visible` uses `outline: 3px solid var(--heat-blue)` (`#1F3FE0`); when the black demo banner floats over dark sections (`.jg-tally`, `.pg-poster`, `.ac-privacy`, `.sc-warn`), blue against `#0C0A08` is **2.68:1** (under 3:1).
- **Exact fix:**
  ```css
  /* webapp/css/base.css inside @media (max-width: 1023px) after line 197 */
  .nav__item[aria-current="page"]:focus-visible,
  .nav__more.is-current:focus-visible { outline: 3px solid var(--ink); outline-offset: -4px; }

  /* webapp/css/components.css:361 */
  .wtag:focus-visible, .wtag__act:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; box-shadow: 0 0 0 6px var(--heat-yellow); }
  ```

---

## 8. Closing any receipt dialog drops keyboard focus to the top of the page

- **File and line:** `webapp/js/ui/sheet.js:8-28, 66-68` (used by `webapp/js/screens/twin.js:50`, `webapp/js/screens/schedule.js:61`, `webapp/js/screens/ask.js:112`, `webapp/js/screens/judge.js:123`)
- **What a user meets:** `openSheet()` opens a modal `<dialog>` without recording which button opened it. When the user presses Escape or activates "Close", `finish()` runs `dlg.close(); dlg.remove();` (`sheet.js:19`). Removing the dialog from the DOM drops keyboard focus to `<body>`, forcing keyboard and screen-reader users to tab from the top of the page back down to where they were.
- **Exact fix:** Capture the opener before `dlg.showModal()` and return focus to it in `finish()` in `webapp/js/ui/sheet.js:14-20`:
  ```js
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let closed = false;

  function close(instant = false) {
    if (closed) return;
    closed = true;
    const finish = () => {
      if (dlg.open) dlg.close();
      dlg.remove();
      if (current === api) current = null;
      if (onClose) onClose();
      if (!instant && opener && opener.isConnected) opener.focus();
    };
  ```

---

## 9. Sliders lose their focus ring completely in Firefox (and keep a 28 px thumb on Twin)

- **Files and lines:** `webapp/css/components.css:245-246` (affects `webapp/js/screens/twin.js:187` and `webapp/js/screens/schedule.js:216`) and `webapp/css/screens/twin.css:106-107`
- **What a user meets:** `components.css:245` removes the focus outline and box-shadow from `.slider:focus-visible`, and line 246 restores a focus ring only on `::-webkit-slider-thumb`. In Firefox, keyboard users tabbing onto the "Change this" slider (Twin) or "Hours asleep to aim for" slider (Sleep window) get zero visible focus indicator. In addition, `twin.css:106-107` enlarges only the WebKit track and thumb to 44 px, leaving Firefox at 28 px.
- **Exact fix:** Add Firefox thumb focus and sizing rules:
  ```css
  /* webapp/css/components.css:246 */
  .slider:focus-visible::-webkit-slider-thumb { outline: 3px solid var(--ink); outline-offset: 3px; box-shadow: 0 0 0 6px var(--heat-yellow); }
  .slider:focus-visible::-moz-range-thumb { outline: 3px solid var(--ink); outline-offset: 3px; box-shadow: 0 0 0 6px var(--heat-yellow); }

  /* webapp/css/screens/twin.css:106-107 */
  .tw-slider::-moz-range-track { height: 18px; background: linear-gradient(90deg, var(--heat-red) var(--fill, 50%), var(--paper-lo) var(--fill, 50%)); box-shadow: inset 0 0 0 3px var(--ink); }
  .tw-slider::-moz-range-thumb { width: 38px; height: 38px; }
  ```

---

## 10. Live-region speech spam during syncing, Ask printing, and Connect band pulls

- **Files and lines:**
  - `webapp/index.html:86` + `webapp/js/app.js:130, 139, 145-149` (`#syncbox` has `aria-live="polite"` around both the Sync button and the 1-second elapsed timer `[data-sync-elapsed]`)
  - `webapp/js/screens/ask.js:56, 73-80, 151` (`out` has `aria-live="polite"` around `box` with `role="status"` and the 1-second timer `sec`, and then replaces `out` with the entire multi-section receipt)
  - `webapp/js/screens/connect.js:72, 121-124` (`lines` has `aria-live="polite"` and updates `nightsV.textContent` up to 31 times in rapid succession during a pull)
- **What a user meets:** While a sync runs or Ask is waiting for the model, screen readers re-read the status line every single second ("1 s", "2 s", "3 s"...), flooding the speech queue. On Ask, when the answer arrives, the screen reader starts reciting the entire receipt verbatim behind the queued timer messages. On Connect, pulling 30 days queues 31 rapid "N (M of 31 days)" updates.
- **Exact fix:** Keep interactive controls, ticking timers, and full receipts outside `aria-live`, and announce only concise state changes in a dedicated `role="status"` element:
  - In `webapp/index.html:86` and `webapp/js/app.js:133-150`: remove `aria-live="polite"` from `#syncbox` and add `<span class="sr-only" id="sync-status" role="status" aria-live="polite"></span>` updated only inside `emitSync()` when `api.phase` changes (never inside the `setInterval` ticker).
  - In `webapp/js/screens/ask.js:56, 72-80, 151`: remove `aria-live="polite"` from `out` and `role="status"` from `box`. Add `const liveStatus = h("p", { class: "sr-only", role: "status", "aria-live": "polite" });` once on render, set `liveStatus.textContent = "Printing answer. Checking figures."` in `printing()`, and set `liveStatus.textContent = r.ok ? `Answer printed. Verdict: ${v.label}. ${printed} lines printed.` : `Nothing printed. ${r.error || ""}` ` in `show()`.
  - In `webapp/js/screens/connect.js:72, 121-124`: remove `aria-live="polite"` from `lines` and add one `<p class="sr-only" role="status" aria-live="polite">` updated only on coarse milestones (checking key, reading nights, finished, failed).

---

## 11. Motion and smooth scrolling ignore reduced-motion settings or keep long animation delays

- **Files and lines:**
  - `webapp/css/base.css:3, 6, 139-141` (`scroll-behavior: smooth` is not disabled in `@media (prefers-reduced-motion: reduce)`, and lines 139-141 do not zero `animation-delay` or `transition-delay`)
  - `webapp/css/screens/twin.css:121, 127` (`.tw-slip.is-printing .tw-slip__paper` 700 ms clip-path wipe and `.tw-slip__stamp` 260 ms slam with **640 ms delay**; no `html[data-motion="reduce"]` override)
  - `webapp/css/screens/trials.css:42, 78` (`.tr-word__word` 760 ms `num-rise` and `.tr-rc__stamp .stamp` 280 ms `stamp-in` with **200 ms delay**; no `html[data-motion="reduce"]` override)
  - `webapp/js/screens/connect.js:105` (`receipt.scrollIntoView({ block: "start", behavior: "smooth" })` with no reduced-motion check; lines 92 and 138 also ignore `ctx.motion?.reduced`)
  - `webapp/css/screens/connect.css:49, 57, 79` (missing `html[data-motion="reduce"]` for `.cn-row` and `.cn-stamp`, which has a 120 ms delay)
  - `webapp/js/screens/trials.js:94` and `webapp/js/screens/twin.js:76` (`scrollIntoView({ block: "start" })` inherits smooth scroll instead of using `"instant"` under reduced motion)
  - `webapp/js/ui/sheet.js:16-28` and `webapp/css/components.css:71-81` (no `html[data-motion="reduce"]` rule for `.sheet__feed` / `.sheet__scrim`, and `close()` falls back to a 380 ms timer)
- **What a user meets:** Users who enable "Reduce motion" in their OS still hit smooth scrolling on Connect (line 105), wait 640 ms for the Twin slip warning stamp to appear out of nowhere (because `animation-delay` is not cleared), and wait 200 ms for the Trials receipt stamp. Users with `?motion=reduce` still see the full Trials, Twin, Connect, and receipt-sheet animations.
- **Exact fix:**
  ```css
  /* webapp/css/base.css:139-141 */
  @media (prefers-reduced-motion: reduce) {
    html { scroll-behavior: auto; }
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-delay: 0ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      transition-delay: 0ms !important;
    }
  }
  /* webapp/css/screens/twin.css (end of file) */
  html[data-motion="reduce"] .tw-slip.is-printing .tw-slip__paper,
  html[data-motion="reduce"] .tw-slip.is-printing .tw-slip__stamp { animation: none; }
  /* webapp/css/screens/trials.css (end of file) */
  html[data-motion="reduce"] .tr-word__word,
  html[data-motion="reduce"] .tr-rc__stamp .stamp { animation: none; }
  /* webapp/css/screens/connect.css:79 */
  html[data-motion="reduce"] .cn-row, html[data-motion="reduce"] .cn-stamp { animation: none; }
  @media (prefers-reduced-motion: reduce) { .cn-row, .cn-stamp { animation: none; } }
  /* webapp/css/components.css (after line 81) */
  html[data-motion="reduce"] .sheet__feed, html[data-motion="reduce"] .sheet__scrim { transition: none; }
  ```
  In `webapp/js/screens/connect.js:105` (and lines 92, 138): use `behavior: ctx.motion?.reduced ? "auto" : "smooth"`. In `webapp/js/screens/trials.js:94` and `webapp/js/screens/twin.js:76`: pass `behavior: ctx.motion?.reduced ? "instant" : "auto"`. In `webapp/js/ui/sheet.js:20`: treat `if (instant || document.documentElement.dataset.motion === "reduce") return finish();`.

---

## 12. Trials start form destroys keyboard focus on every radio change and calibration load

- **File and line:** `webapp/js/screens/trials.js:125, 158, 163`
- **What a user meets:** Every radio `<input>` in "Start a trial" calls `draw()` in its `onchange` handler (line 125), and `draw()` calls `body.replaceChildren(...)` (line 158), deleting the entire form and recreating it from scratch. As soon as a keyboard user presses Down Arrow to move from "Slow breathing" to "Earlier bedtime", the focused radio button is removed from the DOM and focus drops back to `<body>`. The same happens if `loadCal().then(...)` (line 163) finishes while the user is already in the form or typing in `.tr-own`.
- **Exact fix:** Preserve focus when re-rendering, or better, update only `.tr-see` and the `.is-on` classes without replacing the radio inputs. Quickest safe fix if keeping `draw()`:
  ```js
  /* webapp/js/screens/trials.js:122, 158-160 */
  const draw = ({ keepFocus = false } = {}) => {
    const active = keepFocus ? document.activeElement : null;
    const focusSel = active?.name && active?.value
      ? `input[name="${CSS.escape(active.name)}"][value="${CSS.escape(active.value)}"]`
      : active?.classList?.contains("tr-own") ? "input.tr-own" : null;
    ...
    body.replaceChildren(...);
    if (focusSel) body.querySelector(focusSel)?.focus();
  };
  ```
  Pass `draw({ keepFocus: true })` from `onchange` (line 125) and from `loadCal().then(...)` (line 163) when `body.contains(document.activeElement)`.

---

## 13. Twin study tiles and day-ahead twin card hide all figures and warnings from screen readers

- **File and line:** `webapp/js/screens/twin.js:141-150` (`.tw-tile`) and `webapp/js/screens/twin.js:298-311` (`.tw-lock__right`)
- **What a user meets:** Both elements are `<button>` elements carrying an `aria-label` (`"${st.outcome}, ${studyName(st)}. Open its receipt."` and `"The day-ahead twin we tried. Open its receipt."`). Because `aria-label` on a `<button>` overrides all child text for assistive technology, screen-reader users cannot hear the ratio (`1.18`), the group name, the 95% interval, the 60+ caveat, the "not a prediction for you" warning, or any of the day-ahead twin's four skill scores and "Did not beat the average" stamp without opening every receipt one by one.
- **Exact fix:** Change each tile and the day-ahead card from an outer `<button>` to an `<article>` (so screen readers can browse every line naturally) and make the `"Receipt"` badge at the bottom a real `<button type="button">` with the descriptive `aria-label` (with a stretched `::after` overlay if you want the whole card clickable by pointer):
  ```js
  /* webapp/js/screens/twin.js:141, 150 */
  return h("article", { class: "tw-tile", dataset: { tone, curve: st.id } },
    ...
    h("button", { class: "tw-tile__open", type: "button",
      "aria-label": `Open receipt for ${st.outcome}, ${studyName(st)}`,
      onclick: () => open(figureReceipt(st, marks, hb), `Receipt for ${st.outcome}`) }, "Receipt"));
  ```
  ```css
  /* webapp/css/screens/twin.css:52 */
  .tw-tile__open { min-height: 44px; padding: 0 14px; ... }
  .tw-tile__open::after { content: ""; position: absolute; inset: 0; }
  ```
  Apply the same `<article>` + `<button class="tw-tile__open">` pattern to `.tw-lock__right` (`webapp/js/screens/twin.js:298-311`).

---

## 14. Judge page never announces signature verification verdicts to screen readers

- **File and line:** `webapp/js/screens/judge.js:40-41, 74-76, 84, 108-109, 141-147`
- **What a user meets:**
  1. On load, `aria-live="polite"` sits only on `tally` (line 40), not on `tallySay` (line 41). When the check finishes, a screen reader announces only `"18 of 18"`, never `"signed cards check out"` or `"This browser cannot check Ed25519 signatures"`.
  2. When the user clicks "Verify on this phone" or "Change one digit", `log` announces each intermediate step, and then the actual verdict (`"Signature checks out"` or `"Signature does not match"` and `"Your edit, in this phone's memory only"`) is appended to `seal` (line 108, no `aria-live`), while the big rubber stamp `big` has `aria-hidden="true"` (line 109). Screen-reader users never hear whether the card passed or went VOID.
  3. If loading cards throws (line 84), the error `<p>` has no `role="alert"`.
- **Exact fix:**
  ```js
  /* webapp/js/screens/judge.js:40-41, 50-51 */
  const tally = h("p", { class: "jg-tally__n" }, h("span", { class: "num" }, "…"));
  const tallySay = h("p", { class: "jg-tally__say" }, `Checking every signed card on this ${HERE}.`);
  const tallyLive = h("div", { role: "status", "aria-live": "polite", "aria-atomic": "true" }, tally, tallySay);
  /* put tallyLive inside .jg-tally on line 51 */

  /* webapp/js/screens/judge.js:84 */
  slipsHost.replaceChildren(h("p", { class: "jg-sub", role: "alert" }, "The signed cards could not be read, so nothing here is shown as checked."));

  /* webapp/js/screens/judge.js:108 */
  const seal = h("div", { class: "jg-seal", role: "status", "aria-live": "polite", "aria-atomic": "true" });
  ```

---

## 15. Twin Habit and Study tab buttons drop keyboard focus on every switch

- **File and line:** `webapp/js/screens/twin.js:261-267`
- **What a user meets:** Activating any Habit button ("Hours asleep", "Time you fall asleep") or Study button in "What if" calls `tabs()`, which runs `habitTabs.replaceChildren(...)` and `curveTabs.replaceChildren(...)`. That deletes the button that has keyboard focus and drops focus back to `<body>`.
- **Exact fix:** Remember which group had focus and restore focus to its newly active button in `webapp/js/screens/twin.js:261-267`:
  ```js
  function tabs(refocus = null) {
    habitTabs.replaceChildren(...metrics.map(m => h("button", { class: "tw-tab", type: "button", "aria-pressed": String(m === metric),
      onclick: () => { if (m === metric) return; metric = m; curve = curvesFor(m)[0]; to = defaultTo(m, cfgOf(m)); lastGc = undefined; tabs("habit"); update(); } }, SLIDERS[m].word)));
    curveTabs.replaceChildren(...curvesFor(metric).map(st => h("button", { class: "tw-tab tw-tab--curve", type: "button", "aria-pressed": String(st === curve),
      onclick: () => { if (st === curve) return; curve = st; lastGc = undefined; tabs("curve"); update(); } },
      h("b", {}, studyName(st)), " ", st.outcome.replace(/\s*\(.*\)$/, ""))));
    if (refocus === "habit") habitTabs.querySelector('[aria-pressed="true"]')?.focus();
    if (refocus === "curve") curveTabs.querySelector('[aria-pressed="true"]')?.focus();
  }
  ```

---

## 16. Sleep window 24-hour clock is a focusable `<div>` with no interactive ARIA role

- **File and line:** `webapp/js/screens/schedule.js:93-99` (and `webapp/js/schedule/ring.js:38, 60-62`)
- **What a user meets:** `ringBox` is `<div class="sc-ring" tabindex="0" aria-label="Your nights on a clock. Use the arrow keys to step through the nights.">`. Because a plain `<div>` has a generic role, ARIA forbids naming it and screen readers (NVDA, JAWS, VoiceOver) either ignore the `aria-label` or stay in browse mode, where pressing Left/Right/Up/Down moves the reading cursor instead of stepping through nights.
- **Exact fix:** Give `ringBox` an interactive `role="slider"` with value attributes updated in `pick()` (plus `Home` and `End` keys):
  ```js
  /* webapp/js/screens/schedule.js:93-99 */
  const ringBox = h("div", { class: "sc-ring", tabindex: "0", role: "slider",
    "aria-roledescription": "night selector",
    "aria-label": "Your nights on a clock",
    "aria-valuemin": "1", "aria-valuemax": String(rows.length), "aria-valuenow": String(picked + 1) });
  ```
  Inside `pick(i)` (`schedule.js:94`), update `ringBox.setAttribute("aria-valuenow", String(i + 1))` and `ringBox.setAttribute("aria-valuetext", readout.textContent)`. Also handle `Home` (`pick(0)`) and `End` (`pick(rows.length - 1)`) in the `keydown` handler.

---

## 17. Sleep window slider announces bare numbers and never announces the new bedtime, wake time, or model

- **File and line:** `webapp/js/screens/schedule.js:216-221, 224-257, 293`
- **What a user meets:** The "Hours asleep to aim for" slider has no `aria-valuetext`, no `<label for>`, and neither `windowOut` (the new "In bed" and "Up" times), `hoursOut`, nor `modelSay` has `aria-live`. A screen-reader user pressing arrow keys hears only `"7.25"`, `"7.5"`, `"7.75"` with no unit and no spoken update telling them what bedtime and wake time the rule produced.
- **Exact fix:**
  1. Give the slider an `id="sc-hours"` and change `<p class="sc-prop__k">Hours asleep to aim for</p>` on line 293 to `<label class="sc-prop__k" for="sc-hours">Hours asleep to aim for</label>`.
  2. Inside `paintProposal()` (`schedule.js:224-233`), set `aria-valuetext` with the unit and resulting window:
     ```js
     slider.setAttribute("aria-valuetext", p.ok
       ? `${fmt.hours(hours)} asleep: in bed ${clockAt(p.bed)}, up ${clockAt(p.wake)}`
       : `${fmt.hours(hours)} asleep`);
     ```
  3. Add a persistent `<p class="sr-only" role="status" aria-live="polite">` inside `.sc-prop__block` updated after `paintProposal()` with the new window and bedtime/wake shift.

---

## 18. Twin "What if" slider has a generic name ("Change this") that omits the habit

- **File and line:** `webapp/js/screens/twin.js:187, 251`
- **What a user meets:** `<input class="slider tw-slider" type="range" aria-label="Change this">` never names which habit the slider controls and has no visible `<label>`. When the user switches from "Hours asleep" to "Time you fall asleep", the screen reader only announces "Change this, slider".
- **Exact fix:** Update `aria-label` inside `update()` (`webapp/js/screens/twin.js:251`):
  ```js
  slider.setAttribute("aria-label", `Change this: ${cfg.word}`);
  slider.setAttribute("aria-valuetext", cfg.say(to));
  ```

---

## 19. Connect multi-wearer picker drops keyboard focus and is never announced

- **File and line:** `webapp/js/screens/connect.js:114, 146-153`
- **What a user meets:** When an API key has access to more than one wearer, `start()` disables `keyInput`, hides the Submit button (`go.hidden = true`), and reveals `picker` (`picker.hidden = false`). Because the button the user just pressed becomes hidden and focus is not moved, keyboard focus drops to `<body>`, and screen-reader users are not told that a wearer picker appeared.
- **Exact fix:** Move focus to the first radio button in `showPicker()` and announce it via the screen's `role="status"` element (`webapp/js/screens/connect.js:146-153`):
  ```js
  picker.hidden = false;
  go.hidden = true;
  picker.querySelector("input[type=radio]")?.focus();
  ```

---

## 20. Unannounced or unreliable status updates on Account, Connect, and Trials

- **Files and lines:**
  - `webapp/js/screens/account.js:20-21` and `webapp/js/screens/connect.js:33, 85` (`role="alert"` elements start `hidden: true` and toggle `hidden = false` at the same instant `textContent` is written, which VoiceOver and Safari often fail to announce)
  - `webapp/js/screens/account.js:127` and `webapp/js/screens/connect.js:135` (`<p role="status">Printed from your band</p>` is created and inserted with text already populated, which NVDA, JAWS, and VoiceOver often miss; on Connect, `open.focus()` on line 139 also cuts off speech)
  - `webapp/js/screens/account.js:202-205` and `webapp/js/screens/trials.js:196-199` (two-step "Delete my account and data" and "Stop this trial" buttons rewrite their own `textContent` while focused, with no live region; Account also silently resets after 6 seconds)
  - `webapp/js/screens/account.js:134, 150, 157` (linking or unlinking a band calls `redraw()` with no status announcement and drops keyboard focus to `<body>`)
  - `webapp/js/screens/trials.js:137-145` (`.tr-see` updates what the trial can detect when the user picks a different measure, with no `aria-live`)
- **What a user meets:** Screen-reader users can press "Delete my account and data" or "Stop this trial" and hear nothing telling them to press again (and on Account, have only 6 seconds before it silently cancels). They can also miss error banners, sync completion messages, band link confirmations, and minimum-change warnings on Trials.
- **Exact fix:**
  1. Keep `role="alert"` elements in the DOM without `hidden` and hide them with CSS `.ac-error:empty, .cn-error:empty { display: none; }` (`account.css:20`, `connect.css:27`), clearing `textContent = ""` when no error is present.
  2. Put an empty `role="status" aria-live="polite"` element in `foot` (or beside the Delete/Stop buttons) at initial render, and set its `textContent` when the event happens.
  3. On `account.js:203`, disarm on `blur` or `Escape` (or extend the timeout well past 6 seconds) and announce `"Press Delete again to delete your account for good."` in a sibling `role="status"` element.
  4. On `account.js:134, 150, 157`, after `await redraw()`, focus `body.querySelector(".ac-band h2, .ac-doors h2")` (with `tabindex="-1"`) and announce `"Band linked."` or `"Band unlinked."`.
  5. On `trials.js:137`, add `"aria-live": "polite"` to `.tr-see` once focus preservation is in place.

---

## 21. Form helper text, validation errors, and duplicate field labels lack programmatic links

- **Files and lines:**
  - `webapp/js/screens/account.js:16-18, 63-64, 77-78` (`field()` renders helper rules `.ac-note` without `aria-describedby` linking them to `ac-handle` and `ac-pw`)
  - `webapp/js/screens/account.js:148-160` (Door A and Door B both label their input `"Sensor Bio user id"` without `<form aria-labelledby>` or `<fieldset>`/`<legend>` grouping)
  - `webapp/js/screens/trials.js:130, 148, 150` (`input.tr-own` has no visible `<label>`, does not link `msg` via `aria-describedby` / `aria-invalid`, and does not move focus to `.tr-own` when `"Name your habit first."` triggers)
- **What a user meets:** A screen-reader user tabbing into Handle or Password on Account hears "required" but never hears "3 to 20 letters, digits or dashes" or "At least 10 characters". Jumping between inputs in "Link your band" reads two identical "Sensor Bio user id" fields with no clue which belongs to Claim code vs Own key. On Trials, once `.tr-own` is pre-filled from Sleep window, its placeholder disappears leaving no visible label, and submitting it empty leaves focus on the Start button.
- **Exact fix:**
  ```js
  /* webapp/js/screens/account.js:16-18 */
  function field(id, label, input, note) {
    const noteId = note ? `${id}-note` : null;
    if (noteId) input.setAttribute("aria-describedby", noteId);
    return h("div", { class: "ac-field" },
      h("label", { class: "ac-label", for: id }, label),
      input,
      note && h("p", { id: noteId, class: "micro ac-note" }, note));
  }
  ```
  On `account.js:150-160`, add `id="ac-door-a"` / `id="ac-door-b"` on the `<h3>` headings and `"aria-labelledby": "ac-door-a"` / `"ac-door-b"` on `formA` and `formB`.
  On `trials.js:130, 150`, add a visible `<label for="tr-own-input">Name your habit (up to 60 characters)</label>`, give `msg` an `id="tr-own-err"`, and on empty submit set `ownInput.setAttribute("aria-invalid", "true"); ownInput.setAttribute("aria-describedby", "tr-own-err"); ownInput.focus();`.

---

## 22. Twin chart `"upper withheld"` SVG note fails contrast when its group is highlighted (1.68:1 and 3.53:1)

- **File and line:** `webapp/css/screens/twin.css:87-89` and `webapp/js/screens/twin/curves.js:129`
- **What a user meets:** When a published study group has a lower bound but a withheld upper bound, `"upper withheld"` is drawn in `--ink-2` (`#3B3328`) inside the group's interval rectangle. When that group is selected as KEEP (`--heat-blue` `#1F3FE0`), contrast drops to **1.68:1** (nearly unreadable); when selected as CHANGE (`--heat-red` `#FF3D2E`), contrast drops to **3.53:1** (under 4.5:1).
- **Exact fix:** Match the group's high-contrast ink in `webapp/css/screens/twin.css:88-89`:
  ```css
  .tw-group.is-keep .tw-group__note { fill: var(--on-ink); }   /* 6.78:1 */
  .tw-group.is-change .tw-group__note { fill: var(--ink); }    /* 5.61:1 */
  ```

---

## 23. Ask suggested-question chips remain focusable and pressable by keyboard while busy

- **File and line:** `webapp/js/screens/ask.js:70, 97, 103` and `webapp/css/screens/ask.css:29`
- **What a user meets:** While an answer is printing, `ask.css:29` dims `.ak-chip` (`opacity: 0.45`) and blocks mouse clicks (`pointer-events: none`), but the buttons stay enabled in the DOM. A keyboard or screen-reader user can still Tab to every suggested question and press Enter, getting silence because `onclick` returns early when `busy` is true.
- **Exact fix:** Disable the chip buttons while busy in `webapp/js/screens/ask.js:97, 103`:
  ```js
  const setChipsDisabled = on => { for (const b of chips.querySelectorAll(".ak-chip")) b.disabled = on; };
  /* call setChipsDisabled(true) on line 97 and setChipsDisabled(false) on line 103 */
  ```

---

## 24. Trials stopped ledger entries render an orphaned `<summary>` outside `<details>`

- **File and line:** `webapp/js/screens/trials.js:290-296` and `webapp/css/screens/trials.css:114`
- **What a user meets:** For an abandoned trial (`t.abandoned_ms`), `trials.js:296` places a `<summary class="tr-line">` inside a `<div class="tr-line-wrap">` instead of a `<details>`. That is invalid HTML, gets `cursor: pointer` from `.tr-line` so pointer users think it expands a receipt, and confuses assistive technology that expects `<summary>` to act as a disclosure button.
- **Exact fix:** Use `<div>` instead of `<summary>` when `t.abandoned_ms` is set (`webapp/js/screens/trials.js:290, 296`):
  ```js
  const head = h(t.abandoned_ms ? "div" : "summary", { class: "tr-line" + (t.abandoned_ms ? " tr-line--stopped" : "") }, ...);
  ```
  And in `webapp/css/screens/trials.css:114`, add `.tr-line--stopped { cursor: default; }`.

---

## 25. Details hidden in `title` attributes or subtle colour tints on Trials, Sleep window, and Ask

- **Files and lines:**
  - `webapp/js/screens/trials.js:285, 301` (26-fortnight year grid puts habit names and `"An open fortnight"` only in `title` on `<li>` elements, leaving empty slots silent and filled slots reading only `"MOVED"` or `"FEW"` without the habit name; line 301 explains the key by colour names `"Green"`, `"Amber"` without the codes `"MOVED"`, `"NONE"`, `"FEW"`)
  - `webapp/js/screens/trials.js:258` (receipt coin order prints `1+`, `2-` without defining `+` as ON and `-` as OFF for screen readers)
  - `webapp/js/screens/schedule.js:166-168` (low-point strip puts the night's bpm and position only in `title` on an empty `<i>`, so screen-reader and phone users never hear whether the low point was early, middle, or late, or its bpm)
  - `webapp/css/screens/ask.css:67-68` (citation kind `state` vs `stopped`/`rule` vs evidence card is signalled only by a subtle `#FFF8D6` vs `#FBF5E6` tint or red border)
- **What a user meets:** Touch users and screen-reader users cannot trigger `title` tooltips, so they miss habit names on the year grid and low-point bpm/part-of-night on Sleep window. Colour-blind users cannot tell citation types apart on Ask or match `"Green"` / `"Amber"` on the Trials ledger key.
- **Exact fix:**
  - `trials.js:285-286`: add `h("span", { class: "sr-only" }, t ? `Fortnight ${i + 1}: ${habitName(t)}, ${E.VERDICTS[t.result.verdict].label}` : `Fortnight ${i + 1}: open`)` and wrap the visible short code in `aria-hidden="true"`. Update line 301 to `"MOVED (green): moved it. NONE (outlined): no clear change. FEW (amber): not enough nights."`.
  - `trials.js:258`: render `h("span", { dataset: { arm: o }, "aria-label": `Night ${i + 1} ${o}` }, `${i + 1}${o === "ON" ? "+" : "-"}`)`.
  - `schedule.js:167-168`: append `lp.source && h("span", { class: "sr-only" }, `, ${lp.part} part of sleep, ${fmt.num(lp.bpm, 0)} bpm`)` inside each `<li>`.
  - `ask.js:110`: add a short text tag for `s.kind` (for example `(your data)` or `(stopped)`) inside `.ak-cite`.

---

## 26. Clipped focus rings, visual-vs-DOM order mismatches, non-text borders, and table/list semantics

- **Files and lines:**
  - `webapp/css/screens/twin.css:31-32, 73` (`.tw-tiles` and `.tw-tabs--curves` use `overflow-x: auto` with `padding-top: 0` on phones, clipping the top edge of `:focus-visible` rings)
  - `webapp/css/screens/twin.css:68-69` and `webapp/css/screens/connect.css:8-9` (`display: contents` + CSS `order` places `.tw-blocks` visually before the chart/slider on Twin, and `.cn-receipt` visually before `.cn-privacy` on Connect, reversing screen-reader reading order relative to visual order on phones)
  - `webapp/js/screens/ask.js:146`, `webapp/js/screens/schedule.js:29, 40, 238`, `webapp/js/screens/twin/receipts.js:10, 34` (`<dl>` lists contain `<div><span>` on Ask or `<dd>` without `<dt>` on Schedule and Twin receipts)
  - `webapp/js/screens/schedule.js:191-197` (`.sc-best__table` has no `<caption>` and lacks `scope="col"` / `scope="row"` on `<th>` cells)
  - `webapp/css/screens/trials.css:66` (`.tr-cell[data-status="pending"][data-arm="OFF"]` dashed border is `--ink` `#0C0A08` on `--heat-blue` `#1F3FE0` = **2.68:1**, under 3:1)
  - `webapp/css/cardcheck.css:23-25` (`.cardstamp[data-status="invalid"]::after` draws a solid 3 px black line straight across the middle of the `"Signature does not match"` text on Judge slips, reducing legibility for low-vision readers)
- **What a user meets:** Focus outlines get sliced off on phone scrollers, screen-reader users hear sections in a different order than sighted phone users, definition lists and comparison tables lose their term/value or header associations in screen-reader table navigation, and the cross-out bar obscures the VOID notice on Judge.
- **Exact fix:**
  - `twin.css:32, 73`: change top padding from `0` to `8px` (`padding: 8px var(--gutter) 12px;` and `padding: 8px var(--gutter) 8px;`).
  - `ask.js:146`, `schedule.js:29`, `twin/receipts.js:10`: use `<dt>` for the label and `<dd>` for the value inside `<div class="receipt__row">` (setting `dd { margin: 0; }`).
  - `schedule.js:191-197`: add `h("caption", { class: "sr-only" }, title)`, `scope: "col"` on `<thead> th`, and `scope: "row"` on `<tbody> th`.
  - `trials.css:66`: add `.tr-cell[data-status="pending"][data-arm="OFF"] { outline-color: var(--on-ink); }` (**6.78:1**).
  - `cardcheck.css:23-25`: remove the text-crossing `::after` bar (or move it to a double border / corner stamp) so `"Signature does not match"` remains unobstructed.

---

## Colour contrast reference (computed from hex values)

Every text/background pair and key focus/graphic pair across the seven new screens, `public.css`, and navigation:

| Pair and where used | Foreground | Background | Ratio | Threshold | Result |
|---|---|---|---:|---|---|
| `.jg-title__hot` (`public.css:44`) | `#F2E8D3` `--paper` | `#FF3D2E` `--heat-red` | **2.90:1** | 3:1 large | **FAIL** |
| `.pg-poster::after` under `.pg-kicker span` (`public.css:29, 31`) | `#CFC3AA` `--on-ink-2` | `#F33A2C` (95% red on ink) | **2.21:1** | 4.5:1 | **FAIL** |
| `.pg-poster::after` under `.pg-kicker` / `.pg-title` yellow (`public.css:29, 30, 33`) | `#FFD21F` `--heat-yellow` | `#F33A2C` (95% red on ink) | **2.66:1** | 4.5:1 / 3:1 | **FAIL** |
| `.sc-low .micro`, `.sc-strip__axis` (`schedule.css:57, 62`) | `#CFC3AA` `--on-ink-2` | `#1F3FE0` `--heat-blue` | **4.23:1** | 4.5:1 | **FAIL** |
| `.tw-group.is-keep .tw-group__note` (`twin.css:87-88`) | `#3B3328` `--ink-2` | `#1F3FE0` `--heat-blue` | **1.68:1** | 4.5:1 | **FAIL** |
| `.tw-group.is-change .tw-group__note` (`twin.css:87, 89`) | `#3B3328` `--ink-2` | `#FF3D2E` `--heat-red` | **3.53:1** | 4.5:1 | **FAIL** |
| `.nav__item[aria-current="page"]:focus-visible` phone (`base.css:107, 193`) | `#FFD21F` `--heat-yellow` | `#FFD21F` `--heat-yellow` | **1.00:1** | 3:1 focus | **FAIL** |
| `.wtag:focus-visible` over black blocks (`components.css:361`) | `#1F3FE0` `--heat-blue` | `#0C0A08` `--ink` | **2.68:1** | 3:1 focus | **FAIL** |
| `.tr-cell[data-status="pending"][data-arm="OFF"]` outline (`trials.css:66`) | `#0C0A08` `--ink` | `#1F3FE0` `--heat-blue` | **2.68:1** | 3:1 UI | **FAIL** |
| `.sc-model__prop` chart line (`schedule.css:42, 117`) | `#FF3D2E` `--heat-red` | `#F2E8D3` `--paper` | **2.90:1** | 3:1 graphic | **FAIL** |
| `.tw-stamp--lock`, `.tw-notyou`, `.tr-line .stamp[stopped]` | `#C8170F` `--stamp-stopped` | `#F2E8D3` `--paper` | 4.81:1 | 4.5:1 | PASS |
| `.sc-low__num` (`schedule.css:59`) | `#FFD21F` `--heat-yellow` | `#1F3FE0` `--heat-blue` | 5.09:1 | 3:1 large | PASS |
| `.sc-stamp--model` (`schedule.css:112`) | `#8F5200` `--stamp-weak` | `#F2E8D3` `--paper` | 5.11:1 | 4.5:1 | PASS |
| `.tw-habit__you[data-tone="pink"]` (`twin.css:21`) | `#0C0A08` `--ink` | `#EB3B9A` `--heat-pink` | 5.29:1 | 4.5:1 | PASS |
| `.ac-saved .micro`, `.cn-pick legend`, `.cn-key:disabled` | `#5F5444` `--ink-3` | `#E6D9BE` `--paper-lo` | 5.30:1 | 4.5:1 | PASS |
| `.tw-tile__stamp`, `.sc-hyp` (`twin.css:51`, `schedule.css:99`) | `#C8170F` `--stamp-stopped` | `#FBF5E6` `--paper-hi` | 5.38:1 | 4.5:1 | PASS |
| `.tr-alarm` (`trials.css:48`) | `#FBF5E6` `--on-ink` | `#C8170F` `--stamp-stopped` | 5.38:1 | 4.5:1 | PASS |
| Red heat blocks (`.tr-word[ON]`, `.tr-go`, `.tw-block--change`, `.sc-prop__block`, `.ac-error`, `.ac-del`, `.cn-error`, `.jg-more__a--red`, `.cardstamp[invalid]`) | `#0C0A08` `--ink` | `#FF3D2E` `--heat-red` | 5.61:1 | 4.5:1 | PASS |
| Stopped stamps/values on receipts (`.jg-slip__v`, `.ak-line--held`, `.tw-slip__stamp`, `.ac-receipt.is-failed`, `.cn-receipt.is-failed`) | `#C8170F` `--stamp-stopped` | `#FFFCF2` `--receipt` | 5.71:1 | 4.5:1 | PASS |
| `.tr-slot[data-v="moved"]` (`trials.css:108`) | `#FBF5E6` `--on-ink` | `#0B6B41` `--stamp-held` | 6.04:1 | 4.5:1 | PASS |
| Weak stamps/values on receipts (`.jg-slip__v`) | `#8F5200` `--stamp-weak` | `#FFFCF2` `--receipt` | 6.06:1 | 4.5:1 | PASS |
| `.micro`, `.jg-kicker span`, `.tr-cell[hidden]`, `.ac-wait` | `#5F5444` `--ink-3` | `#F2E8D3` `--paper` | 6.08:1 | 4.5:1 | PASS |
| Held stamps/values on receipts (`.jg-slip__v`, `.ak-line__chk`, `.ac-stamp`, `.cn-stamp`) | `#0B6B41` `--stamp-held` | `#FFFCF2` `--receipt` | 6.41:1 | 4.5:1 | PASS |
| Blue heat blocks (`.tr-see`, `.tr-word[OFF]`, `.tw-block--keep`, `.sc-low`, `.sc-fig:nth-child(1)`, `.cn-now`, `.jg-more__a--blue`) | `#FBF5E6` `--on-ink` | `#1F3FE0` `--heat-blue` | 6.78:1 | 4.5:1 | PASS |
| `.tr-pick__sub`, `.ak-q__input::placeholder`, `.cn-key::placeholder` | `#5F5444` `--ink-3` | `#FBF5E6` `--paper-hi` | 6.80:1 | 4.5:1 | PASS |
| `.tw-lock__right .stamp.tw-stamp--stopped` (`twin.css:150`) | `#FF6B5E` | `#0C0A08` `--ink` | 7.07:1 | 4.5:1 | PASS |
| Receipt secondary meta (`.jg-slip__id`, `.tr-rc__meta`, `.ac-receipt__sub`, `.cn-receipt__sub`, `.ak-line::before`) | `#5F5444` `--ink-3` | `#FFFCF2` `--receipt` | 7.21:1 | 4.5:1 | PASS |
| `.ac-door--off p` (0.86 opacity over `--paper`, `account.css:79-80`) | `#3B3328` (blended) | `#FBF5E6` (blended) | 7.62:1 | 4.5:1 | PASS |
| Orange heat blocks (`.tw-habit__you[orange]`, `.tr-slot[short]`, `.ak-chip:hover`) | `#0C0A08` `--ink` | `#FF8A1F` `--heat-orange` | 8.38:1 | 4.5:1 | PASS |
| `.tr-pick.is-on .tr-pick__sub`, `.ac-chip span` | `#3B3328` `--ink-2` | `#FFD21F` `--heat-yellow` | 8.57:1 | 4.5:1 | PASS |
| `.cn-not`, `.ac-saved` secondary text, `.tw-group__note` default | `#3B3328` `--ink-2` | `#E6D9BE` `--paper-lo` | 8.89:1 | 4.5:1 | PASS |
| Body secondary text on paper (`.small`, `.jg-fine`, `.ak-mode`) | `#3B3328` `--ink-2` | `#F2E8D3` `--paper` | 10.21:1 | 4.5:1 | PASS |
| Black-block secondary text (`.jg-tally__fine`, `.tw-tried__rows`, `.ak-printing__q`, `.navsheet__item span`) | `#CFC3AA` `--on-ink-2` | `#0C0A08` `--ink` | 11.33:1 | 4.5:1 | PASS |
| Receipt `.ink-2` text (`.jg-slip__metric`, `.tr-rc__row`, `.cardstamp__note`) | `#3B3328` `--ink-2` | `#FFFCF2` `--receipt` | 12.10:1 | 4.5:1 | PASS |
| Yellow blocks with ink and black blocks with yellow (`.ac-who`, `.ak-chip`, `.jg-tally__n`, `.tr-nopeek__head`, `.sc-warn__big`, `.sc-readout b`, `.wtag--own`, `.vtag`) | `#0C0A08` / `#FFD21F` | `#FFD21F` / `#0C0A08` | 13.64:1 | 4.5:1 | PASS |
| `.cn-not`, `.tr-cell[missing]`, `.ac-saved` main text | `#0C0A08` `--ink` | `#E6D9BE` `--paper-lo` | 14.15:1 | 4.5:1 | PASS |
| Primary body text on paper | `#0C0A08` `--ink` | `#F2E8D3` `--paper` | 16.24:1 | 4.5:1 | PASS |
| Black blocks with cream (`.pg-poster`, `.jg-tally`, `.ac-privacy`, `.cn-privacy`, `.ak-printing`, `.tr-nopeek`, `.sc-warn`, `.nav`) and `.paper-hi` with ink | `#FBF5E6` / `#0C0A08` | `#0C0A08` / `#FBF5E6` | 18.17:1 | 4.5:1 | PASS |
| `.ak-cite[data-kind="state"]` (`ask.css:67`) | `#0C0A08` `--ink` | `#FFF8D6` `--heat-pale` | 18.49:1 | 4.5:1 | PASS |
| Primary text on receipts | `#0C0A08` `--ink` | `#FFFCF2` `--receipt` | 19.25:1 | 4.5:1 | PASS |
