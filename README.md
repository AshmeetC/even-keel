# Sensor Bio V2 band data for the hackathon

Python toolkit for pulling your band's data out of Sensor Bio. Everything runs
from this folder with the virtual environment in `.venv`.

## Validated features (start here if you are building the app)

`features\` holds the outcome of the research program: small Python and
JavaScript modules for the pacer check, breathing rate, arousal step score,
irregular rhythm score and personal baseline, with tests that prove they match
the validated code. `features\RESULTS.md` has every sealed number, the wording
that is safe to use, and what must not be claimed. `features\README.md` shows
the function calls. The research harness, protocols and history are in
`research\`; the earlier `engine.py` is superseded by these modules (its
breathing estimate in particular should not be used).

## Where the data lives

Data is kept on the E drive, not in this folder: `SENSORBIO_DATA_DIR=E:\sensorbio`
in `.env` makes every script read and write `E:\sensorbio\data`, `E:\sensorbio\raw`
and `E:\sensorbio\out`. Wherever this file says `data/`, `raw/` or `out/`, that is
where to look. Dashboard downloads land in the browser's Downloads folder first;
move them to `E:\sensorbio\raw\zips` and unzip each into its own folder under
`E:\sensorbio\raw`.

## Hackathon timeline (from the Slack #announcements channel)

- Sun Nov 22, 11:59 PM: consent form and team check-in due.
- Now to Dec 4: data collection. The wearer wears the band every day.
- Dec 4 to 6: build weekend. Demo day is Sunday Dec 6.
- Wearer routine: open the Sensor Bio app once a day with background sync on
  (data stays on the band until the app uploads it), charge every 2 days,
  charge fully before Dec 4.
- Organizer guidance: export CSVs via Remote Monitoring -> Download. Raw exports
  cover 7 days per request, so two weeks needs two exports. Computed metrics
  cover up to 30 days.

## What data exists and how you get it

| Data | Path | Notes |
|---|---|---|
| Computed metrics: HR, HRV, SpO2, breathing rate, sleep, scores, recovery, steps, calories, activities | REST API (`pull_data.py`) | Needs an organization API key. Only data the phone app has synced. |
| Raw PPG (green, red, IR), raw accelerometer, gyroscope, skin temperature, beat-to-beat intervals (IBI) | Web dashboard download (emailed ZIP of CSVs) | The REST raw-export endpoint is EVO-only and does not work for V2. |
| Live HR, HRV, breathing rate, beat intervals and raw PPG; band vibration and LED; app-started spot checks and coherence sessions | Mobile SDK (iOS 18+ Swift, Android 10+ Kotlin) | Requires building a phone app. See "Mobile SDK" below. |

API facts worth knowing:

- Base URL `https://api.sensorbio.com`, header `Authorization: APIKey <key>`.
- HTTP/2 only. HTTP/1.x returns status 464 (`httpx[http2]` handles this).
- Response timestamps are Unix milliseconds in UTC. `date=` parameters are the
  user's local calendar date.
- "No data" is HTTP 204 on some endpoints and an empty 200 on others.
- `/v1/timeseries/biometrics/cm` (high-frequency HR/HRV/IBI) is documented as
  deprecated with access ending 30 Sep 2026. On 5 Dec 2026 it answered 200 with
  an empty list for windows that do have readings, so treat it as gone.
- `/v1/timeseries/activity-normalized` (movement intensity, one value a minute,
  6 hours per call) carries the same deprecation notice but still returned data
  on 5 Dec 2026.
- `/v1/biometrics` gives one reading about every 5 minutes: `bpm`, `hrv`, `brpm`,
  and `spo2` on some rows. Pages hold at most 50 rows whatever `limit` says.
  `state` is always `resting` on this band; the docs say to ignore it.
- `/v1/sleep?date=` returns each sleep session with stage minutes, session
  averages and a per-minute arm-movement series; `/v1/sleep/details/day` has the
  stage timeline. `/v1/sleep/details/granular` only takes week, month or year.
- `/v1/monitoring`, `/v1/insights` and the raw-download endpoints are EVO-only.
- There is no REST endpoint for skin temperature, for sending notifications, or
  for Signal Studio. No webhooks: the service is switched off for this org.
- The full OpenAPI spec is at https://developers.sensorbio.com/swagger_3_0.json
  (the docs page itself only renders in a browser).

## How this organization's bands are recording

Read from the dashboard (Customizations, view-only, managed by Sensor Bio staff):

| State | Raw PPG | Wavelengths | Rate | Duty cycle | Raw accel |
|---|---|---|---|---|---|
| Passive (awake) | on | green | 50 Hz | 45 s every 5 min | on, 50 Hz continuous |
| Rest mode (sleep) | on | green, red, IR | 50 Hz | 60 s every 2 min | on, 50 Hz continuous |
| Active (spot check / activity) | on | green, red, IR | 50 Hz | continuous for the session | on, 50 Hz |

Spot checks last 3 minutes, so a spot check in the phone app is the quickest
way to get a continuous three-wavelength recording.

## Mobile SDK (checked 5 Dec 2026)

Sources: https://developers.sensorbio.com/sdk/ and the public repos
`GetSensr-io/mobile_sensorbio_sdk_android_binary` and
`GetSensr-io/mobile_sensorbio_sdk_ios_binary` (each has a `README.md`, a full
`SDK_INTERFACE.md` and an `ExampleApp`). The newest SDK release on both is
7.0.0 (3 Dec 2026); the docs site still shows 4.3.1 in places.

- **Access.** The org has SDK access and code-less onboarding switched on, so
  an SDK app can register a user with no activation code. `SENSORBIO_SDK_KEY`
  in `.env` minted a token successfully (`POST /sdk/v1/token`, header
  `Authorization: SDKKey sbsk_...`, token is single-use and lasts 5 minutes by
  default). The org holds several SDK keys, so minting with the API key fails
  unless `sdk_key_id` is passed.
- **Users.** `registerUser(userId)` is register-or-login on an id you choose,
  and shows up in the dashboard as its own user. It is not the same user as an
  account made in the official Sensor Bio app.
- **Live streams** during a recording: `hr`, `hrv`, `rr` (breathing rate),
  `bbi` (beat-to-beat intervals), `ppg`, `snr`. No live accelerometer. Sample
  rates and delay are not documented.
- **Recordings the app can start:** `recordDetailedBiometrics` (spot check),
  `recordActivity`, `recordMeditation`, and `startCoherence` (a timed session,
  5 minutes by default, that reports once a beat and once a second how closely
  the heart rhythm follows the breathing, plus the breathing rate it follows).
- **Band control:** `hapticMotor(pulse, intensity 0-100, seconds)` and
  `userLED(red, green, blue, blink, seconds)`. Also `batteryLevel`, `charging`,
  `worn`.
- **Sync.** The SDK uploads what it collects, so the REST API and dashboard
  still get it. A band synced to two phones leaves partial data on each.
- **Not documented:** whether a band paired with the official app can be used
  by an SDK app without unpairing first. Test this before relying on it.
- **Platforms.** iOS needs a Mac with Xcode 16.3+ and iOS 18+. Android needs
  Android 10+, JDK 17 and the Android SDK (compileSdk 36); the Android
  `ExampleApp` builds with `./gradlew :app:assembleDebug`. No React Native,
  Flutter or web option.
- **Test backend.** `sb-sdk-devbackend serve -sdk-key ...` is Sensor Bio's
  stand-in for the token endpoint. The example apps can also mint in-app from a
  typed key, which is acceptable for a demo and nothing else.

## What the dashboard can and cannot do

- Live Dashboard shows the last synced heart rate, HRV, breathing rate, skin
  temperature and battery for each person, each with its age. For official-app
  users the age ranged from minutes to a day; SDK-app users showed "Now".
- Signal Studio rules run on daily figures only (sleep duration, resting HR
  against baseline, night HRV, scores, steps and similar) and can send push,
  email, SMS or a phone call with a link. There is no rule on a live reading.
- Data Download gives computed metrics or raw sensor data (IBI, accelerometer,
  gyroscope, PPG, skin temperature) as CSV, up to 7 days per raw request,
  with an option to strip names. Jobs and their status are under Data Download
  Jobs; the link is emailed to the address typed in the form.

## Steps

### 1. Create the API key (you, in the dashboard)

platform.sensorbio.com -> Developer Tools -> API Keys -> Create API Key. The
secret is shown once. Paste it into `.env` as `SENSORBIO_API_KEY=`. Your user id
is already filled in.

The key reads every member's health data in the shared hackathon organization,
not just yours. Keep it in `.env` only (git-ignored), never in front-end code.

### 2. Check it works

    .venv\Scripts\python check_setup.py

### 3. Pull computed data

    .venv\Scripts\python pull_data.py --days 7

Writes JSON and CSV into `data/`.

### 4. Get raw PPG

1. Wear the band, do a spot check or two, then open the Sensor Bio phone app
   and let it sync.
2. Dashboard -> Remote Monitoring -> tick your row -> Download.
3. Raw Sensor Data tab -> tick PPG, Accelerometer (and IBI / Skin Temperature
   if wanted) -> CSV -> Download Data. Raw requests cover 1 to 7 days.
4. The link arrives by email and the job shows under Data Download Jobs.
   Unzip into `raw/`.

Then:

    .venv\Scripts\python analyze_ppg.py raw\<ppg file>.csv --accel raw\<accel file>.csv

Outputs in `out/`: `segments.csv` (per-burst HR, RMSSD, signal quality,
motion), `beats.csv` (inter-beat intervals), `best_segment.png`.

A real export (first one: `raw/export_2026-11-27_to_2026-11-30/`, own data)
unzips to a `README.txt`, a `manifest.csv` and one folder per data group with a
`<user_id>.csv` in each:

- `raw_imu_ppg/`: `user_id, date, ts(ns), ppg_green, ppg_red, ppg_ir`, plus
  `accX..` and `gyroX..` columns when accelerometer or gyroscope is requested.
  `ts(ns)` is Unix nanoseconds in UTC. About 1 million rows for 4 days of PPG.
- `raw_bbi_temperature/`: `user_id, date, ts(ns), bbiVal, temperature_degC`
  (beat-to-beat interval in ms, skin temperature in deg C).

`analyze_ppg.py` maps these names to the `ts`, `green`, `red`, `ir`, `x`, `y`,
`z` it works with. The link is also on the job's View Details page in the
dashboard (Data Download Jobs), so the email is not needed to fetch it.

## Files

- `sensorbio_client.py` REST client (auth, pagination, 6-hour chunking)
- `check_setup.py` verifies the key and lists users and device info
- `pull_data.py` downloads computed data to `data/`
- `pull_org.py` downloads computed data for every user in the organization to
  `data/org/` (folders named by user id, no names or emails) and writes
  `data/org/coverage.csv` saying how much data each user has
- `analyze_ppg.py` beat detection, HR, RMSSD and signal quality from raw PPG
- `make_test_ppg.py` writes synthetic PPG for testing the pipeline

## Limits to plan around

- Raw amplitudes are unfiltered arbitrary units, not calibrated values.
- Wrist PPG is unreliable during motion; use `motion_std` and `sqi` to drop bad bursts.
- The band is a general wellness device, not FDA cleared. Do not present outputs as diagnoses.
- Docs: https://developers.sensorbio.com and https://developers.sensorbio.com/sdk/
