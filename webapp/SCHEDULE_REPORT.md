# Sleep window (#/schedule): report

## What was built
- Route `#/schedule` (PROTOTYPE kicker). No nav entry, as asked.
- `js/schedule/calc.js` holds pure functions. Each one returns its night count.
  - `nightRows`: one row per night.
  - `timing`: median, SD, earliest and latest for bedtime, wake and mid-sleep; hours asleep; the share of the window spent asleep; weekend minus weekday mid-sleep, printed only with 3 or more nights on each side.
  - `regularity`: SD in minutes plus a word. The word rule is printed on the receipt.
  - `lowPoints`: 45-second readings inside the session, as a running median of 5. Falls back to hourly `hr_grid`.
  - `bestNights`: the band's lowest resting HR nights and highest HRV nights against the rest.
  - `proposal`: the rules are in `RULES` and printed on screen.
  - `alertness`: reuses `proto/alertness/model.js`, with the same mid-sleep shift assumption the Bench makes. It runs 8 days to a steady state for each window.
- `js/schedule/ring.js` draws the 24 h ring. Each night is an arc colored by heat(resting HR). Arcs are dashed when the wake time is an estimate. A dot marks the low point. The usual window is a yellow wedge and the proposal a red outer arc.
- `js/screens/schedule.js` lays out the screen in this order: ring, readout (arrow keys or tap), four figures with DESCRIPTIVE receipts, the low-point strip, best nights plus the warning, THE PROPOSAL (slider 6 to 9 h, rules receipt, HYPOTHESIS stamp, button), the model chart, and a line linking to the Twin.
- `css/screens/schedule.css` is loaded through the module's `css`, so index.html was not edited.
- `js/schedule/test.html` is a review harness only (`?case=visitor|few|nobed`).

URL states: `?hours=7.5`, `?night=YYYY-MM-DD`, `?section=clock|low|best|proposal|model`.

## Checked against state.json (independent Python)
- Bedtime 06:04 (03:36 to 08:08), SD 78.5 min.
- Wake 12:30 (08:04 to 15:01), SD 128.3 min.
- Hours asleep 5.7 h; window 6 h 24 min; asleep share 90%.
- Mid-sleep 08:40, equal to `nightly.summary`.
- Weekend minus weekday: -2.149 h, 4 against 6 nights. Summary gives -2.15.
- Lowest-HR nights: Nov 27, 24, 21. Bed 05:46 against 06:25; asleep 6.97 against 4.73 h.
- Highest-HRV nights: Nov 21, 27, 28. Wake 11:08 against 13:36; asleep 4.8 against 6.6 h.
- Proposal at 7 h: 04:45 to 12:30, bedtime 79 min earlier.
- Nov 29 low point: 50.7 bpm at 06:30 from 125 readings.
- Model shift: 5 h 40 min.

## Not verified
- The early, middle and late counts (2, 3, 5) were checked by hand on only one night.
- Receipts opening was not clicked in a screenshot.
- The visitor case was rendered through the harness, not with a real connected account.

## Orchestrator to wire
- The button calls `#/trials?habit=window&bed=HH:MM&wake=HH:MM&section=start`.
- `screens/trials.js` (line 104) falls back to `breathe` for an unknown habit and does not read `text`. Map `habit=window` to `habit: "own"` with `text: "In bed by <bed>, up at <wake>"`, or add a `window` habit to `trials/engine.js` HABITS (verify: "bedtime").
- Add links to `#/schedule` from the Nights ledger section and the Trials start form.

## Files touched
- New: js/schedule/calc.js, js/schedule/ring.js, js/schedule/test.html, js/screens/schedule.js, css/screens/schedule.css, this report.
- Edited: js/app.js, one ROUTES line.
