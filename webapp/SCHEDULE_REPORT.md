# Sleep window (#/schedule): report

Built by one agent, then tested and fixed by a second. Everything below was checked on 6 Dec against `data/state.json`.

## What is on screen
- Route `#/schedule`, kicker PROTOTYPE. There is no nav entry.
- A 24 h ring. Each night is an arc from asleep to awake, oldest in the middle, coloured on the app's heart-rate scale. A dot marks each night's heart-rate low point. The usual window is a yellow wedge and the proposal a red outer arc. Midnight is at the top and noon at the bottom.
- Four figures: usual bedtime, usual wake, regularity and hours asleep. Each one has a receipt stamped DESCRIPTIVE: YOUR NIGHTS, NOT A TEST.
- When the heart rate read lowest. If no heart rate is on file, a short panel says so.
- Best nights so far, with the warning.
- THE PROPOSAL: a 6 to 9 h slider, the printed rules and the HYPOTHESIS UNTIL YOUR TRIAL PRINTS stamp, then TEST THIS WINDOW FOR 14 NIGHTS.
- The published alertness model run on both windows, stamped MODEL FROM PUBLISHED PARAMETERS, NOT FITTED TO YOU.
- One line linking to the Twin screen.

## Files
- `js/schedule/calc.js`: pure functions. Each returns its night count.
- `js/schedule/ring.js`: draws the ring.
- `js/screens/schedule.js`: the screen.
- `css/screens/schedule.css`: loaded through the module's `css`, so index.html was not edited.
- `js/schedule/test.html`: a review harness, not part of the app. It takes `?case=visitor|few|nobed|nogrid|hourly|midnight`.
- `js/app.js`: one ROUTES line.

## Hand-off to Trials (works end to end today)
The button goes to:

`#/trials?habit=own&text=In bed by H:MM AM, up at H:MM PM&bed=HH:MM&wake=HH:MM&from=schedule&section=start`

- Trials opens its start form with "Your own habit" selected.
- `screens/trials.js` does not read `text` yet. Until it does, schedule.js types the text into Trials' own-habit box (`input.tr-own`), and only if that box is empty.
- Each evening the ON night then reads "Do it tonight: In bed by 4:45 AM, up at 12:30 PM."
- Tested at 7.5 h. Trials landed with habit `own` checked and the box holding "In bed by 4:15 AM, up at 12:30 PM".
- Clean fix for the Trials owner, in trials.js line 104: `text: typeof q.text === "string" ? q.text.slice(0, 60) : ""`.

## Checked against state.json (separate Python, not the app's code)
- Time zone: UTC-6 on all 10 nights. bedtime_h agrees with start_ms on every night.
- Bedtime: median 6:04 AM, spread 78.5 min, earliest 3:36 AM, latest 8:08 AM, span 4 h 32 min.
- Wake: median 12:30 PM, spread 128.3 min, earliest 8:04 AM, latest 3:01 PM.
- Mid-sleep: median 8:40 AM. It matches `mid_sleep_clock` on all 10 nights.
- Asleep: 5.7 h. Window: 6 h 24 min. Share of the window asleep: 89.75%, shown as 90%.
- Weekend against weekday mid-sleep: 2 h 09 min earlier, from 4 weekend and 6 weekday nights.
- Proposal: 6 h gives 5:45 AM, 7 h gives 4:45 AM, 7.5 h gives 4:15 AM, 9 h gives 2:30 AM, all to 12:30 PM. The bedtime moves 19, 79, 109 and 214 min. All 8 slider stops on screen matched.
- Low points, from the 45-second readings: the times on all 10 nights matched, and so did the counts: early 2, middle 3, late 5.
- Low points, hourly fallback (case `hourly`): early 3, middle 3, late 4, which matches.
- Best nights: k is 3 because JS rounds 2.5 up. The dates, values and table medians all matched.
- Model: the constants match Ingre et al. 2014, PLoS ONE 9(10): e108679 (ha 14.3, la 2.4, d -0.0353, g -0.3813, Ca 2.5, p 16.8, Ua 0.5, Um -0.5, Wc -5.72, Wd -1.51). I did not confirm the phase term of U, because that equation is an image on the article page.
- Model difference over the shared waking hours: 0.18. A separate Python port gives 0.176.
- Every receipt opened and closed. Their lines matched the figures above.

## Defects found and fixed
1. The trial button landed on Trials with breathing selected, because `habit=window` was unknown there.
2. The model compared waking days of different lengths. The shorter proposed day dropped its own late, low hours, so the figure read 0.45. It now compares only the hours both days are awake, and reads 0.18.
3. The early, middle and late labels above the low-point strip did not line up with the thirds on desktop.
4. The HYPOTHESIS stamp clipped its own text at 390 px. The DESCRIPTIVE stamp was grey and small.
5. Copy:
   - "most people cannot move their wake time" was an unbacked claim. It now reads "Only the bedtime moves."
   - "can look better" is now "can read lower".
   - "0 h 08 min" is now "8 min", and "0 h 00 min more sleep" is now "The same hours asleep."
   - "on this device" was removed.
   - The ring legend now says what the colour scale is and its range.
6. With no heart rate on file, the low-point section disappeared without a word. It now shows a panel saying what is missing.
7. When wake times are estimated, the rules receipt now says how many.

## Thin states (no script errors in any)
- 3 nights: "Not enough nights yet. 3 nights on file; this needs 5".
- No bedtimes: "0 of 10 nights have a bedtime; this needs 5".
- Nights only: wakes are estimated and dashed, and the panel says the low points are missing.
- No readings and no hr_grid: the panel says the low points are missing.
- Bedtimes on both sides of midnight: median 12:00 AM, range 11:10 PM to 12:50 AM. Nothing averages to noon.

## Still open
- With these 10 nights, the hourly map and the 45-second readings put the low point in a different third on several nights. The headline "late on 5 of 10" depends on which source is used.
- Not tried with a real connected visitor account.
- Links to `#/schedule` belong in the Nights ledger section and on the Trials start form. Those files belong to other agents.
