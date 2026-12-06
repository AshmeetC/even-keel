# Even Keel — Devpost Project Description

Two versions are provided below: a short version (~250 words) and a full version (~600 words). Every number comes from `features/RESULTS.md`, `features/results.json`, or `webapp/data/program.json`, with 95% confidence intervals over people wherever they exist.

---

## Short Version (~250 words)

### Inspiration
Wearable apps show confident scores without saying whether those methods work on new people. We built **Even Keel**, a wellness app for the Sensor Bio band that prints a proof receipt for every claim and lists what we cut.

### What it does
Even Keel runs four plain HTML/CSS/JS screens: a thermal heart-rate map with 80% usual ranges and a sleep-score slider, a six-window (30 s) breathing pacer, an irregular-rhythm log at a 1-in-2000 unseen-wearer budget, and a Lab grading each method `HELD UP`, `WEAK`, or `STOPPED`. Every claim opens to its receipt with headcounts, intervals, and limits.

### How we built it
We pulled metrics via the Sensor Bio REST API, processed ~13 GB of raw beat-interval and 50 Hz optical CSV exports across 50 bands, and streamed live beats from the phone SDK through a local relay. Before writing the UI, we ran a sealed research program: 54 candidates across 6 tracks, 49 validation runs, and 13 one-time final tests split by person.

### Challenges
Final tests came in lower than validation. Irregular-rhythm flagging fell from 0.815 [0.701, 0.921] to 0.619 [0.319, 0.903]; temporal arousal AUROC fell from 0.694 [0.587, 0.804] to 0.573 [0.482, 0.665].

### What we learned
Stop rules cut failed ideas: heart forecasting scored 0.000 [0.000, 0.000] skill (8 people, 68 nights); night breathing-events stopped at 0.58 [0.35, 0.81] AUROC against a 0.65 gate; a short-night resting HR rise (p = 0.0005) vanished over a matched window (p = 0.3943). Physiology re-identified wearers across nights at 0.94 [0.81, 1.00] top-1 (chance 0.125, p = 0.0001).

### What's next
Record real paced and reference breathing on the band, refit irregular-rhythm thresholds on more wearers, and finish the pending baseline final test.

---

## Full Version (~600 words)

### Inspiration
Wearable apps turn wrist pulses into stress meters and sleep forecasts without showing whether those methods hold up on unseen people. We built **Even Keel**, a wellness app for the Sensor Bio band that prints a literal till receipt for every claim—headcounts, validation and final-test intervals, and limits—and lists every feature we cut after testing failed.

### What it does
Even Keel is a zero-framework web app with four screens:
- **Now:** A thermal heart-rate map by day and hour, 80% usual ranges for resting HR, HRV, and sleep score (77.4% [75.1%, 79.7%] coverage on 8 people, 68 nights; final pending), a sleep-score slider (15.3 points/h up to 7 h; validation skill 0.706 [0.564, 0.824]), night breathing from heartbeat timing alone (final MAE 0.873 [0.485, 1.378] breaths/min at slow rates <= 9/min; 3.182 [2.507, 3.911] overall across 64 people), and a `STOPPED` block refusing to forecast resting HR or HRV.
- **Breathe:** Scores six 30-second paced-breathing windows in plain JS via `pacer_score` (final sensitivity 0.863 [0.728, 0.987] on 8 paced people; wrong-rate flags 0.027 [0.010, 0.066]; natural 0.1 Hz flags 0.263 [0.120, 0.423]).
- **Rhythm:** Flags candidate irregular-rhythm bursts with a 59-feature LightGBM model at a 1-in-2000 unseen-wearer budget (normal-rhythm flags: 0.002 [0.000, 0.005] validation, 0.005 [0.000, 0.021] final across 38 sinus subjects), requiring persistence rather than single-burst alerts. It is a wellness screen, never a medical test.
- **Lab:** Prints every receipt, every failed track, research counts, signal path, and the privacy fingerprint result.

### How we built it
Four layers feed the app:
1. **Sensor Bio REST API:** An HTTP/2 Python client syncs computed biometrics and sleep sessions on demand.
2. **Raw data export:** Roughly 13 GB of raw CSV exports (beat intervals, 50 Hz optical PPG, accelerometer, skin temperature) across 50 bands feed offline scoring and calibration.
3. **Phone SDK for live beats:** During an active recording, the mobile SDK pushes live beat intervals to a local Python relay, streaming Server-Sent Events to the browser so `pacer_score` and `breath_rate` run live.
4. **Sealed research program:** Across 35 tasks and 965 ledger entries (~70 agents, ~12 million tokens), we tested 54 candidates across 6 tracks with 49 validation runs and 13 one-time final tests. Splits were by person, finalists were frozen before sealed testing, and an independent verifier tried to break each finalist before its final run.

### Challenges
Several final-test scores came in lower than validation. Learned irregular-rhythm flagging fell from 0.815 [0.701, 0.921] (57 validation subjects, 6 band wearers) to 0.619 [0.319, 0.903] (62 final subjects, 4 band wearers); the no-fit fallback fell from 0.632 [0.363, 0.851] to 0.376 [0.160, 0.815]. Temporal arousal AUROC dropped from 0.694 [0.587, 0.804] (23 subjects) to 0.573 [0.482, 0.665] (18 subjects); freeform moved from 0.635 [0.512, 0.759] to 0.617 [0.519, 0.718] (unseen WESAD final AUROCs: 0.740 [0.578, 0.857] and 0.747 [0.658, 0.833], 12 subjects). Pacer sensitivity fell from 0.927 [0.792, 1.000] to 0.863 [0.728, 0.987] at 30 s (0.890 [0.709, 0.991] to 0.753 [0.544, 0.918] at 20 s). Every receipt prints both splits; arousal carries a `WEAK` stamp.

### What we learned
Stop rules kept failed ideas off the screen: heart-measure forecasting scored 0.000 [0.000, 0.000] skill (8 people, 68 nights); night breathing-events stopped at 0.58 [0.35, 0.81] AUROC against a 0.65 gate (21 severe vs 9 clear); a short-night resting HR rise (p = 0.0005, 8 people) vanished over a matched window (p = 0.3943). Physiology also identified 8 wearers across nights at 0.94 [0.81, 1.00] top-1 (chance 0.125, p = 0.0001).

### What's next
Record real paced and reference breathing on the Sensor Bio band (all positives come from public studies), refit irregular-rhythm thresholds across more unseen wearers, complete the pending `personal_baseline` final test, and fix the missed-beat time-axis bug in offline `ppg_fusion`.
