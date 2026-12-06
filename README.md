# Alea

![Alea: the health app that shows its receipts](docs/img/hero.png)

Team 18, Hack the Waveform. A wellness app for the Sensor Bio band. It is a wellness tool, not a diagnosis: at most it
flags a candidate episode worth a second look.

![Alea, screen by screen](docs/img/screens.png)

## What it is

Alea (Latin for the die: each evening it is cast) turns a Sensor Bio band into a personal test lab you keep for years. You pick one habit. For 14 nights the
app flips a coin each evening, ON or OFF, and the band measures every night. After the last night a receipt tells you,
and only you, whether the habit moved your nights: MOVED IT, NO CLEAR CHANGE, or NOT ENOUGH NIGHTS. Then you start the
next one. Beside the trials, a twin places your habits on published studies and fills in a model of you as your
nights add up, and a sleep window proposes timing you can test the same way. Slow breathing is the one habit the band
can check live.

The health outcome: a wearer stops guessing which sleep and breathing habits help them, tries one at a time on their
own nights, and finds out from their own band whether it moved their sleep or night heart rate.

The reason to believe it: every feature carries a till receipt with the evidence behind it. Where a test was run, the
receipt gives the people it had never seen, the 95% interval and the limits. Where none was, it says what the feature
is built on. The ideas that failed stay on screen, stamped STOPPED.

## Features

| Route | What a wearer gets |
|---|---|
| `#/` | **Now**: the newest night against your own usual, and a Today band with tonight's trial coin. |
| `#/trials` | **Trials**: one habit (paced breathing before bed, in bed 45 minutes earlier, no caffeine after 2 PM, no screens in the last hour, or your own), one measure (fixed-window sleeping heart rate, beat-to-beat variation, hours asleep or sleep score), 14 coin-flip nights, one verdict receipt, and a ledger of 26 fortnights a year. Rules are shown before START; the coin order is hashed; nothing is computed before the last night. `?section=sample` is a finished trial labelled SAMPLE. |
| `#/twin` | **Twin**: "if you keep this up". Your habits on dose-response curves from published studies of other people (12 tiles, each with its paper, interval and the stamp ASSOCIATION, NOT CAUSE), a what-if slider, and your own twin, locked until about 60 nights and until it beats your own average. |
| `#/schedule` | **Your sleep window**: your own bed and wake times on a 24-hour ring, your lowest heart-rate points, a proposed window by rules printed on screen (stamped HYPOTHESIS), and one button to test it as a trial. |
| `#/breathe` | **Breathe**: a pacer, and a check of whether your heart rhythm followed it, one 30-second window at a time, from beat timing alone. Live through the phone app; otherwise a labelled REPLAY of a real band recording or SIMULATED beats. |
| `#/ask` | **Ask the receipts**: a language model writes the words; code prints a line only if every figure traces to a signed card or the wearer's own reading, otherwise WITHHELD. Live on the presenter's laptop; saved answers elsewhere, labelled PRINTED EARLIER. |
| `#/account` | **Account**: sign up with a handle and password, link your own band, sync your own nights, save your trials and breathing log. On the public site only. |
| `#/connect` | **Connect**: with your own Sensor Bio key, your browser reads your own nights straight from the Sensor Bio API. Nothing is kept once the tab closes. |
| `#/rhythm` | **Rhythm**: flags candidate irregular-rhythm episodes worth a second look. One reading is never an alert; a low score is never reassurance. |
| `#/nights`, `#/band` | **Nights** (the sleep ledger) and **Your band** (a raw export scored in your browser, never uploaded). |
| `#/lab` | **Lab**: every result with its interval, what failed (`?section=failed`), and 21 signed receipts (`?section=cards`; `&tamper=1` shows one voided). |
| `#/bench` | **More**: ten features on their own pages. Find your pace, Calm or just slow, Stage mode, Your day from your nights (alertness from a published sleep model), A card for someone who worries, Two weeks on paper, Two sensors one heart, Pocket receipt (phone camera and fingertip), Direct sensor link (a Bluetooth heart-rate sensor straight to the laptop), and A shorter flash (a stop-early rule for the band's 45-second reading, written as a C header for the band maker). Pages that open on a replay, a simulated fingertip or a sample say so. |
| `#/judge` | **Judge**: on a phone, checks the signatures of three receipts and voids one when a digit changes. |

## Results

Taken from [`features/RESULTS.md`](features/RESULTS.md) (full precision in `features/results.json`). People in the validation and final splits were never seen during development, and each finalist was run once on the final split. The personal baseline's final is different: new nights, not new people (four of its six people are from the open half; see below). Intervals are 95% bootstrap intervals over people. The final test comes first wherever one was run.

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
| Personal baseline | skill against your own plain average (all three measures) | 0.247 [0.226, 0.271] | 0.235 [0.188, 0.275] | 6 final people, one new night each / 8 val people, 68 nights | All the skill is sleep score, which is mostly the band's own formula applied to hours asleep; resting HR and HRV are no better than the plain own average. Association, not cause. The final test is small: 6 people with one new night each, so its interval is likely too narrow. |

The app shows the arousal score only as "it can flag candidate moments when your heart rate stepped up while you were still". It never calls that stress.

### The personal baseline's one-time final test (6 Dec)

The two finalists were frozen on 5 Dec (18:53 and 18:57 local; protocol frozen at 19:20). The data was pulled at
13:24 on 6 Dec, and each finalist ran once (evaluations 125 and 126) on nights that did not exist when it was frozen.
Of 58 users, 6 had a new night that could be scored, one each, all from the 18 benchmark people. The app's model
scored 0.247 [0.226, 0.271] against the person's own plain average: 0.741 [0.679, 0.814] on sleep score, given the
hours actually slept, and 0.000 on resting heart rate and on HRV. 0.833 [0.611, 1.000] of the 18 new readings fell
inside the 80% range. This agrees with validation, but 6 people with one night each is a small test. Four of the six
were from the open half, whose earlier nights the developers could see; the scored night was new for all six. No
signed card has been minted for this result yet. Source: `appdata/twin_final.json`, `appdata/twin_final_REPORT.md`.

This is why the Twin screen keeps the personal twin locked: for heart measures it adds nothing to your own average yet.

### Features built on other evidence

These carry their own receipts in the app. None of them is a sealed result like the table above.

- **Trials engine**, on simulated trials (`webapp/data/trials_calibration.json`, made by
  `features/tests/test_trials_engine.mjs`): over 16,000 simulated trials where the habit did nothing, it stamped
  MOVED IT on 1.4%; the hardest case (ON nights dropped on bad days) reached 3.5%, under the rule's 5%. In the everyday
  case (10% of nights missing, 5% not followed) it catches a change of 2.47 of the wearer's own night-to-night
  spreads 4 times in 5, about 3.4 bpm on the presenter's fixed-window heart rate, and about 13% of trials end NOT
  ENOUGH NIGHTS. No real 14-night trial has finished yet.
- **Twin curves**: published studies of other people, measured on their own devices, not this band. Every tile is
  stamped FROM STUDIES OF OTHER PEOPLE. ASSOCIATION, NOT CAUSE. NOT A PREDICTION FOR YOU. The 60-night unlock is the
  team's plan, not a measured figure.
- **Sleep window**: descriptive figures from the wearer's own nights and a proposal by printed rules, stamped
  HYPOTHESIS until a trial tests it.
- **Ask the receipts**: the figure checker passes 21 of 21 tests (`features/tests/test_ask_verifier.py`). It checks that
  a figure is in the source it cites, not that it is attached to the right measure there.
- **Accounts**: 86 checks pass against a stand-in Sensor Bio API (`features/tests/test_accounts.mjs`), including
  attacks on other people's band ids, forged and expired sessions, and races. Accounts and Connect have not yet run
  against the real API with a real key; Connect was checked with a mock API and a dummy key.
- **More**: Pocket receipt and Direct sensor link were run on simulated input, a fake camera and a mock Bluetooth
  device. A shorter flash was worked out on one wearer's readings. Alertness uses a published three-process sleep
  model on the wearer's own nights.

## What failed and was left out

- **Night breathing-events screen** (the idea we started with). It was stopped by a go/no-go rule written before any result: it needed 0.65 on the open split and the reference method reached 0.58 [0.35, 0.81] on 30 people (21 with a high breathing-events index, 9 with a low one). The app has no such screen.
- **Nightly forecast of heart measures.** Resting HR and HRV skill was 0.000 beyond a person's own average on sealed validation (8 people, 68 nights) and again on the one-time final test (6 people, one new night each), so the app does not forecast them.
- **Recovering missed beats from the raw optical signal.** It added 0.029 of the true intervals over simple gap-filling against a required 0.05, and our simulation of the band's gaps covered 0.631 of a sleeping reading against the real band's 0.752. It was stopped in open development, before any sealed test.
- **Short nights and resting heart rate.** The band's own resting HR rose on short nights (8 people, p 0.0005) but not over a matched window of each night (p 0.3943). The app does not show it as a finding.

All four are on the app's Lab screen (`#/lab?section=failed`), stamped STOPPED.

## How the Sensor Bio platform is used

- **REST API** (`api.sensorbio.com`, HTTP/2): `/v1/biometrics` (5-minute heart rate, HRV, breathing), `/v1/sleep`, `/v1/sleep/details/day`, `/v1/scores`, `/v1/steps` and `/v1/activities`. Three routes in: the laptop's Sync button through `webapp/server.py`; the public site's account sync through Vercel functions (`webapp/vercel/api/`), which read only the signed-in account's own band id; and Connect, where the visitor's own browser calls the API directly with their own key (the API allows cross-origin reads; the key goes only in the `Authorization` header).
- **Raw data export** from the dashboard: beat-to-beat intervals and skin temperature (`raw_bbi_temperature`) and the 50 Hz optical signal (`raw_imu_ppg`). Every reading the app scores is a 45-second burst of the band's own intervals, cut and scored the way the research benchmarks did it.
- **Phone SDK** (SensorBioSDK 7.0.0, iOS): the band streams beat intervals live only through the SDK, during a recording the app starts. The phone app in `app/ios/` relays them to the laptop once a second for the live breathing check. Its first build on a Mac is on demo day (`app/ios/SPEC/MAC_DAY.md`). Its account door on the public site is switched off: the SDK token endpoint takes no user, so a token handed to any signed-in account would let a visitor sign in as any user in the organisation (`app/ios/SPEC/ACCOUNTS.md`).

## The public site and accounts

The public site is https://even-keel-nine.vercel.app . Signed out, it shows the presenter's band as the demo wearer,
labelled as such. `#/judge` is the page the QR code on the judge handout opens.

- **Sign up** with a handle and a password. No email and no name are asked for.
- **Link a band** in one of two ways. (a) A claim code: 12 characters from an HMAC of the band's user id, handed to the
  wearer in person (`webapp/tools/claim_codes.py`). Wrong codes lock after 6 tries an hour. (b) Your own Sensor Bio
  key, which reads with your own key and reserves nothing.
- **Stored**: every file in a private Vercel Blob store, sealed with AES-256-GCM, with names blinded by HMAC. No key,
  hash or full user id is ever sent back to the browser.
- **Delete** removes the account; the handle can no longer sign in.

Server code: `webapp/vercel/` (`api/`, `lib/`, `vercel.json`, `ENV.md`). Secrets are set with
`pwsh -File webapp/vercel/set_env.ps1` (PowerShell 7; prints names only). Claim codes:
`python webapp/tools/claim_codes.py --secret-file <claim secret file> <user ids>`. Local development with a mock
Sensor Bio API: `node webapp/tools/accounts_dev.mjs` (app on http://127.0.0.1:8786/#/account, mock API on 8787). The
static site is built by `webapp/tools/build_public.py` (add `--accounts` when the account functions are deployed with
it); the build fails if a copy holds an email, a drive path, key material or a token.

## How the research was run

1. Six research tracks and 54 candidate methods, written by about 70 AI worker agents under one harness (`research/sbr`). Every method was frozen before it met sealed data.
2. Splits are by person. 49 sealed validation runs, then 13 one-time final runs on people never seen in development, and on 6 Dec two more for the personal baseline, on nights that did not exist when it was frozen. Every step went into a ledger (965 entries before the 6 Dec final).
3. Stop rules were written down before results existed, and one whole line of work was stopped by its own rule.
4. A separate verifier agent, which did not build the method, tried to break every finalist before its final test. For the personal baseline we found no record of that check (`appdata/twin_final_REPORT.md`, "Not verified").
5. The winners are packaged in `features/` (Python and plain JavaScript, with parity tests). Their numbers are on 21 cards signed with the team's own Ed25519 key (`00435a6f8c8f74bb`), which the browser checks. It is the team's receipt that nothing was edited after signing: the team holds the key and there is no trusted clock, so it is not an outside audit.

## Repository map

| Path | What it is |
|---|---|
| `webapp/` | The Alea app: `index.html`, `js/screens/` (Now, Trials, Twin, Schedule, Breathe, Rhythm, Nights, Your band, Lab, More, Ask, Account, Connect, Judge), `js/trials/` (the trial engine), `js/schedule/`, `js/visitor/` (Connect), `js/account/`, `js/sb/` (a byte-identical copy of `features/js/`), `data/` (the receipts the screens read; see `data/SCHEMA.md`), `server.py`, `ask_backend.py`, `run_demo.ps1`, `REHEARSAL.md`, `DESIGN.md` |
| `webapp/vercel/` | The public site's account functions and settings |
| `webapp/proto/` | The More pages (`manifest.json`), the judge handout, the backup deck and the projector loop |
| `webapp/tools/` | `build_public.py`, `claim_codes.py`, `accounts_dev.mjs`, `sb_mock_api.py`, the Bluetooth bridge and probe, the stand-in phone, the film (`film/`) |
| `features/` | The packaged methods (`python/sbfeatures`, `js/`), their tests, `RESULTS.md`, `results.json`, `CARDS.md` |
| `research/` | The research harness (`sbr`), its spec and the frozen protocols |
| `appdata/` | Evidence files the app reads: privacy study, signed cards, long view, nightly evidence, Export Lab receipt, the stopped beat-recovery track, the twin final (`twin_final.json`) |
| `app/ios/` | The phone app (Swift, SensorBioSDK 7.0.0) and its spec. The SDK's own documents are not in the repository: `app/ios/SPEC/FETCH_SDK_DOCS.md` fetches them. |
| `*.py` at the root | REST client and pull scripts (`sensorbio_client.py`, `pull_data.py`, `pull_org.py`, `check_setup.py`), raw-signal tools (`analyze_ppg.py`, `make_test_ppg.py`), the earlier `engine.py` (replaced by `features/`) |
| `docs/` | `SENSORBIO_NOTES.md` (the Sensor Bio API, export and SDK, as found during the hackathon) and the README images |
| `ARCHITECTURE.md` | One page and one diagram showing how data goes from the band to the screen |
| `SUBMISSION/` | Devpost text, pitch slides (`slides/`, offline copy `slides/present.html`) and their script, Q&A, checklist, gallery, the demo film and the short (`media/`) |
| `gemini/` | Drafts and simulated reviews written by another AI model, kept for the record (not checked; `SUBMISSION/` and this page are) |

## Run it

```
pip install -r requirements.txt
python webapp\server.py
```

Then open http://127.0.0.1:8770/ in Chrome or Edge (only Node 22 and Chrome 158 were checked). For the pitch setup with the phone, use `powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1` (see `webapp/REHEARSAL.md`). Ask the receipts answers live only from this server; elsewhere it shows saved answers.

The screens read `webapp/data/state.json`, which is built from the wearer's own band data by `webapp/build_state.py` and is kept out of the repository. Without that file the app opens on "The data did not load". On the public site, sign in and link a band, or use Connect with your own key.

Tests that run from a fresh clone (from the `features` folder):

```
node tests\test_cards.mjs            # 21 signed cards verify; any edit makes verification fail
node tests\test_hostile.mjs          # invalid-input defects stay fixed
python tests\test_nightly.py         # night metrics on synthetic inputs
node tests\test_trials_engine.mjs    # the trial engine on simulated trials; writes webapp/data/trials_calibration.json
python tests\test_ask_verifier.py    # Ask: untraced figures and banned claims are withheld (21 tests)
node tests\test_accounts.mjs         # accounts against a mock Sensor Bio API with fake keys (86 checks)
```

Known: since the personal baseline's final test, `test_cards.mjs` reports one failed check, "results.json numbers
equal the card numbers (44 compared, 4 differ)". The four are that feature's final numbers, which have no signed card
yet. Every card still verifies, and every tamper still voids.

`node features\tests\test_visitor_state.mjs` (Connect builds the same state as the server) needs the presenter's merged pull. The parity tests (`parity_frozen.py`, `parity_js.mjs`, `parity_rhythm_js.mjs`, `test_exportlab.mjs`) need the frozen candidates and research data, which stay off the repository. See `features/README.md`.

## Data rules

- No raw data in the repository. The wearer's readings (`webapp/data/state.json`), raw exports, other wearers' data, keys and `.env` are git-ignored. The only CSV shipped is a synthetic sample (`synthetic-sample`, no person's data).
- Accounts store no email and no name. Stored files are sealed; a deleted account cannot sign in again. Connect keeps nothing on any server.
- Wellness, not diagnosis. The app says "flags a candidate episode", "worth a second look" and "off your usual range". It never says "detects" or "diagnoses", and a low score is never reassurance.
- Simulated or replayed beats are always labelled SIMULATED or REPLAY on screen; sample trials are labelled SAMPLE.
