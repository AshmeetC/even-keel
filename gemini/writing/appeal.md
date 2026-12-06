# Even Keel — Giving the Project a Heart (Without One Claim It Cannot Back)

This document answers one real worry before tonight's demo: *"while we try to be cool, another team tells a high-sympathy medical story."* The answer is not to compete on tragedy, invent a patient, or stretch a wrist band's math into a medical promise. The answer is to tell the human truth already sitting inside Even Keel's own data, screens, and refusals.

**Hard lines kept everywhere in this document:**
- Zero claims to detect, diagnose, predict, or prevent any medical condition. The band is a wellness device; its screens flag candidate episodes and describe patterns.
- Zero invented testimonials or fake patients. Any illustrative scenario is explicitly marked **[Persona — illustrative scenario, not a real user]**.
- Zero fear, guilt, or shaming.
- Zero attacks on any other team.
- Every number comes directly from `webapp/data/state.json` (one university student's real two weeks), `webapp/data/evidence.json` / `features/RESULTS.md`, `webapp/data/program.json`, `webapp/data/privacy.json`, `webapp/data/nightly_evidence.json`, or `webapp/data/exportlab.json`. Anything simulated or replayed is labelled as such.

---

## 1. The Emotional Thesis (Three Sentences)

When you are exhausted, awake in the dark, or worrying about someone you love, the worst thing a device on your skin can do is hand you a confident guess dressed up as certainty. An app that refuses to fake a stress score, refuses to scold a short night, and refuses to panic you on one noisy heartbeat is not showing off its math—it is protecting your peace of mind. Telling a person the exact line between what a wrist band knows and where it has to stop is not a technical feature; it is how a health product earns the right to sit on someone's wrist at 3 AM.

---

## 2. Fifteen Concrete Ideas

All seven required human themes are covered below: **the student's own two weeks** (#1, #4, #14), **3 AM fear** (#2, #12, #15), **panic and breath, live on stage** (#3), **a new parent's broken sleep without any medical claim** (#5), **someone you love far away** (#6, #10), **being told the truth by a device** (#1, #2, #7, #9, #11, #13), and **small kindnesses in the app's own words** (#4, #8, #15).

---

### Idea 1: The Morning After 4.1 Hours — Calm Over Scolding
- **The human moment:** Waking up wrung out after four hours of sleep—the exact morning our university student lived after November 29 (`4.1 h` asleep)—when every headline number on your wrist looks "bad" and most apps pile red warnings and an impossible 8-hour lecture onto a person who is already running on fumes.
- **Exactly what to build or say:**
  - **Screen & click:** Open `#/?asof=night` (`Now` -> `This morning`, clearly badged `Replayed: Nov 30`). Click nothing at first—let the three red arrows sit beside the plain-English lede: *"Red marks different, not better or worse."* Point to the red action block: **"Sleep 5.25 h or more tonight"** (the smallest quarter-hour step back into their own usual sleep-score range of 67–82, not a fantasy 8-hour scold). Then scroll one notch to the black `STOPPED` block refusing to forecast heart measures.
  - **Small optional build (`webapp/js/screens/now.js`, inside `morning()`):** Add one quiet sentence under the resting-HR row when `night.nightly.matched_hr_bpm` and `night.nightly.off_usual_text` exist: show the fixed-window night heart rate on its own line (`54.0 bpm` in the 0.5–4.0 h window, vs `54.8 bpm` on their longest 7.6-hour night) and `night.nightly.off_usual_text` (*"Not off your usual range: 0 of 5 night measures moved."*).
  - **Line on stage:** *"On the morning after a four-hour night, most wearables flash red and tell you your recovery crashed and you need eight hours tonight. Even Keel looks at this student's own nights and says something human: 'Red marks different, not better or worse. Aim for five hours and fifteen minutes tonight.' And right below it, in black ink, it refuses to guess at tomorrow's heart rate because our forecast scored zero."*
- **Why a tired judge feels it:** Every judge in the room has woken up tired after a brutal week and been scolded by an app on their wrist or phone. Watching a health app offer a reachable, modest step (`5.25 h`) instead of perfection feels like an exhale.
- **What makes it true:** Every number is the university student's own data in `webapp/data/state.json`: on `2026-11-29`, `hours_asleep = 4.1`, `resting_hr = 50.1` (above usual `44.1–49.6`), `resting_hrv = 78.6` (below usual `82.5–112.6`), `sleep_score = 55` (below usual `66.6–81.6`); `personal_baseline` puts expected sleep score at `69` at `5.25 h`; `night.nightly.matched_hr_bpm = 54.01` vs `54.82` on `2026-11-24` (`7.63 h`), and `off_usual_flag = false` (`0 of 5`). Heart-forecast skill is `0.000 [0.000, 0.000]` on 8 unseen people over 68 nights (`features/RESULTS.md`).
- **Hours to build:** `0.5 h` as-is (rehearsal with `#/?asof=night`); `+1.0 h` (`1.5 h` total) to surface the fixed-window `nightly` line beside `This morning`.
- **Risk of overclaiming:** Never present `matched_hr_bpm` as a "corrected" or "true" resting HR (it is a different quantity and sat above the band's figure on 9 of 9 scored nights), never say the student's one night proves the 9-wearer descriptive slope, never claim sleeping 5.25 h *causes* better recovery, and keep `#/?asof=night` visibly badged `Replayed`.

---

### Idea 2: The 3 AM Spiral That Doesn't Happen
- **The human moment:** It is 3:00 AM, your chest feels strange in a quiet room, and one erratic blip on a wrist band turns into a push notification—sending you into an hour of panic Googling alone in the dark.
- **Exactly what to build or say:**
  - **Screen & click:** Open `#/rhythm?reading=2033` (clicking the student's real Nov 26 reading, `score 1.59` above the `1.28` line). Show the giant headline **"Nothing that needs a second look"** right above *"A wellness screen, never a diagnosis. A quiet field is not an all-clear."* Show the till slip (`2,675` readings scored; `2` above the line; `chance alone predicts 1.3`; `closest two: 75 hours apart`; *"One reading alone is never an alert."*). Click `See its beats` to show the scatter cloud (`2.4×` gap ratio) and its own caption: *"From one picture alone, this screen cannot say whether the scatter came from the heart or from the wrist."*
  - **Small build (`webapp/js/screens/rhythm.js`):** Add one grounded sentence beneath the slip and a quiet button linking to `#/breathe`: *"If you opened this at 3 AM because your chest feels odd right now: one mark is never an alert, a quiet screen is never an all-clear—and if you feel unwell, put the band down and talk to a clinician."*
  - **Line on stage:** *"Across two weeks, two of this student's 2,675 readings crossed our irregular-rhythm line—right about the 1.3 readings chance alone puts there, seventy-five hours apart. Other apps fire a 3 AM scare on reading one. Even Keel prints 'One reading is never an alert,' shows you that a slipped strap scatters dots the exact same way, and still refuses to hand you a false all-clear."*
- **Why a tired judge feels it:** Health anxiety is quiet and universal; almost everyone knows the dread of an unexplained medical alert in the middle of the night. Seeing an app actively protect a wearer from false panic—while refusing false reassurance—reads immediately as grown-up responsibility.
- **What makes it true:** Real wearer counts from `state.json` (`2,675` scored, `2` above `1.276114` at `1-in-2000`, expected `1.34`, gap `74.82 h` between `2026-11-26 13:46` and `2026-11-29 16:35`). Persistence (`2` within `3 h`) is explicitly labelled in `rhythm.js` as the app's own untested rule of thumb.
- **Hours to build:** `0.75 h` (one grounding sentence + `#/breathe` button in `rhythm.js` + rehearsal).
- **Risk of overclaiming:** Never imply the student is medically fine or cleared of AF ("a quiet field is not an all-clear"; `features/RESULTS.md` forbids reassurance from a low score). Never claim `3 hours` is a clinically validated persistence threshold. Never say the model "detects" AF.

---

### Idea 3: Sixty Seconds of Water — Panic and Breath, Live on Stage
- **The human moment:** A tight chest before a difficult conversation, a wave of panic at night, or an auditorium of judges who have listened to fifteen breathless pitches in a row. Every mindfulness app plays a loop of rain and gives you a gold star even if you leave your phone on the table.
- **Exactly what to build or say:**
  - **Screen & click:** Open `#/breathe` with Teammate A wearing the Sensor Bio band snugly on a still forearm, streaming live beat intervals via the phone SDK relay (`/api/live/push` -> SSE). Set rate to `6` breaths/min. Click `Start`. As the huge deep-blue square swells (`In 5..4..3..2..1`) and sinks (`Out 5..4..3..2..1`), lower your voice and invite the room to take three slow breaths with the water while Teammate A breathes silently for the first 30-second window (60 seconds across two windows if time permits). Watch the real beat-to-beat trace draw across the pacer's ribbon and Window 1 seal live. Open the `pacer` receipt briefly while Window 2 runs.
  - **Exact fallback (if Wi-Fi drops OR if stage nerves break Window 1):** If the relay stalls before starting, click `Recording` (real unpaced band recording, clearly badged `Replay`) or `Simulated` (clearly badged `Simulated`) and toggle `Follows the pacer` -> `Off-pace` live. If live beats ARE flowing and Window 1 misses the `0.187` line because of stage nerves, smile and point straight at **"Lost the rhythm"**.
  - **Line on stage:** *"Everyone in this room has listened to demos for hours. Take three slow breaths with that blue square—five seconds in, five out—while my teammate wears the Sensor Bio band right here. No microphone, no chest strap. Your heart speeds up on the inhale and slows on the exhale, and in plain JavaScript Even Keel checks whether your body actually fell in step. [If Window 1 passes:] Window one just locked—real beats from a real wrist. [If Window 1 misses:] Look—stage nerves broke the rhythm, and it told us honestly instead of handing us a fake 'calm' badge."*
- **Why a tired judge feels it:** Literally slows the judge's own breathing in the chair. In a loud hackathon room, thirty seconds of shared, unhurried breath creates a physical contrast nobody forgets—and it demonstrates the Sensor Bio mobile SDK live at the exact same instant.
- **What makes it true:** `breathe.js` and `breathe/live.js` already implement the real `pacer_score` engine in plain JS against the `0.187` threshold (`4 of 6` windows for the strict call). Final-test 30-second sensitivity is `0.863 [0.728, 0.987]` on 8 paced people (wrong-rate flags `0.027 [0.010, 0.066]`; natural 0.1 Hz flags `0.263 [0.120, 0.423]`).
- **Hours to build:** `1.0 h` (live phone SDK relay dry-run, hotspot check, fallback switch rehearsal; zero new screen code required).
- **Risk of overclaiming:** Must state aloud or show on the receipt that **nobody has yet recorded a formal paced-breathing reference study on the Sensor Bio band itself** (all validation/final positives came from one public ECG study). Never quote "9 of 10" as the final result (final is `0.863`). Never claim it measures stress, anxiety, or panic—only whether heart-rate oscillation matched the pacer's rate.

---

### Idea 4: The Unscolded Blank Sea — Respecting the Days You Took It Off
- **The human moment:** You hit burnout, finals week, or pure wearable fatigue and leave your band in a drawer for three days. When you finally put it back on, most health apps punish you with a broken-streak icon or draw fake interpolated lines over your life.
- **Exactly what to build or say:**
  - **Screen & click:** On `#/` (`Now` hero), point to the hatched bone-paper sea at the bottom of the thermal relief map lettered **`NO READINGS` (`Dec 1 to Dec 2`)**, with the till receipt resting peacefully inside the blank space.
  - **Small build (`webapp/js/screens/now.js`):** Change the hero key line beside the hatched swatch from *"Hatched paper: no readings"* to *"Hatched paper: no readings—blank paper where the band was off, never guessed across, never a broken streak."*
  - **Line on stage:** *"Near the bottom of this map, the student took the band off for three days. Other apps scold you for breaking a streak or smooth a line across the silence. We leave it as raw blank paper—and lay the receipt on it. A wellness tool should never guilt-trip you for taking it off."*
- **Why a tired judge feels it:** Every judge who has ever abandoned a fitness ring or watch out of exhaustion feels an immediate spark of relief and recognition. It turns a "data gap" (which most teams hide as a bug!) into the signature visual proof of respect.
- **What makes it true:** In `state.json`, `2026-11-30` has only 4 readings, `2026-12-01` and `2026-12-02` have zero readings, and `2026-12-03` has 6; `now.js` and `thermal.js` already mask gaps (`smoothField` never bridges nulls) and letter the largest empty band `"no readings"`.
- **Hours to build:** `0.25 h` (one copy line in `now.js` + stage beat).
- **Risk of overclaiming:** Do not speculate aloud about *why* the student took the band off unless the student confirms it (see Section 5, Question 1). Simply state that there are no readings and the app leaves them blank without judgment.

---

### Idea 5: A New Parent's Broken Sleep — Without a Single Medical Claim
- **The human moment:** **[Persona — illustrative scenario, not a real user]** A new parent sleeping in broken three-hour fragments wakes up exhausted and checks their wrist. Most wearables double the misery: they stamp a harsh red score on a 3.6-hour night, and because a band's own resting heart rate figure tends to read higher on shorter nights, the parent stares at an "elevated heart rate" and worries something is wrong with their body—when they are simply surviving broken sleep.
- **Exactly what to build or say:**
  - **Screen & click:** Point to the student's real **Nov 23** night (`3.63 h` asleep, sleep score `48`) in `Now` (and the `nightly` data already inside `state.json` where `matched_hr_bpm` is `null` with reason *"night shorter than 4 h (3.9 h), so the fixed window does not fit inside it"*).
  - **Small build (`webapp/js/screens/now.js` or upcoming Sleep screen):** When the newest night (or any selected night) is under 4 hours, render one calm paper callout using the exact reason from `night.nightly.matched_reason`: *"Short night (under 4 hours): our fixed-window heart check does not fit inside a night this short, so we leave it blank instead of guessing. A short night is hard enough without an unexplained red number."* Pair it with the `nightly_evidence.json` receipt wording (*"Among 9 band wearers over 91 nights of 4 hours or more, the band's own resting heart rate read about 0.5 bpm lower for each extra hour of night, while a fixed 0.5–4.0 h window did not fall the same way (difference 0.78 bpm/h, 95% interval 0.29 to 1.29); descriptive check, not a sealed test."*).
  - **Line on stage:** *"Think about anyone running on broken sleep—a student in exam week, or a new parent getting three hours between feeds. On our student's shortest night, 3.6 hours, Even Keel refuses to force a fixed-window heart check where it doesn't fit, and it never turns broken sleep into a scary medical alarm. Among nine other band wearers we checked, the band's own resting heart rate moved about half a beat lower for each extra hour of night, while measuring the same fixed window every night didn't fall the same way. Knowing a short night can shift the number—without claiming why, and without diagnosing a thing—spares an exhausted person a false scare."*
- **Why a tired judge feels it:** Meets the exact emotional territory of exhaustion and new parenthood with total dignity—showing that *not* alarming a sleep-deprived human with shaky math is itself a profound act of care, without stepping one millimeter onto clinical claims.
- **What makes it true:** `state.json` literally has `2026-11-23` at `3.63 h` asleep (`session_h = 3.88 h`) with `matched_reason = "night shorter than 4 h (3.9 h), so the fixed window does not fit inside it"`; `nightly_evidence.json` has the exact 9-wearer, 91-night descriptive check (`band -0.51 [-1.11, -0.12]`, `matched +0.26 [-0.50, +0.85]`, difference `-0.78 [-1.29, -0.29]` bpm/h); and `RESULTS.md` has the earlier sealed 8-person first-3-hour check (`p = 0.0005` band vs `p = 0.3943` matched).
- **Hours to build:** `1.5 h` (short-night callout block + descriptive receipt wording wired from `nightly_evidence.json`).
- **Risk of overclaiming:** High guardrail needed per `SCHEMA.md` §2.4 & §10: **never** claim *why* the band's resting HR moves (do not say "band bug" or "calculation artefact" in the app), **never** claim the fixed-window HR is "validated" or "artifact-free", **never** say "your nights prove it" (the wearer is not one of the 9), **never** make any postpartum or clinical claim, and explicitly frame the new parent as an everyday broken-sleep scenario, not a real user in the dataset.

---

### Idea 6: A Calm Till Slip for Someone You Love Far Away
- **The human moment:** **[Persona — illustrative scenario, not a real user]** A college student studying across the country—or an aging parent living two states away—whose family worries from afar. You want to let someone you love know how your week is going without turning your body into a 24/7 cloud surveillance stream, and without a single raw number making them panic from 1,000 miles away.
- **Exactly what to build or say:**
  - **Screen & click:** Add one quiet button on `Now` (beside `This morning` or in the colophon): **`Make a check-in slip`**. Clicking it opens a clean, printable/copyable till-receipt sheet generated 100% locally in the browser (zero upload!) that deliberately strips raw absolute heart rates and shows ONLY: (1) date range and how many nights were inside vs outside the wearer's own usual range (change from usual, never raw bpm), (2) the explicit boundary lines (*"This is a wellness check-in, not a medical test or an all-clear. A single unusual night does not name a cause."*), and (3) a one-line footnote citing our confirmed privacy study (`privacy.json`).
  - **Line on stage:** *"When someone you love lives far away, you want to check in—not hand a cloud server a biometric fingerprint that identifies you 94% of the time, and not send your mom a raw heart-rate spike that scares her at midnight. So we tested sharing only how tonight changed from your own usual average. Confirmed once on eight held-back wearers, that cut identification by our best attacker from 7 of 8 down to 1 of 8, while keeping 96% of the app's off-usual flags—harder to pick out, still not anonymous. A check-in slip you choose to hand someone yourself, with its limits printed right on the paper."*
- **Why a tired judge feels it:** Connects an abstract privacy benchmark (`7 of 8 -> 1 of 8`) to an emotion every single person in the room understands—loving someone across distance without surveilling them or scaring them.
- **What makes it true:** `privacy.json` (`CONFIRMED ONCE on the reserved half`, 8 people, 22 features): worst of 3 attackers dropped from `7 of 8` (`0.875`, exact 95% CI `0.47–1.00`) to `1 of 8` (`0.125`, exact 95% CI `0.00–0.53`, chance `1 of 8`), while resting HR and HRV off-usual flags agreed `96%` (`0.960 [0.928, 0.989]`, 136 checks).
- **Hours to build:** `2.0 h` (plain JS modal + copy/print stylesheet; zero backend changes).
- **Risk of overclaiming:** Per `SCHEMA.md` §4, **never** call the slip "anonymous", "de-identified", HIPAA/GDPR compliant, or "at chance" (exact upper bound is `0.53`, about 1 in 2, and the transformation failed on synthetic drifting baselines). Never claim the band itself already exports data this way unless the button genuinely strips raw values locally. Always label the far-away family scenario as an illustrative persona.

---

### Idea 7: A Physical Paper Till Receipt in Every Judge's Hand
- **The human moment:** At 8:30 PM on demo night, judges have stared at backlit slides for hours. Everything blurs together. Then a team walks up and places a warm, cut-square paper till receipt directly on the table in front of each judge—matching the exact typography on the 1440×900 projector.
- **Exactly what to build or say:**
  - **What to build:** A tiny local print sheet (4 receipts per page, cut cleanly with scissors or a paper cutter, optionally on cream/ivory stock if available) reproducing two real receipts straight from `evidence.json`:
    1. **Personal baseline (`HELD UP` / `STOPPED`):** Sleep score `+15.3 pts/h up to 7 h` (`0.706 [0.564, 0.824]`, 8 people, 68 nights, final pending); Heart-measure forecast: `0.000 [0.000, 0.000]` — **`STOPPED`**.
    2. **Irregular rhythm (`HELD UP` with caveat):** Validation `0.815 [0.701, 0.921]` -> Final `0.619 [0.319, 0.903]` (62 subjects, 4 band wearers set line); Normal bursts flagged `0.005 [0.000, 0.021]`; **Real cases caught on this band: `none, ever`**.
    Bottom of the slip: *"Even Keel — Wellness, not diagnosis. 54 methods tested, 49 sealed validations, 13 one-time final tests."*
  - **Line on stage (handing them out right as you finish, or placing them down before starting):** *"We brought our receipt on paper—including the feature we killed at zero skill, and the line that says we have never seen a real AF case on this band. Keep it on your desk."*
- **Why a tired judge feels it:** Tactile surprise wakes up a fatigued brain instantly. More importantly, during deliberation 45 minutes later, **ours is the only team still physically sitting on the judge's table**—and the physical artifact IS the brand thesis ("shows its receipts").
- **What makes it true:** Every line printed straight from `evidence.json` and `program.json`, identical to `webapp/js/ui/receipt.js`.
- **Hours to build:** `1.0 h` (print-friendly HTML layout or copying from `#/lab`, printing 15–20 strips, cutting neatly before 1 PM).
- **Risk of overclaiming:** Check every printed number against `SCHEMA.md` (include the `final pending` note on baseline, the `fewer than 5 band wearers` note on rhythm, and `wellness, not diagnosis`). Never write "audited" or "certified" on the slip.

---

### Idea 8: The "Gentle Refusal" Copy Pass — Small Kindnesses in the App's Own Words
- **The human moment:** Six tiny moments where software usually feels cold, judgmental, or robotic: when you miss a breathing window, when your night was completely fine, when your data is stale, when you took the band off, when one reading crosses a line, and when you wonder why features are missing.
- **Exactly what to build or say:**
  - **Exact 6 copy upgrades** (keeping HEAT POSTER's crisp, unsentimental voice—zero syrupy clichés!):
    1. `webapp/js/screens/breathe.js` (`"Lost the rhythm"` state): append *"Talking, moving, or a tight jaw can break the lock. Nothing is wrong—just catch the next swell."*
    2. `webapp/js/screens/now.js` (`This morning`, Rule 2 `"Nothing to change"`): *"Every value from last night sits inside your own usual range. Close the app and go live your day."*
    3. `webapp/js/screens/now.js` (`This morning`, Rule 0 stale): *"The newest night on file is from earlier this week, so nothing here is about today—don't react to an old morning."*
    4. `webapp/js/screens/now.js` (`hero` map key): *"Hatched paper: no readings—left blank where the band was off, never a broken streak."*
    5. `webapp/js/screens/rhythm.js` (`The rule` intro): add *"We wait for persistence on purpose, so one noisy reading never ruins a quiet night."*
    6. `webapp/js/screens/lab.js` (`What failed` lede): append *"Every `STOPPED` stamp here is a false promise we refused to put on someone's wrist."*
  - **Line on stage:** *"Look at the sentence on a normal morning: 'Close the app and go live your day.' Most health apps want your eyeballs and your anxiety. Even Keel wants to tell you what it knows and let you put your phone back in your pocket."*
- **Why a tired judge feels it:** Judges spot genuine product taste in microcopy faster than in slide decks. A health app that literally tells a well-rested user *"Close the app and go live your day"* gets an instant laugh and nod of deep respect.
- **What makes it true:** Zero quantitative claims added; every sentence obeys `SCHEMA.md` and matches the app's actual behavior (local-first, no engagement traps, no streak guilt, persistence-only rhythm rule).
- **Hours to build:** `1.5 h` (edit 4 files, capture desktop + mobile screenshots via `shot.py` to verify contrast and line wrap).
- **Risk of overclaiming:** Watch wording in #2 (*"Close the app and go live your day"*): make sure it never implies medical clearance—keep *"From your own numbers. Not medical advice."* directly underneath, and keep `"Red marks different, not better or worse"` right beside it.

---

### Idea 9: The "Stress Meter" We Refused to Call Stress
- **The human moment:** Sitting at your desk—or just standing up to grab water—when your wearable buzzes *"HIGH STRESS DETECTED"*, making a calm person suddenly feel anxious just because their wrist told them they were stressed.
- **Exactly what to build or say:**
  - **Screen & click:** On `#/lab?section=wall`, scroll to **`Arousal step score`** stamped **`WEAK`** in amber ink. Open its full receipt showing temporal AUROC dropping from `0.694 [0.587, 0.804]` (23 subjects) on validation to **`0.573 [0.482, 0.665]`** (18 subjects) on the one-time final test—an interval that crosses `0.50`, a coin flip—plus the caveat: *"also fires on standing up and on noisy readings."* Mention the student's 7 flagged steps in `state.json` (e.g., `Nov 23 11:45 AM`, heart rate `64 bpm`, just an `+18 bpm` jump).
  - **Line on stage:** *"Almost every wearable turns a heart-rate jump into a 'stress score.' When we tested ours on people the model had never seen, it dropped to 0.57—its interval literally crosses a coin flip—and it fires when you stand up from a chair. Calling that 'stress' makes a calm person feel broken. So we stamped it WEAK, banned the word 'stress,' and only ever call it a candidate heart-rate step while still."*
- **Why a tired judge feels it:** Wearable-company judges know *exactly* how noisy wrist stress scores really are. Hearing a student team have the courage to show the coin-flip interval—and frame it around protecting the wearer's sanity rather than dunking on algorithms—hits both technical credibility and human care.
- **What makes it true:** Exact sealed numbers in `features/RESULTS.md` (`arousal-r1-temporal-4a4f2a70`: val `0.694 [0.587, 0.804]`, final `0.573 [0.482, 0.665]`; freeform val `0.635 [0.512, 0.759]`, final `0.617 [0.519, 0.718]`; unseen WESAD 12 subjects: `0.740` / `0.747`) and `state.json` (`7` `arousal_flags`).
- **Hours to build:** `0.25 h` (pure pitch beat; receipt and `WEAK` stamp are already live on `#/lab?section=wall`).
- **Risk of overclaiming:** Do not claim stress detection is impossible forever—only that *our* wrist heart-rate-step model scored `0.573 [0.482, 0.665]` on this benchmark (while noting unseen WESAD reached `0.740 [0.578, 0.857]` if asked in Q&A). Never claim the arousal score uses HRV.

---

### Idea 10: Your Heartbeat Is Your Face — The Spiral Signature
- **The human moment:** Seeing your own two weeks of heartbeats curled into a vivid blue-and-orange spiral—beautiful and strangely intimate—and then realizing a stranger's classifier can recognize *you* from that spiral alone, even after your name is deleted.
- **Exactly what to build or say:**
  - **Screen & click:** Click `#/lab?section=signature` (`The signature`). Let the spiral made from the student's real hourly heart rates sit next to **`0.94`** (`[0.81, 1.00]`, 8 people, chance `0.125`, `p = 0.0001`). Read the screen's own line: *"Nobody else's fortnight draws this shape."*
  - **Optional build (`webapp/js/screens/lab/privacy.js`, wired via `lab/ext.js`):** Render the confirmed `privacy.json` chapter right below `The signature` showing the drop from `7 of 8` (`0.47–1.00`) to `1 of 8` (`0.00–0.53`) with `96%` (`93%–99%`) flag agreement, carrying the exact status line: *"harder to pick out, not anonymous."*
  - **Line on stage:** *"That spiral is this student's own two weeks—one turn per day, cool blue in sleep, warm orange awake. Nobody else draws that shape. We proved it on our held-back group: without a name or email, overnight physiology alone picked the right person out of eight 94% of the time. That is why your body's data should belong to you on your own machine—not sit in someone else's cloud."*
- **Why a tired judge feels it:** The spiral is visually arresting on a 1440×900 projector, and pairing a poetic image of a person's heartbeat with a concrete privacy shock makes "local-first" feel personal instead of bureaucratic.
- **What makes it true:** `lab/signature.js` draws the spiral strictly from `state.hr_grid`; `features/RESULTS.md` confirms `0.94 [0.81, 1.00]`, chance `0.125`, 8 people, `p = 0.0001`; `privacy.json` confirms the `7 of 8 -> 1 of 8` change-from-usual result.
- **Hours to build:** `0.25 h` as a stage beat on the already-built `#/lab?section=signature`; `+2.5 h` if building the `lab/privacy.js` extension chapter.
- **Risk of overclaiming:** `lab.js` already prints the right boundary: *"The mark is a drawing of your data. It is not an identity check."* If citing `privacy.json`, always use exact Clopper-Pearson intervals (`0.47–1.00` before, `0.00–0.53` after), never say "anonymous", and never cite rank agreement `1.00`.

---

### Idea 11: "Try Your Own Band — Nothing Uploaded" (Export Lab)
- **The human moment:** A skeptical judge (especially someone from Sensor Bio wearing a band right now!) thinking: *"Fine—it looks great on your teammate's file, but what happens if I drop my own export in, without uploading my heartbeats to a hackathon server?"*
- **Exactly what to build or say:**
  - **Screen & click:** Wire the `own-band` extension (`webapp/js/screens/lab/own-band.js` via `lab/ext.js`) around the already-verified `webapp/js/sb/exportlab_worker.js` and `webapp/data/exportlab_sample.csv`. Show one crisp square drop-zone (*"Drop a Sensor Bio raw export CSV—scored in this browser, not uploaded"*) and a button clearly labelled **`Run synthetic sample (not a real person)`**. Show the real progress bar (`~3 s` for a 16 MB export), the `result.assumptions` block (*"sleep and movement not known from an export alone"*), and the parity receipt from `exportlab.json`.
  - **Line on stage:** *"Don't take our word for it on one student's file. Right after judging, walk over with any Sensor Bio raw CSV export, drop it into this box, and watch the exact same browser code score it in three seconds without uploading a single byte."*
- **Why a tired judge feels it:** Turns passive judges into curious owners. Respecting a judge's privacy while inviting them to test the tool on their own wrist is peak quiet confidence.
- **What makes it true:** `webapp/js/sb/exportlab_worker.js` is already built and verified in `webapp/data/exportlab.json` ("Your export is read and scored in this browser and is not uploaded; on our own wearer's 2,680 readings the same code matched our Python pipeline on every value except one breathing rate, which is left empty").
- **Hours to build:** `2.5 h` (clean HEAT POSTER UI around the existing Web Worker + progress bar + assumptions display).
- **Risk of overclaiming:** Follow `SCHEMA.md` §9 strictly: label `exportlab_sample.csv` as **synthetic (not a real person)**, label arousal flags there as **"heart-rate steps (sleep and movement not known)"** (not "while you were still" and not 5%-of-rest), do not say `"100% identical"` until `exportlab.json` is regenerated, and do not claim `"nothing leaves your device"` for the whole app (only that the dropped export is scored in the browser and not uploaded).

---

### Idea 12: "These Ratios Are Not About You" — Disarming Scary Health Headlines
- **The human moment:** A student finishes ten tough days averaging **3,464 steps a day** and **5.62 hours of sleep**, Googles what that means, and gets hit with scary headlines (*"Under 7 hours increases heart mortality 29%!"*) that turn two chaotic weeks into dread.
- **Exactly what to build or say:**
  - **Screen & click:** Render a concise **`The long view`** card from `state.habits` (`longview.json`, via `lab/ext.js`) showing the student's real provisional 10-day habits (`3,464 steps/day`, `5.62 h asleep`, regularity index `56.1`) placed *strictly* beside published study points—with the marker sitting **outside the curve** on Paluch 2022 (`3,464 < 3,553`) and Windred 2024 (`56.1 < 65.1`) beside the exact sentence already generated in `state.json`: **"Nothing is read off the curve out there. These ratios compare groups of people in the study; they are not about you."**
  - **Line on stage:** *"During these two weeks, our student averaged 3,464 steps and 5.6 hours of sleep. Plenty of apps would happily extrapolate a scary personal mortality risk from ten chaotic days. Even Keel stops at the edge of the published paper, prints 'Nothing is read off the curve out there,' marks ten days provisional, and reminds you: study group ratios are not a forecast for you."*
- **Why a tired judge feels it:** Anyone who has ever spiraled over a scary health headline feels an immediate wave of respect for an app that refuses to weaponize population statistics against an individual having a rough fortnight.
- **What makes it true:** Every single figure and sentence is already computed and verified in `state.json` (`habits.habits` and `habits.positions`) and `longview.json` (10 worn days, 10 nights, 9 day pairs).
- **Hours to build:** `2.0 h` (render 2–3 key habit tracks from `state.habits.positions` respecting every `SCHEMA.md` §2.10 rule).
- **Risk of overclaiming:** Strict `SCHEMA.md` §2.10 rules: **never** compute or print a personal risk ratio for the wearer, never interpolate between published points or beyond the curve, label every position **provisional** with day/night count, show Paluch 2023's under-60 caveat, show Windred 2024's `46,721` adjusted-model caveat, and never say walking more or sleeping longer *causes* lower risk.

---

### Idea 13: The Honest Drop — Putting the Worse Number in 90-Point Type
- **The human moment:** Every doctor, engineer, and wearable builder has seen a shiny pilot chart collapse in the real world—and knows who pays the price when a company hides the drop in a footnote.
- **Exactly what to build or say:**
  - **Screen & click:** On `#/rhythm`, scroll to `The receipt`. Pause silently for two full seconds on the two horizontal interval bars stacked directly on top of each other: **Sealed validation: `81.5%`** (`[70.1%, 92.1%]`, 57 people) directly over **One-time final test: `61.9%`** (`[31.9%, 90.3%]`, 62 people, 4 band wearers setting the line)—and right beneath them the solid black block: **"It has never been shown a real case on the band."**
  - **Line on stage:** *"Look at those two bars. On validation, our irregular-rhythm screen flagged 81.5% of AF-like bursts from degraded ECGs. When we ran it once on fresh people, it dropped to 61.9%—with an interval from 32% to 90%, and only four band wearers setting the threshold. Most demos delete that second bar. We set it in ninety-point type, because the person hurt when an app hides that drop is the human being wearing it who thinks they are safe."*
- **Why a tired judge feels it:** Radical candor is rare in hackathon rooms. Hearing a team voluntarily highlight its *worst* drop—and explain it in terms of human safety rather than academic pedantry—makes the entire room sit up straight.
- **What makes it true:** Already live in `webapp/js/screens/rhythm.js` from `evidence.json` (`rhythm-r1-learned-band-negatives-6f545131`); normal-rhythm false flags `0.005 [0.000, 0.021]` on 38 sinus subjects.
- **Hours to build:** `0.25 h` (pure stage pacing and pause rehearsal; screen is already complete).
- **Risk of overclaiming:** Make sure to state both that it came from degraded public ECGs (zero real AF cases seen on this band) and that fewer than 5 band wearers set the final threshold. Never claim the `61.9%` figure holds on the Sensor Bio band itself.

---

### Idea 14: Reading a Real Human Fortnight Like a Map
- **The human moment:** A chart of 3,795 heart-rate readings looks cold until someone traces a real human fortnight across it—short nights, a catch-up sleep, steady quiet breathing underneath all the chaos, and a weekend off the wrist.
- **Exactly what to build or say:**
  - **Screen & click:** On `#/` (`Now` hero), hover three exact real cells on the thermal relief map as you narrate (using `?cell=` links if desired):
    1. **Nov 23** (`3.6 h` asleep, score `48`) — the shortest night of the fortnight.
    2. **Nov 24** (`7.6 h` asleep, score `86`) — the body catching up.
    3. **Nov 29 -> Dec 2** (`4.1 h` asleep, then three blank days off the wrist).
    Then scroll down to `Night breathing, read from your heartbeat` (`11.6` breaths/min across `1,922` asleep readings, every night standing almost level between `11.1` and `12.0`).
  - **Line on stage:** *"This isn't a synthetic demo user. This is one real university student's last two weeks drawn as land: five nights under five hours—down to 3.6 hours on November 23—a 7.6-hour recovery the next day, three blank days when they took the band off. And underneath all that messy student life, look at those blue columns: night after night, read from heartbeat timing alone, their breathing stayed steady between 11.1 and 12.0 breaths a minute."*
- **Why a tired judge feels it:** Grounds the visual beauty of the HEAT POSTER in a real living body in the first 30 seconds. Judges stop evaluating "a UI" and start looking at *a person's fortnight*.
- **What makes it true:** 100% real data from `state.json` (`nights[]`, `days[]`, `readings.breath`: `1,922` asleep readings, median `11.61`, night medians `11.1` to `12.0`; final slow-rate `breath_rate` MAE `0.873 [0.485, 1.378]` breaths/min on 23 slow breathers / `3.182 [2.507, 3.911]` overall on 64 people; never checked against a reference on the band).
- **Hours to build:** `0.5 h` (rehearsal + bookmarking exact map dates; zero code changes required).
- **Risk of overclaiming:** Do NOT invent details about *why* Nov 23 was short ("pulled an all-nighter for organic chemistry") unless the wearer explicitly confirms it. State clearly that `breath_rate` was tested on public recordings and has never been checked against a reference on this band—and note that `11–12` breaths/min sits above the `<= 9/min` slow-breathing band where error is ~`0.9/min` (overall MAE is `3.18 [2.51, 3.91]`, shown on the receipt!).

---

### Idea 15: "Just Breathe First" + Our Four-Line Promise to the Wearer
- **The human moment:** Opening a health screen when your heart is already racing or your mind is spiraling—and wanting one clear doorway out of the numbers and back into your own body, plus a plain-English promise of how this app will treat you.
- **Exactly what to build or say:**
  - **Screen & click:** Add two tiny, deeply human elements in the existing HEAT POSTER style:
    1. In `rhythm.js` (right under `"One reading is never an alert"` or inside the hero claim row), add one quiet secondary button: **`Just breathe first`** -> navigates straight to `#/breathe`.
    2. In `now.js` footer (`Where this comes from`), add a four-line **`Our contract with you`** box (plain ink rules, bone paper, zero marketing fluff):
       - *We never call one noisy reading an emergency.*
       - *We never show a score without the receipt behind it.*
       - *We never scold a short night or an unworn day.*
       - *We always tell you where a wrist band stops and a human clinician begins.*
  - **Line on stage:** *"Right on our Rhythm screen sits one quiet button—'Just breathe first'—and at the foot of the app sits a four-line promise: no single-reading scares, no score without a receipt, no guilt for taking the band off, and a clear line between a wrist band and a doctor."*
- **Why a tired judge feels it:** Gives the product an unmistakable moral spine in four short lines that read like a poster you'd hang on a studio wall. It bridges the Rhythm screen (fear) straight into the Breathe screen (agency) in one human click.
- **What makes it true:** Every single one of those four lines is already enforced by the code in `now.js`, `breathe.js`, `rhythm.js`, and `lab.js`—nothing promised that isn't already built.
- **Hours to build:** `1.0 h` (one link button in `rhythm.js`, one 4-item list in `now.js`, screenshot check).
- **Risk of overclaiming:** Make sure `"Just breathe first"` never implies paced breathing treats or fixes an irregular heart rhythm or medical emergency—pair it directly with the existing *"A wellness screen, never a diagnosis. A quiet field is not an all-clear."*

---

## 3. Ranking All 15 — And the Five to Do Before 1:00 PM Today

Ranked by **emotional punch with a tired judge × factual solidity ÷ hours and demo risk**. (Current local time is ~5:35 AM; we have ~7 hours before 1:00 PM.)

| Rank | Idea | Core Theme | Hours | Demo Risk | Why This Rank |
|---:|---|---|---:|---|---|
| **1** | **#3 — Sixty Seconds of Water (Live Breathing on Stage)** | Panic & breath, live | `1.0 h` | Medium (strong fallback) | Physically changes the room's heartbeat AND demos the live Sensor Bio phone SDK at once. |
| **2** | **#1 — The Morning After 4.1 Hours (`#/?asof=night`)** | Student's 2 weeks / truth | `0.5–1.5 h` | Very low | Real student's real hard morning (`5.25 h` calm step + `0.000` refusal). Instant empathy, zero fabrication. |
| **3** | **#8 — The "Gentle Refusal" Copy Pass (6 Micro-Moments)** | Small kindnesses | `1.5 h` | Very low | Upgrades every single screen on the projector with unmistakable human voice ("Close the app and go live your day"). |
| **4** | **#2 — The 3 AM Spiral That Doesn't Happen (`#/rhythm`)** | 3 AM fear / truth | `0.75 h` | Very low | Directly addresses wearable fear with real numbers (`2 of 2,675`, `75 h apart`, `1.3` by chance) + `#/breathe` doorway. |
| **5** | **#7 — Physical Paper Till Receipt in Every Judge's Hand** | Truth / tactile craft | `1.0 h` | Zero | Zero code risk, breaks 8 PM screen fatigue, stays on the judging table during deliberation. |
| **6** | **#13 — The Honest Drop (`81.5% -> 61.9%` in 90-pt Type)** | Truth | `0.25 h` | Zero | Already built! Bake straight into any pitch script for free. |
| **7** | **#14 — Reading the Student's Fortnight Like a Map** | Student's 2 weeks | `0.5 h` | Zero | Already built! Pure narration across `#/`—bake straight into Script A & B. |
| **8** | **#4 — The Unscolded Blank Sea (`Dec 1–2`)** | Student's 2 weeks / kindness | `0.25 h` | Zero | Folded effortlessly into Idea #8's copy pass + 10-second stage beat. |
| **9** | **#9 — The "Stress Meter" We Refused to Call Stress** | Truth | `0.25 h` | Zero | Already built (`WEAK` stamp on `#/lab?section=wall`). High resonance with wearable-company judges. |
| **10** | **#5 — Broken-Sleep Short-Night Note (Under 4 Hours)** | New parent's broken sleep | `1.5 h` | Low | Strong bridge to broken-sleep empathy without medical claims; great #6 stretch build if an engineer has spare time. |
| **11** | **#15 — "Just Breathe First" + Four-Line Promise** | 3 AM fear / kindness | `1.0 h` | Very low | Easy to fold the `"Just breathe first"` button into Idea #2 and the 4-line promise into Idea #8 if time allows. |
| **12** | **#10 — Your Heartbeat Is Your Face (`The signature`)** | Someone far away / truth | `0.25–2.5 h` | Low | Spiral is already built (`0.25 h` as stage beat); full `privacy.js` extension takes `2.5 h`. |
| **13** | **#6 — Calm Check-In Slip for Someone Far Away** | Someone far away | `2.0 h` | Low | Lovely product extension grounded in `privacy.json`, but new UI modal before 1 PM competes with rehearsal time. |
| **14** | **#12 — "Not About You" Long View Card** | 3 AM fear / truth | `2.0 h` | Medium | High `SCHEMA.md` caveat density (many display rules to verify); ship only if another agent already owns `longview`. |
| **15** | **#11 — Export Lab ("Try Your Own Band") UI** | Truth / agency | `2.5 h` | Medium | Brilliant post-pitch booth demo for Sensor Bio judges, but won't fit inside a 3-minute stage slot; build after 1 PM if another agent isn't already building it. |

### The Five to Execute Before 1:00 PM Today

Notice that **Ideas #13, #14, #4, #9, and the stage half of #10 cost zero code** and go straight into the pitch scripts. For actual morning work between now and **1:00 PM**, commit strictly to these **five**:

1. **Idea #3 — Live Breathing Stage Test & Fallback Drill (`1.0 h`, Demo Lead + Teammate A):** Test the Sensor Bio band -> phone SDK -> local `/api/live/push` relay on the exact demo hotspot and laptop. Have Teammate A actually breathe 3 full minutes at `6` breaths/min and record what happens—including rehearsing BOTH the clean-lock line AND the honest-miss line AND the 2-second switch to `Replay`/`Simulated` if Wi-Fi drops.
2. **Idea #1 — Morning-After-4.1-Hours Walkthrough + Fixed-Window Line (`1.5 h`, UI Builder):** Verify `#/?asof=night` at 1440×900, add the optional one-line fixed-window readout (`54.0 bpm` in `0.5–4.0 h` + `0 of 5 night measures moved`) on its own separate line beside `This morning` (strictly following `SCHEMA.md` §2.4), and rehearse the 3-cell thermal map tour (`Nov 23`, `Nov 24`, `Nov 29 -> Dec 2`).
3. **Idea #8 — The "Gentle Refusal" Copy Pass (`1.5 h`, UI Builder):** Land the 6 surgical copy lines across `now.js`, `breathe.js`, `rhythm.js`, and `lab.js` (including Idea #4's *"never a broken streak"* line and Idea #15's 4-line wearer contract), then verify with `shot.py` at 1440×900 and 390×844 so zero text overflows or loses AA contrast.
4. **Idea #2 — The 3 AM Grounding Line & `"Just Breathe First"` Button (`0.75 h`, UI Builder):** Add the one-sentence 3 AM grounding note and the `"Just breathe first"` shortcut linking `#/rhythm` -> `#/breathe`, and verify `#/rhythm?reading=2033` renders cleanly at 1440×900.
5. **Idea #7 — Print & Cut 20 Physical Paper Till Receipts (`1.0 h`, Speaker / Design Lead):** Export two real receipts (`Personal baseline` + `Irregular rhythm`) straight from `evidence.json` and `program.json`, print onto warm paper if available (clean white stock if not), cut square, and hand-check every number and interval before 1:00 PM.

**Total wall-clock time (two parallel tracks):** Builder track = `3.75 h`; Speaker/Hardware track = `2.0 h`. Everything lands by **~10:30–11:00 AM**, leaving two full, unhurried hours before **1:00 PM** for a `SCHEMA.md` truth check and three timed run-throughs with a stopwatch. *(Stretch #6 only if finished early: Idea #5's Short-Night Note for nights `< 4 h`.)*

---

## 4. Three Complete 3-Minute Pitch Scripts (180 Seconds Each)

All three scripts are timed for **~125–135 words per minute (~365–405 spoken words)** so animations, clicks, and deliberate silences land cleanly on a 1440×900 projector at `http://127.0.0.1:8770/`. Every script opens with **the first fifteen seconds written word for word** and ends with **one closing sentence**.

---

### Script A: "Two Weeks of a Real Life" (Zero Live-Hardware Risk, Grounded in the Student's Data)
*Best when Wi-Fi or Bluetooth in the room is unpredictable, or when you want 100% of the emotional pull to come from one real person's real two weeks.*
*Pre-flight:* Open `http://127.0.0.1:8770/#/?asof=night` in Tab 1 (scrolled to top of `#/`), `http://127.0.0.1:8770/#/rhythm?reading=2033` ready via nav, and place the printed paper receipts next to the laptop.

#### **[0:00–0:15] — First 15 seconds (word for word)**
- **On screen:** `#/` (`Now` hero) — warm bone paper, huge condensed heart-rate numeral beside the thermal relief map of Nov 19 to Dec 4.
- **Say (word for word):**
  > "Think about the last time you woke up wrecked after four hours of sleep, looked at your wrist, and got scolded in red by an app that couldn't back up half of what it said. We built Even Keel—the wellness app that won't lie to you."

#### **[0:15–0:48] — The real student's fortnight**
- **On screen:** Hover `Nov 23`, `Nov 24`, and the blank hatched sea (`Dec 1–2`, **`NO READINGS`**) with the till slip resting on it. Scroll gently to `Night breathing` (`11.6` breaths/min, columns level between `11.1` and `12.0`).
- **Say:**
  > "This isn't a made-up demo user. It is one real university student's last two weeks on the Sensor Bio band, drawn as land: cool blue in sleep, warm orange awake. Half their nights—five of ten—were under five hours, down to 3.6 hours on November 23. At the bottom, they took the band off for three days. Most apps scold a broken streak or draw fake lines across the silence. We leave blank paper. Underneath all that messy life, our no-fit browser estimator reads night breathing from heartbeat timing alone—holding steady between 11.1 and 12.0 breaths a minute, tested to 0.87 breaths per minute error at slow rates and 3.18 overall on 64 unseen people, though never yet checked against a reference on this band."

#### **[0:48–1:25] — The morning after 4.1 hours**
- **On screen:** Scroll to `The morning of Nov 30` (`Replayed`, from `?asof=night`), showing `4.1 h` asleep, all three numbers outside usual (`50.1 bpm`, `79 ms`, score `55`), `"Red marks different, not better or worse"`, and **"Sleep 5.25 h or more tonight"**. Scroll one notch down to the black `STOPPED` block (`No forecast for resting heart rate or HRV`).
- **Say:**
  > "Here is their morning after a 4.1-hour night. All three numbers sat outside their own 80% usual range—ranges that held 77.4% of nights, interval 75.1% to 79.7%, across eight unseen people on validation, with the final test still pending. Another app yells 'strain' and demands eight hours. Even Keel says: 'Red marks different, not better or worse. Sleep 5.25 hours or more tonight'—just the smallest step back into their own usual sleep score. And right underneath, stamped `STOPPED`: we tested forecasting tomorrow's resting heart rate and HRV. Skill over a person's own average was 0.000. So we cut it."

#### **[1:25–2:05] — The 3 AM moment & the honest drop**
- **On screen:** Click `Rhythm` (`#/rhythm`), click `Nov 26 1:46 PM` (`reading=2033`), showing **"Nothing that needs a second look"**, `2 of 2,675`, `chance alone predicts 1.3`, `75 hours apart`, *"One reading alone is never an alert."* Scroll to `The receipt`: validation `81.5%` stacked above final `61.9%` (`[31.9%, 90.3%]`), and the black box *"It has never been shown a real case on the band."*
- **Say:**
  > "Now imagine opening your band at 3 AM with a worried mind. Out of 2,675 readings, two crossed our irregular-rhythm line—right near the 1.3 chance predicts, seventy-five hours apart. We refuse to panic you on one reading, and we still tell you plainly a quiet field is never an all-clear. Scroll down and you see the drop most demos hide: on degraded public ECGs at a 1-in-2,000 unseen-wearer budget, AF-like flagging fell from 81.5% on validation to 61.9%—interval 32% to 90%—on the final test, with 0.5% normal-rhythm false flags across 38 sinus subjects, and zero real AF cases ever shown on this band."

#### **[2:05–2:48] — What we killed & why your data stays yours**
- **On screen:** Click `Lab` (`#/lab?section=wall`, pausing briefly on `WEAK` arousal `0.573`), scroll past `What failed` (`STOPPED` stamps, `54` candidates, `49` sealed validations, `13` one-time final tests across `50` bands and `~13 GB` of raw exports), and land on `The signature` (the spiral beside **`0.94`** `[0.81, 1.00]`).
- **Say:**
  > "In the Lab, every one of our 54 candidates across 49 sealed validations and 13 one-time final tests keeps its paper receipt. We stopped a night breathing-events screen at 0.58 AUROC against our pre-registered 0.65 gate. We stamped our arousal step `WEAK` at 0.573—interval 0.482 to 0.665, crossing a coin flip—and banned the word 'stress.' And that spiral is this student's own fortnight: without a name, overnight physiology identified 94% of wearers—interval 81% to 100%, chance 12.5%—so your data stays local on your laptop. Even sharing only change from your own usual only makes you harder to pick out—1 of 8 instead of 7 of 8, keeping 96% of off-usual flags—never anonymous."

#### **[2:48–3:00] — Closing**
- **On screen:** Hold on `#/` (`Now` thermal poster) as you set the printed paper receipt down for the judges.
- **Closing sentence (one sentence):**
  > "We printed our receipts on paper—every interval, every drop, and every feature we refused to fake—because telling someone the truth is the kindest thing a health app can do."

- **Fallback if live REST sync is attempted and fails:** Leave the plain-language sync error visible and say: *"The room Wi-Fi blocked the live API just now, so Even Keel keeps the exact timestamp of the last real snapshot instead of faking fresh data."*

---

### Script B: "Take Three Breaths With Us" (Live Sensor Bio SDK Breathing Demo)
*Best when the Sensor Bio band + phone SDK live relay is verified on the demo hotspot. Teammate A wears the band silently while Teammate B speaks.*
*Pre-flight:* Confirm `/api/live/status` shows `connected: true` and beats arriving. Open `http://127.0.0.1:8770/#/breathe?source=live&rate=6` in Tab 1 (with `#/?asof=night` one click away in the top nav).

#### **[0:00–0:15] — First 15 seconds (word for word)**
- **On screen:** `#/breathe` — the big deep-blue square of water gently pulsing at rest beside the live beat-status line (`Live. Beats are arriving from the band.`).
- **Say (word for word):**
  > "You have sat through pitches all evening, and every wearable app on the market wants to wind you up with a score. Before we show you a single chart, take three slow breaths with that blue square while my teammate wears the Sensor Bio band live."

#### **[0:15–0:55] — Live Window 1 (30 seconds of real breath + live SDK beats)**
- **On screen:** Click `Start` (`6` breaths/min). Teammate A rests their forearm still and breathes silently (`In 5..4..3..2..1`, `Out 5..4..3..2..1`). The live beat-to-beat trace draws across the pacer ribbon in real time via SSE from the phone SDK. At `0:45`, Window 1 seals.
- **Say (unhurried, lower voice, leaving two genuine 3-second quiet beats so the room actually breathes):**
  > "In as it swells… out as it sinks. No microphone, no chest strap. Our phone app is streaming real beat-to-beat intervals once a second from the Sensor Bio SDK straight to this browser—no cloud round trip. Every breathing app hands you a gold star even if you put your phone on the table. Even Keel watches your heartbeat stretch on the exhale and shrink on the inhale, and checks in plain JavaScript whether your body actually fell in step. Watch Window 1 close right now…"
  - *(If Window 1 passes:)* *"There it is—real beats from a real wrist, locked to the water."*
  - *(If stage nerves make Window 1 miss:)* *"Look—stage nerves broke the lock, and instead of handing us a fake green 'calm' badge, it told us honestly: not yet."*

#### **[0:55–1:30] — Window 2 building + the honest pacer receipt**
- **On screen:** Let Window 2 run for 10–15 seconds as the 45-second `breath_rate` estimate prints below. Click the `pacer` receipt tab to slide up the torn till receipt (`HELD UP`, validation `0.927`, final `0.863 [0.728, 0.987]`, `on this band, paced: not yet tried`). Close the sheet.
- **Say:**
  > "Every screen in Even Keel opens to its till receipt. On held-out ECGs from one public study, this 30-second pacer check recognised paced breathing 86.3% of the time on the one-time final test—interval 72.8% to 98.7%, across eight paced people—with 2.7% wrong-rate flags. And right on the receipt, we print what it cannot prove: it also passes about 26% of people with a natural slow heart rhythm, and nobody has yet run a formal paced-breathing reference study on this band. At 45 seconds, our plain-JS breathing rate also prints—0.87 breaths per minute error at slow rates on 64 unseen people, 3.18 overall."

#### **[1:30–2:12] — The real student's two weeks & 4.1-hour morning**
- **On screen:** Click `Now` (`#/` -> scroll to `The morning of Nov 30` via `#/?asof=night` or scroll past the thermal relief map to `This morning` and the black `STOPPED` refusal block).
- **Say:**
  > "That same honesty runs across the rest of the app, backed by the Sensor Bio REST API and about 13 gigabytes of raw exports across 50 bands. This is one university student's real two weeks drawn as terrain—five nights under five hours, three blank days when they took the band off, never scolded as a broken streak. After a 4.1-hour night, instead of yelling 'critical strain,' Even Keel says 'Red marks different, not better or worse,' suggests the smallest step back into their own usual sleep score, and stamps a giant `STOPPED` over heart-rate forecasting—because across eight unseen people and 68 nights, forecasting tomorrow's resting HR or HRV scored 0.000."

#### **[2:12–2:48] — 3 AM Rhythm & Lab refusals**
- **On screen:** Click `Rhythm` (`#/rhythm`), showing **"Nothing that needs a second look"** (`2 of 2,675`, `75 hours apart`), and then click `Lab` (`#/lab?section=failed` -> scroll briefly to `The signature`, `0.94`).
- **Say:**
  > "On Rhythm, only two of 2,675 readings crossed our 1-in-2,000 unseen-wearer line—75 hours apart—so Even Keel refuses to trigger a 3 AM scare, while showing openly that final-test AF-like flagging dropped from 81.5% to 61.9%—interval 32% to 90%—with zero real AF cases ever seen on this band. In the Lab, 54 candidates went through 49 sealed validations and 13 one-time final tests: we stopped night breathing-events at 0.58 AUROC, stamped arousal `WEAK` at 0.573 so we never call it stress, and keep your data local because overnight physiology identifies a person 94% of the time, interval 81% to 100%."

#### **[2:48–3:00] — Closing**
- **On screen:** Click back to `#/breathe` (showing the live session trace still resting in blue) and place the printed paper receipt on the table.
- **Closing sentence (one sentence):**
  > "Live beats off the Sensor Bio band, open receipts for every claim, and a health app calm enough to tell you the truth when your heart is racing."

- **Fallback if the live phone SDK relay disconnects before `0:15`:** Click `Recording` (clearly badged `Replay, unpaced recording`) or `Simulated` (clearly badged `Simulated`) and say: *"The room hotspot dropped the phone relay just now, so I'm running the exact same JavaScript engine on a clearly labelled simulated stream—watch what happens when I switch from following to off-pace live."*

---

### Script C: "What Care Looks Like at 3 AM" (The Quiet Counter-Statement for High-Sympathy Rooms)
*Best when pitching right after high-emotion clinical pitches. Matches their emotional gravity through pure human care—without making a single medical claim and without mentioning or criticizing any other team.*
*Pre-flight:* Open `http://127.0.0.1:8770/#/?asof=night` scrolled to `Now` hero. Keep `#/rhythm`, `#/lab?section=wall`, and `#/lab?section=signature` one click away. Physical paper receipts in hand.

#### **[0:00–0:15] — First 15 seconds (word for word)**
- **On screen:** `#/` (`Now` hero) — warm paper, thermal relief map, blank hatched sea at the bottom.
- **Say (word for word):**
  > "The moments people actually reach for a wrist band aren't sunny afternoons—they're 3 AM, running on broken sleep, worried about yourself or someone you love. That is the exact moment a device has a duty not to guess."

#### **[0:15–0:58] — Act 1: Care on a broken night**
- **On screen:** Hover `Nov 23` (`3.6 h`) and `Nov 29` (`4.1 h`) on the map, then scroll to `The morning of Nov 30` (`Replayed`) showing `4.1 h` asleep, *"Red marks different, not better or worse"*, **"Sleep 5.25 h or more tonight"**, and the black `STOPPED` refusal (`0.000` heart-forecast skill).
- **Say:**
  > "Think about anyone living through broken nights—a student in exam week, or a new parent sleeping in three-hour stretches. This is one real university student's fortnight on the Sensor Bio band: five nights under five hours, down to 3.6 hours. On a descriptive check of nine other band wearers over 91 nights, the band's own resting heart rate read about half a beat lower per extra hour of night, while a fixed 0.5-to-4-hour window didn't fall the same way—a 0.78 beat-per-hour difference, interval 0.29 to 1.29. So on a short night, Even Keel refuses to alarm you, refuses to scold a blank day when you took the band off, suggests the smallest reachable step—5.25 hours—and stamps `STOPPED` on forecasting tomorrow's heart rate because our model scored 0.000 across eight unseen people."

#### **[0:58–1:42] — Act 2: Care in a scary moment**
- **On screen:** Click `Rhythm` (`#/rhythm?reading=2033`). Show **"Nothing that needs a second look"**, *"A wellness screen, never a diagnosis. A quiet field is not an all-clear."* Scroll to `The receipt`: `81.5%` validation over `61.9%` final (`[31.9%, 90.3%]`) and the black box: *"It has never been shown a real case on the band."*
- **Say:**
  > "Now think about 3 AM fear. Out of 2,675 readings from this student, two crossed our 1-in-2,000 unseen-wearer irregular-rhythm line—right near the 1.3 chance predicts, seventy-five hours apart. We never fire an alert on one noisy reading, and we show you a slipped strap scatters heartbeats the same way. Just as important: we never hand you a false all-clear. Right on screen we show that on degraded public ECGs, AF-like flagging dropped from 81.5% on validation to 61.9%—interval 32% to 90%—on the final test, with 0.5% normal-rhythm flags and zero real cases ever seen on this band. Care means telling you where the wrist band ends and a human doctor begins."

#### **[1:42–2:20] — Act 3: Care in what we refused to ship & what you breathe**
- **On screen:** Click `Lab` (`#/lab?section=wall` pausing on `WEAK` arousal `0.573`, then `What failed` `STOPPED` stamps), then a 10-second flash of `#/breathe` (`Breathe with the water`).
- **Say:**
  > "Across 54 candidates, 49 sealed validations, and 13 one-time final tests on 50 bands and ~13 gigabytes of raw exports, every feature that failed stayed visible as `STOPPED`—including a night breathing-events screen we cut at 0.58 AUROC against our 0.65 gate. Our arousal step dropped to 0.573—interval 0.482 to 0.665, crossing a coin flip—so we stamped it `WEAK` and refused to call it stress. Instead, when you need a floor under your feet, `Breathe` lets you follow slow water while plain JavaScript checks your live Sensor Bio heartbeats—86.3% final sensitivity, interval 72.8% to 98.7%, on eight paced people from a public study, honestly marked not yet tested on this band."

#### **[2:20–2:48] — Act 4: Care for your dignity when you share**
- **On screen:** Click `Lab` -> `#/lab?section=signature` (the student's heartbeat spiral beside **`0.94`** `[0.81, 1.00]`).
- **Say:**
  > "And if you ever worry about someone you love far away—or about who holds your data—look at this spiral drawn from this student's heartbeats. On our held-back group of eight people, overnight physiology alone re-identified the wearer 94% of the time, interval 81% to 100%, versus 12.5% chance. We confirmed once that sharing only change from your own usual average cuts identification from 7 of 8 down to 1 of 8 while keeping 96% of off-usual flags—harder to pick out, still not anonymous—so by default Even Keel keeps your body's data on your own machine."

#### **[2:48–3:00] — Closing**
- **On screen:** Hold on `#/` (`Now` poster) as you set the printed paper receipt on the judges' table.
- **Closing sentence (one sentence):**
  > "In a world full of gadgets eager to guess at your health, Even Keel gives you something rarer: a device that keeps its head, shows its receipts, and tells you the truth when you need it most."

- **Fallback if a judge asks in Q&A why we didn't build a clinical alert like postpartum complications:** *"High-stakes care matters deeply—and that is exactly why we refused to call a wellness wrist band a medical detector. Before anyone relies on a wrist signal in a crisis, it has to survive unseen-person testing and print its receipts in plain sight."*

---

## 5. Ten Questions the Team Must Answer Truthfully Before Any of This Works

None of the emotional pull above survives if even one sentence on stage is slightly fake, unverified, or uncomfortable for the speaker. Answer all ten honestly before 1:00 PM today:

1. **Who is the university student in `state.json`, and have they given explicit, unpressured consent to have their real fortnight shown on a 1440×900 projector?**
   Their data shows five nights under five hours (including a 3.6-hour night), three unworn days, and a 3,464-step median. Never put a real person's physiology on stage unless they have looked at `#/` and `#/rhythm` themselves and genuinely said yes—and never mention their name, major, or user ID.

2. **What timezone was the student actually in from November 20 to 29?**
   Look closely at `state.json`: their median sleep onset reads **`06:05`** and mid-sleep **`08:35`–`08:40`** (`2026-11-20` `06:25` to `13:45`, `2026-11-26` `08:07` to `13:35`). Were they genuinely sleeping from dawn to early afternoon during crunch week, or was the band/API offset from another timezone? **Do not say "they went to bed at 6 AM" on stage unless you verify this with the wearer.** Calling a timezone bug "a student pulling all-nighters" would betray Even Keel's entire promise.

3. **Does anyone on the team have a real, personal story about a wearable scaring them, scolding them, or letting them down—and are they genuinely willing to tell it cleanly in 15 seconds?**
   A single true, unembellished line from a teammate's real life beats ten abstract personas. If nobody has a true story—or if the person who has one doesn't want to share it in front of strangers—**do not invent one and do not pressure them.** Script A and Script B work completely on the real student's two weeks and the universal 3 AM moment without needing personal confession.

4. **Has anyone on the team actually worn the Sensor Bio band through a real 3-minute paced-breathing session on `#/breathe` yet?**
   Right now, `breathe.js` and `RESULTS.md` state honestly that paced breathing has *"not yet [been] tried on a paced session recorded with this band."* Before choosing Script B, test it live on a real teammate's wrist before 1:00 PM: check signal quality, motion sensitivity, SSE latency, and whether `pacer_score` actually crosses `0.187` on the band. If it does not lock reliably, know that upfront and decide whether you want to demo the honest miss or run Script A.

5. **If the live breathing demo misses Window 1—or the hotspot drops—will the speaker stay genuinely calm and embrace the honest result, or flinch and get defensive?**
   A flinch ruins the entire thesis; a calm smile and *"Look—stage nerves broke the rhythm, and it refused to hand us a fake green badge"* can actually *win* the room. Rehearse the failure path twice out loud until the speaker's shoulders stay relaxed when it happens.

6. **Are we syncing a fresh night from last night (`Dec 5–6`) onto `state.json` before tonight, or intentionally presenting the Nov 19–Dec 3 snapshot via `#/?asof=night`?**
   Right now `state.json`'s newest night is `2026-11-29` (`6 days` old) and its `latest` REST reading is `78 bpm` on `Dec 3, 7:05 PM` (`hrv: 0`). If someone syncs the band at 4 PM without warning the speaker, every single number in Script A's `This morning` walkthrough (`4.1 h`, `5.25 h`, `50.1 bpm`) will change! Lock the snapshot policy before 1:00 PM—and if you sync fresh data, re-read `#/` and update the spoken numbers to match.

7. **Can every single teammate keep zero snark, zero shade, and zero superiority toward the rival postpartum team—both on stage and during Q&A?**
   If judges sense even a trace of *"look how much smarter and more rigorous we are than those emotional people,"* we lose the room immediately. Respect for human stakes must be real. Practice answering *"Why didn't you tackle something urgent like postpartum complications?"* with genuine warmth before stepping on stage.

8. **Can the speaker say our harshest caveats out loud—slowly, clearly, and without speeding up like legal fine print?**
   *"Never shown a real AF case on this band."* *"Fewer than five wearers set the final rhythm threshold."* *"Harder to pick out, not anonymous."* *"Final baseline test still pending."* If the speaker rushes those lines, they sound like disclaimers. If they say them calmly at full volume, they sound like character.

9. **Which UI pieces will actually be merged, stable, and verified at `1440×900` on the pitch laptop by 1:00 PM—and do we have the discipline to cut anything unverified from the script?**
   Other agents are editing `webapp/` in parallel (`privacy`, `longview`, `own-band`, `cards`, `Sleep`). Never leave a click or screen in your spoken script unless you personally clicked it on `http://127.0.0.1:8770/` on the exact pitch laptop after 1:00 PM.

10. **Honestly: do we believe this, or are we just trying to beat another team's pitch angle?**
    Judges at a wearable company have finely tuned radars for synthetic empathy. The emotional thesis in Section 1 only lands if the person holding the microphone genuinely believes that false certainty on a wrist band hurts real people—and that restraint, receipts, and plain truth are how health technology grows a conscience.
