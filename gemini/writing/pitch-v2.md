# Even Keel — 3-Minute Pitch Script (v2)

**Format:** 180 seconds total · Windows laptop on 1440×900 projector (`http://127.0.0.1:8770/`) · iOS phone app streaming live heartbeats from the Sensor Bio band over Personal Hotspot (`Link: LIVE`)
**Pace:** ~140 spoken words per minute (~385 spoken words total, leaving ~15 seconds for live breath watching and a judge's edit)
**Tone:** Dry, warm by restraint, never scolding, never sad. Every feeling comes from a real person's real data and a real number with its interval.

---

## Pre-Flight Setup (5 Minutes Before Stage)

1. **Phone & Band:** Teammate A wears the Sensor Bio band snugly on a still forearm. Phone Personal Hotspot is on, laptop is joined, `Link` on the iOS app reads **`LIVE`**, and the band's open-ended recording is streaming beats (`POST /api/live/push` -> laptop SSE).
2. **Browser Tabs on `http://127.0.0.1:8770/` (opened once so modules and local fonts are warm):**
   - **Tab 1 (Primary app):** `http://127.0.0.1:8770/#/?night=latest` (full-screen real-night card; top nav reaches `#/`, `#/breathe`, `#/rhythm`, `#/nights`, `#/band`, `#/lab`, `#/bench`).
   - **Tab 2 (Stage Mode):** `http://127.0.0.1:8770/proto/stage/?source=live&state=running` (verify with `?rehearse=1` before stepping up, then remove `&rehearse=1`).
     - *Timing choice for Stage Mode:* Because a full 6-window live session takes 3:00 in real time, either **(a) Pre-started live finish** — Teammate A starts breathing at 6/min on Tab 2 about 2:00 before stepping up so Window 6 seals and stamps the final verdict live at `0:50` — or **(b) Live Window 1 seal** — start on stage at `0:20` and watch Window 1 seal live at `0:50`. Both fit the exact lines below.
3. **One-Click Jump Bar:** `#/?night=latest` · `/proto/stage/?source=live&state=running` · `#/breathe?source=live&rate=6` · `#/rhythm?reading=2033` · `#/nights?section=last` · `#/lab?section=failed` · `#/lab?section=privacy` · `#/lab?section=cards` · `#/band?sample=1` · `#/bench`

---

## The 3-Minute Script (Timed to the Second)

### [0:00–0:20] Beat 1 — A Real Night, Read Back Plainly
- **On screen (`0:00–0:15`):** `http://127.0.0.1:8770/#/?night=latest`
  - Full-screen poster card for Sunday, Nov 29: **`Sunday. Slept 4.1 h. Not off your usual range.`** (`0 of 5 night measures moved`; `5.3 h short of the 7 h reference line over the last 7 recorded nights`; rubber stamp **`NOT AN ALL-CLEAR`**; **`That is all we are allowed to say.`**; slip footer: *"We say what moved, not why. Only you know why."*).
- **On screen (`0:15–0:20`):** Click **`Now`** (`http://127.0.0.1:8770/#/`) — revealing the two-week thermal relief map (`Nov 19` to `Dec 4`, unworn days left as unscolded blank paper).
- **Say (~37 words):**
  > "Sunday. Slept 4.1 hours. Zero of five night measures moved. Five point three hours short of a seven-hour reference line across seven nights. *That is all we are allowed to say.* Even Keel: the wellness app that shows its receipts."
- **Fallback (if `state.json` was freshly synced before stage):** Read the exact weekday, `hours_asleep`, `off_usual_text`, and `debt_7d_h` on `#/?night=latest` verbatim. If live REST sync fails right before stage, keep the saved timestamp visible and say: *"Venue Wi-Fi blocked sync just now, so Even Keel shows the exact timestamp of the last recorded night instead of pretending it is today."*

---

### [0:20–0:58] Beat 2 — The Live Breathing Check, Stamped Whichever Way It Falls
- **On screen (`0:20–0:58`):** Switch to Tab 2 — `http://127.0.0.1:8770/proto/stage/?source=live&state=running` *(In-app equivalent: `http://127.0.0.1:8770/#/breathe?source=live&rate=6`.)*
  - Room-size blue water pacer (`6 breaths a minute`), live beats arriving from Teammate A's wrist via our iPhone app (`Link: LIVE`), six 30-second window blocks filling as `pacer_score` runs in plain JavaScript against `0.187` (`4 of 6` for the strict call).
- **Say (`0:20–0:31`, ~24 words):**
  > "Live from the Sensor Bio band through our iPhone app. If it stamps *NOT THIS TIME*, it is right, and I will read it aloud."
- **Live beat (`0:31–0:41`, 10 seconds of quiet breathing):** Presenter pauses while Teammate A breathes with the water and the active window seals (gold block if in step; black if off-pace; or the final verdict stamps `YOUR HEARTBEAT FOLLOWED THE PACER.` / `NOT THIS TIME.` with its receipt printing out).
- **Say (`0:41–0:58`, ~45 words):**
  - *If the window/session passes:*
    > "In step — measured from heartbeat gaps, never a claim about calm or anxiety."
  - *If stage nerves miss the window or stamp `NOT THIS TIME`:*
    > "Not this time — stage nerves broke the rhythm, and it refused to fake a badge."
  - *Continue either way:*
    > "On public ECGs, 30-second sensitivity was 86.3% — interval 72.8% to 98.7%, across eight paced people — with 2.7% wrong-rate flags (1.0% to 6.6%) and no formal paced study on this band yet."
- **Fallback (if Bluetooth or hotspot drops mid-beat):** Tap key **`2`** (real band `Replay`) or **`3`** + **`X`** (10× `Simulated` following, clearly chipped **`SIMULATED`**) — or jump to `http://127.0.0.1:8770/proto/stage/?source=sim&state=done` — and say: *"The hotspot dropped the relay just now, so I am running the same JavaScript check on a clearly labelled simulated stream — while our phone app keeps running live offline in Teammate A's hand."*

---

### [0:58–1:20] Beat 3 — Restraint on Rhythm and Nights
- **On screen (`0:58–1:12`):** Switch back to Tab 1 and click **`Rhythm`** -> `http://127.0.0.1:8770/#/rhythm?reading=2033`
  - Headline **`Nothing that needs a second look`**, slip showing `2` of `2,675` worn readings (`2,680` total) above the `1-in-2,000` unseen-wearer line (`1.276`), `1.3` expected by chance, `75 hours` apart; *"One reading alone is never an alert. A quiet field is not an all-clear."*
- **On screen (`1:12–1:20`):** Click **`Nights`** -> `http://127.0.0.1:8770/#/nights?section=last`
  - Fixed `0.5–4.0 h` night heart rate beside the band's resting figure, plus sleep ledger and provisional long view.
- **Say (~48 words):**
  > "Across 2,675 worn readings, two crossed our one-in-2,000 irregular-rhythm line, 75 hours apart. Ours refuses a 3 a.m. alert on one blip, prints final AF-like flagging at 61.9% — interval 31.9% to 90.3% — on degraded ECGs with zero real cases on this band, and on Nights adds a fixed-window check."
- **Fallback (if `#/rhythm` is slow to render):** Jump straight to `#/lab?section=failed` and open the `rhythm` receipt from the Lab wall in Q&A.

---

### [1:20–1:58] Beat 4 — The Feature We Killed, and Why Privacy Matters
- **On screen (`1:20–1:39`):** Click **`Lab`** -> `http://127.0.0.1:8770/#/lab?section=failed`
  - Full-width **`STOPPED`** receipt for **Night breathing-events screen** headed **`We wanted this one to work.`** (`0.58 [0.35, 0.81]` vs pre-registered `0.65` rule; `21` severe vs `9` clear; *"The range includes a coin flip."*). Below it: **`STOPPED`** heart-measure forecasting (`0.000 [0.000, 0.000]`) and optical missed-beat recovery (`+0.029` vs `+0.05` required).
- **On screen (`1:39–1:58`):** Click **`The privacy study`** -> `http://127.0.0.1:8770/#/lab?section=privacy`
  - Raw nights `7 of 8` (`0.47–1.00`) dropping to `1 of 8` (`0.00–0.53`, chance `1 of 8`) when sharing only change from your own running average, with `96% [93%, 99%]` off-usual flag agreement.
- **Say (~72 words):**
  > "Across 54 candidates, 49 validations, and 13 final tests on 50 bands, this is what we wanted most: a night breathing-events screen. Our pre-registered rule required 0.65 AUROC. It hit 0.58 — interval 0.35 to 0.81, including a coin flip — so we stopped. That is the screen we are proudest of not building.
  >
  > Raw nights fingerprint you: 94% (81%–100%, eight people). Sharing only change from your own average cut our best attacker from 7 of 8 (0.47–1.00) to 1 of 8 (0.00–0.53), keeping 96% of flags (93%–99%): harder to pick out, not anonymous."
- **Fallback (none needed — local static JSON):** All numbers load from `evidence.json`, `beats_stopped.json`, and `privacy.json`.

---

### [1:58–2:26] Beat 5 — The Receipt That Voids Itself When a Judge Edits It
- **On screen (`1:58–2:26`):** Click **`Signed cards`** -> `http://127.0.0.1:8770/#/lab?section=cards`
  - `21 of 21 signatures check out in this browser` against pinned Ed25519 key `00435a6f8c8f74bb`, with clickable digits and **`Edit this receipt`**.
- **Say (`1:58–2:10`, ~28 words):**
  > "Every slide asks you to trust a number. Break ours. Twenty-one receipts are Ed25519-signed from our ledger and checked live in this browser. Pick a digit — make us look better."
- **Interactive moment (`2:10–2:16`, 6 seconds):** Click the judge's chosen digit (or **`Edit this receipt`**). Red **`VOID`** slams across the slip in milliseconds (`Signature does not match`). Click **`Restore the digit`**.
- **Say (`2:16–2:26`, ~22 words):**
  > "One digit changed, and it voids itself in milliseconds. Signed with our own key: proves no edits after signing, not that the result is right."
- **Fallback (if no judge picks a digit, or if WebCrypto Ed25519 is unavailable):** Click **`Edit this receipt`** yourself — one click bumps the last digit and slams `VOID`. If Ed25519 is unsupported, open `http://127.0.0.1:8770/#/lab?section=cards&verify=unsupported` and say: *"When a browser cannot check Ed25519, Even Keel refuses to show a green check and marks every card unverified."*

---

### [2:26–2:51] Beat 6 — Your Own Band and the Bench of Labelled Prototypes
- **On screen (`2:26–2:34`):** Click **`Your band`** -> `http://127.0.0.1:8770/#/band?sample=1`
  - Browser-local Export Lab scoring the clearly labelled synthetic sample (`0` bytes uploaded, live request counter).
- **On screen (`2:34–2:51`):** Click **`Bench`** -> `http://127.0.0.1:8770/#/bench`
  - Header **`ON THE BENCH. NOT YET TESTED. THAT IS WHY IT IS HERE.`** beside **`0 of 15 tested on people they have never seen`** (8 `PROTOTYPE`, 7 `STUDY`).
- **Say (~41 words):**
  > "On *Your band*, drop any raw CSV — this browser scores 2,680 readings in under three seconds, zero bytes uploaded.
  >
  > Everything unfinished sits on *The Bench*: 15 prototypes and studies — zero tested on unseen people. A firmware duty-cycle header (`-22%` LED time), webcam-band matching, pulse-size check, change-only Trust Card — each stamped *PROTOTYPE* with what testing takes."
- **Fallback (if `#/band?sample=1` worker pauses >2 s):** Go straight to `#/bench` at `2:26` and point to tile 05 (`Try it with your own band`) while delivering the same line.

---

### [2:51–3:00] Close
- **On screen (`2:51–3:00`):** Click **`Now`** (`http://127.0.0.1:8770/#/`) — warm bone paper, thermal relief map, receipt resting on the blank sea. Pause one beat.
- **Say (~14 words, slow and steady):**
  > "We would rather tell you three true things than ten comforting ones. Even Keel."

---

## Full Destination & URL Map

| Destination | Exact URL (on `http://127.0.0.1:8770`) | Role in Pitch / Q&A |
|---|---|---|
| **Now (Night Card)** | `#/?night=latest` | Beat 1 opening (`0:00–0:15`): Sunday Nov 29 read back plainly |
| **Now (Map + Morning)** | `#/` (and `#/?asof=night` for Replayed Nov 30) | Beat 1 (`0:15–0:20`) & Close (`2:51–3:00`) |
| **Stage Mode** | `/proto/stage/?source=live&state=running` | Beat 2 (`0:20–0:58`): room-size live breathing check |
| **Breathe (App)** | `#/breathe?source=live&rate=6` | Full in-app breathing coach with log & receipts (Q&A / backup) |
| **Rhythm** | `#/rhythm?reading=2033` | Beat 3 (`0:58–1:12`): 2 of 2,675 worn readings, 75 h apart, persistence rule |
| **Nights** | `#/nights?section=last` (`ledger`, `longview`, `test`) | Beat 3 (`1:12–1:20`): fixed 0.5–4.0 h window, sleep tab, provisional curves |
| **Lab — Failed** | `#/lab?section=failed` | Beat 4 (`1:20–1:39`): Night breathing `STOPPED` (`0.58`), heart forecast (`0.000`), beats (`+0.029`) |
| **Lab — Privacy** | `#/lab?section=privacy` (and `signature`) | Beat 4 (`1:39–1:58`): `7 of 8 -> 1 of 8` (`0.00–0.53`), `96%` flags |
| **Lab — Signed Cards** | `#/lab?section=cards` (`?tamper=1`) | Beat 5 (`1:58–2:26`): 21 Ed25519 receipts, judge edit slams `VOID` |
| **Your band** | `#/band` (and `#/band?sample=1`) | Beat 6 (`2:26–2:34`): local Web Worker scoring, 0 bytes uploaded |
| **Bench** | `#/bench` (`?pitch=1`, `?open=dutycycle`) | Beat 6 (`2:34–2:51`): 15 labelled untested prototypes & studies (`0 of 15`) |

---

## Complete Fallback Version: When the Phone Link Fails Entirely

Use this version if the iOS build cannot stream, the band loses Bluetooth, or the hotspot/LAN relay is blocked at 5:30 PM. **Nothing is hidden or faked:** every non-live stream wears its **`REPLAY`** or **`SIMULATED`** chip in full view, and if M2 Breathe works standalone on the phone (per `app/ios/SPEC/SPEC.md` §6.4), Teammate A holds the phone up while the laptop runs the same JavaScript engine.

- **Pre-flight change:** Replace Tab 2 with `http://127.0.0.1:8770/proto/stage/?source=replay` (real unpaced recording off this band) and bookmark `http://127.0.0.1:8770/proto/stage/?source=sim&speed=10&state=running` (10× simulated pacer following; finishes all 6 windows and prints the receipt in **18 seconds**).
- **Keep Beats 1, 3, 4, 5, 6, and Close identical in timing.**
- **Replace Beat 2 (`0:20–0:58`) with:**
  - **On screen (`0:20–0:33`):** `http://127.0.0.1:8770/proto/stage/?source=replay` (press `X` for 10× replay of a real unpaced band recording -> blocks stamp black, **`NOT THIS TIME.`**).
  - **Say (`0:20–0:34`):**
    > "Our phone-to-laptop link is down on this venue network, so I will not fake a live stream. Here is a real recording from this band at 10× through the same JavaScript check. Nobody paced their breathing here, so it honestly stamps *NOT THIS TIME*."
  - **On screen (`0:34–0:58`):** Press **`3`** (switches to `SIMULATED`, following at 6/min at 10× -> 6 windows fill gold in 18 seconds, stamps **`YOUR HEARTBEAT FOLLOWED THE PACER.`**, and prints the pacer receipt). *(If the iPhone app is running standalone offline, Teammate A holds the phone facing the judges showing the live BLE connection locally.)*
  - **Say (`0:34–0:58`):**
    > "Now on a clearly labelled simulated stream at six breaths a minute: six 30-second windows fill at 10× and print the receipt. On public ECGs, sensitivity was 86.3% — interval 72.8% to 98.7%, across eight paced people — with 2.7% wrong-rate flags (1.0% to 6.6%) and no formal paced study on this band yet."

---

## Ten Most Likely Judge Questions (Truthful Two-Sentence Answers)

1. **Why didn't you ship a sleep-apnea or high-stakes clinical alert instead of a wellness app?**
   We started out trying to build a night breathing-events screen, and our pre-registered go/no-go rule required 0.65 AUROC before going further; the reference method scored 0.58 [0.35, 0.81] across 21 severe and 9 clear nights, which includes a coin flip. Care means not being wrong about someone's body, so we stopped by rule and kept the `STOPPED` receipt visible instead of shipping a guess.

2. **Has your breathing check or irregular-rhythm screen actually been validated on the Sensor Bio band?**
   No — every paced-breathing positive came from one public ECG study (final 30-second sensitivity 0.863 [0.728, 0.987] across 8 paced people), and every irregular-rhythm positive came from degraded public ECGs (final 0.619 [0.319, 0.903] across 62 subjects, with zero real cases ever shown on this band). We print that limitation directly on every receipt and only calibrated the rhythm false-flag budget (1 in 2,000) on unseen Sensor Bio wearers (6 validation, 4 final).

3. **Why did your irregular-rhythm score drop from 81.5% to 61.9%, and why show the worse number so big?**
   On the one-time final test, only four unseen band wearers set the 1-in-2,000 threshold, pulling the point estimate down to 0.619 with a wide interval from 0.319 to 0.903 while keeping normal-rhythm false flags at 0.005 [0.000, 0.021] across 38 sinus subjects. Putting that drop in poster type is the whole point of Even Keel, because hiding a drop only hurts the person wearing the band who mistakes a quiet chart for an all-clear.

4. **Why do you say "harder to pick out, not anonymous" on your privacy study?**
   Confirmed once on 8 held-back wearers across 22 nightly features, sharing only change from your own running average cut our strongest of three attackers from 7 of 8 (exact 95% interval 0.47 to 1.00) down to 1 of 8 (0.00 to 0.53, chance 1 of 8) while keeping 96% [93%, 99%] of off-usual flags. Because 8 people give an exact upper bound of 0.53 — and a steady personal drift still broke the transform in synthetic controls — calling it anonymous or legally de-identified would be dishonest.

5. **How do we know your browser scoring on *Your band* matches your Python research pipeline and doesn't upload data?**
   The exact same frozen feature modules run in a browser Web Worker (`webapp/js/sb/`), scoring the wearer's 5 raw files (15.99 MB, 2,680 readings) in 2.5 to 2.8 seconds versus 18.3 seconds in Python, with zero difference on heart rate and learned rhythm and a maximum difference of 9.4e-14 across all 2,516 breathing rates. Once you choose a file, the page mounts a live request counter showing zero bytes uploaded, though it has so far only been checked against our own wearer's real export and synthetic stress files.

6. **What does the Ed25519 signature on the Lab cards actually prove — isn't it self-signed?**
   Yes — every one of the 21 cards is signed with our team's own key (`00435a6f8c8f74bb`) pinned in the browser, so it is not an outside audit and does not prove a method works in the real world. It proves that the numbers printed on screen match the frozen research registry record byte for byte and were not edited for a slide deck.

7. **Why did you kill the optical missed-beat recovery track (`beats`), and was that wasted work?**
   Our pre-registered rule required beating simple gap-filling (0.726 [0.676, 0.774] of true intervals on 72 public people) by at least 0.05, and the best optical recovery reached 0.755 — only a 0.029 gain — while our simulated sleeping coverage (0.631) missed the real band's (0.752), so we stopped before touching sealed data. Along the way we measured how much of each reading the band reports (0.28 awake, 0.69 to 0.75 asleep) and found that undoing its five-row packet timestamping brings beat times from ~35 ms down to 1.4 ms asleep and 2.0 ms awake against its own optical pulse onsets.

8. **Why do you stamp your own arousal score `WEAK` instead of calling it a stress score?**
   On temporal stress-versus-rest testing, AUROC dropped from 0.694 [0.587, 0.804] on 23 validation subjects to 0.573 [0.482, 0.665] on 18 final subjects — an interval crossing a 0.50 coin flip — and the score also fires when you stand up or move. Rather than telling a calm person their wrist found "high stress," we stamp it `WEAK` and only describe it as a candidate heart-rate step while still.

9. **What is the most valuable engineering artifact here for Sensor Bio's own firmware or product team?**
   First, our Bench prototype *A shorter flash* ran a truncation study on 2,680 real readings and generated a C firmware header (`sensorbio_duty_policy.h`) showing that waiting for both heart rate and breathing to settle cuts LED-on time 22% (35.0 s average vs 45 s) while keeping 89.7% heart-rate and 93.1% breathing agreement on one wearer — still untested on a live band. Second, our open-half descriptive check across 9 wearers and 91 nights of 4+ hours found the band's resting heart rate shifted -0.51 [-1.11, -0.12] bpm per extra hour of night while a fixed 0.5–4.0 h window did not (difference -0.78 [-1.29, -0.29] bpm/h), pointing directly to a useful night-length check.

10. **What happens to the live breathing check if the venue Wi-Fi dies or the band drops beats?**
    The iPhone app runs one continuous Sensor Bio SDK recording and executes the exact same six-window `pacer_score` engine locally in Swift, so the wearer still gets their live session and verdict offline and can replay the saved beats to the laptop later. On the laptop, if the local relay stalls, the screen never invents beats — it leaves a blank gap on the trace and lets the presenter switch cleanly to a clearly chipped `REPLAY` or `SIMULATED` stream.
