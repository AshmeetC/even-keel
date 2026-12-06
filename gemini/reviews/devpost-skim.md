# Forty-second skim of `SUBMISSION/devpost.md`

Target: a tired hackathon judge opening thirty Devpost pages in a row and giving each page forty seconds.

## 1. What the judge understands at 10, 20, and 40 seconds

This tracks a skim of only the first paragraph, the section headings, and the bold text.

### At 10 seconds
*Reads the title, the first paragraph, and the first two headings (`Inspiration`, `What it does`).*

- **Understood:** Team 18 built a Sensor Bio wrist-band app for testing one personal habit over 14 nights. Something called a "coin" picks ON or OFF nights while the band measures every night, and a "receipt" reports whether the habit worked. The team cares about evidence.
- **Still unclear:** What the band actually measures (sleep, heart rate, breathing, stress?), what "coin" and "receipt" mean in practice, and whether any of this is live today.

### At 20 seconds
*Scans the bold lead-ins inside `What it does` and `How we built it`.*

- **Understood:** There is a product loop, a one-sentence health outcome, and fourteen named screens (**Now**, **Trials**, **Twin**, **Your sleep window**, **Breathe**, **Ask the receipts**, **Account**, **Connect**, **Rhythm**, **Nights**, **Your band**, **Lab**, **More**, **Judge**). Under `How we built it`, the bold list immediately communicates real engineering breadth: **Sensor Bio surfaces, all three:** (**REST API**, **Raw data export**, **Phone SDK**), plus **The research harness.**, **Accounts.**, and **Trials engine.**
- **Still unclear or risky:** Because only screen names are bolded in `What it does` and none of the takeaways are bolded, the section looks like a sprawling list of fourteen tabs rather than one focused product. Names like **Twin**, **Ask the receipts**, **Lab**, **More**, and **Judge** do not explain themselves on a skim.

### At 40 seconds
*Scans `What held up and what failed`, then drops past `Challenges`, `What we are proud of`, `What we learned`, `What is next`, and `Built with`.*

- **Understood:** The heading `What held up and what failed` signals unusual honesty. The bold list (**Pacer check**, **Breathing rate**, **Irregular rhythm**, **Arousal step score**, **Personal baseline**, **Privacy**, **Trials engine**, **Accounts**, **Ask the receipts**, **Stopped by our own rules**) shows the team tested many components and cut ideas that failed. **Stopped by our own rules** is the one bold phrase on the whole page that carries a complete argument by itself.
- **Missed completely:** The last five sections (`Challenges`, `What we are proud of`, `What we learned`, `What is next`, `Built with`) contain no bold text at all. A 40-second skimmer walks away without seeing the team's sharpest differentiators: 21 cryptographically signed proof cards that a judge can void on their own phone by changing one digit, a language model that prints `WITHHELD` instead of guessing a number, stopping the very night-breathing feature they came to build, fixing the band's 5-beat packet timestamping from 35 ms down to 1.4 ms asleep, and catching the short-night resting heart rate artefact.

**40-second takeaway:** "Honest, technically serious Sensor Bio app for 14-night habit trials using all three data surfaces, with a lot of screens." The judge gets SDK depth and rigor, but misses the live phone-verification hook and the anti-hallucination AI hook.

## 2. Three sentences a judge would quote to another judge

1. **"We stopped the feature we came to build, by a rule written before we saw a result, and we show it."** (`What we are proud of`, line 135)
   Why it sticks: Almost every hackathon team buries failed work. Pre-registering a bar, missing it, killing the original headline feature, and displaying it stamped `STOPPED` immediately sets Team 18 apart.
2. **"A judge can check our receipts on their own phone, and void one with a single digit."** (`What we are proud of`, line 137)
   Why it sticks: It turns an abstract claim about scientific integrity into a ten-second hands-on test another judge can run during deliberation.
3. **"A language model writes the words, and code prints a line only if every figure in it traces to a signed card or your own reading."** (`What it does`, lines 38-39)
   Why it sticks: Judges see dozens of generic health chatbots. A hard programmatic gate that withholds untraceable numbers is concrete, memorable, and easy to retell in one breath.

Note that two of these three best lines are hidden near the bottom in unbolded bullets, and the third sits halfway down a twelve-bullet screen list.

## 3. Three sentences a judge would skip

1. **"Find your pace, Calm or just slow, Stage mode, Your day from your nights (alertness hour by hour from a published sleep model), A card for someone who worries, Two weeks on paper, Two sensors one heart, Pocket receipt (a phone camera and a fingertip), Direct sensor link (a Bluetooth heart-rate sensor straight to the laptop), and A shorter flash (a stop-early rule for the band's 45-second reading, written out as a C header for the band maker)."** (`What it does`, lines 47-51)
   Why it gets skipped: Seventy-eight words packing ten distinct features into one run-on sentence inside the eleventh bullet. Eyes bounce off by item three, missing three genuinely creative builds at the end.
2. **"After the last night the engine compares the medians of ON and OFF nights, with a 90% resampling interval and an exact permutation test over all 432 orders the coin could have made."** (`How we built it`, lines 83-85)
   Why it gets skipped: Reads like a statistics appendix. In a quick skim, judges want to know why the math protects against fooling yourself, not the mechanics of the test.
3. **"Personal baseline: on its one-time final test, 6 people with one new night each, skill over their own plain average was 0.247 [0.226, 0.271] (validation 0.235 [0.188, 0.275], 8 people, 68 nights)."** (`What held up and what failed`, lines 100-101)
   Why it gets skipped: Two stacked bracketed intervals plus an undefined metric ("skill") create an immediate wall of decimals.

## 4. Words that read as jargon to a newcomer

### The six terms that trip readers first
- **coin** (lines 4, 17, 27, 30, 82, 84): Used as shorthand for random assignment ("tonight's coin", "coin order"). To someone who has not seen the app, "tonight's coin" sounds like crypto or a daily streak reward until they piece together that it means a random ON or OFF schedule.
- **receipt** (lines 4, 17, 38, 45, 46, 49, 52, 83, 115, 127, 137): Used for four different things without ever introducing the till-receipt visual idea: a trial verdict, a signed evidence card, the source for `Ask`, and a phone-camera breathing result. A first-time reader does not picture a printed proof slip showing sample size, range, limits, and a grade stamp.
- **twin** (lines 19, 31, 32, 145, 150): Appears suddenly in line 19 ("Meanwhile the twin shows...") without saying "digital twin" or explaining what it predicts. It also names two separate things: published curves from other people (live now) and a personal forecast model (locked until 60 nights).
- **hashed** (lines 30, 83): "the coin order is hashed" assumes the reader knows why hashing matters here. Plain meaning: locked with a fingerprint before night one so nobody can peek or rearrange bad nights later.
- **sealed** (lines 68, 77): Used with two different technical meanings nine lines apart. Line 68 ("sealed data", "sealed validation runs") means held-out test sets hidden from developers; line 77 ("Every stored file is sealed with AES-256-GCM") means authenticated encryption. Pick two different plain words.
- **permutation** (line 84): "exact permutation test over all 432 orders" is statistics jargon. Plain meaning: checks every possible 14-night ON/OFF schedule to see how often luck alone would match your result.

### Other insider terms on the page
- **arms** (lines 82, 85): Clinical-trial wording ("stay balanced", "5 usable nights in each arm") where "ON nights and OFF nights" is clearer.
- **its name is blinded** (line 77): Cryptographic storage phrasing. Plain meaning: file names are scrambled so the storage bucket does not reveal whose file it is.
- **phone-app door** (lines 79, 114, 150): Internal nickname for linking an account through the Sensor Bio iOS SDK token. It is called a "door" without ever listing the three linking doors.
- **skill** (lines 101, 118): Forecasting jargon with no scale given. Readers do not know whether 0.247 is good or terrible unless told that 0 means no better than your own average and 1 is a perfect forecast.
- **blocks of four** (line 82): Trial-design shorthand for "two ON nights and two OFF nights in every four-night stretch".
- **ledger** (lines 19, 44, 149): Next to "coin" and "hashed", "ledger" makes a skimming judge briefly wonder if this is a blockchain app. "History" or "log" avoids that detour.
- **resampling interval** (line 84) and **matched window** (line 143): Bootstrap phrasing and shorthand for "the same fixed hours of every night".
- **AF** (lines 96, 126): Used without spelling out "atrial fibrillation" on first mention.
- **receipts** vs **cards** (lines 39, 45, 72): Alternates between "21 receipts" and "21 cards" without stating they are the same signed evidence records.

## 5. Undersells and oversells against what is actually built

### Where the page undersells what is built
1. **Browser-only raw export scoring (`#/band`) and parity proof:** Line 44 gives `Your band` nine words ("a raw export scored in your browser, never uploaded"). The real screen (`webapp/js/screens/band.js` and `webapp/data/exportlab.json`) runs the full scoring pipeline inside a Web Worker, displays a live network request counter proving zero outbound requests after a file is dropped, and matches the Python pipeline across 2,680 real wearer readings with zero out-of-tolerance values. That is a major privacy and engineering win hidden in half a clause.
2. **Standout standalone prototypes buried in `More` (`#/bench`):** Packing ten built pages (eleven features in `webapp/proto/manifest.json`, counting the printable judge handout) into one 78-word sentence hides features that directly score high on Creativity and SDK/hardware depth:
   - **Pocket receipt**: lets any judge without a Sensor Bio band get a breathing-check receipt using only a phone camera and fingertip, with nothing leaving the phone.
   - **Direct sensor link**: live Web Bluetooth heart-rate streaming straight into Chrome with no phone in between.
   - **A shorter flash**: stop-early battery and LED savings rule worked out on 2,680 readings and exported as a firmware C header for Sensor Bio.
   - **Two sensors, one heart** and **A card for someone who worries**: live cross-sensor pulse verification and a privacy-preserving weekly family update built directly on the team's re-identification finding.
3. **Live WebCrypto verification on `#/judge` and try-it-now access:** The live site URL (`https://even-keel-nine.vercel.app`) only appears at the bottom under `Paste into Devpost's fields`, never in the story. Also, `#/judge` does not just check three slips; on load it runs live browser WebCrypto Ed25519 checks across all 21 signed cards with millisecond timings, then lets the judge tamper with one digit in memory to watch the `VOID` stamp appear.
4. **Hardware and signal-processing discoveries buried in `What we learned`:** Undoing 5-beat packet timestamping (cutting error from about 35 ms to 1.4 ms asleep and 2.0 ms awake) and proving that short-night resting heart rate rises are a computation artefact (p 0.0005 vs p 0.3943 on a matched window) are top-tier biometric findings. Placing them near the bottom under `What we learned` buries core evidence for the 25-point biometric rubric.
5. **Interactive sample trial in `#/trials` and Sleep Window handoff:** `#/schedule` feeds a proposed sleep window straight into `#/trials`, and `#/trials` ships with a working sample running trial and finished verdict receipt so a judge can experience the full loop today. The page never invites judges to try it.

### Where the page oversells something marked as not yet run or limited
1. **The 14-night trial loop vs "No real trial has finished yet":** The opening paragraph and `What it does` describe getting personal `MOVED IT` / `NO CLEAR CHANGE` verdicts in present tense as if wearers are already completing trials. The caveat ("No real trial has finished yet", only simulated trials) does not appear until line 111. Putting "calibrated on 16,000 simulated trials, ready for its first real 14-night run" near the top avoids a jarring drop later.
2. **Accounts vs "Not yet run against the real API with a real key":** `What it does` opens with "You sign in with your own account and link your own band" (line 16), and `How we built it` describes the full Vercel account flow in present tense (lines 75-80). Only at line 114 do we learn it has been tested only against a stand-in mock API and not yet run against the real Sensor Bio API with a real key.
3. **Live breathing check on the band vs unbuilt iOS relay and zero band recordings:** Line 36-37 says "breathe with a pacer while the band's beat timing shows whether your heart rhythm followed it... This is the habit the band can check live." Yet line 65 admits the iOS SDK relay's first Mac build is on demo day, and line 93 admits nobody has recorded paced breathing on the band yet (all validation is on one public ECG study). That front-loads a live-band promise whose caveats sit 30 to 60 lines later, and skirts close to the team's own do-not-claim rule against claiming the pacer check works on the band.
4. **`Ask the receipts` on the public site vs laptop-only live model:** Lines 38-39 pitch `Ask` as a live question box. In the actual app (`webapp/js/screens/ask.js`), live Claude Haiku answers only run on the demo laptop server; on the public Vercel site that Devpost links to, the text box is disabled and only pre-printed cached answers (`Printed earlier`) are clickable. Mentioning that live queries run on the demo laptop while the public site shows pre-checked receipts prevents a judge from thinking the page is broken.
5. **Personal Twin vs locked and 0.000 skill on heart measures:** Line 20 says the twin "fills in a personal model of you as your nights add up." In practice, the personal twin is locked until about 60 nights and every tested model scored `0.000` beyond plain personal average on resting heart rate and HRV (lines 101-102, 118). Framing it as "locked until 60 nights and only unlocked if it beats your own average" right at first mention is cleaner and more accurate.

## 6. Tightened copy

All three drafts below use only facts and numbers already present in `SUBMISSION/devpost.md`.

### First paragraph (47 words; limit 50)

Even Keel turns a Sensor Bio band into a personal test lab. Pick one habit; for 14 nights a random ON or OFF schedule checks whether it moves your sleep or night heart rate. Every claim carries a signed proof card, and failed ideas stay on screen.

### What it does (115 words; limit 120)

**Test one habit at a time.** Pick one of five habits, lock a random 14-night ON or OFF schedule, and let your band measure every night. You get a personal verdict: MOVED IT, NO CLEAR CHANGE, or NOT ENOUGH NIGHTS (16,000 simulated trials; no real trial has finished yet).

**Use your own data.** Compare nights to your usual, view published habit curves, pace your breathing, flag candidate irregular-rhythm episodes, or score raw exports in your browser with no upload.

**Verify every claim.** Our language model prints WITHHELD if any number cannot trace to a source. Check 21 signed cards in your browser, change one digit to void one, and see three failed ideas stamped STOPPED.

### Tagline options (at most 9 words each)

1. Test one habit for 14 nights, with signed proof. *(9 words)*
2. Find which habits move your sleep, with proof. *(8 words)*
3. A Sensor Bio test lab that shows its proof. *(9 words)*
