# TRIALS report

Built by one agent, then tested and fixed by a second one. Everything below was checked by the tester unless it says otherwise.

## What it is
- `js/trials/engine.js` (pure, no DOM). `schedule(seed, 14)` draws the coins in blocks of 4 (2 ON, 2 OFF; the last block is 1 and 1). The order is fixed at START and sealed with SHA-256 over the engine version, id, habit, own-habit text, measure, direction, start date, seed and order. `orderIntact()` re-checks it on every receipt.
- `analyse()` matches evening k to band date start+k+1. It drops nights with no usable reading (with the band's reason) and nights marked "I did not follow it", and lists every one. Before the last night it computes nothing and returns no night values, only counts (no peeking).
- After the last night it reports the difference of medians, a 90% resampling interval (2000 draws), and an exact permutation p over all 432 orders the block design allows.
- Rules (`RULES`, shown before START):
  - MOVED IT FOR YOU needs at least 5 usable nights on each side, the interval clear of zero on the named side, AND p at most 0.05.
  - NOT ENOUGH NIGHTS: under 5 on either side.
  - NO CLEAR CHANGE: anything else. A change the other way is reported in words, never stamped.
- `js/trials/store.js`: localStorage `evenkeel.trials.v1`, with one seam for accounts (`setRemote({load, save})` and `pullRemote()`). `js/account/client.js` already lists `trials: "evenkeel.trials.v1"` in `LOCAL_KEYS`.
- `js/trials/today.js`: the Today band on Now. Tonight's coin shows from 5 PM (11 AM for caffeine). Future nights never show. "I did not follow it" can be marked for tonight only, so a night cannot be dropped after its number is known.

## Statistics: the tester's own simulation
Written separately from the builder's test, with its own generator: 3000 no-effect trials per case.

| No real effect | Wrongly MOVED IT | NOT ENOUGH NIGHTS |
|---|---|---|
| Normal nights, all recorded | 1.9% | 0% |
| Each night leans on the last (0.6) | 1.2% | 0% |
| Leaning + drift of 2 spreads + weekend effect | 0.9% | 0% |
| Same + 15% missing + 10% not followed | 0.5% | 39% |
| Same + a 3-night band gap in 30% of trials | 0.4% | 19% |
| Strong leaning (0.8) + a step of 1.5 spreads halfway | 0.7% | 0% |
| Heavy tails + a 3-night illness | 1.5% | 0% |
| ON nights dropped on bad days, 60% of the time | 2.5% | 12% |
| ON nights dropped on bad days, every time | 3.6% | 28% |

- No case reached 5%, so the rule was not changed.
- The interval and the coin-flip check disagree in a few trials. Interval clear but p above 0.05: 0.3 to 1.1%. p at most 0.05 but the interval touching zero: 1.6 to 6.3%, highest when bad days are dropped. Requiring both is what keeps the worst case under 5%. A receipt now says so when the two disagree.
- Schedule: 43,200 seeds gave all 432 orders, roughly evenly, and none was unbalanced.
- SHA-256 matches Node's crypto. Changing the order, measure, direction or start date breaks `orderIntact`.

## Calibration file (rewritten test, `node features/tests/test_trials_engine.mjs --write`)
- 16,000 no-effect trials over the hard cases above: 1.4% wrongly stamped MOVED IT. The worst case is 3.5% (bad-day dropping).
- Everyday case: leaning nights, drift, weekend, 1 night in 10 missing, 1 in 20 not followed. Catch rates:
  - 0.5 spread: 8%
  - 1 spread: 28%
  - 1.5 spreads: 54%
  - 2 spreads: 74%
  - 2.5 spreads: 80%
  - 3 spreads: 86%
- It catches 4 trials in 5 at 2.47 spreads, counting short trials as misses. That is about 3.4 bpm on the presenter's fixed-window heart rate. The screen uses this figure.
- About 13% of trials end NOT ENOUGH NIGHTS. With band gaps that rises to 27 to 39%.

## Fixed by the tester
- Engine: no values leave `analyse()` before the last night. The fallback multiplier is 2.5 (it was 2.0).
- Wording: MOVED IT now reads "the habit, or something that comes with doing it, moved it". "Smallest change it could see" became "Change it catches 4 times in 5". Removed "proof". A NOT ENOUGH NIGHTS receipt no longer prints the two medians.
- The engine section reads the NOT ENOUGH NIGHTS rate and the hardest case from the file (it had a hard-coded "1 in 8").
- Every complete trial is now frozen into the ledger, not only the newest.
- Thin states:
  - 3 nights: "3 of 5 nights".
  - Nights without the chosen measure: says so and suggests another measure.
  - No nights: no errors.
- Today band:
  - Arriving on Now from a scrolled screen, scroll anchoring hid the band. Fixed in `mountToday`.
  - "Tonight: No paced breathing tonight" said "tonight" twice.
  - Fixed the stray space in "Night 12 of 14 . Verdict".

## Checked
- `#/trials` with no trial, running (real storage, before and after the 5 PM reveal, mark and undo, stop), finished (fresh verdict and ledger), `?demo=running`, `?section=sample`, `?section=engine`, at 390 and 1440. Now with the band at 390 and 1440x900: the night card stays on the first screen. No script errors.
- The pitch pages load with no script errors: `#/nights?section=last`, `#/breathe`, `#/lab?section=cards`, `#/lab?section=failed`, `#/bench`.
- Navigation fits: 1440 bar plus MORE, phone bar of 5.

## Not checked
- A real evening across midnight on a phone.
- Habits whose effect carries into the next night.
- Any real finished trial: none exists yet.

## For the orchestrator
- `js/screens/nights/experiment.js` ("Run your own test") is not randomised. Replace it with a link to `#/trials`. `account.js` still counts "night experiments".
