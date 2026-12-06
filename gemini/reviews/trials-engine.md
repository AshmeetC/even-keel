# Hostile Statistical and Code Review: Trials Engine

Scope reviewed: `webapp/js/trials/engine.js`, `webapp/js/trials/store.js`, `webapp/js/trials/today.js`, `webapp/js/screens/trials.js`, `features/tests/test_trials_engine.mjs`, `webapp/data/trials_calibration.json`, `webapp/TRIALS_REPORT.md`, and their interactions with `webapp/js/screens/nights.js`, `webapp/js/screens/now.js`, `webapp/js/screens/now/nightcard.js`, `webapp/js/screens/schedule.js`, `webapp/js/visitor/build.js`, `webapp/js/account/client.js`, and `webapp/data/state.json`.

Baseline check: `node features/tests/test_trials_engine.mjs` ran cleanly (69.9 s, exit 0) and matched `webapp/data/trials_calibration.json` (1.4% wrongly stamped MOVED IT across 16,000 simulated no-effect trials, 3.5% in its hardest listed case, 2.47 spreads for 80% catch in the everyday case). All extra numbers below come from running the real `webapp/js/trials/engine.js` in Node (with explicit seeds and trial counts) or reading `webapp/data/state.json`.

What the Trials screen claims about false positives (`webapp/js/screens/trials.js:341-342, 350`):
- "1.4% of 16,000 simulated trials with no real effect were wrongly stamped MOVED IT. The rule allows 5%. It is cautious on purpose."
- "The hardest case we tried. ON nights dropped on bad days: wrongly stamped MOVED IT 3.5% of the time."

Under the strict Fisher sharp null (no carry-over, fixed measure and direction, random draw from the 432 block orders, missingness and skipping independent of the coin, and identical error distribution on both arms), the exact block permutation test keeps P(p <= 0.05) at most 21/432 = 4.86%, and adding the 90% resampling interval pulls clean-data false MOVED IT down to 2.1%. Every failure below breaks one of those assumptions, exploits how the app actually works, or breaks the calibration math itself.

---

## 1. Ways the false MOVED IT rate exceeds what the screen claims

### 1.1 Carry-over from an ON night into the next OFF night (and negative autocorrelation)
- **Severity**: Critical
- **Exact lines**: `webapp/js/trials/engine.js:95-105, 195, 211-226`; `features/tests/test_trials_engine.mjs:53-62, 134`; `webapp/data/trials_calibration.json:164`; `webapp/js/screens/trials.js:251, 351`.
- **Why it breaks**: In blocks of 4 followed by a block of 2 (`[4, 4, 4, 2]`), drawing 2 ON and 2 OFF without replacement forces negative lag-1 correlation between adjacent nights. Across all 432 valid schedules, conditional on night `k` being ON, night `k+1` is OFF **17/26 = 65.38%** of the time and ON only **9/26 = 34.62%** of the time. `trials_calibration.json:164` only warns that positive carry-over hides a real effect. It misses the opposite and far more dangerous case: **rebound or compensatory carry-over** (for example, going to bed 45 minutes earlier on an ON night depletes sleep pressure for the next night, or cutting caffeine after 2 PM on an ON day leads to heavier caffeine the next OFF day). Because next-night rebound lands on OFF nights nearly twice as often as on ON nights, a habit with zero ON-night benefit and pure next-night harm (or zero two-day net effect) makes ON look better than OFF and stamps MOVED IT. Separately, `test_trials_engine.mjs` only tests positive autocorrelation (`phi >= 0`), never negative lag-1 autocorrelation (`phi < 0`, homeostatic sleep rebound), where the i.i.d. within-arm bootstrap under-estimates variance.
- **Concrete input (real `engine.js`, 2,000 simulated 14-night trials per row, Gaussian noise SD = 1, `direction: "lower"`, RNG seed `1234567`)**:
  - Pure next-night harm (0 SD tonight, +1.0 SD worse on night `k+1` after an ON night): **5.50% false MOVED IT** (CI clear 8.40%, p <= 0.05 in 9.15%).
  - Pure next-night harm (0 tonight, +1.5 SD tomorrow): **7.55% false MOVED IT**; (+2.0 SD tomorrow): **9.35% false MOVED IT**.
  - Zero-sum borrowing (-0.5 SD tonight, +0.5 SD tomorrow, net 0 over two nights): **14.90% false MOVED IT**. At -1.0 / +1.0 SD: **41.50% false MOVED IT**. At -1.5 / +1.5 SD: **63.65% false MOVED IT**.
  - Positive carry-over on a real -2.5 SD effect (no missing nights): next-night carry-over of 0.8x drops catch rate to **53.7%**; 1.0x drops catch rate to **33.9%** (well below the promised 80%).
  - Negative AR(1) sharp null (`phi = -0.5` to `-0.8`): MOVED IT rises from 1.10% (`phi = +0.6`) and 2.05% (`phi = 0`) to **2.55% to 2.60%**, while the bootstrap CI alone (`ci_fin`) exceeds 5% (**5.55%** at `phi = -0.5`, **5.45%** at `phi = -0.8`), and `otherWay` (`engine.js:227`, which checks only the CI) fires **5.95%** of the time at `phi = -0.8`.
- **Smallest fix**: Add a washout-pair option (or 2-night blocks: 2 ON, 2 OFF, scoring only the second night of each run, or 21-night trials with 1-night washout) for habits with known rebound (`earlier`, `caffeine`, sleep-window habits), add negative `phi` and rebound carry-over cases to `test_trials_engine.mjs`, and state on the receipt that MOVED IT cannot separate same-night benefit from next-night rebound on OFF nights.

### 1.2 Weekday structure against blocks of four
- **Severity**: High
- **Exact lines**: `webapp/js/trials/engine.js:26, 95-105`; `features/tests/test_trials_engine.mjs:48, 56-61`; `webapp/js/screens/trials.js:159, 251`.
- **Why it breaks**: Four and seven are coprime, so blocks of 4 never balance the 7-day week. Across the 432 schedules:
  - Starting Monday, Tuesday, Friday, or Saturday: **58.3%** of draws put an unequal number of Fri/Sat nights on ON vs OFF (252 of 432), and **8.3%** (36 of 432) put all 4 Fri/Sat nights on one arm.
  - Starting Wednesday or Thursday: **50.0%** are unbalanced and **5.6%** (24 of 432) put all 4 Fri/Sat nights on one arm.
  - Starting Sunday: **33.3%** are unbalanced and **0.0%** put all 4 on one arm (because `k = 12, 13` are Fri/Sat inside the final block of 2).
  When missingness and adherence are truly independent of the coin, the exact permutation test still keeps pure weekday structure under 5% (1.75% to 2.15% across start days even at +3.0 SD weekend spikes). It breaks as soon as weekday structure meets asymmetric weekend adherence: OFF nights say "as you usually would" (`engine.js:51-55`), so wearers almost never mark OFF nights as not followed, whereas on Friday and Saturday ON nights they go out and mark "I did not follow it tonight". Dropping bad weekend nights from ON while keeping them in OFF destroys exchangeability.
- **Concrete input (real `engine.js`, 2,000 trials per row, random start day, `direction: "lower"`, RNG seed `1234567`)**:
  - Weekend +1.5 SD on Fri/Sat, wearer skips Fri/Sat ON nights with probability 0.8: **4.65% overall, 5.48% false MOVED IT among finished verdicts** (15.1% short; CI clear 8.19%, p <= 0.05 in 9.60%).
  - Weekend +2.0 SD on Fri/Sat, skip Fri/Sat ON w.p. 0.8: **4.55% overall, 5.27% false MOVED IT among finished verdicts** (13.7% short; CI clear 8.40%, p <= 0.05 in 10.20%).
  - Worse, if a wearer peeks `localStorage` and restarts until Fri/Sat nights land on OFF (see 1.4 below), a +1.5 SD weekend pushes false MOVED IT to **6.35%** (3 of 4 OFF, 3.4 restarts on average) and **17.70%** (4 of 4 OFF, 23.8 restarts).
- **Smallest fix**: Stratify the 14-night schedule by weekday vs weekend (exact 2 ON and 2 OFF across the 4 Fri/Sat nights, plus 5 ON and 5 OFF across the 10 weekday nights in two 5-day or 4+4+2 weekday strata) and update `arrangements()` in `engine.js:153-165` to permute within that exact stratified design.

### 1.3 Choosing the measure or direction after seeing nights
- **Severity**: Critical
- **Exact lines**: `webapp/js/trials/engine.js:61-74, 130-135, 198`; `webapp/js/screens/trials.js:115-116, 131-135, 152`; `webapp/js/trials/store.js:24`.
- **Why it breaks**: The screen offers 4 measures (`fixed_hr`, `fixed_rmssd`, `hours`, `sleep_score`) and 2 directions (`lower`, `higher`), i.e. 8 possible hypotheses per fortnight. Because all 4 measures for every night are visible on `#/nights` and `#/` during the trial, and because `t.hash` is self-computed client-side with no server timestamp (Section 4.1), a person can evaluate all 8 combinations after seeing the nights and keep (or re-seal) whichever one passes. Even without tampering, switching to a second measure or flipping direction in a back-to-back or re-run trial multiplies the false MOVED IT rate far past 5%.
- **Concrete input (real `engine.js`, 2,000 trials, RNG seed `7654321`, zero real effect)**:
  - Picking the better of 2 directions on 1 measure: **3.95% false MOVED IT** (nearly double the 2.05% clean null and 2.8x the 1.4% headline).
  - Picking the best of 4 independent measures (fixed expected direction): **7.55% false MOVED IT**.
  - Picking the best of 4 measures and 2 directions (8 tests, independent): **15.90% false MOVED IT**.
  - Resampling jointly from the presenter's actual correlated 4 measures in `webapp/data/state.json` (the 9 complete nights where all 4 measures exist): best of 4 measures (fixed direction) = **3.05%**; best of 4 measures x 2 directions = **5.85% false MOVED IT**.
- **Smallest fix**: When accounts are enabled, register the trial commitment (`measure`, `direction`, `start_date`, `hash`) on the server at START and refuse re-sealing; locally, show the commitment hash at START so a wearer can record it externally, and warn plainly that trying several measures or both directions breaks the 5% limit.

### 1.4 Restarting a trial until the coin order suits them (and optional stopping)
- **Severity**: Critical
- **Exact lines**: `webapp/js/screens/trials.js:68-71, 149-157, 177-182, 194-200, 282-296`; `webapp/js/trials/store.js:24, 49-51`; `webapp/js/trials/engine.js:146, 189`.
- **Why it breaks**: Four distinct restarting and optional-stopping attacks work in the current app:
  1. **Day-1 coin shopping (UI only, zero DevTools)**: After the reveal hour (5 PM, or 11 AM for caffeine), clicking Start immediately shows Night 1's coin. Clicking "Stop this trial" twice and pressing Start again redraws Night 1 until it matches how the wearer already feels tonight (accept ON when feeling calm/early, reject ON when stressed/late).
  2. **Weekend order shopping (via `localStorage`)**: Because `store.js:24` writes the full 14-night `order` in plaintext at START, a user can inspect `order` and restart until 3 or 4 of the 4 weekend nights land on OFF.
  3. **Mid-trial peeking and stopping losers early (UI only)**: Because `#/nights` and `#/` show every night's exact values while `#/trials` shows every past ON/OFF coin, a wearer can check the interim difference on Night 8 or Night 10 and press "Stop this trial" whenever it looks unfavorable. Stopped trials are omitted from the 26-fortnight year grid (`trials.js:282-287`) and from the "verdicts in your ledger so far" counter (`trials.js:80`), inflating the false MOVED IT rate among finished verdicts.
  4. **Withholding band sync to freeze an interim winner (`engine.js:189`)**: If the first 10, 11, 12, or 13 nights already show MOVED IT, the wearer simply stops syncing until `verdictDate + 2`. Opening `#/trials` then marks the unsynced tail as `"missing"` (`pending === 0`) and permanently freezes the interim MOVED IT verdict into the ledger.
  5. **Ledger multiplicity**: `trials.js:299` invites running up to 26 trials a year. Even at the clean 2.05% per-trial null rate, 26 null trials yield `1 - (1 - 0.0205)^26 = 41.6%` chance of at least one false MOVED IT in a year (and at 5%, `73.6%`).
- **Concrete input (real `engine.js`, RNG seed `7654321`, zero real effect, `direction: "lower"`)**:
  - Day-1 coin shopping (2,000 trials, `phi = 0`, pick ON when Night 1 < median else OFF): **3.35% false MOVED IT**.
  - Weekend order shopping (2,000 trials, Monday start, Fri/Sat = `k = 4, 5, 11, 12`):
    - +0.8 SD weekend, >= 3/4 Fri/Sat OFF (avg 3.5 restarts): **4.75%**; 4/4 OFF (avg 23.6 restarts): **8.10% false MOVED IT**.
    - +1.0 SD weekend, >= 3/4 OFF (avg 3.5 restarts): **4.85%**; 4/4 OFF (avg 23.8 restarts): **10.80% false MOVED IT**.
    - +1.5 SD weekend, >= 3/4 OFF (avg 3.4 restarts): **6.35%**; 4/4 OFF (avg 23.8 restarts): **17.70% false MOVED IT**.
  - Mid-trial peeking and stopping losers (4,000 trials, stop early if interim `effect >= -0.5 SD`):
    - Stop at Night 8 (1,044 of 4,000 finish): **6.61% false MOVED IT among finished verdicts**.
    - Stop at Night 10 (996 of 4,000 finish): **8.63% false MOVED IT among finished verdicts**.
  - Withhold-sync early freeze (4,000 trials, take earliest `MOVED IT` across `k = 10..14`): jumps from **2.10%** (full 14 nights) to **4.78% false MOVED IT**.
- **Smallest fix**: (a) Delay Night 1's first coin reveal until after a cooldown or next evening if a trial was stopped within the last 24 hours; (b) show stopped trials inside the 26-slot year bar and print the count of recently stopped trials for the same habit on the verdict receipt; (c) never auto-freeze a trial from wall-clock age alone when the newest synced reading (`state.meta.last_rest_reading_ms` or newest `row.date`) is older than `verdictDate`.

### 1.5 Clock and time-zone errors assigning a night to the wrong coin
- **Severity**: Critical
- **Exact lines**: `webapp/js/trials/engine.js:138-141, 185-191`; `webapp/js/trials/today.js:10-25, 35-39`; `webapp/js/screens/trials.js:68-71, 152, 184`; `webapp/js/visitor/build.js:53-71`.
- **Why it breaks**:
  1. **1-day date shift inverts the sign of a real effect and turns a HARMFUL habit into FALSE MOVED IT**: Because `bandDateOf(t, k)` blindly looks up `start_date + k + 1` with no check against `row.startMs` or timezone offset, any 1-day shift (crossing time zones, UTC browser vs local band `tz_offset`, starting after 5 AM before bed, or Sensor Bio filing a pre-midnight sleep under `evening` instead of `evening + 1`) pairs coin `k` with night `k-1` or `k+1`. Because adjacent coins are opposite **65.38%** of the time (`17/26`), a 1-day shift flips the sign of a real effect: a habit that actually **harms** the wearer (raises sleeping HR when `lower` was named) gets stamped **MOVED IT**!
  2. **The fixed 5 AM cutoff breaks the presenter's own sleep schedule**: `today.js:14` defines `eveningLocal = now - 5 h`. In `webapp/data/state.json`, **7 of the presenter's 10 recorded nights** have bedtimes after 5:00 AM (earliest 3:36 AM, latest 8:08 AM; nights `2026-11-20, 21, 23, 24, 25, 26, 28` start between 5:46 AM and 8:08 AM). At 5:00 AM, BEFORE the presenter goes to bed, `tonight()` flips to the next evening `k+1`, hides tonight's coin (`?`), removes the "I did not follow it tonight" button, and drops any Breathe session between 5 AM and 5 PM (`today.js:37`). Pressing Start at 5:30 AM before going to bed sets `start_date` to today, so `bandDateOf(t, 0)` is tomorrow, shifting the first night out of alignment with that morning's sleep.
  3. **Daylight Saving Time shifts `eveningLocal()` and `breathsOnEvening()` by 1 hour**: `today.js:14` subtracts `5 * 3600000` elapsed ms instead of wall-clock hours, and `today.js:37` adds `12 * 3600000` elapsed ms to 5 PM. In `America/Chicago` on Spring Forward (`2026-03-08 05:30 CDT`), `eveningLocal()` still returns `"2026-03-07"`; on Fall Back (`2026-11-01 04:30 CST`), `eveningLocal()` flips an hour early to `"2026-11-01"` and `breathsOnEvening()` closes at 4:00 AM CST instead of 5:00 AM.
- **Concrete input (real `engine.js`, 2,000 trials per row, RNG seed `7654321`, `direction: "lower"`, 1-day shift mapping evening `k` outcome to `bandDateOf(t, k+1)`)**:
  - Habit **harms** by +1.5 SD (wrong direction): **7.35% FALSE MOVED IT**.
  - Habit **harms** by +2.0 SD: **8.45% FALSE MOVED IT**.
  - Habit **harms** by +2.5 SD: **10.90% FALSE MOVED IT** (over 2x the 5% limit, stamping a harmful habit as helpful).
  - Habit **harms** by +3.0 SD: **10.45% FALSE MOVED IT**.
  - Habit **helps** by -2.5 SD: catch rate collapses to **0.15%**, and **16.15%** print "The nights leaned the other way from the one you named."
  - Presenter bedtime proof (`webapp/data/state.json`): `bedtime_h` values are `[30.4222, 29.7594, 28.8783, 30.7156, 30.1567, 31.1664, 32.1308, 28.6897, 29.9844, 27.5953]` (3.60 to 8.13 hours past midnight; 7 of 10 >= 5.0 h).
  - DST proof (`America/Chicago`): `eveningLocal(new Date(2026, 2, 8, 5, 30)) === "2026-03-07"`; `eveningLocal(new Date(2026, 10, 1, 4, 30)) === "2026-11-01"`.
- **Smallest fix**: Match each evening `k` by session timestamp (`row.startMs`) inside a wearer-calibrated window (anchored to the wearer's median bedtime from `model.js` or local noon-to-noon as `visitor/build.js:76` already does) rather than naive `start_date + k + 1` and a hardcoded 5 AM cutoff; record the timezone offset at START; compute `eveningLocal` using wall-clock hours (`now.getHours() < cutoff ? addDays(todayLocal(now), -1) : todayLocal(now)`).

### 1.6 Band gaps correlated with the habit (and bad-day skipping denominator hiding)
- **Severity**: Critical
- **Exact lines**: `webapp/js/trials/engine.js:62-67, 188-195, 208, 218-222`; `features/tests/test_trials_engine.mjs:58-63, 72-73, 87, 94-95, 114, 125-126`; `webapp/data/trials_calibration.json:77-83`; `webapp/js/screens/trials.js:350`.
- **Why it breaks**: Three separate effects push false MOVED IT over 5%:
  1. **Calibration's own denominator hides a 5.0% to 6.3% conditional false positive rate**: In `trials_calibration.json:77-83` ("ON nights dropped on bad days"), `moved = 0.0347` (52/1500) and `not_enough = 0.3033` (455/1500). Among the 1,045 trials that actually printed a verdict, false MOVED IT is already **52/1045 = 4.98%**, not 3.5%. Worse, `test_trials_engine.mjs:47, 58` randomizes `direction` 50/50 while fixing `weekend = +0.8` positive, diluting the aligned direction. When `direction = "lower"` (the actual direction for `fixed_hr`), the exact same `badDays` rule gives `short = 41.8%`, `moved = 3.65%`, and **`moved_when_enough = 6.27%`** (p <= 0.05 in 16.75%).
  2. **Modest bad-day skipping breaks 5% even unconditionally**: Because `test_trials_engine.mjs:61` dropped every bad ON night with probability 1.0, 30% to 42% of trials fell below 5 ON nights and exited as `NOT ENOUGH NIGHTS`, masking the bias. If a wearer only drops 1 or 2 bad ON nights (so `n_on >= 5` and 0% end short), false MOVED IT jumps past 7% to 10%.
  3. **Informative band gaps (including `fixed_hr` `< 4 h` censoring)**: `fixed_hr` and `fixed_rmssd` drop every night shorter than 4 hours (`engine.js:63`; seen on `2026-11-23` in `state.json`). If a habit causes occasional restless or short nights (< 4 h) on the ON arm (or causes the wearer to remove the band on bad ON nights, or remember the band on good ON nights like `breathe`), bad ON nights are censored out while staying in OFF, pushing false MOVED IT past 5%.
- **Concrete input (real `engine.js`, 2,000 trials per row, RNG seed `1234567`, `direction: "lower"`, zero real effect)**:
  - Calibration's own `badDays` case (`phi=0.6, drift=2, wk=+0.8, v > 0.8`) with `direction: "lower"`: **3.65% overall, 6.27% of finished verdicts** (41.8% short; p <= 0.05 in 16.75%).
  - Drop ON night when `v > 0.5 SD` (capped at 2 drops, 0% short): **7.45% false MOVED IT** (CI clear 10.55%, p <= 0.05 in 12.10%).
  - Drop the 2 worst ON nights (0% short): **10.45% false MOVED IT** (CI clear 15.90%, p <= 0.05 in 15.00%).
  - Informative band gap on bad ON nights (`v > 0.5 SD` missing w.p. 0.7): **6.30% overall, 7.59% of finished verdicts** (16.95% short; p <= 0.05 in 11.86%).
  - `fixed_hr` `< 4 h` censoring (stress correlated `r = 0.7` with HR; 25% short nights on ON vs 5% on OFF): **4.60% overall, 6.27% of finished verdicts** (26.65% short; p <= 0.05 in 9.82%).
- **Smallest fix**: (a) Gate `test_trials_engine.mjs:114` on `moved_when_enough`, not just unconditional `moved`, and report `moved_when_enough` in `trials_calibration.json` and on screen; (b) flag severe arm-asymmetric dropout on the receipt (for example, if `|n_on - n_off| >= 2` or one arm has >= 2 skipped/short nights and the other has 0) with a clear bias warning, or run a Manski-style sensitivity note showing how the verdict changes if dropped ON nights were bad.

### 1.7 The resampling interval at 5 against 9 nights (small-sample median discreteness, unequal spread, and skewness)
- **Severity**: High
- **Exact lines**: `webapp/js/trials/engine.js:27, 30, 144, 153-165, 208-227`; `webapp/js/screens/trials.js:248-253`.
- **Why it breaks**: In a 14-night trial (`blocks(14) = [4,4,4,2]`), arm counts can drop as low as 5 vs 5 or 5 vs 7; `createTrial(..., { nights: 18 })` allows 5 vs 9 (4 ON nights dropped) or 9 vs 9. The percentile bootstrap for the sample median (`engine.js:211-215`) has a sharp, non-monotonic finite-sample discreteness jump between `n = 5`, `n = 7`, and `n = 9`:
  - At **`n = 5`**, exact bootstrap weights on the sorted values `x_(1)..x_(5)` are `[5.79%, 25.95%, 36.51%, 25.95%, 5.79%]`. Because `x_(5)` sits above 5.0%, the 95th percentile stays at `x_(5)` (`P(x_(5) < 0) = 1/32 = 3.125%`). Under equal variance, the "90% interval" actually **over-covers** at **93.3% to 96.3%** (wasting power).
  - At **`n = 7`**, exact bootstrap weights on `x_(1)..x_(7)` are `[1.00%, 9.89%, 23.97%, 30.61%, 23.83%, 9.69%, 1.00%]`. Because `x_(7)` has weight 1.00% < 5.0%, the 95th percentile drops to `x_(6)`, whose one-sided exceedance is `P(x_(6) < 0) = 8/128 = 6.25%` (two-sided coverage drops to **87.5%** when that arm dominates variance).
  - At **`n = 9`**, exact bootstrap weights on `x_(1)..x_(9)` are `[0.14%, 2.91%, 11.46%, 22.22%, 26.61%, 22.14%, 11.51%, 2.87%, 0.14%]`. Because `x_(8) + x_(9) = 3.05% < 5.0%`, the 95th percentile drops all the way to **`x_(7)`**, whose one-sided exceedance is `P(x_(7) < 0) = (1 + 9 + 36)/512 = 8.98%` (two-sided coverage collapses to **82.0%**, not 90%!).
  This produces three failures when the two arms differ in spread (for example, a habit changes night-to-night stability with zero shift in the median) or in size (5 vs 7 or 5 vs 9):
  1. **Unequal spread breaks BOTH tests even with 0 dropped nights**: When the noisier arm has `n = 6, 7, or 9` and zero median difference, the permutation test explodes (Behrens-Fisher effect: 18% to 45% `p <= 0.05`) AND the bootstrap CI under-covers (> 5% one-sided), pushing **false MOVED IT above 5%** (up to **8.80%** at 9 vs 9, and **5.80%** on a standard 14-night trial with 7 ON vs 7 OFF and zero dropped nights!).
  2. **5 ON (steady) vs 9 OFF (noisy)**: The 9-night arm drives bootstrap CI clear to **8.13%** and triggers `otherWay` (`trials.js:253`) **7.87%** of the time (because `otherWay` never checks `p`).
  3. **5 ON vs 9 OFF on i.i.d. right-skewed data (`Lognormal`, `Exp`)**: Because the sample median has a positive small-sample bias on right-skewed distributions (`E[med(5)] > E[med(9)]`, measured +0.042 on Lognormal(0, 0.8) and +0.029 on Exp(1)), arm-asymmetric dropout (5 ON vs 9 OFF) shifts the observed difference positive relative to the symmetric permutation pool, pushing `p <= 0.05` to **7.13%** (Lognormal) and **6.87%** (Exp).
- **Concrete input (real `engine.js`, 1,500 trials per row, zero median difference, `direction: "lower"` except skewed cases as noted)**:
  - `14 nights, 7 ON (sd=4) vs 7 OFF (sd=0.2)` (0 dropped nights!): **MOVED IT = 5.80%**, CI clear = 5.87%, p <= 0.05 = 33.73%, `otherWay` = 5.93%.
  - `14 nights, 6 ON (sd=4) vs 7 OFF (sd=0.5)`: **MOVED IT = 5.47%**, CI clear = 5.53%, p <= 0.05 = 29.53%.
  - `14 nights, 7 ON (sd=3) vs 7 OFF (sd=0.5)`: **MOVED IT = 5.33%**, CI clear = 5.80%, p <= 0.05 = 18.47%.
  - `14 nights, 5 ON (sd=4) vs 7 OFF (sd=0.5)`: MOVED IT = 4.87%, CI clear = 4.93%, **p <= 0.05 = 32.73%**.
  - `18 nights, 5 ON (sd=4) vs 9 OFF (sd=0.2)`: MOVED IT = 4.87%, **p <= 0.05 = 44.60%**.
  - `18 nights, 5 ON (sd=0.2) vs 9 OFF (sd=4)`: MOVED IT = 2.00%, **CI clear = 8.13%**, **`otherWay` = 7.87%** (2-sided CI coverage ~84%, nominal 90%).
  - `18 nights, 9 ON (sd=4) vs 9 OFF (sd=0.2)`: **MOVED IT = 8.80%**, **CI clear = 8.87%**, **p <= 0.05 = 41.53%**, **`otherWay` = 8.93%** (2-sided CI coverage ~82.2%, nominal 90%).
  - `18 nights, 5 ON vs 9 OFF` i.i.d. Lognormal(0, 0.8) (`dir: "higher"`): **p <= 0.05 = 7.13%** (CI clear 3.27%, MOVED IT 2.13%). Same for Exp(1): **p <= 0.05 = 6.87%**.
  - Equal-variance Normal(0, 1) coverage (4,000 trials, RNG seed `999888777`): 2-sided coverage of 0 is **94.35%** at 5 vs 5, **93.22%** at 5 vs 7, **93.28%** at 5 vs 9, **93.53%** at 9 vs 9 (and **96.30%** on presenter's discrete `sleep_score` at 5 vs 9).
- **Smallest fix**: Replace the raw median percentile bootstrap with a Hodges-Lehmann (pairwise-median / Mann-Whitney) shift interval or studentized permutation / smooth quantile (Harrell-Davis) estimator, which eliminates the discrete `n = 5 / 7 / 9` order-statistic cliff and controls Behrens-Fisher variance-ratio inflation; and apply the exact permutation test to `otherWay` too.

---

## 2. Places where the code and the printed rules disagree

### 2.1 Tampered coin order still freezes and prints a full MOVED IT verdict
- **Severity**: Critical
- **Exact lines**: `webapp/js/screens/trials.js:68-71, 193, 243, 260`.
- **Disagreement**: While running, `trials.js:193` prints: *"The stored coin order no longer matches its fingerprint. This trial cannot print a fair verdict."* Yet `trials.js:68-71` never checks `E.orderIntact(live)` before freezing `t.result`, and `receipt()` (`trials.js:243`) still stamps a giant green `MOVED IT FOR YOU` (and puts a green `MOVED` square in the 26-fortnight year bar at `trials.js:285-286`), only adding small text near the bottom (`trials.js:260`): *"The order does NOT match its fingerprint."*
- **Concrete input**: Create trial with `seed: 19`, flip `t.order[0]` in `localStorage` without updating `t.hash`. `E.orderIntact(t)` returns `false`, yet `E.analyse(t, rows, { today: "2026-12-01" })` returns `{ complete: true, verdict: ... }` and `trials.js:70` freezes it into the ledger.
- **Smallest fix**: In `trials.js:68-71`, refuse to freeze a verdict when `!E.orderIntact(live)` (freeze `{ verdict: "invalid" }` or block completion); in `receipt()`, suppress the MOVED IT / NO CLEAR CHANGE stamp and year-bar green square whenever `!E.orderIntact(t)`.

### 2.2 Unsynced nights are permanently frozen as "no night recorded by the band", while genuine missing night 14 delays the verdict by 2 days
- **Severity**: High
- **Exact lines**: `webapp/js/trials/engine.js:189-190`; `webapp/js/screens/trials.js:68-71, 99, 182`; `webapp/js/trials/engine.js:42`.
- **Disagreement**: Rule 4 (`engine.js:42`) says a night is dropped when the band has no usable reading or was not followed, and `trials.js:182` says *"The verdict prints on `<verdictDate>`, once the last night is synced."* In reality:
  - If the wearer opens `#/trials` on `verdictDate + 2` before pressing Sync, `date >= addDays(today, -1)` is `false` for all 14 nights. Every unsynced night is labelled `"no night recorded by the band"`, `a.complete` becomes `true`, and `trials.js:70` **permanently freezes** a verdict from only the synced subset (or `NOT ENOUGH NIGHTS`), so later syncs can never fix it.
  - Conversely, if Night 14 (`verdictDate`) genuinely had no band reading (even after syncing!), `date >= addDays(today, -1)` holds Night 14 `"pending"` on `verdictDate` AND `verdictDate + 1`, delaying the verdict until `verdictDate + 2`. Likewise, if Night 13 had no reading and Night 14 IS synced on `verdictDate`, Night 13 stays `"pending"` and blocks the verdict on `verdictDate`.
- **Concrete input**: Trial `start_date: "2026-11-01"`, `seed: 2` (`verdictDate = "2026-11-15"`). Only the first 10 nights (`Nov 2..11`, 5 ON at ~48.8 bpm, 5 OFF at ~54.8 bpm) have been synced. Open `#/trials` on `today: "2026-11-17"`: `analyse()` returns `{ complete: true, pending: 0, verdict: "moved", n_on: 5, n_off: 5, effect: -6.4, p: 0.0093 }` and lists nights 11..14 as `"no night recorded by the band"`. Conversely, with nights 1..13 synced and night 14 (`2026-12-15`) missing on `start_date: "2026-12-01"`, `analyse()` returns `complete: false, pending: 1` on both `2026-12-15` and `2026-12-16`.
- **Smallest fix**: Pass the snapshot's newest sync/reading timestamp (or `lastSyncedDate`) into `analyse()` and never mark a night `"missing"` if its date is after the last successful sync; only auto-freeze after a sync covering `verdictDate` (or after an explicit "Finish with the nights I have" click).

### 2.3 "Only tonight can be marked, so the choice is made before the band's numbers come in" fails on early wakes, late sleepers, and storage calls
- **Severity**: High
- **Exact lines**: `webapp/js/screens/trials.js:184-187, 191`; `webapp/js/trials/today.js:14, 19-25`; `webapp/js/trials/store.js:61-65`; `webapp/data/trials_calibration.json:165`.
- **Disagreement**: `trials.js:184` sets `canMark = !sample && n.revealed` without checking whether tonight's sleep row is already in `rows`. If a wearer wakes before 5 AM (especially after a bad short night!) and syncs, the band's numbers ARE already in `state.json` and visible on Now/Nights while the "I did not follow it tonight" button stays active. Conversely, for late sleepers (7 of 10 nights in `state.json` start after 5 AM), the button vanishes before bedtime. Setting the device clock back re-enables marking any past night, and `store.toggleSkip(id, k)` has zero guard against marking past, future, or ended nights.
- **Concrete input**: Wake at 4:00 AM after a 3.5 h night on `k = 3`, sync at 4:15 AM. `rows` now contains `bandDateOf(t, 3)` (`status === "used"`), yet `tonight(t, 4:15 AM)` has `sameDay = false`, `revealed = true`, so `canMark` is `true` and the wearer can still drop night 3 after reading its numbers.
- **Smallest fix**: Set `canMark = !sample && n.revealed && a.nights[n.k]?.status === "pending"` in `trials.js:184`, guard `store.toggleSkip` against ended trials, and record skip timestamps (`skipped_at: { [k]: ms }`) so post-sleep drops are flagged on the receipt.

### 2.4 Calibration numbers on screen disagree with the calibration script and measures
- **Severity**: High
- **Exact lines**: `webapp/js/screens/trials.js:136, 142, 236, 335, 341-351`; `webapp/js/trials/engine.js:239-242`; `features/tests/test_trials_engine.mjs:43, 72-73, 94-95, 107, 125-130`.
- **Disagreement**:
  1. `trials.js:341-342` prints `1.4%` and `trials.js:350` prints `3.5%` using unconditional `moved` (all trials in the denominator, including 12% to 30% `NOT ENOUGH NIGHTS`), whereas `moved_when_enough` for their own `badDays` case is `4.98%` (and `6.27%` for `direction = "lower"`).
  2. `trials.js:349` says *"About 13 trials in 100 end NOT ENOUGH NIGHTS when the band misses 1 night in 10."* In `test_trials_engine.mjs:43`, `BASE` combines `miss: 0.10` AND `skip: 0.05` (~14.5% total night loss). Missing 1 night in 10 alone yields only ~5.1% `NOT ENOUGH NIGHTS`, not 13%.
  3. `trials.js:142` applies `2.47 * sp.sd` ("catches a change that size 4 times in 5") to all 4 measures, even though `2.47` was calibrated only on a Gaussian AR(1) with 10% missing + 5% skipped. For `sleep_score` in `state.json`, `sd = 17.83` gives `mde = 44 points` (above the 0..100 ceiling from average 74.1), and for `hours`, `sd = 1.44` gives `mde = 3.55 h`. Also `trials.js:335, 346` hardcodes `fixed_hr` (`bpm`) in the engine catch-rate bars regardless of the chosen measure, and if `START` is clicked before `loadCal()` resolves, `t.mde` uses the fallback `2.5` (`engine.js:241`) instead of `2.47`.
- **Concrete input**: Open `webapp/data/trials_calibration.json:77-83`: `moved = 0.0347`, `not_enough = 0.3033` -> `0.0347 / (1 - 0.3033) = 0.0498` (5.0%, not 3.5%). On `state.json`, `E.spread(rows, "sleep_score").sd = 17.829` -> `mde = 44.04 points` (`74.1 + 44 = 118.1 > 100`).
- **Smallest fix**: Print conditional `moved_when_enough` in `trials_calibration.json` and `trials.js:350`; rewrite `trials.js:349` to say "when 1 night in 10 has no reading and 1 in 20 is not followed"; cap/note `mde` against measure bounds and show catch-rate units for the currently selected measure.

### 2.5 Permutation test includes invalid (< 5 per arm) orders in its denominator
- **Severity**: Medium
- **Exact lines**: `webapp/js/trials/engine.js:208, 218-222`; `webapp/js/screens/trials.js:249`.
- **Disagreement**: `analyse()` refuses to score any observed trial with fewer than `MIN_PER_ARM = 5` usable nights per arm (`engine.js:208`), yet the permutation loop (`engine.js:218-222`) includes every order `o` among all 432 where `a.length >= 1 && b.length >= 1`, even when `o` puts fewer than 5 usable nights on an arm. The receipt then prints `"Coin-flip check, 432 possible orders"` (`trials.js:249`), even though most of those 432 orders could never have produced a verdict.
- **Concrete input**: Drop 4 nights, one per block (`k = 0, 4, 8, 12`). Across the 432 orders, **270 of 432 (62.5%)** violate `MIN_PER_ARM = 5` (`108` are 6v4, `108` are 4v6, `27` are 7v3, `27` are 3v7); only **162** are valid 5v5 orders. In 2,000 simulated 5v5 trials (`RNG seed 424242`), engine `p <= 0.05` fired 4.05% of the time vs 3.10% under the conditional 162-order test, disagreeing 35 times. Example: `vals = [null, 56.58, 55.15, 55.09, null, 54.30, 53.86, 55.48, null, 55.17, 54.90, 55.54, null, 53.85]`, `order = [ON, ON, OFF, OFF, OFF, ON, ON, OFF, ON, ON, OFF, OFF, OFF, ON]` gives `obs = 0.855`, engine `p = 0.0324` (passes `<= 0.05`) vs conditional valid-order `p = 0.0556` (fails).
- **Smallest fix**: In `engine.js:221`, skip orders where either arm has fewer than `MIN_PER_ARM` usable nights (`if (a.length < MIN_PER_ARM || b.length < MIN_PER_ARM) continue;`) or explicitly report unconditional randomization over all 432 orders in the rule wording.

### 2.6 `otherWay` ignores the permutation test
- **Severity**: Medium
- **Exact lines**: `webapp/js/trials/engine.js:225-227`; `webapp/js/screens/trials.js:253`.
- **Disagreement**: `MOVED IT` requires both the 90% interval clear of zero AND permutation `p <= 0.05`, yet `out.otherWay` (`engine.js:227`) checks ONLY the 90% interval (`sign > 0 ? out.hi < 0 : out.lo > 0`). Thus a receipt can tell the wearer *"The nights leaned the other way from the one you named"* even when the coin-flip check in the opposite direction fails (and as shown in 1.1 and 1.7, `otherWay` fires 5.95% at `phi = -0.8` and 7.87% to 8.93% under unequal spread).
- **Concrete input**: 1,000 normal null trials (`seed = 1..1000`, `direction: "lower"`, RNG seed `314159`): `otherWay` was `true` in 34 trials, and in **15 of those 34 (44%)** the opposite-direction permutation `p` was above 0.05 (e.g., `seed = 49`: `effect = +0.89`, CI `+0.31 to +1.99`, opposite `p = 0.0648`).
- **Smallest fix**: Compute `oppGe` in the same loop at `engine.js:221` (`if (-sign * d >= -obs - 1e-9) oppGe++`) and set `out.otherWay = (sign > 0 ? out.hi < 0 : out.lo > 0) && (tot ? oppGe / tot : 1) <= ALPHA`.

### 2.7 Receipt can print `+0 ms` (or `-0.0 bpm`) as the interval bound while stamped MOVED IT
- **Severity**: Medium
- **Exact lines**: `webapp/js/trials/engine.js:65, 71, 225`; `webapp/js/screens/trials.js:24, 248`; `webapp/js/ui/format.js:6`.
- **Disagreement**: `engine.js:225` tests strict inequality `out.lo > 0` (or `out.hi < 0`) on unrounded floats, while `trials.js:248` rounds to `d = 0` decimals for `fixed_rmssd` and `sleep_score` (and `d = 1` for `fixed_hr`). An interval with `lo = 0.45 ms` passes `lo > 0`, stamps **MOVED IT FOR YOU**, and prints `"90% interval from resampling: +0 ms to +3 ms"`, directly contradicting Rule 1 (*"the 90% interval stays clear of zero"*).
- **Concrete input**: Trial `measure: "fixed_rmssd"`, `direction: "higher"`, `seed: 7`, `vals = [97.7, 100.5, 98.4, 100.9, 99.1, 101.3, 101.5, 100.15, 100.5, 100.85, 102.3, 102.5, 102.7, 102.25]`. `analyse()` returns `verdict: "moved"`, `effect: 1.35`, `lo: 0.45`, `hi: 3.4`, `p: 0.0046`. `trials.js:248` formats `lo` at `d = 0` as **`+0 ms`**.
- **Smallest fix**: Print interval endpoints with one extra decimal place (`M.d + 1`) whenever `|lo|` or `|hi|` would round to zero while nonzero.

### 2.8 Cosmetic habit verification, OFF-night "breath ok", and pre-trial breath counts
- **Severity**: Medium
- **Exact lines**: `webapp/js/screens/trials.js:129, 212-213, 224`; `webapp/js/trials/engine.js:48-51, 188-191`.
- **Disagreement**: Start form says `"The Breathe check confirms it from your heartbeat timing"` (`breathe`) and `"The band records when your sleep began"` (`earlier`), implying objective verification. In fact, `analyse()` ignores both completely. Worse, `trials.js:212` stamps **`breath ok`** on **OFF** nights when the user breathes with the pacer (even though doing the habit on an OFF night violates the coin!), and `trials.js:224` prints `verifiedBreaths().length`, which counts **all** historical Breathe sessions in `localStorage` from before the trial started.
- **Concrete input**: Have 3 old verified Breathe sessions from last month, start a `breathe` trial today, and do a Breathe session on an OFF evening `k = 0`. `trials.js:224` reports `"4 breathing sessions confirmed by the Breathe check so far"` and cell 1 (`OFF`) displays `"breath ok"`.
- **Smallest fix**: Filter `verifiedBreaths()` to the trial's date span (`start_date` to `bandDateOf(t, nights - 1)`), label a Breathe session on an OFF night `"breathed on OFF"` instead of `"breath ok"`, and state on the Start form that neither check drops nights automatically.

### 2.9 Remaining rule/code mismatches (dropped dates, `t.rules`, `nights >= 20`, stale URL direction, multi-trial merge, cross-wearer scoring)
- **Severity**: Medium (High for cross-wearer scoring on public site)
- **Exact lines**:
  - `webapp/js/screens/trials.js:256` prints `x.date` (wake morning, `evening + 1`) for dropped nights instead of `x.evening` (e.g., skipping Sunday night prints `"Mon"`).
  - `webapp/js/trials/engine.js:146, 208-226`: `createTrial()` stores `t.rules`, but `analyse()` ignores `t.rules` and uses module globals.
  - `webapp/js/trials/engine.js:153-156, 221-226`: `arrangements()` caps at 5,000. For `nights = 20` (`6^5 = 7,776 > 5,000`), `allOrders(20)` returns `null`, `p` becomes `null`, and `verdict` silently returns `"none"` even on a 30 bpm separation (`effect = -30.2, lo = -30.8, hi = -29.5, p = null, verdict = "none"`).
  - `webapp/js/screens/trials.js:125, 132`: Clicking a new `measure` resets `st.direction = E.MEASURES[v].better` in memory, but `ctx.setQuery({ measure: value })` leaves any prior `?direction=lower` in the URL; reloading flips `hours` to `lower`.
  - `webapp/js/trials/store.js:9, 49` + `webapp/js/visitor/store.js:3` + `webapp/js/screens/trials.js:68-71`: Trials live in `localStorage` with **no wearer/band ID**, while a visitor's band lives in tab-only `sessionStorage`. Opening `#/trials` in a new tab before re-syncing evaluates and can permanently freeze a visitor's trial against the demo wearer's `state.json` (which ends `2026-11-29`). Also `store.running()` returns only `.pop()`, hiding any second concurrent running trial created after an account merge (`account/client.js:134-145`).
- **Smallest fix**: Print `x.evening` for dropped nights; read `t.rules` inside `analyse()` (with fallback); fall back to Monte Carlo permutation draws when `count > cap`; call `ctx.setQuery({ measure: v, direction: st.direction })`; tag trials with a wearer scope (`demo` vs `account:<handle>` vs `visitor`) and skip auto-freezing when the active state does not match the trial's scope.

---

## 3. Ways to see results early through the UI, storage, or URL

### 3.1 UI cross-screen peeking (zero DevTools, zero tampering)
- **Severity**: Critical
- **Exact lines**: `webapp/js/screens/trials.js:208-218, 225-226`; `webapp/js/screens/nights.js:136-147, 162, 206, 258`; `webapp/js/screens/now.js:267, 345, 433`; `webapp/js/screens/now/nightcard.js:144-145, 171`.
- **Concrete repro**: While a trial is running, open `#/trials` to read which past nights `1..k` were `ON` vs `OFF` (`progress()`). Then open `#/nights` (lists every night's `fixed_hr` on the bar chart, `fixed_rmssd` in the channel readouts, and `hours` in the sleep tab) or `#/` Now (shows `sleep_score` and `hours` on every night dot, and `fixed_hr`/`fixed_rmssd` in the night card receipt via Earlier/Later links). Pairing the dates gives the exact interim medians on any morning, enabling the optional-stopping bias in 1.4 (6.61% to 8.63% false MOVED IT among finished verdicts).
- **Smallest fix**: Either mask the trial's active measure on `#/nights` and `#/` while a trial is running (with an explicit "Reveal anyway, this breaks blinding" override logged onto the receipt), or stop claiming the numbers are hidden and explain on `#/trials` that only the running difference is withheld here.

### 3.2 UI DOM leak of future `x.arm` and live bedtime readout
- **Severity**: Medium
- **Exact lines**: `webapp/js/screens/trials.js:209-218`.
- **Concrete repro**: At `trials.js:210`, `label` uses `x.arm` (raw unmasked arm) instead of `arm` (masked to `null` when `x.k > shownK`) for every status other than `"pending"`, and writes `label` into both `title` and `<span class="sr-only">`. If a future night `k = 10` is marked skipped (or already has a row due to clock skew), `analyse()` returns `{ k: 10, status: "dropped", arm: "ON" }` on Day 0, and `trials.js:214, 218` renders `title="Night 11: ON, not followed"` and `<span class="sr-only">ON, not followed</span>` even though the visible cell shows `?`. Separately, `trials.js:213` prints exact bedtimes on every cell for `earlier` during a running trial.
- **Smallest fix**: In `trials.js:210`, replace `${x.arm}` with `${arm || "hidden"}` (or mask `n.arm = null` for `k > shownK` before rendering `progress()`).

### 3.3 Storage and network plaintext leak of all 14 future coins, plus built-in `opts.peek`
- **Severity**: High
- **Exact lines**: `webapp/js/trials/store.js:9, 24`; `webapp/js/trials/engine.js:145-146, 201, 208`; `webapp/js/account/client.js:43, 192`.
- **Concrete repro**: Immediately after clicking Start, run in DevTools Console:
  `JSON.parse(localStorage.getItem("evenkeel.trials.v1")).trials.at(-1).order`
  This prints all 14 future `ON`/`OFF` coins at once (the same JSON is also visible in DevTools Network on `PUT /api/me/saved`). Furthermore, `engine.js` exports `analyse(t, rows, { peek: true })` (`engine.js:201, 208`), so importing `/js/trials/engine.js` in the console computes the full interim effect, 90% CI, permutation `p`, and verdict on any day.
- **Smallest fix**: Remove `opts.peek` from production `engine.js` (or restrict it to tests). True hiding of future coins requires server-side daily reveal (when signed in, keep `seed` on the server and deliver only night `k`'s coin after `revealHour`); in local-only mode, admit plainly that browser storage holds the schedule.

### 3.4 Clock manipulation reveals future coins and forces an early verdict through the UI
- **Severity**: High
- **Exact lines**: `webapp/js/trials/today.js:12-25`; `webapp/js/screens/trials.js:68-71, 171-173`; `webapp/js/trials/engine.js:189`.
- **Concrete repro**: Advance the OS date by 1 day and reload `#/trials` (or `#/`): `tonight()` reveals tomorrow's coin immediately; set the clock back and no trace remains. Advance the OS date past `verdictDate + 1` on Day 10 (with 5 ON and 5 OFF synced) and reload `#/trials`: `engine.js:189` marks nights 11..14 as `"missing"`, sets `complete = true`, and prints the full verdict receipt immediately with `orderIntact(t) === true`.
- **Smallest fix**: In account mode, read `today` and `now` from the server response (`Date` header or `/api/me` timestamp); in local mode, track the high-water `max_seen_ms` / synced date so clock rollbacks or jumps past the last synced night cannot reveal coins or trigger completion.

### 3.5 URL deep links expose every trial night's values on sibling screens
- **Severity**: Medium
- **Exact lines**: `webapp/js/screens/trials.js:65, 94, 110-116` (no peek param on `#/trials` itself); `webapp/js/screens/now/nightcard.js:57, 117`; `webapp/js/screens/nights.js:53`; `webapp/js/screens/schedule.js:82`.
- **Concrete repro**: `#/trials` itself has no query flag that bypasses `no peeking` (only `?demo=running`, `?section=...`, `?habit=...`, `?measure=...`, `?direction=...`, `?text=...`). However, opening `#/?night=2026-12-08&proof=nightly` or `#/nights?night=2026-12-08&section=last` directly displays the exact `fixed_hr`, `fixed_rmssd`, `hours`, and `sleep_score` for any trial night by date.
- **Smallest fix**: Same as 3.1: if blinding is promised, mask the active trial measure on `?night=` routes during the trial window; otherwise drop the claim that night numbers are hidden.

---

## 4. Hash weaknesses (what is hashed, and can a trial be re-sealed?)

**What `commitText(t)` actually hashes (`webapp/js/trials/engine.js:130-132`)**:
```js
[ENGINE_VERSION, t.id, t.habit, t.habit_text || "", t.measure, t.direction, t.start_date, t.nights, t.seed, t.order.join(",")].join("|")
```
Good news first: the pure-JS `sha256()` implementation (`engine.js:108-128`) matches Node's `crypto.createHash("sha256")` across empty strings, 55/56/64-byte padding boundaries, and multi-byte UTF-8.

**What is NOT hashed**: `t.skipped`, `t.result` (the frozen verdict and numbers), `t.created_ms`, `t.ended_ms`, `t.abandoned_ms`, `t.rules`, `t.spread`, `t.mde`, and `t.engine` (instead, `commitText` reads the live module constant `ENGINE_VERSION`).

### 4.1 Client-side self-sealing and hidden-until-end hash: any trial can be forged or re-sealed in milliseconds
- **Severity**: Critical
- **Exact lines**: `webapp/js/trials/engine.js:130-149`; `webapp/js/screens/trials.js:152, 159, 259-260`.
- **Why it breaks**: There is no secret key, no server signature, and no timestamped external log. Worse, `t.hash` is **never displayed at START or on the running screen**; it appears for the first time on the final receipt (`trials.js:259`). A commitment hash revealed only after the outcome is known commits to nothing. After all 14 nights are in `state.json`, anyone can edit `measure`, `direction`, `start_date`, `seed`, and `order`, call `orderHash(t)` (exported by `engine.js`), and write a brand-new valid hash. Because there are only 432 possible 14-night orders, brute-forcing a `seed` that produces `MOVED IT` on arbitrary null data takes milliseconds.
- **Concrete input**: Given 14 null `fixed_hr` nights `[51.1, 54.2, 52.0, 53.8, 51.4, 54.5, 52.3, 53.9, 51.2, 54.1, 52.1, 53.7, 51.5, 54.0]`, iterating `seed = 1, 2, ...` hits `seed = 19` on try 19 (51 ms in Node): `createTrial({ ..., seed: 19 })` produces `verdict: "moved"`, `effect: -2.4`, `lo: -2.7`, `hi: -0.1`, `p: 0.0370`, `orderIntact(t) === true`, hash `5a8773222c615730...`.
- **Smallest fix**: Display `t.hash` (with a copy button) on the Start confirmation and Running screen so a wearer can screenshot or send it before Night 1; when signed in to an account, have the server sign `(commitText, server_created_ms)` with a server key and verify that signature on the receipt.

### 4.2 `t.skipped` is outside the hash: flip NO CLEAR CHANGE to MOVED IT with the exact same SHA-256
- **Severity**: Critical
- **Exact lines**: `webapp/js/trials/engine.js:130-135, 182, 188`.
- **Why it breaks**: Even if the wearer published `t.hash` publicly on Day 1, `t.skipped` is not part of `commitText(t)`. Editing `t.skipped` in `localStorage` (or backdating the clock to toggle two bad ON nights) changes the verdict while leaving `t.hash` byte-for-byte identical and `orderIntact(t) === true`.
- **Concrete input**: Trial `id: "t-skip-flip"`, `habit: "screens"`, `measure: "fixed_hr"`, `direction: "lower"`, `start_date: "2026-11-01"`, `seed: 7`, `vals = [51, 54.4, 53.8, 51.6, 54, 51.2, 52, 54.2, 51.8, 54.6, 52.2, 53.9, 51.5, 54.1]`.
  - With `skipped: []`: `verdict: "none"`, `effect: -2.0`, `lo: -2.6`, `hi: +0.2`, `p: 0.2245`.
  - Add `skipped: [1, 11]` (dropping only 2 bad ON nights, 0 OFF nights dropped): **`verdict: "moved"`**, `effect: -2.4`, `lo: -2.7`, `hi: -0.2`, `p: 0.0347`.
  - Hash before and after: **`9c15a6cabd116b2f6702204215093cdc7d69531a52cac82c8dfa07770ec9b3e9`** (unchanged), `orderIntact(t) === true`.
- **Smallest fix**: Record a timestamped skip log (server-signed in account mode before that night's sleep ends) and include a second seal hash over `(t.hash, t.skipped, t.result)` at freeze time, while displaying both the START commitment hash and whether any skips were logged without a pre-sleep timestamp.

### 4.3 `t.result` is outside the hash: overwrite a frozen verdict without touching the hash
- **Severity**: High
- **Exact lines**: `webapp/js/screens/trials.js:70, 100-104, 243, 260`; `webapp/js/trials/engine.js:130-135`.
- **Why it breaks**: Finished receipts display `t.result` directly (`trials.js:274, 296`), while `trials.js:260` calls `E.orderIntact(t)` and prints `"The order matches its fingerprint."` Changing `t.result.verdict`, `effect`, `lo`, `hi`, or `p` in `localStorage` leaves `orderIntact(t) === true`.
- **Concrete input**: Take any finished trial (`seed: 7`), set `t.result.verdict = "moved"`, `t.result.effect = -5.0`, `t.result.p = 0.002`. `E.orderIntact(t)` still returns `true`, and `receipt()` prints `MOVED IT FOR YOU` alongside `"The order matches its fingerprint."`
- **Smallest fix**: Recompute `E.analyse` from `t.result.nights` (or verify `t.result` matches `analyse(t, frozenRows)` using the stored night values) inside `orderIntact` / `receipt()`, and label line 260 accurately ("The stored coin order matches its local hash; this does not verify the night readings").

### 4.4 `commitText(t)` hardcodes live `ENGINE_VERSION` instead of `t.engine`
- **Severity**: Medium
- **Exact lines**: `webapp/js/trials/engine.js:24, 131, 145`.
- **Why it breaks**: `createTrial` saves `engine: ENGINE_VERSION`, but `commitText(t)` ignores `t.engine` and hashes the current module constant `ENGINE_VERSION`. The moment `ENGINE_VERSION` bumps to `"trials-engine-2"`, every existing trial in every ledger fails `orderIntact(t)` and prints `"The order does NOT match its fingerprint."`
- **Concrete input**: Create trial `t` under `"trials-engine-1"`; change `ENGINE_VERSION` to `"trials-engine-2"`; `orderHash(t) !== t.hash` -> `orderIntact(t) === false`.
- **Smallest fix**: Change `ENGINE_VERSION` to `t.engine || ENGINE_VERSION` in `engine.js:131`.

### 4.5 Unescaped `"|"` join allows two distinct trials to share an identical SHA-256 hash
- **Severity**: Medium
- **Exact lines**: `webapp/js/trials/engine.js:130-135`.
- **Why it breaks**: `commitText(t)` joins unescaped strings with `"|"`, and `t.habit_text` accepts arbitrary user characters including `"|"`. Moving a `"|"` across adjacent fields produces the exact same byte string and SHA-256 hash for two different trial records.
- **Concrete input**:
  - Trial 1: `{ id: "t1|own", habit: "screens", habit_text: "", measure: "fixed_hr", direction: "lower", start_date: "2026-12-06", nights: 14, seed: 42 }`
  - Trial 2: `{ id: "t1", habit: "own", habit_text: "screens|", measure: "fixed_hr", direction: "lower", start_date: "2026-12-06", nights: 14, seed: 42 }`
  Both produce the exact same `commitText`: `"trials-engine-1|t1|own|screens||fixed_hr|lower|2026-12-06|14|42|ON,OFF,ON,OFF,OFF,ON,ON,OFF,ON,OFF,OFF,ON,OFF,ON"`, the exact same SHA-256 `79afa43f6dd3b36bec756623ae871cde6daf18d4ad8e5ebea53123c70c1cd667`, and `orderIntact === true`.
- **Smallest fix**: Hash `JSON.stringify([t.engine || ENGINE_VERSION, t.id, t.habit, t.habit_text || "", t.measure, t.direction, t.start_date, t.nights, t.seed, t.order, t.created_ms, t.rules])` instead of `.join("|")`.

---

## 5. The five sentences on the Trials screen to rewrite, and how

1. **Start screen, sealing claim (`webapp/js/screens/trials.js:159`)**
   - **Now**: `"Pressing START draws all 14 coins at once, in blocks of four (two ON, two OFF), and seals the order with a fingerprint printed on your receipt."`
   - **Rewrite**: `"Pressing START draws all 14 coins at once, in blocks of four (two ON, two OFF), and creates a local SHA-256 fingerprint shown right away so you can save it before night one. It checks that this browser's stored order did not change later; it is not third-party proof."`
   - **Why**: A fingerprint hidden until Day 14 commits to nothing, and calling a client-side hash a "seal" overstates what it prevents.

2. **Running screen, marking a skipped night (`webapp/js/screens/trials.js:191`)**
   - **Now**: `"Only tonight can be marked, so the choice is made before the band's numbers come in."`
   - **Rewrite**: `"Mark this before you go to bed, before that night's sleep is recorded. Skipping ON nights mostly on rough or weekend evenings can tilt the result toward a false MOVED IT, so only skip when you genuinely did not follow the coin."`
   - **Why**: The 5 AM cutoff still lets early wakers mark after syncing (and cuts off late sleepers like the presenter before bedtime), and even honest bad-evening skipping on ON nights pushes false MOVED IT above 5%.

3. **Running screen, no-peeking box (`webapp/js/screens/trials.js:226`)**
   - **Now**: `"The difference stays hidden until the last night."`
   - **Rewrite**: `"This screen holds back the ON-versus-OFF difference until the last night is in, though your individual nights still appear on Now and Nights. Checking them early and stopping a slow trial will raise your chance of a false MOVED IT."`
   - **Why**: Saying the difference "stays hidden" is false while every night's value is printed on Now and Nights and the full schedule sits in `localStorage`.

4. **Verdict receipt, MOVED IT interpretation (`webapp/js/screens/trials.js:251`)**
   - **Now**: `"For you, this fortnight, the habit, or something that comes with doing it, moved it."`
   - **Rewrite**: `"For you, this fortnight, ON nights ran [direction] than OFF nights by more than fair coin flips usually produce. This assumes the habit did not rebound onto the next OFF night, nights were not selectively dropped on rough evenings, and you finished without stopping or switching measures."`
   - **Why**: Rebound carry-over (5.5% to 63.7%), selective skipping or band gaps (6.3% to 10.5%), unequal spread (5.3% to 8.8%), and 1-day clock shifts on harmful habits (7.4% to 10.9%) can all print MOVED IT when the habit did not help.

5. **Engine receipt, false-positive headline (`webapp/js/screens/trials.js:341-342`)**
   - **Now**: `"1.4% of 16,000 simulated trials with no real effect were wrongly stamped MOVED IT. The rule allows 5%. It is cautious on purpose."`
   - **Rewrite**: `"In clean simulated trials with no real effect, 2.1% were wrongly stamped MOVED IT (1.4% pooled across 16,000 trials, where some cases ended NOT ENOUGH NIGHTS; up to 5.0% to 6.3% of finished verdicts when bad ON nights are dropped). The 5% ceiling only holds when nights are not selectively skipped, measures are not picked after the fact, and ON nights do not rebound onto the next OFF night."`
   - **Why**: Pooling across cases with up to 30% `NOT ENOUGH NIGHTS` makes the rate look far safer than it is and hides the exact real-world behaviors that break the 5% cap.
