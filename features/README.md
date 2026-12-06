# sbfeatures - packaged research winners (wellness features, not medical devices)

Python: `python/sbfeatures/` (numpy; learned models also need lightgbm, and scipy for `ppg_fusion`).
JavaScript: `js/` (ES modules, no dependencies, the no-fit features plus the learned rhythm model, same names and argument order).
Numbers, caveats and safe wording: `RESULTS.md` / `results.json`. Every flag is a *candidate* episode.

## Install
```
pip install numpy            # plus: pip install lightgbm scipy   (learned models only)
set PYTHONPATH=C:\Users\DarkerCyan\sensorbio\features\python
```
JS: copy `js/` into the web app and `import * as sb from "./js/index.js"`.

## The six calls (rr = beat-to-beat intervals in ms, one 45 s burst unless stated)
```python
import sbfeatures as sb
# 1 Pacer check: one window, or the verifier's session rule (six 30 s windows, >= 3 must pass)
sb.pacer_score(rr_30s, 6.0)                 # float; window passes if > sb.THRESHOLD_5PCT_DEV[30]
sb.pacer_session([w1, w2, w3, w4, w5, w6], 6.0, 30, 3)   # {'scores','passed','n_pass','following'}
# 2 Breathing rate (breaths/min or None)
sb.breath_rate(rr)                                        # no fitted parameters (also in JS)
sb.breath_rate_learned(rr, None, "spectral_harmonic")     # Python only
sb.breath_rate_learned(rr, ppg_50hz, "ppg_fusion")        # Python only, intervals + optical signal
# 3 Arousal step score (bpm rise since previous still reading), one value per burst
sb.arousal_step_scores([0, 300, 600], [rr0, rr1, rr2], [False, False, True], "temporal")  # or "freeform"
sb.arousal_flags(...same args...)          # score > sb.THRESHOLD_5PCT_REST_DEV[variant]
# 4 Irregular rhythm (higher = more AF-like)
sb.rhythm_score(rr)                         # no-fit entropy (also in JS); dev threshold sb.THRESHOLD_1IN2000_DEV_BAND
sb.rhythm_score_learned(rr)                 # also in JS (same score); NO default threshold, see below
# 5 Personal baseline from earlier nights (oldest first)
sb.personal_baseline([{"resting_hr": 52, "resting_hrv": 60, "sleep_score": 80, "hours_asleep": 7.2}, ...], 6.5)
#   -> {'resting_hr': {'value','lo80','hi80'}, 'resting_hrv': {...}, 'sleep_score': {...}}
# 6 Cut a (time s, interval ms) stream into bursts (gap > 30 s starts a new one)
sb.cut_bursts(times_s, rr_ms)               # [{'t_start','t_end','rr_ms'}, ...]
```
JS is identical, e.g. `sb.breath_rate(rr)`, `sb.pacer_session(windows, 6, 30, 3)`.

Learned rhythm threshold: score bursts from band wearers the model never saw, then
`from sbfeatures.rhythm_learned import threshold_from_unseen_wearers; tau = threshold_from_unseen_wearers({person: scores})`
(person-weighted 1-in-2000 level). Refit as wearers grow; report its spread; flag only persistent episodes.

## Tests (run from this folder)
```
E:\sensorbio\research\venv\Scripts\python.exe tests\parity_frozen.py   # (a) vs frozen candidates, 1e-9
E:\sensorbio\research\venv\Scripts\python.exe tests\make_vectors.py    # writes tests\vectors\*.json
node tests\parity_js.mjs                                                # (b) JS vs Python vectors, 1e-6
```
Learned rhythm model in JS: `js/rhythm_learned.js` + generated `js/models/rhythm_model.js` (`tools\dump_rhythm_model.py`); parity to 1e-9 on all 59 features and the score: `python tests\make_rhythm_vectors.py` then `node tests\parity_rhythm_js.mjs`.
(a) runs each frozen entry script on open-dev public subjects (no band streams, no WESAD) and compares.
Twin and burst cutting have no public dev data: they use synthetic inputs. Reports: `tests\parity_frozen_report.json`.
`tests\compute_thresholds.py` recomputes the pacer thresholds; `tests\build_results.py` rebuilds RESULTS.md/results.json.

## Your own band data as one JSON file (for the app)
```
E:\sensorbio\research\venv\Scripts\python.exe examples\run_on_wearer.py     # writes E:\sensorbio\out\features\wearer.json
```
Reads the raw exports and computed data already on E:, for the user id in `.env`. Keys: `days` (per local day: median
heart rate awake/asleep, median sleep breathing rate, flag counts), `nights` (actual vs `expected` from earlier nights),
`usual_range`, `continuous_recordings` (every recording of 2.5 min or more: breathing rate per 45 s and the pacer
session result at 6, 10 and 15 a minute; change with `--rates`), `bursts` (one row per reading), `thresholds`, `counts`.
Re-run it after a new export is unzipped under `E:\sensorbio\raw`.

## Provenance
Logic copied from `E:\sensorbio\research\frozen\<candidate>`; only change: the no-fit breathing estimator's five
scipy.signal calls are numpy ports (`_sig.py`, equal to scipy within 1e-13). Model files in `python/sbfeatures/models`.
