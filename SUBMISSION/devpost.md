# Alea (Team 18)

Alea (Latin for the die) turns a Sensor Bio band into a personal test lab you keep for years. Pick one habit, and for 14 nights a
coin decides ON or OFF while the band measures your sleep and night heart rate. Then a receipt says whether the habit
moved them. Every claim carries its evidence, and the ideas that failed stay on screen. The trial engine is checked on
16,000 simulated trials; no real trial has finished yet.

## Inspiration

Every wearable hands out the same advice: breathe slowly, cut late caffeine, go to bed earlier. None of them tells you
whether that advice works for you. They show a score, but not whether the method behind it ever held up. We wanted an
app a person could live with for a year: one that helps them try habits one at a time, tells them honestly what
moved, and shows its working.

## What it does

**The product loop.** You sign in with your own account and link your own band (a claim code, or your own Sensor
Bio key). You pick one habit. For 14 nights
the app flips a coin each evening, and the band measures every night. After the last night you get a verdict receipt
for you alone: MOVED IT, NO CLEAR CHANGE, or NOT ENOUGH NIGHTS. You keep what worked, drop what did not, and start the
next one. A year holds 26 fortnights, and the ledger keeps them all. Meanwhile the twin shows where your habits sit on
published studies of other people, to pick what to test next. A personal model of you stays locked until about 60
nights and must beat your own average.

**The health outcome, in one sentence:** a wearer stops guessing which sleep and breathing habits help them, tries
one at a time on their own nights, and finds out from their own band whether it moved their sleep or night heart rate.

Each screen in one line:

- **Now** (`#/`): your newest night against your own usual, with a Today band that shows tonight's coin.
- **Trials** (`#/trials`): pick one of five habits (paced breathing before bed, in bed 45 minutes earlier, no caffeine
  after 2 PM, no screens in the last hour, or your own) and one of four measures. The rules show before you start,
  the coin order is hashed, and nothing is computed before the last night.
- **Twin** (`#/twin`): "if you keep this up". Your hours asleep, the time you fall asleep, regularity and steps sit on dose-response
  curves from published studies of other people, with a what-if slider. Your personal twin stays locked until about
  60 nights and must beat your own average.
- **Your sleep window** (`#/schedule`): your own sleep timing on a 24-hour ring, a proposed window by rules printed on
  screen, and one button to test it as a trial.
- **Breathe** (`#/breathe`): breathe with a pacer while the band's beat timing shows whether your heart rhythm
  followed it, one 30-second window at a time, built to take live beats from the band through our phone app. Nobody has
  recorded paced breathing on the band yet: the check was tested on one public study.
- **Ask the receipts** (`#/ask`): ask a question. A language model writes the words, and code prints a line only if
  every figure in it traces to a signed card or your own reading. Otherwise the line prints as WITHHELD. New
  questions run on the demo laptop; the public site offers answers printed earlier, labelled so.
- **Account** (`#/account`) and **Connect** (`#/connect`): your own handle and password, your own band and nights.
  With a Sensor Bio key you can also see your own nights with no account at all.
- **Rhythm** (`#/rhythm`): flags candidate irregular-rhythm episodes worth a second look. One reading is never an
  alert, and a low score is never reassurance.
- **Nights** and **Your band**: the sleep ledger, and a raw export scored in your browser, never uploaded.
- **Lab** (`#/lab`): every result with its interval, everything that failed, and 21 receipts signed with the team's
  key. Change one digit and the receipt prints VOID.
- **More** (`#/bench`): ten more features, each on its own page. Find your pace, Calm or just slow, Stage mode,
  Your day from your nights (alertness hour by hour from a published sleep model), A card for someone who worries,
  Two weeks on paper, Two sensors one heart, Pocket receipt (a phone camera and a fingertip), Direct sensor link
  (a Bluetooth heart-rate sensor straight to the laptop), and A shorter flash (a stop-early rule for the band's
  45-second reading, written out as a C header for the band maker).
- **Judge** (`#/judge`): on your own phone, check the signatures of three receipts, then change one digit and watch
  it void.

## How we built it

**Sensor Bio surfaces, all three:**

- **REST API** (`api.sensorbio.com`): `/v1/sleep`, `/v1/sleep/details/day`, `/v1/scores`, `/v1/biometrics` (5-minute
  heart rate, HRV and breathing), `/v1/steps` and `/v1/activities`. The laptop's Sync button, the accounts' sync, and
  Connect (where the visitor's own browser calls the API directly) all use it.
- **Raw data export** from the dashboard: beat-to-beat intervals with skin temperature, and the 50 Hz optical
  signal. Every reading the app scores is a 45-second burst of the band's own intervals.
- **Phone SDK** (SensorBioSDK 7.0.0, iOS): the band streams live beat intervals only through the SDK. Our Swift app
  relays them to the laptop once a second for the live breathing check. Its first build on a Mac is on demo day.

**The research harness.** About 70 AI worker agents wrote 54 candidate methods across six tracks under one harness.
Every method was frozen before it met sealed data, and splits were by person. There were 49 sealed validation runs
and 13 one-time final tests, with stop rules written first. On demo day the personal baseline had its own final test,
on nights that did not exist when it was frozen. A separate verifier agent tried to break each finalist before its
final test; for the personal baseline we found no record of that check. The winners
are packaged in Python and plain JavaScript with parity tests, and their numbers sit on 21 cards signed with the
team's Ed25519 key, which the browser checks.

**Accounts.** The public site runs on Vercel. You sign up with a handle and a password, with no email and no name.
You link your band with a claim code we hand you in person, or with your own Sensor Bio key. Every stored file is
sealed with AES-256-GCM and its name is blinded, in a private Vercel Blob store. The server reads the API only with
your session's own band id. Signed out, the site shows the presenter's band as the demo wearer, and says so. The
phone-app door is switched off: a token from Sensor Bio's SDK endpoint is not bound to one user, so handing one to any
signed-in account would let a visitor sign in as anyone in the organisation.

**Trials engine.** The coin is flipped in blocks of four (two ON, two OFF), so the arms stay balanced. The order is
fixed and hashed at START, and checked again on every receipt. After the last night the engine compares the medians
of ON and OFF nights, with a 90% resampling interval and an exact permutation test over all 432 orders the coin could
have made. MOVED IT needs at least 5 usable nights in each arm, an interval clear of zero, and p at or below 0.05.

## What held up and what failed

Final test where one was run, on people the method had never seen, with 95% intervals over people.

- **Pacer check** (30-second window): 0.863 [0.728, 0.987] of paced breathing recognized, 8 people from one public
  ECG study. The pre-registered primary, 20-second windows: 0.753 [0.544, 0.918]. It also passes about a quarter of
  people whose heart rhythm naturally swings near six a minute. Nobody has recorded paced breathing on the band yet.
- **Breathing rate** at slow rates: off by 0.873 [0.485, 1.378] breaths a minute (23 slow breathers), and about 3 a
  minute off overall (3.182 [2.507, 3.911]). Public recordings, not the band.
- **Irregular rhythm**: on public ECG degraded to look like the band, 0.619 [0.319, 0.903] of AF-like bursts flagged
  (62 people), down from 0.815 [0.701, 0.921] on validation. It has never seen a real AF case on the band.
- **Arousal step score**: 0.573 [0.482, 0.665] stress against rest (18 people), down from 0.694. Weak. The app only
  says it can flag candidate moments when your heart rate stepped up while you were still.
- **Personal baseline**: on its one-time final test, 6 people with one new night each, skill over their own plain
  average was 0.247 [0.226, 0.271] (validation 0.235 [0.188, 0.275], 8 people, 68 nights). All of it is sleep score,
  given the hours slept. For resting heart rate and HRV it was 0.000, no better than the plain average. The scored
  night was new for all six, but four of them had earlier nights the developers could see. The test is small, so
  its interval is likely too narrow.
- **Privacy**: sharing each night only as its change from your own average cut re-identification from 7 of 8 people
  to 1 of 8 (chance is 1 of 8). With so few people the true rate could still be about one in two, so it means harder
  to pick out, not anonymous.
- **Trials engine**, on simulated trials only: over 16,000 simulated trials where the habit did nothing, it stamped
  MOVED IT on 1.4%. The hardest case, ON nights dropped on bad days, reached 3.5%, under the 5% the rule allows. It
  catches a change of 2.47 of the wearer's own night-to-night spreads 4 times in 5, and about 13% of trials end NOT
  ENOUGH NIGHTS. No real trial has finished yet.
- **Accounts**: 86 automated checks pass against a stand-in Sensor Bio API, including attacks on other people's band
  ids, forged sessions and races. The review fixed a sign-up race, a crash on bad cookies and a way to block someone
  else's claim, and closed the phone-app door. Not yet run against the real API with a real key.
- **Ask the receipts**: the figure checker passes 21 of 21 tests. It checks that a figure is in the source it cites, not
  that it is attached to the right measure.
- **Stopped by our own rules**: the night breathing-events screen we came to build reached 0.58 [0.35, 0.81] on
  open development data against the 0.65 it needed (30 people). Forecasting heart measures had no skill beyond your
  own average. Recovering missed beats from the raw optical signal added 0.029 against a required 0.05. All three are
  on the Lab screen, stamped STOPPED.

## Challenges

- The band streams live beats only through the phone SDK, and our phone app meets a Mac for the first time on demo
  day. Everything live has a labelled replay behind it.
- Positive cases for paced breathing and AF do not exist on the band yet, so those results come from public
  recordings, and every receipt says so.
- Accounts that read a real band are a security problem before they are a feature. The review found a door that
  would have let any visitor sign in as any user, and we closed it.
- Writing a trial engine that cannot peek. It computes nothing until the last night.

## What we are proud of

- A product loop a person can run all year, where the verdict is about them, not about an average person.
- We stopped the feature we came to build, by a rule written before we saw a result, and we show it.
- A language model that is not allowed to say a number it cannot trace.
- A judge can check our receipts on their own phone, and void one with a single digit.

## What we learned

- The band's export stamps beat times in packets of five. Undoing that brings them to within about 1.4 ms (asleep)
  and 2.0 ms (awake) of the band's own optical pulse, against about 35 ms as delivered.
- The band's resting heart rate rose on short nights (8 people, p 0.0005) but not over a matched window of each night
  (p 0.3943). So we measure the same fixed window every night.
- Most of a "personal forecast" of sleep score is the hours you slept. The honest twin is a slow one.

## What is next

Run real 14-night trials with wearers and publish the ledger. Record paced breathing on the band itself. Unlock the
personal twin when a wearer reaches about 60 nights and it beats their own average. Open the phone-app door once
Sensor Bio can bind an SDK token to one user. Take the shorter flash to the band maker.

## Built with

Sensor Bio REST API, Sensor Bio raw data export, SensorBioSDK 7.0.0 (iOS), Swift, SwiftUI, Python, NumPy, SciPy,
pandas, LightGBM, JavaScript (ES modules), Node.js, Web Workers, WebCrypto (Ed25519), Web Bluetooth, Vercel
Functions, Vercel Blob, AES-256-GCM, Claude Haiku (Ask the receipts), server-sent events, HTML, CSS.

*Alea is a wellness tool, not a diagnosis. At most it flags a candidate episode worth a second look.*

---

## Paste into Devpost's fields

- **Project name:** Alea
- **Team number:** 18
- **Tagline:** Each evening the die is cast: ON or OFF. Test one habit at a time on your own band, and a receipt tells you if it worked for you.
- **Try it out:**
  - https://even-keel-nine.vercel.app
  - https://github.com/AshmeetC/even-keel
- **Video (optional):** the pitch is given live with slides. If you want one on the page anyway, upload
  `SUBMISSION/media/evenkeel_demo.mp4` (83 seconds) to YouTube and paste its link.
- **Slides:** `SUBMISSION/slides/even_keel_pitch.pdf` can be uploaded as a file if Devpost offers the field.
- **Image gallery, in this order** (files in `SUBMISSION/gallery/`; thumbnail `cover.png`):

| # | File | Caption |
|---|---|---|
| 1 | `01_trials.png` | One habit, 14 nights, a coin each evening. |
| 2 | `02_breathing_check.png` | Breathe with the pacer. Six windows, one verdict. |
| 3 | `03_sleep_window.png` | Your sleep window, drawn from your own nights. |
| 4 | `04_twin.png` | Drag a habit. See what studies of others found. |
| 5 | `05_ask.png` | Ask. It refuses what the band cannot know. |
| 6 | `06_night_card.png` | Your newest night, set against your own usual. |
| 7 | `07_receipt.png` | Claims come with receipts. Tap one for the evidence. |
| 8 | `08_signed_cards.png` | Change one digit and the signed card prints VOID. |
| 9 | `09_stopped.png` | Ideas that failed stay on screen, stamped STOPPED. |
| 10 | `10_research_path.png` | 54 methods, 49 sealed validation runs, 13 final tests. |

Image 1 shows the app's SAMPLE trial (made-up nights, labelled SAMPLE on screen). Image 2 shows simulated beats
(labelled SIMULATED) beside a replay of a real band recording (labelled REPLAY). Image 5 is a saved answer, labelled
"Printed earlier".