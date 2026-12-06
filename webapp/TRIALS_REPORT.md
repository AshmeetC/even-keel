# TRIALS report

## What was built
- `js/trials/engine.js` (pure, no DOM): `schedule(seed, 14)` puts the coin flips in blocks of 4 (2 ON, 2 OFF; the last block is 1 and 1). The order is fixed at START. A synchronous SHA-256 covers engine version, id, habit, measure, direction, start date, seed and order. `orderIntact()` checks it again on every receipt. `analyse()` matches evening k to band date start+k+1. It drops nights that have no usable reading (with the band's own reason) and nights marked "I did not follow it". The dropped nights are listed. It computes nothing before the last night (no peeking: `effect` stays null). Then it reports the difference of medians, a 90% resampling interval (2000 draws) and an exact block permutation p over all 432 orders the coin could have made. The rules are in `RULES` and are shown on screen before START. MOVED IT needs at least 5 nights per arm, the interval clear of zero on the named side, and p <= 0.05. Below 5 nights in either arm it is NOT ENOUGH NIGHTS. Anything else is NO CLEAR CHANGE. A result in the opposite direction is put in words only.
- `features/tests/test_trials_engine.mjs` writes `data/trials_calibration.json` (SIMULATION).
- `js/trials/store.js`: localStorage `evenkeel.trials.v1`, plus a seam for accounts (see below).
- `js/trials/today.js`: the Today band and the clock helpers. Tonight's coin shows from 5 PM (11 AM for the caffeine habit). Future nights are never shown.
- `js/screens/trials.js` and `css/screens/trials.css` contain: Start (5 habits, 4 measures, direction, rules, the smallest change it can see from the wearer's own spread, START), Tonight (a huge ON/OFF word and an "I did not follow it" toggle), Progress (14 blocks), Verdict receipt, Ledger (26 fortnight slots a year), one SAMPLE finished trial, and the engine receipt.

## Calibration (8000 no-effect trials, 10% nights missing, 5% not followed)
- MOVED IT was stamped wrongly on 1.6% of them. Across the scenarios it ranged from 1.2% to 2.1%: normal noise, resampled real nights for each measure, and a drift of 2 spreads.
- How often it catches a real effect, by size in units of the wearer's spread: 0.5: 10%, 1: 28%, 1.5: 51%, 2: 71%, 2.5: 81%, 3: 84%.
- It reaches 80% at 2.44 spreads, which is about 3.3 bpm on the presenter's fixed-window heart rate.
- About 13% of trials end NOT ENOUGH NIGHTS.
- At first the rule used a 95% interval. That gave 0.9% false MOVED IT, so it was loosened to 90% to gain power.

## How to open each state
- No trial: `#/trials`.
- Running: press START, or open `#/trials?demo=running` for a SAMPLE with made-up nights that is never saved.
- Finished: the SAMPLE is at `#/trials?section=sample`. A real verdict prints once the last night is past.
- Other sections: `?section=start|tonight|ledger|engine`.

## Verified
- Screenshots at 390 and 1440 of every state, with no script errors.
- A real flow in an isolated Playwright context: START, then a past trial over the real nights. It printed NOT ENOUGH NIGHTS (4 ON and 5 OFF usable) and the ledger counted it. That test storage was cleared.
- The pitch pages still load without errors.

## Not verified
- How the reveal hour behaves across midnight on a real evening.
- Habits whose effect carries over into the next night.
- Real trials: none has finished yet.

## Orchestrator to wire
1. Account sync: add `trials: "evenkeel.trials.v1"` to `LOCAL_KEYS` in `js/account/client.js`. An alternative is `store.setRemote({load, save})` followed by `store.pullRemote()`.
2. Nights' old `nights/experiment.js` ("Run your own test") is not randomised: it compares habit nights with other nights. Retire it, or replace its section with a link to `#/trials`. `account.js` still counts "night experiments".
3. The bottom tab bar at 390 now has 10 tabs (Trials and Twin both added). The labels touch ("BREATHERHYTHM"), so the bar needs a decision.

## Files touched
New:
- `js/trials/engine.js`, `js/trials/store.js`, `js/trials/today.js`
- `js/screens/trials.js`, `css/screens/trials.css`
- `data/trials_calibration.json`, `features/tests/test_trials_engine.mjs`
- this report

Shared, small edits:
- `js/app.js`: one route.
- `index.html`: one nav entry after Nights. Navigation is in index.html, not app.js.
- `js/screens/now.js`: one guarded dynamic-import mount.
