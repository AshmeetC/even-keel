# Even Keel

Even Keel is a wellness app for the Sensor Bio band that shows its receipts. Every feature opens to a till receipt with sealed test results, 95% intervals, and plain limits. Failed ideas stay visible stamped STOPPED, so wearers know what to act on tomorrow.

## Inspiration

Wearable apps hand out readiness scores, stress alerts, and forecasts without showing whether they work on new people. At 3 AM, or after four hours of sleep, false certainty hurts. A noisy buzz creates anxiety. A scolding red score turns a hard week into guilt. A quiet screen also misleads when it hides what it misses.

We came to build a night breathing-events screen on the Sensor Bio band. We wrote a stop rule before seeing any score. The idea missed its rule. Instead of hiding that failure, we made the evidence the product.

## What it does

Even Keel pairs a zero-framework local web app (seven screens) with a native iPhone app on the Sensor Bio SDK.

- **Now (`#/`):** Reads a real night back plainly against your usual range, then stops: "That is all this check is allowed to say." Unworn days stay blank on the heart-rate map, never broken streaks.
- **Breathe (`#/breathe`):** Streams live beat intervals through our phone app. Every 30 seconds, plain JavaScript checks if your heart rhythm followed the pacer and stamps the call either way. Without a phone, it uses labelled `REPLAY` or `SIMULATED` beats.
- **Rhythm (`#/rhythm`):** Scores 45-second bursts against a 1-in-2,000 unseen-wearer line. Repeated readings are needed to flag a candidate irregular-rhythm episode worth a second look. One reading is never an alert. Quiet is never reassurance.
- **Nights (`#/nights`):** Shows your sleep ledger and provisional observational context with no personal risk score. A fixed 0.5 to 4 hour heart-rate window sits beside the band's resting figure as a separate quantity, not a correction.
- **Your band (`#/band`):** Browser-local Export Lab. Drop a Sensor Bio raw CSV and a Web Worker scores it in your browser, not uploaded. A synthetic sample (no person's data) lets anyone try it now.
- **Lab (`#/lab`):** Holds every sealed result, all four `STOPPED` tracks, our privacy study, and 21 Ed25519 receipts (`00435a6f8c8f74bb`). Edit any digit on screen and WebCrypto stamps `VOID`.
- **Bench (`#/bench`):** Separates 7 untested prototypes and 7 studies behind a `0 of 14 tested` tally. `A shorter flash` generates a C firmware header (`sensorbio_duty_policy.h`), marked never flashed to a band.

**Health outcome: what a wearer does differently tomorrow**

- **After a short night:** You stop treating a red score as a crisis or chasing heart forecasts (stopped at `0.000 [0.000, 0.000]` skill). You check what moved past your usual range and skip streak guilt.
- **On a breathing break:** Silent timers reward an idle phone. Breathe checks live heartbeat timing every 30 seconds, so you adjust your pace until your body falls in step.
- **At 3 AM:** One noisy reading never triggers a panic alert. Repeated flags give your clinician a concrete log. If you feel unwell on a quiet screen, you still seek care because low scores are not reassurance.
- **All day:** Arousal stays banned from saying "stress" (`0.573 [0.482, 0.665]`), sparing false-alarm anxiety. Raw exports stay in your browser because overnight physiology identifies `0.94 [0.81, 1.00]` of wearers without names.

[IF BUILT] **Ask the receipts** adds a plain question box to the app. Code checks every figure in an answer against our signed evidence cards before printing it. Any line whose numbers cannot be traced to a signed card is withheld. Ask the receipts has not been tested on people.

[IF BUILT] **Public read-only copy via QR code** lets judges scan a QR code and open Even Keel over HTTPS on their own phone. No wearer data is published there. Judges tap any card digit and watch WebCrypto verify or void key `00435a6f8c8f74bb`. This public copy has not been tested on people.

[IF BUILT] **Direct Bluetooth link** connects a standard Bluetooth heart-rate sensor straight to the laptop with no phone. It feeds live beat-to-beat intervals into the Breathe pacer check when a phone is unavailable or venue Wi-Fi blocks the relay. This Bluetooth link has not been tested on people.

[IF BUILT] **Pocket receipt** is a camera-fingertip prototype for judges without a Sensor Bio band. It reads pulse timing from a fingertip over a camera and prints a receipt right away. Every slip is stamped `PROTOTYPE`, never a band reading. Pocket receipt has not been tested on people.

## How we built it

**Every Sensor Bio surface used:**

- **REST API (`api.sensorbio.com`, HTTP/2):** `webapp/server.py` (`httpx[http2]`) pulls `/v1/biometrics` (5-minute HR, HRV, breathing), `/v1/sleep`, `/v1/sleep/details/day`, `/v1/scores`, `/v1/steps`, and `/v1/activities`. It also calls `/v1/device-info` and optional `/v1/timeseries/activity-normalized`. Cohort scripts used `/v1/organizations/users` and `/v1/organizations/users/ids`. Sync rebuilds `state.json` atomically.
- **Raw data export (dashboard CSV ZIP):** We read `raw_bbi_temperature` (beat intervals and skin temperature) and `raw_imu_ppg` (50 Hz green, red, and infrared PPG plus motion). Readings are 45-second bursts cut like our benchmarks. The 50 Hz PPG feeds `ppg_fusion`, the raw-pulse prototype, and our stopped beat-recovery track.
- **Phone SDK (`SensorBioSDK 7.0.0`, iOS / Swift):** Live beats stream only during an app-started recording (`recordActivity`, `startCoherence`, or `recordDetailedBiometrics`). Our SwiftUI app (`app/ios/`) mints tokens at `POST /sdk/v1/token` and uses code-less `registerUser`. It reads live `bbi`, `hr`, `hrv`, `rr`, `ppg`, and `snr`, includes `hapticMotor` and `userLED` helpers, and posts beats once a second to `POST /api/live/push`. `server.py` relays them over Server-Sent Events (`/api/live/stream`). Written and specified ahead, it is being compiled and run for the first time on demo day.

**Research harness and browser code:**

About 70 AI worker agents built 54 candidate methods across 6 tracks under one harness (`research/sbr`). Every candidate froze before meeting sealed person-split data. We ran 49 sealed validations and 13 one-time final tests across 965 ledger entries. Stop rules came first. A separate verifier agent tried to break every finalist before its final test.

Winners ship in `features/` in Python (`sbfeatures`) and plain ES-module JavaScript (copied byte for byte to `webapp/js/sb/`). There are no frameworks, no CDNs, and only local fonts. On Node 22 and Chrome 158, browser learned rhythm matched Python to the last bit across 149,584 checks (same arithmetic, not accuracy). WebCrypto checks 21 Ed25519 cards (`00435a6f8c8f74bb`). We hold the key with no trusted clock, so it is our post-signing edit receipt, not an outside audit.

**Sealed results (final test first where run; 95% bootstrap intervals over people):**

| Feature | Measure | Final test | Validation | People and limits |
|---|---|---|---|---|
| Pacer check (30 s) | paced breathing recognized | 0.863 [0.728, 0.987] | 0.927 [0.792, 1.000] | 8 / 9 paced people (one public ECG study; not recorded on band) |
| Pacer check (20 s) | pre-registered primary | 0.753 [0.544, 0.918] | 0.890 [0.709, 0.991] | Same 8 / 9 people; on the same signed card |
| Pacer controls | 1+/min off pacer / natural 0.1 Hz | 0.027 [0.010, 0.066] / 0.263 [0.120, 0.423] | 0.054 [0.016, 0.091] / 0.252 [0.088, 0.424] | Passes about a quarter of natural 6/min rhythms |
| Breathing, no fit | slow (9/min or below) / all rates (error) | 0.873 [0.485, 1.378] / 3.182 [2.507, 3.911] | 1.129 [0.456, 2.041] / 3.269 [2.479, 4.170] | 23 slow of 64 / 67; fails above 20/min; public data, not band |
| Breathing, learned (`ppg_fusion`) | all rates / slow (breaths/min error) | 1.707 [1.287, 2.172] / 1.511 [0.522, 2.986] | 2.152 [1.516, 2.934] / 1.549 [0.614, 2.686] | 64 / 67; about 2/min high on other slow breathing; `clean_rr` bug |
| Arousal step (temporal) | stress vs rest AUROC (WEAK) | 0.573 [0.482, 0.665] | 0.694 [0.587, 0.804] | 18 / 23; other wrist device; fires standing up; never stress |
| Irregular rhythm (LightGBM) | AF-like at 1-in-2,000 / normal | 0.619 [0.319, 0.903] / 0.005 [0.000, 0.021] | 0.815 [0.701, 0.921] / 0.002 [0.000, 0.005] | 62 / 57 degraded ECGs; 4 / 6 band wearers set line; 38 sinus; 0 real band AF cases |
| Personal baseline | skill vs own average (all three / resting HR) | pending | 0.235 [0.188, 0.275] / 0.000 [0.000, 0.000] | 8 people, 68 nights; sleep 0.706 [0.564, 0.824] (mostly hours formula); 80% range 0.774 [0.751, 0.797]; association, not cause |

## Challenges

- **Three platform surfaces:** REST rejects HTTP/1.x (status 464), `/v1/biometrics` caps pages at 50 rows, and `/v1/timeseries/biometrics/cm` returned empty lists. Live beats need an active iOS SDK recording. Compiling on demo day required strict `REPLAY` and `SIMULATED` fallbacks.
- **Sparse awake beats:** Reported intervals covered about 0.28 of an awake reading (27% had none), versus 0.69 to 0.75 asleep. Trying to recover missed beats from 50 Hz PPG missed our stop rule, so we dropped it.
- **Weaker final numbers and zero band positives:** Irregular rhythm fell to `0.619 [0.319, 0.903]` with only 4 unseen band wearers setting the final line. Arousal dropped to `0.573 [0.482, 0.665]`. Every positive case still comes from public studies, not the band.

## What we are proud of

- **Stopping four ideas on our own rules:** Our starting night breathing-events screen needed 0.65 AUROC on open data. It reached `0.58 [0.35, 0.81]` on 30 people (21 high, 9 low), so we stamped it `STOPPED`. We also stopped nightly heart forecasts (`0.000 [0.000, 0.000]` skill on 8 people, 68 nights). We dropped the short-night resting HR claim too (8 people, band `p 0.0005` vs matched window `p 0.3943`). Optical beat recovery gained only 0.029 against a required 0.05 (simulated sleeping coverage 0.631 vs real 0.752), so it stopped as well.
- **Self-voiding receipts:** All 21 signed cards verify live in browser WebCrypto (`00435a6f8c8f74bb`). Edit one digit and the card stamps `VOID`.
- **Confirmed privacy bounds:** Overnight physiology identified `0.94 [0.81, 1.00]` of wearers without names (chance 0.125, 8 people, `p 0.0001`). We tested sharing only each night's change from your running average once on 8 held-back people. Worst-attacker hits fell from 7 of 8 (exact 95% interval 0.47 to 1.00) to 1 of 8 (exact 95% interval 0.00 to 0.53; chance 1 of 8). Resting HR and HRV off-usual flags still agreed 96% (`0.96 [0.93, 0.99]`). Harder to pick out, not anonymous.
- **Honest Bench:** Seven prototypes and seven studies carry a `0 of 14 tested` stamp, including our C duty-cycle header (`SB_DUTY_*`).

## What we learned

- **Packet-of-five beat timing:** On 450 of 764 open-half readings, the export stamps beat times in packets of five rows. Undoing that aligns beats within about 1.4 ms asleep (2.0 ms awake) of the band's own optical pulse onsets, versus about 35 ms as delivered. With no ECG reference, this shows internal pulse agreement, not accuracy or a firmware fault.
- **Night length and fixed windows:** In a descriptive check across 9 band wearers (91 nights of 4 hours or more), the band's resting HR read about 0.5 bpm lower per extra hour. A fixed 0.5 to 4 hour window did not fall the same way (difference 0.78 bpm/h, 95% interval 0.29 to 1.29). It is not a sealed test, and we do not claim why the band's figure moves.
- **Simple can beat learned:** Learned `ppg_fusion` won breathing overall (`1.707 [1.287, 2.172]` vs `3.182 [2.507, 3.911]`). Yet no-fit won slow breathing (`0.873 [0.485, 1.378]` vs `1.511 [0.522, 2.986]`) because `ppg_fusion` fit metronome ECGs. Change-from-usual privacy held over 2.5 weeks but failed on synthetic drifting baselines.
- **Restraint builds trust:** Three true things with receipts serve a wearer better than ten comforting guesses.

## What is next

- Record paced breathing and reference breathing rates directly on the Sensor Bio band with a chest strap.
- Recalibrate the 1-in-2,000 rhythm threshold across more unseen wearers, report its spread, and pursue clinical reference data.
- Run the pending final test for Personal baseline and test drifting baselines in privacy sharing over months.
- Test Bench prototypes (`A shorter flash`, `Find your rate`, `Trust card`) on unseen wearers under pre-registered stop rules.

**Built with:** Sensor Bio REST API (HTTP/2), Sensor Bio raw data export, SensorBioSDK 7.0.0 (iOS), Swift, SwiftUI, Python, NumPy, SciPy, pandas, LightGBM, JavaScript (ES modules), Web Workers, WebCrypto (Ed25519), Server-Sent Events, HTML, CSS.

*Even Keel is a wellness tool, not a diagnosis. At most it flags a candidate episode worth a second look.*
