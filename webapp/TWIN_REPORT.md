# Twin screen (#/twin), PROTOTYPE: report

Built by one agent, then tested and fixed by a second (this file is the tester's rewrite, 6 Dec, about 14:15).

## What is on the screen
Head: TWIN, a PROTOTYPE stamp, and a yellow block with the real night count from `state.nights.length` out of 60 (now 10).

1. **If you keep this up** (`?section=keep`). Each habit in `state.habits.habits` (hours asleep 5.62, falling asleep 06:05, sleep regularity 56.1, steps 3,464) is a heat block stamped PROVISIONAL with its night or day count. Beside it is one tile per curve in `longview.json` that the habit can be placed on (12 tiles). A tile shows the ratio of the published group (fifth or category) that holds the value, labelled "reference group" or "hazard ratio", with the study's 95% interval and its reference. Step curves are bare points, so their tiles say BETWEEN (the two published points) or BELOW, and print no ratio for the wearer. Paluch 2023's under-60 caveat is on its tile. Every tile opens a till receipt with the paper, the people (Windred shows the 46,721 note), follow-up, outcome, measure, reference, every published point, caveats, the source check and the stamp FROM STUDIES OF OTHER PEOPLE. ASSOCIATION, NOT CAUSE. NOT A PREDICTION FOR YOU. On a phone the tiles of one habit are a swipeable row.
2. **What if** (`?section=whatif&habit=sleep_hours|sleep_onset_clock&curve=<id>&to=<v>`). There are tabs for the habit and for the study (four curves for hours asleep, one for falling asleep). The large chart draws each published group as its interval box at its ratio, with the KEEP mark (blue) and the CHANGE mark (red). The slider lines up with the chart axis. KEEP THIS UP and CHANGE THIS are two big blocks. One sentence states the slider's group against the paper's own reference, with its interval. When neither group is the reference, it says the paper does not compare the two groups, and it never divides one by the other. A till slip reprints with its stamp when the slider settles. Where no published group holds a value (Zhou above 9 h), the screen prints no figure and quotes the paper's note. On phone and tablet the two blocks sit above the chart, so blocks, chart and slider fit in one 390 x 844 screen while dragging.
3. **Your own twin, locked** (`?section=locked`). The stamp LOCKED UNTIL IT PASSES ITS OWN TEST, the 60 to 90 nights sentence, and a progress bar showing 10 of 60. Beside it is the day-ahead twin that was tried, with a receipt. Its resting heart rate skill was 0.000 [0.000, 0.000] on sealed validation (8 people, 68 nights) and 0.000 on the one-time final test (6 people, 6 nights). Resting HRV was 0.000 on the final test. Sleep score was 0.74 on the final test, but only when the model is told the hours slept.

## Tester's fixes
- Wording. The section lede said the studies "measured the same way". SCHEMA.md 2.10 forbids that claim, so it now says the studies used their own devices, not this band. The tile lines and the What-if sentences had broken grammar ("sits in people midnight or later", "against shortest fifth", a doubled "p.m.."), and they are rewritten. "The study reports no difference inside a group" now says the study gives one figure per group. Non-reference tiles now name their measure ("hazard ratio").
- Markers that left the curve. A visitor at 3.3 h or 11.3 h, or one falling asleep at 9 AM, had the KEEP mark pinned to the chart's edge. The slider range now always includes the wearer's own value. The default CHANGE position counts down for people who sleep over 8 h.
- Layout. At 390 px the locked section was 2 px wider than the screen. Words such as BETWEEN overflowed their tiles. Habit numbers like 6:05 AM touched the block edge. On a phone the 12 tiles were one long column. They are now swipeable rows, and the whole page is about 7,400 px. Desktop tiles now fit four to a row.
- Robustness. The screen no longer needs `ctx.query`. The day-ahead receipt no longer prints the same caveat twice. The final-test HRV row now shows its head count.

## Checks run
- **Every What-if figure, recomputed independently** from `longview.json` (Node, scratch script) at 9 positions for hours asleep (4, 5.5, 6, 6.02, 6.5, 7, 9, 9.25, 10) and 8 for falling asleep (8 PM, 9:45 PM, 10 PM, 11 PM, 11:30 PM, midnight, 1:30 AM, 7 AM), on all 5 curves, at 1440 and 390. There were 44 states per width. The KEEP group, CHANGE group, ratio, interval and slip match in every state. Every two-decimal number on screen belongs to that curve, its reference text, or the slider value.
- **All 12 Keep tiles** match `longview.json` and `state.habits.positions`. Windred hours 5.62 is the lowest fifth (reference). Zhou is under 7 h: 1.06 [1.02, 1.10] for CVD and 1.29 [1.14, 1.47] for CVD mortality. Nikbakhtian is midnight or later, 1.25 [1.02, 1.52]. Windred SRI 56.1 is the lowest fifth (reference). Chaput is irregular, 1.26 [1.16, 1.37]. Paluch 2022 is below 3,553. Stens is between 2,517 (0.92) and 8,763 (0.40), and between 2,735 (0.89) and 7,126 (0.49). Paluch 2023 is between 1,985 (1.00) and 4,178 (0.81).
- **Day-ahead figures** match `evidence.json` (personal_baseline) and `appdata/twin_final.json`. The copy in `js/screens/twin/twin_final.json` has the same JSON content.
- **Extrapolation.** Hours asleep runs from 4 to 10 h, inside Windred's 0.48 to 13.49 h. Zhou above 9 h prints no figure. Falling asleep runs from 8 PM to 7 AM, inside Nikbakhtian's open categories.
- **Thin states**, with the module rendered directly. These states all show the short panel with no error: meta plus 3 nights, no nights, `state: null`, and `habits` with an error and no habits. Five or six visitor nights give a computed hours-asleep habit, labelled "worked out in this browser".
- **Pitch pages.** These pages load with no script errors: #/nights?section=last, #/breathe, #/lab?section=cards, #/lab?section=failed and #/bench.

## Screenshots (`webapp/shots/twin/`, no script errors)
Phone 390 and desk 1440, each: `_head`, `_keep`, `_whatif`, `_whatif_drag`, `_whatif_slip`, `_onset`, `_locked`, `_locked_tried`, `_receipt`. `desk_top.png` and `check_nights.png` are older, from the builder.

## Not verified
- Dragging on a real phone. Only dispatched input events were tried, at 390 px.
- The `?audit=1` contrast walk.
- 60 to 90 nights is the team's plan, not a measured figure.
- On a phone, a narrow group's ratio label can touch a mark's pole.

## For the orchestrator
- Navigation crowding. With TRIALS (another agent's entry) and TWIN there are now 9 tabs. At 1440 px they fit. At 390 px the bottom bar's BREATHE and RHYTHM labels touch ("BREATHERHYTHM"). The fix belongs to whoever owns the nav CSS, for example a smaller label size or tighter letter-spacing below 400 px. DESIGN.md and the app.js comment still say seven.
- `evidence.json` still says the baseline final is "final pending". The screen reads the final test from its copy of `twin_final.json`.

## Files
Screen: `js/screens/twin.js`, `js/screens/twin/curves.js`, `js/screens/twin/receipts.js`, `js/screens/twin/twin_final.json`, `css/screens/twin.css`. Shared, one small Edit each by the builder: `js/app.js` (the `/twin` route) and `index.html` (the Twin nav item after Nights). The tester did not touch the shared files.
