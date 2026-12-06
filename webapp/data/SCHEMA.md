# Even Keel data layer: what is in `webapp/data/` and `webapp/js/sb/`

Written for the screen builders. Every file here is produced by `webapp/build_state.py` (state.json) or copied by it
from `appdata/` and `features/` (everything else). Wording marked **Safe** and **Do not claim** is taken from the
verifiers' reports (`appdata/_feature_layer_report.json`, `safe_to_show` and `must_not_claim`) word for word where
possible. If a screen needs a sentence that is not here, take it from the file's own `safe_wording` /
`do_not_claim` fields; do not write a new claim.

General rules for every screen:
- A number that is `null` is shown as "not available" with its reason (the `..._reason` key beside it), never as 0.
- Never use "detects", "diagnoses", "predicts", "audited", "certified" or "independently verified".
- `intended_use` everywhere is "wellness, not diagnosis".

## 0. When the files change

| file | written by | when |
|---|---|---|
| `state.json` | `build_state.py` (`build()` + atomic write) | every command-line build, and every in-app sync (`server.py` calls `build()`) |
| `evidence.json` | copy of `features/results.json` | command-line build only |
| `cards.json`, `cards_public_key.json`, `privacy.json`, `privacy_open.json`, `longview.json`, `nightly_evidence.json`, `rhythm_learned_parity.json`, `exportlab.json`, `exportlab_sample.csv` | copies of `appdata/<same name>`, each replaced in one step | command-line build only (`E:\sensorbio\research\venv\Scripts\python.exe webapp\build_state.py`). An in-app sync does **not** refresh them: after anyone edits `appdata/`, run the command-line build once. |
| `program.json` | hand-made registry counts | not rebuilt |

`state.json` is git-ignored (the wearer's data). All other files here are tracked; `exportlab_sample.csv` is
synthetic (user id `synthetic-sample`, no person's data) and is tracked on purpose.

Keys are only ever added to `state.json`, never removed or renamed: `server.py` refuses a sync whose new state
would lose a key that the old one had (it walks objects, not arrays). So every new key is always present, with
`null` (not missing) when it has no value.

## 1. Browser modules (`webapp/js/sb/`, an exact copy of `features/js/`)

`webapp/js/sb/` is byte-identical to `features/js/` (15 files, checked by SHA-256): `_num.js`, `_sig.js`,
`arousal.js`, `baseline.js`, `breath.js`, `bursts.js`, `cards.js`, `exportlab.js`, `exportlab_worker.js`,
`index.js`, `pacer.js`, `rhythm.js`, `rhythm_learned.js`, `models/rhythm_model.js` (218 KB), `package.json`.
Do not edit them in `webapp/`; change `features/js/` and copy again.

Import lines, from a screen in `webapp/js/screens/` (one more `../` from a subfolder such as `screens/lab/`):

```js
// the no-fit features and the learned rhythm score (index.js re-exports both learned functions)
import * as sb from "../sb/index.js";
import { rhythm_score_learned, threshold_from_unseen_wearers } from "../sb/index.js";
// or straight from the module (same functions; also rhythm_features_learned, rhythm_model_raw)
import { rhythm_score_learned } from "../sb/rhythm_learned.js";

// signed cards: NOT exported from index.js; import directly and PIN the team's key id
import { verify_all } from "../sb/cards.js";
const [doc, key] = await Promise.all([fetch("data/cards.json"), fetch("data/cards_public_key.json")].map(p => p.then(r => r.json())));
const report = await verify_all(doc, key, { expected_key_id: state.thresholds.cards_key_id });  // never throws
// report.status: "valid" | "invalid" | "unsupported"; report.by_id[card_id].status (+ .reason); print report.key_id

// Export Lab: run it in the worker (direct calls throw on a wrong file; the worker sends {type:"error"} instead)
const w = new Worker(new URL("../sb/exportlab_worker.js", import.meta.url), { type: "module" });
w.onmessage = ({ data }) => { /* data.type: "ready" | "progress" | "result" | "error" */ };
w.postMessage({ id: 1, file, options: { thresholds: state.thresholds } });   // or { id, files: [...] }
```

Notes on the modules:
- `index.js` now statically imports `rhythm_learned.js` and `models/rhythm_model.js`, so any page that imports
  `index.js` also downloads the 218 KB model. `screens/lab/path.js`, `screens/now.js` and `screens/breathe/engine.js`
  import `index.js`.
- `rhythm_score_learned(rr_ms)` is synchronous and returns a raw model output (not a probability). It throws
  `RangeError` for fewer than 5 intervals or any interval that is not a finite number above 0, and `TypeError` with
  no argument: wrap every call in `try/catch` and pass numbers, not strings. The module has no threshold; use
  `state.thresholds.rhythm_learned` (the app's value) and never 0.38.
- `_num.js` carries the export-lab verifier's fix to `hqr` (iteration limit 300, exceptional shift every 10th
  iteration). `breath_rate` no longer throws "hqr: too many iterations" on the one wearer reading that used to fail:
  the export-lab parity test now gives 2,516 of 2,516 breathing rates within 9.4e-14 of Python, and no value that
  passed before changed (19,333 inputs compared, largest change 0). `appdata/exportlab.json` was not regenerated
  (its `known_issues` and `parity.columns.breath` still describe the old 1-of-2,516 gap; see section 9).
- Worker messages: `progress` has `stage` ("read" | "prepare" | "score"), `done`, `total`, `fraction` (0..1);
  `result` has `result` and `summary`; `error` has a plain `message`.

## 2. `state.json`

All times are milliseconds since 1970 UTC unless the key says otherwise. "Reading" = one 45-second burst of
beat-to-beat intervals from the band's raw export, cut and scored as the research benchmarks did.

### 2.1 `meta` (object)

| key | type | unit / meaning | null when |
|---|---|---|---|
| `generated_local` | string | "YYYY-MM-DD HH:MM", local clock of the build | never |
| `generated_ms` | int | build time | never |
| `sources.raw_intervals` | string | plain description of the raw interval export | never |
| `sources.computed` | string | plain description of the REST pull | never |
| `sources.raw_exports` | int | raw export files read | never |
| `sources.rest_readings` | int | 5-minute REST readings with a heart rate | never |
| `sources.raw_optical` | string | **new**: plain description of the optical export used for `readings.breath_ppg` | never |
| `sources.raw_optical_files` | int | **new**: optical export files found (0 = none) | never |
| `first_reading_ms`, `last_reading_ms` | int | first and last raw reading | never |
| `last_rest_reading_ms` | int | newest REST reading | no REST reading |
| `counts.readings`, `.asleep`, `.not_worn`, `.days`, `.nights`, `.recordings`, `.rhythm_flags`, `.arousal_flags` | int | counts of the arrays below | never |
| `counts.breath_ppg` | int | **new**: readings with an optical breathing rate | never (0 if the optical step failed) |
| `counts.nightly_nights` | int | **new**: nights in `nightly.nights` | never |
| `counts.nights_joined` | int | **new**: `nights[]` entries that found their date in `nightly.nights` | never |
| `counts.habit_positions` | int | **new**: `habits.positions` length | never |
| `optical_breath` | object | **new**: how `readings.breath_ppg` was made (below) | never |
| `problems` | string[] | **new**: plain sentences for any optional step that failed in this build (optical rate, night metrics, habit positions); `[]` when all ran | never |

`meta.optical_breath`: `status` ("ok" | "failed"), `reason` (string or null: why it failed, or a note such as the
cache not being saved), `model` and `frozen_candidate` (which estimator), `prep` (how the optical window is cut),
`optical_files`, `worn_readings`, `with_rate`, `no_samples` (worn readings with no optical sample at that time),
`partial_signal` (fewer than 95% of the 2,250 samples present), `estimator_none` (signal present, estimator gave no
answer), `from_cache`, `computed_now`, `seconds`.

**Safe** (show the counts, e.g.): "Breathing rate from the optical signal on N of M worn readings."
**Do not claim** anything about why a reading has no optical value beyond the counts above.

### 2.2 `thresholds` (object)

| key | type | meaning |
|---|---|---|
| `arousal_step_bpm` | number | bpm step above which a still, awake reading is flagged (`readings.arousal_flag`) |
| `rhythm_learned` | number | learned-rhythm score above which a reading is flagged (`readings.rhythm_flag`); 1.276114 |
| `rhythm_budget` | string | "1 reading in 2000" |
| `pacer_window_s`, `pacer_windows`, `pacer_min_pass` | int | 30 s windows, 6 of them, 4 must pass for the strict call |
| `pacer_window_score` | number | a 30 s window passes above this |
| `cards_key_id` | string | **new**: "00435a6f8c8f74bb", the signing key id the app must pin in `verify_all` |

**Do not claim** (rhythm-js and exportlab verifiers): "That the module has a default threshold, that 0.38 may be
reused, or that the app's 1.276114 was verified by this work." The threshold "came from 6 band wearers on
validation. One flagged reading is a candidate, not a finding, and a low score is not reassurance."
Pacer: `recordings[].pacer[rate].following` uses 3 of 6 windows while `pacer_min_pass` is 4; for the stricter call
use `n_pass >= thresholds.pacer_min_pass`, and never print "4 of 6" next to `following`.

### 2.3 `usual_range`, `sleep_score_points_per_hour`, `sleep_hours_cap`

`usual_range`: `{resting_hr, resting_hrv, sleep_score}`, each `{value, lo80, hi80}` (bpm, ms, points), from all
nights; `null` when there are no nights. The two numbers are constants of the personal-baseline model (points per
hour asleep, hours cap).
**Safe** (evidence.json, Personal baseline): "Your usual range for resting heart rate, HRV and sleep score, from your
own recent nights." **Do not claim**: "That it predicts tomorrow's heart measures; that sleeping longer causes a
better score or a healthier heart."

### 2.4 `nights[]` (array, oldest first; one per main sleep of at least 3 h with a band resting HR)

| key | type | unit | null when |
|---|---|---|---|
| `date` | string | the /v1/sleep date key, "YYYY-MM-DD" | never |
| `hours_asleep` | number | h (light + deep + REM) | band gave no stage minutes |
| `bedtime_h` | number | local clock of the session start, hours after local midnight | |
| `resting_hr`, `resting_hrv`, `sleep_score` | number | the band's own figures: bpm, ms, points | band gave none |
| `night_breath_band` | number | the band's own breaths/min | band gave none |
| `expected` | object | `{resting_hr, resting_hrv, sleep_score}` each `{value, lo80, hi80}` from earlier nights only | first 3 nights |
| `nightly` | object | **new**, joined from `state.nightly.nights` by `date` (below) | never (fields inside may be null) |

`nights[].nightly` (each value has its reason beside it when null; when no nightly night has this date, every value
is null and every reason is "no main sleep with this date in the night metrics"):

| key | type | unit | reason key when null |
|---|---|---|---|
| `matched_hr_bpm` | number | bpm, median over the fixed window (readings starting 0.5 to 4 h after the session begins, band worn; needs a night of 4 h or more and 20 readings; see `nightly.summary.definitions.matched`) | `matched_reason` |
| `matched_n_readings` | int | readings in that window (always present) | |
| `matched_window_h` | number | window length, h | `matched_reason` |
| `matched_rmssd_ms` | number | ms, median per-reading RMSSD in the window | `matched_rmssd_reason` |
| `whole_session_hr_bpm` | number | bpm, median over the whole session (moves with night length) | `whole_session_reason` |
| `dip_percent` | number | % (waking median minus matched night HR, over waking median) | `dip_reason` |
| `skin_temp_c` | number | deg C, night median | `skin_temp_reason` |
| `skin_temp_delta_c` | number | deg C, difference from the median of the latest 5 to 14 earlier nights | `skin_temp_reason` |
| `off_usual_flag` | bool | true / false; null when fewer than two measures can be judged | `off_usual_reason` |
| `off_usual_text` | string | ready-to-show sentence ("Not off your usual range: 0 of 5 night measures moved.", "Not enough earlier nights yet...") | |
| `mid_sleep_clock` | string | "HH:MM" local | `regularity_reason` |
| `weekend` | bool | Friday or Saturday night | `regularity_reason` |
| `debt_7d_h` | number | h short of a 7 h reference line over the last 7 days, recorded nights only | `debt_reason` |
| `debt_nights` | int | nights behind that debt | `debt_reason` |

**Safe** (nightly verifier): "Among 9 band wearers (91 nights of 4 hours or more), the band's own resting heart rate
read about 0.5 bpm lower for each extra hour of night, while a heart rate measured over the same fixed window every
night did not fall the same way (difference 0.78 bpm per hour, 95% interval 0.29 to 1.29); this is a descriptive
check, not a sealed test." Word the receipt "among 9 band wearers", never "your nights show": the wearer is not one
of the 9.
**Do not claim** (nightly verifier):
- That the fixed-window heart rate is artifact-free, validated, or free of any night-length effect (its own slope is +0.26 bpm per hour with a 95% interval of -0.50 to +0.85).
- That the fixed-window figure is a resting heart rate or a corrected version of the band's; it sat above the band's figure on 9 of the wearer's 9 scored nights and is a different quantity.
- That the band's figure is wrong, or why it moves with night length; how the band computes it is not documented.
- Anything about nights under 4 hours; they are not scored.
- That a night "off your usual range" means illness, fever, infection, strain or any cause, or that the rule detects or diagnoses anything; it fired on 14 of 59 open-half nights and has no labels, so it is a description, not an alert.
- That 0.21 (or 14 of 59) is an accuracy or a false-alarm rate.
- Any clinical dipping category (for example "non-dipper") from the dip percentage; the waking median includes movement.
- That the RMSSD is comparable with the band's resting HRV or with 5-minute RMSSD values in the literature.
- That the Sleep Regularity Index shown is the published minute-by-minute sleep/wake index, or that 7 h is the wearer's sleep need.
- Any accuracy against a reference device for the matched heart rate, RMSSD, dip, skin temperature, Sleep Regularity Index, social jet lag or sleep debt.

Show sleep debt as "against a 7 h reference line, recorded nights only". Label the regularity index "from
sleep-session times" and show the night counts beside social jet lag.

### 2.5 `days[]` (one per local calendar day of readings)

`local_date` ("YYYY-MM-DD"), `readings` (int), `hr_awake_median`, `hr_asleep_median` (bpm, null if no worn reading of
that kind), `breath_asleep_median` (breaths/min, no-fit estimator; null if none), `arousal_flags`, `rhythm_flags` (int).

### 2.6 `hr_grid`, `latest`

`hr_grid`: `days` (local dates), `hours` (0..23), `bpm[day][hour]` = median of the band's 5-minute REST heart rate in
that hour, null if none. `latest`: the newest REST reading that has more than a bare heart rate, `{t_ms, bpm, hrv,
brpm, partial}` (`partial` true when it only has a heart rate); null when there is no REST reading.

### 2.7 `readings` (object of parallel arrays, one entry per reading; all arrays have `meta.counts.readings` entries)

| key | type | unit / meaning | null when |
|---|---|---|---|
| `t_ms` | int | first beat of the reading | never |
| `asleep`, `worn`, `moving` | 0/1 | inside a sleep session; skin temperature 28 C or more (or unknown); steps in the 10 min before | never |
| `n` | int | intervals in the 45 s window | never |
| `hr` | number | bpm, 60000 / median interval | never |
| `breath` | number | breaths/min, no-fit estimator from intervals | not worn, or no answer |
| `rhythm` | number | no-fit irregularity score | not worn |
| `rhythm_learned` | number | learned irregular-rhythm score (raw model output) | not worn |
| `rhythm_flag` | 0/1 | `rhythm_learned > thresholds.rhythm_learned` | never |
| `arousal` | number | bpm step since the previous still reading | asleep or not worn |
| `arousal_flag` | 0/1 | still, awake, step above `thresholds.arousal_step_bpm` | never |
| `breath_ppg` | number | **new**: breaths/min from the learned optical estimator `sbfeatures.breath_rate_learned(rr, ppg_50hz, "ppg_fusion")` (frozen candidate breath-r1-ppg-fusion-bb9fb86f) on the reading's intervals plus the same 45 s of green optical signal | not worn; no optical samples at that time; fewer than 95% of the samples; estimator gave no answer; or the optical step failed (then all null, reason in `meta.optical_breath` and `meta.problems`) |

`breath_ppg` coverage on the current data: 1,730 of 2,675 worn readings, almost all of them asleep (1,666 asleep,
64 awake), because the optical export mostly covers the night. Treat it as a night-time figure; do not plot it
as a day-long series.
**Safe** (evidence.json, learned breathing): "Better overall accuracy than the no-fit estimator on held-out public
recordings; use the no-fit one for slow breathing." **Do not claim** (evidence.json): "Slow-breathing accuracy on
optical or unpaced data; anything on the band." It has never been checked against a reference on the band, and
`ppg_fusion` keeps its author's clean_rr time-axis bug (inflates rates when beats are missed).
`breath` (no-fit): **Safe** "Breathing rate from 45 seconds of heartbeat timing, within about 1 breath per minute at
slow rates on held-out public recordings." **Do not claim** "Accuracy at normal or fast breathing; accuracy on the
band (never checked against a reference on the band)."
`rhythm_learned` / `rhythm_flag`: **Safe** wording "flags a candidate irregular-rhythm episode"; a low score is not
reassurance; no alert from a single reading. **Do not claim** "That the score detects or diagnoses AF, has any
measured sensitivity on the band, that a low score is reassurance, or that a single reading justifies an alert."
`arousal` / `arousal_flag`: **Safe** "It can flag candidate moments when your heart rate stepped up while you were
still." **Do not claim** "That it detects or measures stress, anxiety or panic; a continuous arousal level; a
calibrated 'one alert a day' rate; use of HRV; band accuracy at the lab-device level."

### 2.8 `recordings[]`, `exemplars`

`recordings[]` (continuous recordings of 150 s or more, first 300 s kept): `t_ms`, `dur_s` (s), `paced_bpm` (null
unless a live session set it), `beat_s` (s from onset), `rr_ms` (ms), `breath_per_45s` (breaths/min per 45 s
window, null for a window under 20 intervals), `pacer` (`{"6": …, "10": …, "15": …}`, each
`{scores, passed, n_pass, following}`).
**Safe** (Pacer check): "On held-out data from one public study, a 30-second window recognised breathing at the
pacer rate in about 9 of 10 cases while flagging about 5% of people who were breathing freely or 1/min off the
pacer." On the final split it is 0.863 [0.728, 0.987] on 8 people; do not quote "9 of 10" as the final result.
**Do not claim** "That it works on your wrist or the band; that 20 s windows tell 5 from 6 breaths/min; that it
scores half-hearted following; that it separates pacing from a natural 0.1 Hz rhythm."

`exemplars`: `{typical: [1], highest: [3]}`, each `{t_ms, asleep, hr, rhythm_learned, rhythm_flag, rr_ms}` (the
wearer's own intervals, for beat-to-beat pictures).

### 2.9 `nightly` (new; object) = `night_metrics(user, raw files, computed folder)` from `appdata/nightly_for_state.py`

- `nights[]` (one per /v1/sleep date key, longest session, no 3 h filter; join to `state.nights` by `date`, left
  join): `date`, `start_ms`, `end_ms`, `session_h`, `hours_asleep` (+`hours_asleep_reason`), `band {resting_hr,
  resting_hrv, breath_per_min, spo2_pct, reason}`, `matched {hr_bpm, rmssd_ms, n_readings, n_rmssd, window_h,
  reason, rmssd_reason}`, `whole_session {hr_bpm, n_readings, reason}`, `waking {hr_median, n_readings, reason}`,
  `dip_percent` (+`dip_reason`), `skin_temp {median_c, n_readings, n_under_30c, delta_c, usual_c, n_earlier, reason,
  delta_reason}`, `off_usual {flag, text, n_available, n_off, off_channels, channels, deviations, min_agree,
  reason}`, `mid_sleep_clock`, `mid_sleep_h`, `weekend`, `regularity_reason`, `debt_7d_h`, `debt_nights`,
  `debt_reason`. Every null has its reason (verified: 0 nulls without a reason).
- `summary`: `generated_local`, `counts`, `matched_not_scored` (reason -> nights), `usual` (`matched_hr_bpm`,
  `matched_rmssd_ms`, `dip_percent`, `skin_temp_c`, `band_resting_hr`, each `{value, nights, reason}`),
  `regularity` (`sri {value, day_pairs, minutes_compared, reason}`, `mid_sleep {value_h, clock, nights, reason}`,
  `social_jet_lag {value_h, abs_h, weekend_nights, weekday_nights, reason}`, `sleep_debt {value_h, nights,
  mean_asleep_h, window_days, target_h, reason}`), `definitions` (show these as the "how is this measured" text),
  `wording` (`flag` = "off your usual range"; `never` = words not to use), `not_checked` (show as limits).
  `summary` is null only when the night metrics failed (then `error` says why).
- `error`: null, or why the night metrics failed in this build.
Safe / do-not-claim: as in 2.4.

### 2.10 `habits` (new; object) = `habit_position(computed folder)` from `appdata/longview_you.py`

- `schema` ("evenkeel.longview_you.v1"), `evidence_generated` (when longview.json was made), `error` (null or why
  it failed; then `habits` is `{}` and the lists are empty).
- `habits`: `steps_per_day {value, unit, statistic, n_days, n_days_seen, enough, min_days_required, span{from,to},
  rule}`, `sleep_hours {value, unit, statistic, median, n_nights, enough, min_nights_required, span}`,
  `sleep_onset_clock {value (hours from the evening's midnight), unit, clock "HH:MM", statistic, sd_minutes,
  mid_sleep_clock, mid_sleep_sd_minutes, n_nights, enough, min_nights_required, span}`, `sleep_regularity_index
  {value, unit, statistic, n_day_pairs, n_nights, enough, min_day_pairs_required, span, approximation}`. A value
  with `enough: false` is placed on no curve.
- `positions[]` (12 now): `curve_id`, `study`, `outcome`, `habit`, `your_value`, `status`
  ("below_lowest_published_point" | "between_published_points" | "in_published_category"), `lower_point`,
  `upper_point` (published points exactly as printed; null when outside), `published_range`,
  `group_containing_value`, `category_containing_value`, `reference_level`, `ratio_type`, `n`, `follow_up`,
  `sentence` (ready to show), `comparability`, `strength_of_evidence`, `citation`, `doi`, `url`.
- `not_placed[]`: `{curve_id, study, reason}` (context-only curves and habits without enough days).
- `how_to_read`: list of plain sentences.

**Safe** (long-view verifier): "Based on 10 days of wear, this shows where your steps, sleep hours, time of falling
asleep and sleep regularity sit beside the published points of large observational studies; each ratio compares
groups of people in a study and is not a forecast for you."
Display rules: mark the wearer's value on the axis and highlight the bracketing published points; never draw or
state a ratio for the wearer; for "below_lowest_published_point" show the marker outside the curve with the
sentence; for the four Windred curves show `group_containing_value` (the published fifth), not the bracket; show
Paluch 2023's under-60 caveat beside the marker; label every position **provisional** and show the day count beside
it (`n_days`, `n_nights`, `n_day_pairs`). Ratios in `sentence` may lose trailing zeros ("1.1") and one sentence ends
"p.m.." (cosmetic, from the module).
**Do not claim** (long-view verifier):
- Any ratio, percentage or risk figure for the wearer personally, including 'your risk is X% lower or higher'.
- Any value read between two published points or beyond a curve's published range.
- That walking more, sleeping longer or sleeping more regularly lowers anyone's risk: all the evidence is observational.
- That the band's steps, sleep hours, onset time or regularity index match the study devices: no comparison exists.
- That the wearer's positions are settled habits: they rest on 10 step days, 10 nights and 9 day pairs, and the step and sleep-hours positions cross bracket boundaries within their own uncertainty.
- Any placement of the wearer on resting heart rate, heart rate variability, activity-minute or self-reported sleep curves.
- That 8,763 or 7,126 steps a day is a target or an optimal dose for the wearer.
- That the Paluch 2023 all-ages ratios apply to an adult under 60: that subgroup showed no significant association.
- The words detects, diagnoses or predicts, or anything that reads as medical advice.

## 3. `cards.json` + `cards_public_key.json` (signed evidence cards)

`cards.json`: `schema`, `about`, `intended_use`, `signing {alg, key_id, public_key_file, signed, canonical,
signature_encoding}`, `checks_at_mint {...counts}`, `manifest {manifest_version, minted_at, intended_use,
card_count, cards, pending[], not_carded[], signature}`, `cards[]` (21). Each card: `card_version`, `card_id`
(`<feature_id>__<candidate_id>__<val|final|dev>`, safe as a DOM id), `kind` ("feature" | "negative_result"),
`feature_id`, `feature`, `candidate_id`, `track`, `split` ("validation" | "final" | "development"),
`registry_split`, `sealed_split`, `intended_use`, `code_sha256`, `protocol_sha256`, `evaluated_at` (UTC, from the
ledger), `metrics[]` (`label, key, value, ci95 [lo, hi], n_people, primary, direction, definition, counts`),
`metrics_not_in_this_split`, `provenance`, `function`, `what_it_does`, `caveat`, `safe_wording`, `do_not_claim[]`
(negative-result cards: `statement` instead, empty `do_not_claim`), `signature {alg, key_id, value}`.
`cards_public_key.json`: `alg`, `key_id`, `public_key_b64`, `public_key_hex`, `jwk`, `use`, `held_by`, `not`.

Use the card's `n_people`, never `results.json`'s `n_people_split`. Show `manifest.pending` (Personal baseline
final) and `manifest.not_carded` (Burst cutter, Life events, Fingerprint) as gaps. The top of cards.json (`about`,
`signing`, `checks_at_mint`, `intended_use`, `schema`) is NOT signed: never show it beside a badge. Lead with the
final-split number where one exists; label validation numbers as the selection split (6 to 14 candidates were
compared). Rhythm final cards: "fewer than 5 wearers set the threshold". Breathing final cards: "added as a
finalist by an amendment made after validation, before any final run".
Badge wording: "Signed by the team's key; matches the research registry record."
**Safe** (cards verifier): "This card's numbers match the team's research record and carry the team's own signature
(key 00435a6f8c8f74bb); it is the team's receipt that nothing was edited after signing, not an outside audit."
**Do not claim** (cards verifier):
- "Audited", "certified", "independently verified", "third-party", "tamper-proof", "notarised" or "timestamped": the same team ran the research, keeps the registry and holds the key, and there is no trusted clock.
- That a valid signature shows a result is right, that the benchmark is sound, or that a feature works on the band.
- That anything outside the cards and manifest is verified: the top of cards.json, the app's own text, the wearer's readings.
- That a card is verified when the status is `unsupported` or `malformed`, or that verification works on plain http to a LAN address.
- That validation numbers are what to expect: the packaged candidates were chosen from 6 to 14 scored on validation. Do not quote pacer "9 of 10" as the final result; final is 0.863 [0.728, 0.987] on 8 people.
- That every claim in the app has a signed card: Burst cutter, Life events and Fingerprint have none, and Personal baseline has no final card.
- "Detects" or "diagnoses" anything. Use "flags a candidate episode"; every card's intended use is "wellness, not diagnosis".
- That the night breathing-events screen was shown not to work (it was stopped by rule: 0.577 [0.35, 0.806] on 30 people), or that any nightly model predicts resting heart rate or HRV (skill 0.0 on 8 people).
- That the rhythm threshold is established on band wearers: fewer than 5 wearers set it on the final split, and no real band AF case has been seen.
- That the signing key is hardware-protected or securely stored: it is an unencrypted file under the Windows account.
- That Firefox or Safari were tested: only Node 22 and Chrome 158 were run.

## 4. `privacy.json` (use this one for status, headline and wording)

`title`, `status` (show it next to anything from this file: "CONFIRMED ONCE on the reserved half (8 people, ...)"),
`generated_local`, `question`, `frozen_transformation {id, label, how, chosen_by}`, `attackers {centroid, trees,
gauss}` (plain labels), `outcome_definition`, `interval_note`, `confirmation {confirmed, rule, much_harder, useful,
not_shown_above_chance_afterwards, runs_on_reserved_half, marker, note}`, `headline.confirmed` and
`headline.open`, each `{before_worst_attacker, after_worst_attacker, chance, people, flag_agreement {value, lo, hi},
flag_kappa, flag_cells, rank_agreement}`; the attacker rates are `{value, correct, of, lo, hi, exact_lo,
exact_hi}` (rates 0..1). `halves.open` / `halves.confirmed` (per-attacker detail), `independent_attack_open_half`,
`audit`, `statement {verdict, shown[], not_shown[], safe_wording, do_not_claim[]}`, `provenance`.

**Interval rule:** draw the interval from `exact_lo` / `exact_hi` (Clopper-Pearson), never from `lo` / `hi`, and never
show a zero-width interval (the bootstrap gives 0.00 [0.00, 0.00] at 0 of n). Quote flag agreement as the utility
result ("keeps the app's off-usual view"), never rank agreement 1.00 (true by construction).
**Safe** (privacy verifier): "In a pre-registered test, confirmed once on a held-back group of 8 people, sharing each
night only as its change from your own running average cut how often the best of three attackers picked the right
person from 7 of 8 to 1 of 8 (chance is 1 of 8), while the app's off-usual flags for resting heart rate and HRV
agreed 96% of the time; with so few people the rate afterwards could still be as high as about one in two, so this
means harder to pick out, not anonymous."
**Do not claim** (privacy verifier):
- That the data are anonymous, de-identified or cannot be re-identified.
- That re-identification falls to chance: the exact upper ends after the change are 0.53 (reserved) and 0.60 (open), several times chance.
- Any HIPAA, GDPR or other legal de-identification status, k-anonymity or differential privacy.
- That the band or the app already shares data this way, unless the export really does.
- That the protection holds over months or for a drifting baseline: on invented data with a personal trend it failed completely; real data cover about 2.5 weeks.
- That it protects against linkage by dates, timestamps, night counts or device ids, against nights one day apart, or against someone who already holds the raw nights. None was tested.
- That all utility is kept: flags agree 94% and 96%, not 100%, only the resting HR and HRV flags were checked, and absolute values are not released. Do not present rank agreement 1.00 as a finding; it is true by construction.
- The ROADMAP W8 line that projection collapses 94% re-identification to chance with over 90% utility: projection did not help here.
- That projection or added noise protects privacy, or that they can never work: neither was shown.
- Anything about bedtime, sleep stages, steps or scores: only 22 heart, breathing and skin-temperature features were tested.
- That 17 people in one cohort generalise to other groups or to larger groups.

## 5. `privacy_open.json` (only for the 13-candidate scatter)

`title`, `status` (OUT OF DATE: says "not confirmed"; show privacy.json's `status` beside the scatter instead),
`generated_local`, `question`, `sample {half, people, chance, people_with_4_or_more_nights, features,
feature_names[22], nights, warm_up_nights_never_released, gap_between_training_and_test_days,
bootstrap_draws_over_people, permutations}`, `attackers`, `outcome_definition`, `frozen_transformation`,
`headline {before_worst_attacker {value, lo, hi}, after_worst_attacker, chance, rank_agreement, flag_agreement,
flag_kappa, flag_cells, rules}`, `candidates[13]` (`id, label, frozen, noise_draws_averaged,
reidentification_worst_attacker, reidentification_by_attacker, single_night_reidentification_by_attacker,
identification_auc_by_attacker, p_above_chance_by_attacker, drop_vs_nothing_by_attacker, utility_rank_agreement,
utility_flag_agreement, utility_flag_kappa, meets_utility_rule, meets_much_harder_rule, not_shown_above_chance`),
`missingness_only_attacker`, `statement` (OUT OF DATE wording; do not use its `safe_wording`), `provenance`.
Use it for the privacy-versus-utility scatter only ("only the own-level family sits low on re-identification and
high on utility"); its headline intervals are bootstrap ones and may be zero width: do not show them. Safe and
do-not-claim: as privacy.json.

## 6. `longview.json` (schema evenkeel.longview.v2; replaces the old `evidence.relationships`)

`schema`, `generated`, `title`, `what_this_is`, `how_to_read[]`, `conventions {points, per_increment, status,
place_wearer}`, `counts {...}`, `not_checked[]`, `studies[31]`, `dropped[] {id, citation, doi, reason,
to_reinstate}`, `independent_check {date, by, method, result, changes_made[], still_not_checked[]}`.
Each study (curve): `id`, `study`, `status` ("kept" | "corrected"), `exposure {name, unit}`, `outcome`,
`population`, `n` (null for Aune, a string for Garcia), `follow_up`, `reference_level`, `points[]`
(`{exposure, ratio, lower, upper, label}`; ratio 1.0 with null bounds = the reference; a category has exposure null
plus `category {low, high, low_inclusive, high_inclusive}`; Windred's fifths also carry `group_range`; Chaput's
middle point has `upper: null`), `ratio_type`, `citation`, `doi`, `url`, `strength_of_evidence`, `caveats[]`,
`per_increment[]`, `other_reported`, `verification {route, source_url, evidence, result}` (the curve's receipt is
`verification.evidence` + `verification.source_url`), `wearer_metric`, `place_wearer`, `comparability`.
5 curves have `points: []` and only `per_increment`. Show resting HR, HRV, activity and self-reported sleep curves as
context only (`place_wearer` false) with their `comparability` line. Wherever a Windred 2024 curve shows `n`, show the
46,721 caveat. Keep the per-curve "abstract only" and comparability lines visible in the receipt view.
**Do not claim** (long-view verifier, in addition to 2.10): "The pre-correction Ramakrishnan 2021 ratios
(0.71/0.59/0.46 and 0.70/0.54/0.41), the Chaput upper bound of 1.70, or any Ding 2025 or Liang 2023 figure."; "That
the Windred 2024 ratios come from 60,977 people: the adjusted model used 46,721."; "That all 20 papers were checked in
full text: seven were checked from the abstract only, and no supplement or figure was read."; "Ratios from different
studies multiplied, added or otherwise combined, or a per-increment estimate scaled up to a large change."

## 7. `nightly_evidence.json` (receipt for the fixed-window night heart rate)

`title`, `kind`, `generated_local`, `plan {provenance, people, eligible_night, night_length, primary, interval,
chance, secondary[]}` (`provenance` says it is a description of what was done, not a pre-registration; the old
`fixed_before_any_slope_was_computed` key is gone), `sample {...counts, night_length_h {p10, median, p90,
mean_within_person_sd}}`, `primary {unit, band_resting_hr, matched_window_hr, difference_band_minus_matched {value,
ci95, share_of_resamples_below_zero}}` (each slope block `{people, nights, slope_per_hour, ci95, p_shuffle,
people_with_negative_slope, mean_of_person_slopes}`; bpm per hour), `secondary {...}`, `off_usual_flag_rate
{people, nights_judged, flags, mean_rate_per_person, ci95, flags_where_only_heart_rate_and_variation_moved,
measures, note}`, `reading {shows[], does_not_show[], off_usual, safe_wording, do_not_claim[]}`.
Quote the off-usual rate as "14 of 59 nights", not the per-person mean. Safe and do-not-claim: as 2.4, plus "That
this evidence was a sealed, confirmatory or pre-registered test, or that it repeats the sealed result in RESULTS.md
(that one used the first 3 h of the night)." and "That the evidence is about the wearer's own nights; the wearer is
not among the 9 people."

## 8. `rhythm_learned_parity.json` (receipt for the in-browser learned rhythm score)

`what`, `passed` (bool), `tolerance`, `candidate`, `model_sha256`, `files_to_copy_into_the_app[] {path, bytes,
sha256}` (both hashes equal the vendored `webapp/js/sb/rhythm_learned.js` and `models/rhythm_model.js`), `use
{import, call, meaning, threshold}`, `sealed_results_from_results_json {numbers[], caveat, safe_wording,
do_not_claim, note}`, `python {python, numpy, lightgbm}`, `node`, `readings {...}`, `features {values_checked,
max_abs_diff, bit_identical, over_tolerance, largest_differences[]}`, `score {...}`, `split_decisions {...}`,
`tree_walk {...}`, `refusals {...}`, `threshold_function {...}`, `wide_check {...}`, `speed {...}`,
`browser_check {...}`, `not_checked[]`, `problems[]`. Its "not checked: readings from the band" is now out of date in
the port's favour (the verifier compared 27,065 band readings).
**Safe** (rhythm-js verifier): "In Node 22 and Chrome 158 on one PC, the in-browser irregular-rhythm score matched the
Python research code to the last bit in all 149,584 checks (public recordings, band readings and synthetic series);
this shows the browser does the same arithmetic, not how accurate the score is, and a high score only flags a
candidate irregular-rhythm episode worth checking."
**Do not claim** (rhythm-js verifier):
- That this check says anything about accuracy: it shows the same arithmetic only, and no sealed test was re-run.
- That the score detects or diagnoses AF, has any measured sensitivity on the band, that a low score is reassurance, or that a single reading justifies an alert.
- That the score is identical in every browser or on phones: only Node 22.14 and headless Chrome 158 on one Windows PC were checked.
- That JS and Python agree for any input: they differ when an interval is at least 9.2e17 times the median or near 1e308, and JS refuses NaN, 0, negative or non-number intervals where Python returns a number.
- That the model was validated on the band because band readings were used here: they were used only to compare JS with Python.
- That the module has a default threshold, that 0.38 may be reused, or that the app's 1.276114 was verified by this work.
- That the largest feature difference is 3.6e-15 in general: that holds for the builder's 599 readings; on the wider set it is 1.4e-14.
- That the Chrome speed (about 12,800 readings per second) was independently confirmed, or any speed on a phone.

## 9. `exportlab.json` (receipt for Export Lab) and `exportlab_sample.csv`

`exportlab.json`: `made_local`, `synthetic {known, sample}`, `parity {files, bytes, readings, tolerance, columns
{hr, breath, rhythm, rhythm_learned: {compared, largest_difference, outside_tolerance,
js_gave_no_value_where_python_has_one, published_values_that_differ}}, arousal, days, recordings, pacer_scores,
app_view}`, `speed {...}`, `files {module, worker, needs[], sample}`, `not_checked[]`, `known_issues[]`,
`browser_check {...}`, `independent_check {...}`.
**Stale part:** `known_issues` and `parity.columns.breath` (2,515 compared, 1 empty) were written before the `_num.js`
fix. With the fix the test gives 2,516 of 2,516 within 9.4e-14, but the file was not regenerated (it is not in the
data layer's files). Until someone runs `node tests\test_exportlab.mjs --write-appdata` in `features\` and then the
command-line build, keep the file's own wording and do not say "identical" or "100%".
`exportlab_sample.csv`: 1.93 MB SYNTHETIC export (user id `synthetic-sample`, no person's data): two days of 5-minute
readings, an hour off the wrist, one heart-rate step and one slow-breathing session. Label it "synthetic sample" on
the button and in the result.
Export result (`result` from the worker): `meta` (counts, input and file statistics incl. `file.first_sample_ms` /
`last_sample_ms` (show them: a cut-short file is not detected), `sleep_known: false`, `steps_known: false`,
`input.score_errors`), `thresholds`, `assumptions[]` (show beside the results), `warnings[]`, `readings` (the same
12 column arrays as state.json, without `breath_ppg`), `days`, `recordings`, `exemplars` (`ranked_by`), `hr_grid`,
`latest` (last reading's heart rate only), `nights: []`, `usual_range: null`.
**Safe** (export-lab verifier): "Your export is read and scored in this browser and is not uploaded; on our own
wearer's 2,680 readings the same code matched our Python pipeline on every value except one breathing rate, which is
left empty."
**Do not claim** (export-lab verifier):
- That Export Lab arousal flags are moments 'while you were still', or that they carry the 5%-of-rest rate: from the export alone sleep and movement are unknown (26 flags against the app's 7 on the same wearer).
- That the lab's output equals the app's without qualification: it equals `build_state.build()` only when sleep sessions and steps are supplied.
- 'Identical to Python' or '100% parity': 1 of 2,516 breathing rates is empty until `_num.js` is fixed.
- That parity means accuracy: it is agreement between two copies of the same method, and no score has been checked against a reference on the band.
- That it detects or diagnoses anything, that one flagged reading is an alert, or that a low score is reassurance.
- That it works on any Sensor Bio export, any band or any firmware: only the wearer's 5 files and synthetic files were run.
- That it works in every browser or on phones: only Chrome 158 driven by script, with no person at the controls.
- 'Nothing leaves your device' for the whole app: I verified only the lab's modules on a scratch page (13 requests, all GET, no request body; no local storage, cookies, IndexedDB, caches or service workers after 7 runs).
- That it is instant: 2.6 to 3.0 s for the wearer's 16 MB on this laptop and 8.5 to 10.7 s for 30.9 MB.
- That the sample file is a real person's data: it is synthetic and must be labelled so.
- That an incomplete or cut-short file is detected: it is not.

## 10. `evidence.json` (copy of `features/results.json`)

`note`, `features[7]` (`name, py, candidate, does, numbers[] {metric, candidate, people, val {value, ci95,
n_people_split}, final {...}}, caveat, slide, do_not_claim`), `completed_negative_results[4]` (`name, result`).
`slide` is the feature's safe sentence and `do_not_claim` its limits (quoted in section 2 above).
`n_people_split` is the size of the whole split, not the people behind a metric: use the card's `n_people`.
**Do not show** the "Life events" result's last clause ("an artefact of how the band computes it, not a change in the
body"): the nightly verifier rules out claiming why the band's figure moves.

## 11. `program.json` (research-program counts)

`note`, `tracks {twin, breath, arousal, pacecheck, rhythm, nightbreath: {candidates, dev, val, final}}`, `tasks`,
`ledger_entries`, `candidates`, `sealed_validation_runs`, `one_time_final_runs`, `worker_agents_approx`,
`worker_tokens_approx_millions`, `bands_in_org`, `raw_export_gb_approx` (int counts), `rules[]` (plain sentences).
**Safe:** the counts as written, with `note`. **Do not claim** more precision than "approx" for the `_approx` keys.

## 12. Gotchas the verifiers found (read before building a screen)

1. **Card verification is "unsupported" on plain http to a LAN address** (`crypto.subtle` exists only on https or
   localhost). Serve the demo from `localhost` or https. Render `unsupported` as "cannot verify in this browser",
   never as verified. Always pin: `verify_all(doc, key, { expected_key_id: state.thresholds.cards_key_id })`, and
   print `report.key_id`, never `card.signature.key_id` or the key file's text.
2. **An export alone does not know sleep or movement.** In Export Lab, label its flags "heart-rate steps (sleep and
   movement not known)", show `result.assumptions` beside them, and do not reuse the "while you were still"
   sentence or its 5%-of-rest rate there.
3. **Long-view positions are provisional** on about 10 days: label every position provisional and show the day
   count beside it (`habits.habits.*.n_days` / `n_nights` / `n_day_pairs`).
4. **Privacy: show the exact interval fields** (`exact_lo`, `exact_hi`) from privacy.json, never a zero-width
   interval, and take status and wording from privacy.json, not privacy_open.json.
5. **The fixed-window night heart rate is a different quantity from the band's resting figure**, not a corrected
   version of it: show `nights[].nightly.matched_hr_bpm` on its own line beside `nights[].resting_hr`, never as a
   replacement or "true resting heart rate". It sat above the band's figure on 9 of 9 scored nights.
6. "Off your usual range" is a description of the night, never an alert, and never names a cause.
7. `readings.breath_ppg` is almost only present during sleep; it is a separate estimate from `readings.breath`
   (no-fit) and has never been checked against a reference on the band.
8. Use the worker for Export Lab, or wrap `parse_export` / `run_export` in `try/catch` and show `e.message`.
   Show a progress bar from `fraction`; the wearer's 16 MB takes about 3 s.
9. Run the demo in Chrome or Edge: only Node 22 and Chrome 158 were checked for the browser modules.
