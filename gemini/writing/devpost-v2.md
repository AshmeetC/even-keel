# Even Keel — Devpost Description (v2)

## Inspiration
Wearable apps hand you confident readiness scores, stress alerts, and sleep forecasts without saying whether those methods held up on unseen people. At 3 a.m. or after four hours of sleep, false certainty hurts. We built **Even Keel** — the wellness app that shows its receipts — for the Sensor Bio band. Never a medical device: every claim opens to a till receipt with unseen-person counts, 95% intervals, limits, and a grade stamp (`HELD UP`, `WEAK`, or `STOPPED`), alongside everything we killed after testing failed.

## What It Does
Even Keel pairs a zero-framework web app (seven destinations plus Stage Mode) with a native iOS companion app on the Sensor Bio SDK:
- **Now (`#/`):** Opens on a real night read back plainly (*"That is all we are allowed to say"*), then a two-week thermal heart-rate map (unworn days left blank), REST sync, 80% usual ranges, sleep-score slider, and night breathing.
- **Breathe (`#/breathe`) & Stage Mode (`/proto/stage/`):** Our iPhone app (`Link`) streams live beat intervals every second over HTTP/SSE; plain JavaScript scores six 30-second paced-breathing windows and stamps the verdict either way, with offline phone fallback.
- **Rhythm (`#/rhythm`):** Scores 45-second readings against a 1-in-2,000 unseen-wearer line and requires persistence (two in 3 hours) so one blip never triggers a 3 a.m. alert, while stating a quiet field is never an all-clear.
- **Nights (`#/nights`):** Fixed 0.5–4.0 h heart-rate window beside the band's resting figure (`-0.78 [-1.29, -0.29]` bpm/h descriptive difference across 9 wearers, 91 nights), 7-hour-reference sleep ledger, provisional observational curves, and a self-experiment.
- **Your band (`#/band`):** Browser-local Export Lab scoring 2,680 readings (15.99 MB) in 2.5–2.8 s via Web Worker (matching Python to `9.4e-14`), zero bytes uploaded, with a live request counter.
- **Lab (`#/lab`):** Evidence wall, 21 Ed25519-signed receipts checked live in WebCrypto (edit a digit and it slams **`VOID`**), stopped tracks, heartbeat spiral, and our confirmed privacy study.
- **Bench (`#/bench`):** Fifteen labelled prototypes and studies — **`0 of 15 tested on unseen people`** — including a duty-cycle C header (`-22%` LED time on one wearer), webcam-band matching, raw-optical pulse-size view, six-rate sweep, alertness curve, and change-only Trust Card.

## What We Tested and What Failed
Across 50 bands (~13 GB raw exports), our sealed person-split program ran **54 candidates**, **49 validations**, and **13 final tests** (965 ledger entries):
- **Held up (with limits):** 30-second `pacer_score` reached `0.863 [0.728, 0.987]` final sensitivity (8 paced people; `0.027 [0.010, 0.066]` wrong-rate, `0.263 [0.120, 0.423]` natural 0.1 Hz; no formal band study yet); no-fit `breath_rate` reached `0.873 [0.485, 1.378]` slow MAE (`3.182 [2.507, 3.911]` overall, 64 people). Irregular-rhythm flagging fell from `0.815 [0.701, 0.921]` to `0.619 [0.319, 0.903]` (62 degraded ECGs, 4 band wearers; `0.005 [0.000, 0.021]` normal-rhythm; zero real band cases). Sharing only change from own average cut re-identification from `7 of 8` (`0.47–1.00`) to `1 of 8` (`0.00–0.53`, chance `1 of 8`) with `96% [93%, 99%]` flag agreement — harder to pick out, not anonymous.
- **Weak / Stopped:** Arousal AUROC fell to `0.573 [0.482, 0.665]` (`WEAK`, banned "stress"). Stopped by rule: night breathing-events (`0.58 [0.35, 0.81]` vs `0.65`), heart forecasting (`0.000 [0.000, 0.000]`), optical missed-beat recovery (`+0.029` vs `+0.05`), and short-night HR shifts (`p = 0.0005` vs `p = 0.3943` matched).

## Built With
Sensor Bio iOS SDK v7.0.0 · REST API · Swift/SwiftUI · Python · LightGBM · NumPy/SciPy · HTML/CSS/ES Modules · Web Workers · WebCrypto Ed25519 · SSE · Web Audio · Local fonts
