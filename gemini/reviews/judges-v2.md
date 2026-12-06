# Three Judges Score the New Even Keel Pitch

Rubric: Creativity 35, Use of the Sensor Bio SDK and biometric data 25, Working demo 20, Polish 20 (total 100). Judges are looking for inventive, innovative, and health outcome.

---

## Judge 1: The Sensor Bio Engineer

### Scores

- **Creativity (27/35):** Turning a wrist band into a personal coin-flip test lab with visible failure receipts is inventive, though Twin and Ask dilute that core into a crowded nine-tab tour.
- **Use of the Sensor Bio SDK and biometric data (17/25):** The team touched all three Sensor Bio surfaces and uncovered real export and night-length artefacts in the written docs, yet zero positive breathing or rhythm cases were recorded on the band itself and the iOS SDK app is meeting a Mac for the first time tonight.
- **Working demo (13/20):** Labelled fallbacks for replay, simulated beats, and cached answers show strong discipline, but chaining nine tabs, a first-day phone relay started at minus 1:10, a live language-model call, and a Vercel page over a hotspot makes the stage path fragile while the core trial screen stays on a sample.
- **Polish (15/20):** The visual receipts and honest stage rules are sharp, yet rushing through nine tabs in three minutes compresses the signal story and leaves unfinished edges like four unsigned personal-baseline final numbers in the card check.
- **Total: 72/100**

### When I stopped listening, and why

**2:28 to 2:42 (Tab 8, `#/lab?section=cards&tamper=1`),** right at: *"Our results sit on receipts signed with our key. One digit changed: void. Our own key, not an outside audit."*

As an engineer, the moment you tell me the signature uses your own key with no outside audit (and, as your Q&A admits, no trusted clock), I tune out. Self-signing with a key you control shows only that a static file was not edited after you signed it; it says nothing about sensor fidelity, streaming stability, or research discipline. Burning this block and a table card on a self-signing show, while saying zero words on stage about the real signal work you actually did (undoing the band's packets-of-five export timestamps from about 35 ms down to 1.4 ms asleep and 2.0 ms awake, or showing why a fixed sleeping window avoids the short-night resting heart-rate artefact at p 0.0005 against p 0.3943), felt like hiding strong hardware work behind weak crypto.

### The single claim I would challenge

**"Slow breathing the band checks live."** (0:48 to 1:12, Tab 2)

Every positive paced-breathing recording behind the 0.863 [0.728, 0.987] figure came from 8 people in one public ECG study, never from optical wrist intervals on the Sensor Bio band. Optical wrist data drops beats and handles motion differently from chest ECG, your on-screen 4-of-6 session rule has no sealed test (only single 30-second windows were scored, and the protocol line was 3 of 6), and the rule passes 0.263 [0.120, 0.423] of people whose heart rhythm naturally swings near 6 per minute without pacing. Saying the band checks slow breathing live implies wrist-level verification you have not measured.

### The question I would ask

Your iOS app on SensorBioSDK 7.0.0 meets a Mac for the first time today, the public site's phone-app account door is switched off, your account code has only passed 86 checks against a mock API with fake keys, and zero paced-breathing or AF cases have been recorded on our band: what actually ran end to end on real Sensor Bio hardware before you walked on stage?

### What the rival team (a complication-detection app for new mothers) does better

The rival team points one clear biometric pipeline at one unmistakable health outcome. Even if their signal processing is rougher than Even Keel's 54-candidate research harness, an engineer immediately grasps why wearing the band day and night matters, which body signals drive the alert, and what clinical action follows. Even Keel spreads its Sensor Bio integration across a night card, a sample trial, an uncalibrated live breathing check, a locked twin, a sleep window, and an LLM wrapper, so the best biometric engineering sits buried in `README.md` instead of anchoring the three minutes.

---

## Judge 2: The Clinician

### Scores

- **Creativity (29/35):** Putting pre-registered stop rules, coin-flip self-trials in blocks of four, and open refusals at the center of a consumer wellness app is genuinely inventive in a field full of overclaiming.
- **Use of the Sensor Bio SDK and biometric data (16/25):** Person-level splits, 49 sealed validation runs, 13 one-time final tests, honest 95% intervals, and a fixed sleeping window show serious scientific care, yet zero real trials have finished and every positive breathing or irregular-rhythm metric comes from public ECG recordings rather than the band.
- **Working demo (14/20):** Stamping SAMPLE, HYPOTHESIS, REFUSED, and STOPPED openly on stage earns rare clinical trust, but the main trial screen is still a made-up sample and the Ask checker verifies only that a figure exists in a cited source, not that the sentence attached it to the right measure.
- **Polish (15/20):** The spoken script avoids diagnostic claims and stays disciplined on wellness wording, though racing across nine screens blurs the core message and never states a concrete health outcome or names which night measures the trial tracks.
- **Total: 74/100**

### When I stopped listening, and why

**1:12 to 1:30 (Tab 4, `#/twin?section=whatif`),** right at: *"Twin: if you keep this up, what did published studies of other people find? And if you change it? Association, not cause. Your personal twin stays locked until about sixty nights and must beat your own average."*

Up to 1:12, I was on your side because you seemed to respect the line between data and wishful thinking. Then you dragged an interactive red slider labeled CHANGE THIS over observational curves from other people on other devices, added "Association, not cause" as a disclaimer while still inviting the wearer to simulate a different future, and admitted the personal model is locked for "about sixty nights" (a team plan, not a measured number, for a model whose final test showed 0.000 skill on resting heart rate and HRV). Putting an interactive what-if knob on observational population curves is the exact wellness-app trick that a stamp in small print does not undo.

### The single claim I would challenge

**"None tells you whether it works for you. Even Keel does."** (0:00 to 0:18, Tab 1)

No real 14-night trial has finished yet, and your own simulations show that a 14-night coin-flip trial only catches a huge shift of 2.47 of the wearer's own night-to-night spreads 4 times in 5 (about 3.4 bpm on the presenter's fixed-window heart rate), while returning NO CLEAR CHANGE on smaller everyday gains and ending NOT ENOUGH NIGHTS about 13% of the time even at optimistic 5% non-adherence and 10% missing nights. Flipping ON and OFF inside blocks of four also leaves no washout between nights, even though poor sleep or late caffeine carries over to the next night. Saying "Even Keel does" promises a level of personal certainty that 14 noisy wrist nights rarely supply.

### The question I would ask

Your own simulation needs a 2.47-spread shift (about 3.4 bpm on the presenter's fixed-window sleeping heart rate) to catch a real effect four times in five, and your coin flips ignore carryover between consecutive nights: when a wearer tests cutting caffeine after 2 PM or going to bed 45 minutes earlier and gets NO CLEAR CHANGE, how do you stop them from abandoning a genuinely helpful habit because your trial was underpowered?

### What the rival team (a complication-detection app for new mothers) does better

The rival team starts from a clinical risk where every judge immediately sees the health outcome: postpartum complications cause serious harm and send new mothers back to the hospital. Even if I would challenge their false-alarm rate and study group in Q&A, they pass the first clinical test that Even Keel sidesteps: if the tool works, a patient's health meaningfully improves. Your own Q&A admits you have run no outcome study and claim none, leaving bedtime and caffeine habits looking modest beside maternal safety.

---

## Judge 3: The Investor

### Scores

- **Creativity (24/35):** Turning a wearable into a personal habit-testing lab with open receipts is a sharp brand wedge against generic readiness scores, yet too much of the pitch drifts into audit mechanics built for hackathon judges rather than everyday wearers.
- **Use of the Sensor Bio SDK and biometric data (15/25):** Building across the REST API, raw export, iOS SDK, Vercel accounts, and direct Connect shows serious execution, but requiring an in-person claim code or a personal Sensor Bio key while leaving the phone-app door off and the twin locked for about 60 nights blocks real users from onboarding next month.
- **Working demo (12/20):** The screens load cleanly, yet sprinting across nine tabs where five key moments read SAMPLE, locked, REFUSED, STOPPED, and VOID never lets a buyer feel why a normal person comes back on day two.
- **Polish (14/20):** The prose is crisp and the closing line is memorable, though cramming nine tabs into three minutes contradicts "three true things" and spends 2:12 to 2:42 on lab internals instead of user pull.
- **Total: 65/100**

### When I stopped listening, and why

**2:12 to 2:28 (Tab 7, `#/lab?section=failed`),** right at: *"Why believe any of it? This is the feature we came to build: a night breathing-events screen. We wrote the rule first. It needed 0.65. It reached 0.58. So it is stopped, and it stays on screen."*

By 2:12, I had already seen a sample trial with no real users, a breathing check never tested on the band, a locked twin, a brief sleep window, and an AI screen that printed REFUSED. At the exact moment a pitch should pivot to who signs up next month and why they stay, you spent the next two beats celebrating a feature you killed at 0.58 and then changing one digit to void your own card. Right there I stopped seeing a consumer product and started seeing a research audit dressed up as an app.

### The single claim I would challenge

**"On the public site you sign up with a handle, no email, and link your own band. A year holds twenty-six fortnights. Keep what moves your nights, drop what doesn't."** (2:42 to 3:00, Tab 9)

First, an everyday wearer cannot simply sign up and link a band next month: linking needs either a 12-character claim code handed to you in person or your own Sensor Bio API key, the phone-app door is switched off on the public site, and account sync has not yet run against the real Sensor Bio API with a real key. Second, "twenty-six fortnights" assumes a consumer will obey an evening coin flip on caffeine or bedtime for 14 nights with zero interim feedback, accept NO CLEAR CHANGE most of the time, and then immediately sign up for fortnight two.

### The question I would ask

If a normal wearer signs up next month, obeys a coin flip on caffeine or bedtime for fourteen nights with zero feedback, gets NO CLEAR CHANGE because only a 2.47-spread shift (about 3.4 bpm on the presenter's heart rate) reliably triggers MOVED IT, and sees their personal twin locked for about sixty nights, why do they open your app on night fifteen?

### What the rival team (a complication-detection app for new mothers) does better

The rival team has an obvious user next month, an urgent reason to wear the band every single night, and a clear path to reach buyers through OB clinics, doulas, and employers who already pay for postpartum care. New mothers and their partners do not need to be convinced to care about complications. Even Keel targets an undefined wearable owner and asks them to accept higher daily friction (coin flips, waiting 14 nights, no comforting scores) in exchange for less certainty.

---

## Pitch Coach

### Ten exact script edits, ordered by value

Every replacement below matches an exact substring of the spoken script in `SUBMISSION/pitch.md`, is the same length or shorter in both words and characters, and uses only facts and figures already in the submission files. None of the ten spans overlap, so all ten can be applied together.

**1. Beat 1 (0:00 to 0:18, Tab 1): state the health outcome, fix the overclaim, and remove the double "band" confusion**
- **Existing:** `None tells you whether it works for you. Even Keel does. This is a real night from this Sensor Bio band, against the wearer's own usual. And this band on top is today's coin.`
- **Replace with:** `None tests what moves your sleep or heart rate. Even Keel does. This is a real Sensor Bio night against the wearer's usual, with tonight's trial coin on top.`
- **Why it raises the score:** Puts the concrete health outcome (sleep or heart rate) in the second sentence, changes "whether it works for you" to the honest claim "tests what moves your sleep or heart rate" (answering the Clinician's top challenge), and removes the confusing repetition of "band" for both the wrist strap and the UI bar.

**2. Beat 4 (1:12 to 1:30, Tab 4): turn Twin from an observational gimmick into a trial picker and own the 0.000 heart-forecast finding**
- **Existing:** `Twin: if you keep this up, what did published studies of other people find? And if you change it? Association, not cause. Your personal twin stays locked until about sixty nights and must beat your own average.`
- **Replace with:** `Twin sets your habits on published studies to pick what to test next: association, not cause. The personal twin stays locked until about sixty nights because heart forecasts add zero to your average.`
- **Why it raises the score:** Eliminates the Clinician's exact tune-out moment, turns a locked feature into an honest feeder for Trials (helping the Investor see a single product loop), and surfaces the 0.000 heart-forecast finding as clear restraint.

**3. Beat 9 (2:28 to 2:42, Tab 8): replace empty self-signing talk with the 54-method and 13-final-test research record behind the 21 cards**
- **Existing:** `Our results sit on receipts signed with our key. One digit changed: void. Our own key, not an outside audit. The card on your table runs this check on your own phone.`
- **Replace with:** `Fifty-four methods, thirteen final tests on unseen people, twenty-one cards we signed. Change one digit: void. Our key, not an audit. Check it on your phone.`
- **Why it raises the score:** Fixes the Sensor Bio engineer's exact tune-out moment by putting the scale of the sealed harness (54 methods, 13 unseen final tests, 21 cards) into the spoken pitch while keeping the honest "not an audit" disclaimer intact.

**4. Beat 2 (0:18 to 0:32, Tab 3): put Sensor Bio's REST API and the fixed sleeping window into the spoken pitch**
- **Existing:** `and the band measures every night. The rules come first, the coin order is hashed, and nothing is computed until the last night.`
- **Replace with:** `and we score a fixed night window from Sensor Bio's API. Rules come first, order is hashed, nothing computed early.`
- **Why it raises the score:** Directly lifts the 25-point SDK and biometric data score by naming the REST API and the fixed-window night-length fix (currently missing from the whole three-minute script) while keeping all three anti-peeking rules.

**5. Beat 6 (1:40 to 1:58, Tab 6): voice the live "Do I have sleep apnea?" refusal and medical-claim guard while the answer streams**
- **Existing:** `A language model writes the words. Code prints a line only if every figure traces to a signed card or your own reading. Otherwise it prints withheld.`
- **Replace with:** `Ask "Do I have sleep apnea?" A model writes; code withholds untraced figures and medical claims, links each line to its card, and refuses.`
- **Why it raises the score:** Makes the clinical safety payoff audible to judges who cannot read small text on a projector, covers the 3-to-9-second wait before pointing at REFUSED, and adds medical-claim withholding plus card links instead of relying only on figure tracing.

**6. Beat 10 (2:42 to 3:00, Tab 9): replace the "three true things" close with a direct health-outcome and receipts close**
- **Existing:** `We would rather tell you three true things than ten comforting ones. Even Keel.`
- **Replace with:** `Stop guessing which habits help your sleep, and see the receipts. Even Keel.`
- **Why it raises the score:** Removes the clash between "three true things" and a nine-tab demo, lands the judges' requested health outcome in the final breath, and ties directly to the receipts brand.

**7. Beat 10 (2:42 to 3:00, Tab 9): make public-site onboarding honest about claim codes and keys**
- **Existing:** `On the public site you sign up with a handle, no email, and link your own band.`
- **Replace with:** `On our public site, sign up with no email and link by claim code or key.`
- **Why it raises the score:** Disarms the Investor's and Engineer's challenge on `#/account` by stating the real linking path upfront so no judge feels misled if they open the site on their phone.

**8. Beat 3 (0:48 to 1:12, Tab 2): soften the band-check overclaim, name beat intervals, and trim the fastest beat**
- **Existing:** `Slow breathing the band checks live. That band streams now through our phone app on Sensor Bio's SDK. Every thirty seconds a window seals.`
- **Replace with:** `One habit checked live: slow breathing. Beat intervals stream now from our phone app on Sensor Bio's SDK, sealing every thirty seconds.`
- **Why it raises the score:** Removes the Sensor Bio engineer's challenged claim ("the band checks live"), names the actual live biometric stream ("Beat intervals"), ties Breathe directly into Trials ("One habit checked live"), and cuts words from the fastest beat in the script (2.6 words a second).

**9. Beat 8 (2:12 to 2:28, Tab 7): frame the stopped feature around wearer trust and disclose the 30-person sample**
- **Existing:** `Why believe any of it? This is the feature we came to build: a night breathing-events screen. We wrote the rule first. It needed 0.65. It reached 0.58. So it is stopped, and it stays on screen.`
- **Replace with:** `Why do wearers trust it? We came to build a night breathing-events screen. Our rule, set first, needed 0.65; on thirty people it hit 0.58. We stopped it and kept the failure on screen.`
- **Why it raises the score:** Shifts the Investor's tune-out beat from a lab boast into a consumer trust argument ("Why do wearers trust it?"), discloses the 30-person sample size for the Clinician, and replaces passive "it is stopped" with active "We stopped it."

**10. Beat 5 (1:30 to 1:40, Tab 5): connect Sleep Window directly to repeat trials**
- **Existing:** `Your sleep window: a proposal from your own nights, by printed rules, stamped hypothesis. One button tests it as a trial.`
- **Replace with:** `Need a next trial? Your nights propose one sleep window, stamped hypothesis. One button tests it for fourteen nights.`
- **Why it raises the score:** Turns a brief, disconnected screen into a clear answer to the Investor's retention question (where trial two comes from) while preserving the Clinician's favorite safeguard ("stamped hypothesis").

---

### The one sentence that should open the pitch

> Every wearable hands out the same wellness advice; Even Keel lets your Sensor Bio band test which habits actually move your sleep or night heart rate.

### The one sentence that should close the pitch

> Stop guessing which habits move your sleep, drop what does not, and check the receipts yourself: that is Even Keel.

---

### What to cut if the live demo eats twenty seconds

**If the 20 seconds are eaten early (on Tab 2 between 0:48 and 1:12, waiting for the phone link or switching to replay):**
Skip **Tab 4 (Twin, 1:12 to 1:30)** and **Tab 5 (Your sleep window, 1:30 to 1:40)** altogether, jumping straight from `Ctrl+2` to `Ctrl+6` (`#/ask`). Together those two tabs free **28 seconds** (the exact 28 seconds `SUBMISSION/pitch.md` already budgets when skipping Tabs 4 and 5). That absorbs the full 20-second slip with 8 seconds of cushion so you still give Ask its 3-to-9-second wait time and still land back on Tab 2 (`Ctrl+2`) at 1:58 right before the live verdict lands at about 2:03. Twin is the weakest screen for both the Clinician (observational what-if slider) and the Investor (locked until about 60 nights), and cutting it also removes a live mouse drag.

**If the 20 seconds are eaten late (at 1:40 waiting on Ask, or at 1:58 waiting on the live verdict):**
Skip **Tab 8 (Signed cards tamper check, 2:28 to 2:42)** and skip switching to **Tab 9 (`#/account`, 2:42 to 3:00)**, keeping only the closing sentence plus one short line from **Tab 7 (`#/lab?section=failed`)**: *"The card on your table checks our signatures on your own phone."* Skipping Tab 8 and the public-site lines saves more than 20 seconds, lets judges run the void check themselves through the `#/judge` card on their table, and removes the hotspot risk (already an approved fallback in `SUBMISSION/pitch.md`).

**Never cut:** Tab 1 (the real Sensor Bio night and opening outcome), Tab 3 (the 14-night coin-flip trial and 1.4% sample receipt), Tab 7 (the stopped 0.58 breathing-events screen), or the closing sentence. Those four carry the product, the health outcome, and the reason to believe it.
