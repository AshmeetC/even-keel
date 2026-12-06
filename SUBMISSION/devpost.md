# Even Keel (Team 18)

**Tagline:** The health app that shows its receipts.

## What it is

Wearable apps hand out scores without saying whether the method behind them held up. Even Keel, built for the Sensor
Bio band, prints the evidence behind each feature on a till receipt: where a test was run, the people it had never
seen, the 95% interval, the limits and a grade stamp; where none was, it says so (DESCRIPTIVE, final test pending, or
PROTOTYPE). Ideas that failed are shown STOPPED. Untested prototypes
sit on a Bench stamped PROTOTYPE.

## What it does

- **Now** reads a real night back plainly: hours asleep, and whether any of five night measures moved far enough past
  your usual to flag. Then it says "That is all this check is allowed to say."
- **Breathe** checks from heartbeat timing alone whether your heart rhythm follows a pacer, one 30-second window at
  a time, and stamps the result either way.
- **Rhythm** flags candidate irregular-rhythm episodes worth a second look. One reading is never an alert, and a low
  score is never reassurance.
- **Lab** shows every result with its interval, everything that failed, and 21 receipts signed with the team's key.
  Edit one digit and the receipt voids itself.
- **Bench** holds 7 prototypes and 7 studies, none of them tested yet on people it has never seen.
- **Nights** and **Your band** cover the sleep ledger and a raw export scored in the browser, never uploaded.

## How we built it

- **REST API**: nights, sleep, scores, steps, and 5-minute heart rate, HRV and breathing (the app's Sync button).
- **Raw data export**: beat-to-beat intervals, skin temperature and the 50 Hz optical signal. Every reading is a
  45-second burst of the band's own intervals.
- **Phone SDK (SensorBioSDK 7.0.0)**: the band streams live beats only through the SDK. We wrote and specified an iPhone
  app that relays them to the laptop once a second. It is being built and run for the first time on demo day.
- **Research**: about 70 AI worker agents wrote 54 candidate methods across six tracks, all under one harness. Every
  method was frozen before it met sealed data and splits were by person. There were 49 sealed validation runs and 13
  one-time final tests, with stop rules written first.

## What held up, and what failed (final test where one was run; 95% interval)

- **Pacer check**, 30-second window: 0.863 [0.728, 0.987] of paced breathing recognized (8 people, one public ECG
  study; not yet recorded on the band). The pre-registered primary, 20-second windows: 0.753 [0.544, 0.918].
- **Breathing rate** at slow rates: off by 0.873 [0.485, 1.378] breaths a minute on average (23 slow breathers), and
  about 3 a minute off overall.
- **Irregular rhythm**: on public ECG degraded to look like the band, 0.619 [0.319, 0.903] of AF-like bursts flagged
  (62 people), down from 0.815 on validation. It has never seen a real AF case on the band.
- **Privacy**: sharing each night only as its change from your own average cut re-identification from 7 of 8 people
  to 1 of 8 (chance is 1 of 8), confirmed once on 8 held-back people. With so few people the rate afterwards could
  still be as high as about one in two, so it means harder to pick out, not anonymous.
- **Stopped by our own rules**: the night breathing-events screen we set out to build (0.58 [0.35, 0.81] on open
  development data, against the 0.65 it needed), forecasting heart measures (no skill beyond your own average), and recovering missed beats from
  the raw optical signal.

## What's next

Record paced breathing and reference breathing on the band itself, set the rhythm threshold on more wearers, and
take Bench prototypes to people they have never seen.

## Built with

Sensor Bio REST API, Sensor Bio raw data export, SensorBioSDK 7.0.0 (iOS), Swift, SwiftUI, Python, NumPy, SciPy,
pandas, LightGBM, JavaScript (ES modules), Web Workers, WebCrypto (Ed25519), server-sent events, HTML, CSS.

*Even Keel is a wellness tool, not a diagnosis.*

**Repository:** (paste the GitHub link here)
