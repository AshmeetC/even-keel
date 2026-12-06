# Even Keel

Even Keel is a wellness app for the Sensor Bio band that shows its receipts. Each feature carries a till receipt with the evidence behind it: where a test was run, the people it had never seen, the 95% interval and the limits; where none was, it says so (DESCRIPTIVE, final test pending, or PROTOTYPE). The ideas that failed are shown STOPPED, and the untested prototypes sit on a Bench stamped PROTOTYPE.

Team 18, Hack the Waveform. A wellness tool, not a diagnosis: at most it flags a candidate episode worth a second look.

## Results

Taken from [`features/RESULTS.md`](features/RESULTS.md) (full precision in `features/results.json`). People in the validation and final splits were never seen during development, and each finalist was run once on the final split. Intervals are 95% bootstrap intervals over people. The final test comes first wherever one was run.

| Feature | Measure | Final test | Validation | People | Caveat (from RESULTS.md) |
|---|---|---|---|---|---|
| Pacer check (30 s window) | paced breathing recognized (sensitivity) | 0.863 [0.728, 0.987] | 0.927 [0.792, 1.000] | 8 final / 9 val paced people | It also accepts about a quarter of people whose heart rhythm naturally oscillates near 6 per minute, and nobody has yet recorded paced breathing on the band itself (all positives: one public ECG study). |
| | paced breathing recognized, 20 s windows (the pre-registered primary) | 0.753 [0.544, 0.918] | 0.890 [0.709, 0.991] | 8 final / 9 val paced people | The app scores 30 s windows; both results are on the same signed card. |
| | passed when paced at least 1 a minute off the pacer rate | 0.027 [0.010, 0.066] | 0.054 [0.016, 0.091] | 8 final / 9 val | |
| Breathing rate, no fitted parameters | mean error at slow rates (breaths/min, reference 9 or below) | 0.873 [0.485, 1.378] | 1.129 [0.456, 2.041] | 23 slow breathers of 64 final / 67 val | Within about 1 breath a minute at slow rates, but about 3 a minute off overall; every estimator fails above 20 a minute. Public recordings, not the band. |
| | mean error, all rates (breaths/min) | 3.182 [2.507, 3.911] | 3.269 [2.479, 4.170] | 64 final / 67 val | |
| Breathing rate, learned (`ppg_fusion`) | mean error, all rates (breaths/min) | 1.707 [1.287, 2.172] | 2.152 [1.516, 2.934] | 64 final / 67 val | They learned what metronome-paced slow breathing looks like in one ECG dataset; on other slow breathing they read about 2/min high, a few people 10+. ppg_fusion keeps its author's clean_rr time-axis bug (inflates rates when beats are missed). |
| Arousal step score (temporal) | stress vs rest, AUROC | 0.573 [0.482, 0.665] | 0.694 [0.587, 0.804] | 18 final / 23 val subjects | Weak, stressor-dependent signal from a different wrist device: it mostly catches the start of a stressful stretch, also fires on standing up and on noisy readings, and the first reading after a gap always scores 0. |
| Irregular rhythm score (learned) | AF-like bursts flagged at a 1-in-2000 band budget | 0.619 [0.319, 0.903] | 0.815 [0.701, 0.921] | 62 final / 57 val public subjects; 4 / 6 band wearers set the threshold | Never shown on a real band AF case. Learned threshold must be set on band wearers the model never saw: score their bursts, take the person-weighted 1-in-2000 level (threshold_from_unseen_wearers), refit as wearers grow, report its spread; never reuse dev 0.38. |
| | normal-rhythm bursts flagged | 0.005 [0.000, 0.021] | 0.002 [0.000, 0.005] | 38 sinus subjects | |
| Personal baseline | skill against your own plain average (all three measures) | pending | 0.235 [0.188, 0.275] | 8 people, 68 nights | All the skill is sleep score, which is mostly the band's own formula applied to hours asleep; resting HR and HRV are no better than the plain own average. Association, not cause. |

The app shows the arousal score only as "it can flag candidate moments when your heart rate stepped up while you were still". It never calls that stress.

## What failed and was left out

- **Night breathing-events screen** (the idea we started with). It was stopped by a go/no-go rule written before any result: it needed 0.65 on the open split and the reference method reached 0.58 [0.35, 0.81] on 30 people (21 with a high breathing-events index, 9 with a low one). The app has no such screen.
- **Nightly forecast of heart measures.** Resting HR and HRV skill was 0.000 beyond a person's own average on sealed validation (8 people, 68 nights), so the app does not forecast them.
- **Recovering missed beats from the raw optical signal.** It added 0.029 of the true intervals over simple gap-filling against a required 0.05, and our simulation of the band's gaps covered 0.631 of a sleeping reading against the real band's 0.752. It was stopped in open development, before any sealed test.
- **Short nights and resting heart rate.** The band's own resting HR rose on short nights (8 people, p 0.0005) but not over a matched window of each night (p 0.3943). The app does not show it as a finding.

All four are on the app's Lab screen (`#/lab?section=failed`), stamped STOPPED.

## How the Sensor Bio platform is used

- **REST API** (`api.sensorbio.com`, HTTP/2): `/v1/biometrics` (5-minute heart rate, HRV, breathing), `/v1/sleep`, `/v1/sleep/details/day`, `/v1/scores`, `/v1/steps` and `/v1/activities`. The app's Sync button pulls them through `webapp/server.py`.
- **Raw data export** from the dashboard: beat-to-beat intervals and skin temperature (`raw_bbi_temperature`) and the 50 Hz optical signal (`raw_imu_ppg`). Every reading the app scores is a 45-second burst of the band's own intervals, cut and scored the way the research benchmarks did it.
- **Phone SDK** (SensorBioSDK 7.0.0, iOS): the band streams beat intervals live only through the SDK, during a recording the app starts. The phone app in `app/ios/` relays them to the laptop once a second for the live breathing check. The phone app is written and specified, and is being built and run for the first time on demo day (`app/ios/SPEC/`).

## How the research was run

1. Six research tracks and 54 candidate methods, written by about 70 AI worker agents under one harness (`research/sbr`). Every method was frozen before it met sealed data.
2. Splits are by person. 49 sealed validation runs, then 13 one-time final runs on people never seen in development. Every step went into a ledger of 965 entries.
3. Stop rules were written down before results existed, and one whole line of work was stopped by its own rule.
4. A separate verifier agent, which did not build the method, tried to break every finalist before its final test.
5. The winners are packaged in `features/` (Python and plain JavaScript, with parity tests). Their numbers are on 21 cards signed with the team's own Ed25519 key (`00435a6f8c8f74bb`), which the browser checks. It is the team's receipt that nothing was edited after signing: the team holds the key and there is no trusted clock, so it is not an outside audit.

## Repository map

| Path | What it is |
|---|---|
| `webapp/` | The Even Keel app: `index.html`, `js/screens/` (Now, Breathe, Rhythm, Nights, Your band, Lab, Bench), `js/sb/` (a byte-identical copy of `features/js/`), `data/` (the receipts the screens read; see `data/SCHEMA.md`), `server.py`, `run_demo.ps1`, `REHEARSAL.md`, `DESIGN.md` |
| `webapp/proto/` | The Bench: prototypes and studies, each stamped (`proto/manifest.json`) |
| `features/` | The packaged methods (`python/sbfeatures`, `js/`), their tests, `RESULTS.md`, `results.json`, `CARDS.md` |
| `research/` | The research harness (`sbr`), its spec and the frozen protocols |
| `appdata/` | Evidence files the app reads: privacy study, signed cards, long view, nightly evidence, Export Lab receipt, the stopped beat-recovery track |
| `app/ios/` | The phone app (Swift, SensorBioSDK 7.0.0) and its spec, written ahead and built on demo day. The SDK's own documents are not in the repository: `app/ios/SPEC/FETCH_SDK_DOCS.md` fetches them. |
| `*.py` at the root | REST client and pull scripts (`sensorbio_client.py`, `pull_data.py`, `pull_org.py`, `check_setup.py`), raw-signal tools (`analyze_ppg.py`, `make_test_ppg.py`), the earlier `engine.py` (replaced by `features/`) |
| `docs/SENSORBIO_NOTES.md` | Notes on the Sensor Bio API, export and SDK, as found during the hackathon |
| `ARCHITECTURE.md` | One page and one diagram showing how data goes from the band to the screen |
| `SUBMISSION/` | Devpost text, pitch script, Q&A, checklist |
| `gemini/` | Drafts and simulated reviews written by another AI model, kept for the record (not checked; `SUBMISSION/` and this page are) |

## Run it

```
pip install -r requirements.txt
python webapp\server.py
```

Then open http://127.0.0.1:8770/ in Chrome or Edge (only Node 22 and Chrome 158 were checked). For the pitch setup with the phone, use `powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1` (see `webapp/REHEARSAL.md`).

The screens read `webapp/data/state.json`, which is built from the wearer's own band data by `webapp/build_state.py` and is kept out of the repository. Without that file the app opens on "The data did not load".

Tests that run from a fresh clone (from the `features` folder):

```
node tests\test_cards.mjs        # 21 signed cards verify; any edit makes verification fail
node tests\test_hostile.mjs      # invalid-input defects stay fixed
python tests\test_nightly.py     # night metrics on synthetic inputs
```

The parity tests (`parity_frozen.py`, `parity_js.mjs`, `parity_rhythm_js.mjs`, `test_exportlab.mjs`) need the frozen candidates and research data, which stay off the repository. See `features/README.md`.

## Data rules

- No raw data in the repository. The wearer's readings (`webapp/data/state.json`), raw exports, other wearers' data, keys and `.env` are git-ignored. The only CSV shipped is a synthetic sample (`synthetic-sample`, no person's data).
- Wellness, not diagnosis. The app says "flags a candidate episode", "worth a second look" and "off your usual range". It never says "detects" or "diagnoses", and a low score is never reassurance.
- Simulated or replayed beats are always labelled SIMULATED or REPLAY on screen.
