# Even Keel

Even Keel is a local-first wellness app for the Sensor Bio V2 wrist band that reports only the few signals held-out testing supported, each paired with an openable receipt showing the tested sample size, 95% confidence interval, grade, and caveat. Methods that failed pre-registered validation are left out of the product and listed openly beside what held up.

> General wellness device, not a medical device. Outputs flag candidate episodes; nothing here detects, diagnoses, or gives medical advice. See [ARCHITECTURE.md](ARCHITECTURE.md) for data flows and trust boundaries.

## Sealed results

All numbers are taken verbatim from [features/RESULTS.md](features/RESULTS.md) (`value [95% bootstrap interval over people]`, disjoint by person). Secondary breakdowns and exact counts live in `features/RESULTS.md` and `features/results.json`.

| Feature | What it does | Sealed validation and final result (95% CI, people) | The one caveat |
|---|---|---|---|
| **Pacer check** (`pacer_score`, `pacer_session`) | Checks if beat intervals rise and fall at a pacer's breathing rate (6 × 30 s windows, `>= 3` pass; 30 s threshold `0.187`). | 30 s sensitivity: val `0.927 [0.792, 1.000]`, final `0.863 [0.728, 0.987]` (9 val, 8 final paced). 30 s wrong-rate flags: val `0.054 [0.016, 0.091]`, final `0.027 [0.010, 0.066]`. | Accepts `0.263 [0.120, 0.423]` of people with a natural 0.1 Hz rhythm (val `0.252 [0.088, 0.424]`); never tested on paced breathing recorded on the band (all positives: one public ECG study). |
| **Breathing rate, no fit** (`breath_rate`) | Breaths/min from one 45 s interval burst (median of counting, zero crossings, and AR; NumPy / plain JS). | Slow MAE (`<= 9`/min): val `1.129 [0.456, 2.041]`, final `0.873 [0.485, 1.378]` (23 slow of 67 val / 64 final). All MAE: val `3.269 [2.479, 4.170]`, final `3.182 [2.507, 3.911]`. | Accurate at slow rates but ~3/min off overall; every estimator fails above 20/min; public recordings only, never checked against a reference on the band. |
| **Breathing rate, learned** (`breath_rate_learned`, Python) | LightGBM picks the breathing peak in one 45 s burst (`spectral_harmonic`: intervals; `ppg_fusion`: adds 50 Hz optical PPG). | `spectral_harmonic` all MAE: val `2.447 [1.797, 3.211]`, final `2.137 [1.677, 2.614]`; `ppg_fusion` all MAE: val `2.152 [1.516, 2.934]`, final `1.707 [1.287, 2.172]` (67 val / 64 final; slow MAE final `1.572 [0.705, 2.735]` / `1.511 [0.522, 2.986]`, 23 slow). | Learned metronome-paced slow breathing in one ECG dataset (~2/min high on other slow breathing, 10+ on a few); `ppg_fusion` keeps a `clean_rr` missed-beat time-axis bug; never checked on the band. |
| **Arousal step score** (`arousal_step_scores`) | Flags candidate HR rises since the previous still reading (dev 5%-rest thresholds: `temporal` `15.21`, `freeform` `15.30` bpm). | `temporal` AUROC: val `0.694 [0.587, 0.804]`, final `0.573 [0.482, 0.665]` (23 val / 18 final); `freeform`: val `0.635 [0.512, 0.759]`, final `0.617 [0.519, 0.718]`; unseen WESAD final: `0.740 [0.578, 0.857]` / `0.747 [0.658, 0.833]` (12 subjects). | Weak, stressor-dependent signal from a different wrist device; mostly flags stretch onset, also fires on standing up and noise, and scores 0 after a gap. Does not measure stress, anxiety, or panic. |
| **Irregular rhythm** (`rhythm_score`, `rhythm_score_learned`) | Flags candidate AF-like 45 s bursts (no-fit entropy, dev cutoff `2.26353`; learned 59 features + LightGBM, no default cutoff). | Learned AF flagged (1-in-2000 band budget): val `0.815 [0.701, 0.921]`, final `0.619 [0.319, 0.903]` (57 val / 62 final public; 6 / 4 band people set cutoff); normal-rhythm flagged: final `0.005 [0.000, 0.021]` (38 sinus); no-fit AF: val `0.632 [0.363, 0.851]`, final `0.376 [0.160, 0.815]`. | Never tested on a real band AF case (public ECG degraded to mimic the band); learned cutoff must be fit on unseen band wearers (`threshold_from_unseen_wearers`, never dev `0.38`) and requires persistent bursts. Not a diagnosis; low score is not reassurance. |
| **Personal baseline** (`personal_baseline`) | Own running average + 80% range for nightly resting HR, HRV, and sleep score (`15.3` pts/h asleep up to `7 h`). | Skill vs own average (all three): val `0.235 [0.188, 0.275]`; sleep score `0.706 [0.564, 0.824]`; resting HR `0.000 [0.000, 0.000]`; inside 80% range `0.774 [0.751, 0.797]`; final pending (8 people, 68 nights). | All skill is sleep score (mostly the band's formula on hours asleep); resting HR and HRV have zero skill over own average. Association, not cause. |
| **Burst cutter** (`cut_bursts`) | Splits a `(time, interval)` stream into bursts wherever consecutive beats are `> 30 s` apart. | Fixed rule from `engine.py` (no tournament). | Does not filter intervals; callers drop `< 300 ms` and `> 2000 ms` afterwards. |

## What failed and was left out

- **Nightly what-if for resting HR and HRV:** Every promoted model scored `0.000` skill beyond a person's own average on sealed validation (`8` people, `68` nights). A ceiling audit stopped this track; the app refuses to forecast tomorrow's heart measures.
- **Night breathing-events (apnea) screen:** Stopped by its pre-registered go/no-go rule (open-split AUROC had to reach `0.65`; reference method scored `0.58 [0.35, 0.81]` on `21` severe vs `9` clear nights). No tournament was run.
- **Short-night resting HR ("life events"):** The band's summary resting HR rises on short nights (`8` people, `p = 0.0005`), but not over a matched sleep window (`p = 0.3943`) — an artefact of how the band summarizes unequal nights, not a physiological change.
- **Legacy `engine.py` heuristics:** Superseded by `features/`; its periodogram breathing estimator is explicitly retired.
- **Physiological fingerprint (documented privacy limit):** Physiology identifies a wearer across separate nights on the reserved half — top-1 accuracy `0.94 [0.81, 1.00]` vs chance `0.125` (`8` people, `p = 0.0001`). Even nameless band streams re-identify people, so raw exports and peer data never enter this repository or the browser.

## How the Sensor Bio platform is used

- **REST API (`https://api.sensorbio.com`, HTTP/2 via `httpx[http2]`, `Authorization: APIKey <key>`):** `pull_data.py`, `pull_org.py`, and `webapp/server.py` (`POST /api/sync`) fetch synced computed data from `/v1/user`, `/v1/device-info`, `/v1/biometrics` (5-min `bpm`, `hrv`, `brpm`, `spo2`), `/v1/steps`, `/v1/activities`, `/v1/sleep`, `/v1/sleep/details/day`, `/v1/scores`, `/v1/scores/recovery/details`, `/v1/step/details`, `/v1/calorie/details`, and `/v1/timeseries/activity-normalized` (6-hour chunks). Deprecated `/v1/timeseries/biometrics/cm` returns empty lists and is treated as gone; `/v1/monitoring`, `/v1/insights`, and REST raw-export endpoints are EVO-only.
- **Dashboard raw CSV export (Remote Monitoring -> Download):** The only path to V2 raw waveforms (1–7 days per ZIP, unzipped outside the repo): `raw_imu_ppg/` (50 Hz green PPG 45 s/5 min awake; 50 Hz green/red/IR PPG 60 s/2 min asleep and continuously during 3-min spot checks; continuous 50 Hz 6-axis accel/gyro) and `raw_bbi_temperature/` (`bbiVal` in ms, `temperature_degC`). `webapp/build_state.py` scores only the wearer's own exports with `features/` to build `webapp/data/state.json`.
- **Phone SDK live stream (SensorBioSDK 7.0.0, iOS 18+ SwiftUI in `app/ios/`):** Exchanges `SENSORBIO_SDK_KEY` at `POST /sdk/v1/token` (single-use 5-min token) with code-less onboarding (`registerUser`), starts active recordings (`recordDetailedBiometrics`, `recordActivity`, `recordMeditation`, `startCoherence`) to stream live `hr`, `hrv`, `rr`, `bbi`, `ppg`, and `snr` (no live accelerometer over SDK), controls `userLED` and `hapticMotor`, and posts 1-second batches to the laptop relay (`POST /api/live/push`) for browser Server-Sent Events (`GET /api/live/stream`).

## How the research was run

1. **Person-level sealed splits:** Benchmarks split strictly by subject (`dev` open; `val.enc` and `final.enc` Fernet-encrypted via `SBR_KEY_FILE`, hidden from workers) with 2,000-resample subject bootstrap 95% CIs across 6 tracks (`35` tasks, `54` frozen candidates).
2. **Sandboxed evaluation:** `research/sbr` hashes and freezes each submission, runs it under a Windows Low-integrity token with read boundaries and a `no_state` check, verifies determinism and causality before decrypting labels, and logs every transition in an append-only ledger (`965` entries).
3. **Pre-registered protocols:** Primary metrics, margins, constraints, and stop rules were hash-frozen before seeing comparative results; `nightbreath` halted automatically under its `0.65` AUROC stop rule.
4. **Independent verifiers:** Separate verification workers checked metric code on known-answer cases, audited finalists before final scoring, and verified Python/JS parity and all 21 Ed25519-signed evidence cards (`appdata/cards.json`).
5. **One-time finals:** Only candidates promoted by `sbr adjudicate` on sealed validation (`49` val runs) could run `--authorize-final`, strictly once per candidate (`13` final runs), with all null results reported verbatim.

## Repository map

| Path | Role |
|---|---|
| `webapp/` | Even Keel web app (plain HTML/CSS/ES modules, local fonts, zero CDN links): `Now`, `Breathe`, `Rhythm`, and `Lab` screens, `server.py` (static + `/api/sync` + live SSE relay), `build_state.py`, `tools/` (`fake_phone.py`, `test_live.py`, `shot.py`), `DESIGN.md`, `API.md`. |
| `features/` | Packaged winners: `python/sbfeatures/` and zero-dep ES modules in `js/`, sealed `RESULTS.md` / `results.json`, `CARDS.md`, and parity/card/export tests in `tests/`. |
| `research/` | `sbr` research harness (`sbr/`), `SPEC.md`, `README.md`, and frozen track protocols (`protocol/*.json`). |
| `app/ios/` | iOS 18+ SwiftUI companion app (`SensrCalm/`, displayed as Even Keel, SensorBioSDK 7.0.0), `EvenKeelKit/` (Swift port of `sbfeatures` + relay batcher + parity vectors), and `BUILD_ON_MAC.md`. |
| `appdata/` | Signed evidence cards (`cards.json`, `cards_public_key.json`), synthetic Export Lab sample (`exportlab_sample.csv`), and non-personal evidence summaries. |
| Root `.py` scripts | `sensorbio_client.py` (HTTP/2 REST client), `check_setup.py`, `pull_data.py`, `pull_org.py`, `analyze_ppg.py`, `make_test_ppg.py` (plus retired `engine.py`). |
| `ROADMAP.md` | Repository audit (section 2) and post-hackathon roadmap. |

## Running the web app and tests

Requires Python (`numpy`, `pandas`, `lightgbm`, `scipy`, `httpx[http2]`) and Node 20+.

```powershell
# Start local web app + sync/live server at http://127.0.0.1:8770/
python webapp\server.py --port 8770

# Run without Sensor Bio credentials or local band history (static + live relay only)
python webapp\server.py --port 8770 --no-sync

# Trusted hotspot/LAN mode for the iPhone live stream (always pass --live-token)
python webapp\server.py --host 0.0.0.0 --port 8770 --live-token <random-token>

# Test live Breathe stream without a phone (synthetic beats, not real wearer data)
python webapp\tools\fake_phone.py --url http://127.0.0.1:8770 --token <random-token> --mode follow --rate 6

# Rebuild webapp\data\state.json from local exports and synced REST data
python webapp\build_state.py
```

```powershell
# Feature parity, signed card tamper checks, and Export Lab tests
cd features
python tests\parity_frozen.py          # vs frozen research candidates (needs local SBR_HOME)
python tests\make_vectors.py
node tests\parity_js.mjs               # JS vs Python parity (tol 1e-6)
python tests\make_rhythm_vectors.py
node tests\parity_rhythm_js.mjs        # 59 features + LightGBM rhythm score in JS (tol 1e-9)
python tests\test_nightly.py           # synthetic nightly unit tests
node tests\test_cards.mjs              # Ed25519 signature + tamper tests (21 cards)
node tests\test_exportlab.mjs          # synthetic Export Lab + optional parity

# Live relay integration test (own server on port 8772, ~90 s)
cd ..
python webapp\tools\test_live.py

# Research harness self-test (temporary SBR_HOME and key)
cd research
python -m sbr selftest
```

```bash
# iOS Swift package parity tests (macOS, Xcode 16.3+, no band or SDK needed)
cd app/ios/EvenKeelKit
swift test
```

## Data rules and clinical limits

- **No raw or personal data in the repository.** `.gitignore` excludes `.env`, `/data/`, `/raw/`, `/out/`, `webapp/data/state.json`, `app/web/data/`, and personal CSVs under `appdata/` (only synthetic `exportlab_sample.csv` and signed/aggregate files ship). Band data stays outside the repo under `SENSORBIO_DATA_DIR`, keyed by opaque user id only, never names or emails. Cohort aggregates require `MIN_GROUP >= 5`.
- **Wellness device, not a diagnosis.** The Sensor Bio V2 band is a general wellness device, not FDA cleared. Every output flags a *candidate* episode and never detects, diagnoses, or gives medical advice. A low irregular-rhythm score is not reassurance, personal baselines do not predict tomorrow's heart measures, and simulated or replayed views are labelled `SIMULATED` or `Replayed`.
