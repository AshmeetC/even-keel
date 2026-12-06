# Even Keel: the hardest questions

Each spoken answer is at most 45 words and concedes what is true first. **Rests on** gives the number and where it
is written down. Final-test numbers lead; validation numbers are the selection split. Never say "detects",
"diagnoses", "treats", "proves", "optimal", "anonymous", "audited" or "validated on the band".

---

## The product

**1. What is the health outcome?**
We have not run an outcome study, so we claim none. What changes is behaviour: a wearer tests one sleep or breathing
habit at a time on their own nights, keeps what moved their band's readings, and drops what did not.
*Rests on:* the trial rules on `#/trials` (`webapp/js/trials/engine.js`, `RULES`); no real 14-night trial has
finished yet (`webapp/TRIALS_REPORT.md`).

**2. Is this medical advice?**
No. It is a wellness tool for everyday habits. It never diagnoses or treats, and Ask refuses medication questions. At
most it flags a candidate episode worth a second look, and for a health worry it points to a clinician.
*Rests on:* `README.md`, Data rules; the Ask refusal on "What should I take to sleep better?"
(`webapp/LASTPUSH_REPORTS.md`).

## Trials

**3. One person and 14 nights is tiny. What can that show?**
Only large changes, and only for you. On simulated trials it catches a change of 2.47 of your own night-to-night
spreads 4 times in 5; smaller ones usually come back NO CLEAR CHANGE. It never says the habit works for anyone else.
*Rests on:* 16,000 no-effect simulated trials plus 1,500 per effect size, everyday case (`webapp/TRIALS_REPORT.md`, Calibration;
`webapp/data/trials_calibration.json`, labelled SIMULATION).

**4. People will not follow the coin.**
Many will not, and we cannot force them. Each evening has an "I did not follow it" switch. Those nights are dropped
and listed on the receipt. Below 5 usable nights in either arm it says NOT ENOUGH NIGHTS instead of guessing.
*Rests on:* `analyse()` and the 5-night rule (`webapp/TRIALS_REPORT.md`). The simulation assumed 5% not followed and
10% missing; about 13% of trials ended NOT ENOUGH NIGHTS.

**5. Why not just compare a week before and a week after?**
Because weeks drift: work, travel, a cold, the season. A calmer second week would look like a win. Mixing ON and OFF
nights by a coin, in blocks of four, spreads that drift over both arms, and the hashed order stops anyone choosing
good nights.
*Rests on:* blocks of 4 (2 ON, 2 OFF), SHA-256 over the order at START, checked on every receipt
(`webapp/TRIALS_REPORT.md`).

**6. The band's measures are noisy. Won't you get false wins?**
Noise is real, and it mostly pushes results toward NO CLEAR CHANGE. On simulated trials where the habit did nothing,
it stamped MOVED IT 1.4% of the time. We use a fixed window each night because the band's own resting heart rate
shifts with night length.
*Rests on:* 1.4% over 16,000 no-effect simulated trials, 3.5% in the hardest case (ON nights dropped on bad days)
(`webapp/data/trials_calibration.json`; `webapp/TRIALS_REPORT.md`);
short nights p 0.0005 against matched window p 0.3943 (`features/RESULTS.md`).

**7. Couldn't you just keep looking until it says MOVED IT?**
That is the classic trap, so the engine computes nothing until the last night. The rules and the coin order are fixed
before START, and the p value comes from all 432 orders the coin could have made.
*Rests on:* "no peeking: effect stays null" and the exact block permutation (`webapp/TRIALS_REPORT.md`).

## Twin and sleep window

**8. The twin's curves come from studies of other people. Why show them to me?**
They are other people, on other devices, and association, not cause. Every tile says so. They are a starting point
for what to test; only your own trial says whether a change moved your nights.
*Rests on:* the stamp FROM STUDIES OF OTHER PEOPLE. ASSOCIATION, NOT CAUSE. NOT A PREDICTION FOR YOU
(`webapp/TWIN_REPORT.md`; `longview.json`).

**9. Does the personal baseline predict anything?**
Not for your heart. Its skill over your own plain average is almost all sleep score, and only once told the hours you
slept. For resting heart rate and HRV it adds nothing. Its one-time final test (6 people, one new night each) agreed
with validation.
*Rests on:* final 0.247 [0.226, 0.271], 6 people, one new night each; validation 0.235 [0.188, 0.275], 8 people, 68
nights; resting HR and HRV 0.000 on both (`features/RESULTS.md`; `appdata/twin_final.json`).

**10. Six people with one night each. Why call that a final test?**
Because it was frozen first and run once on nights that did not exist yet. But it is small, and the interval is
likely too narrow. That is why the personal twin stays locked until about 60 nights.
*Rests on:* frozen 5 Dec, pulled 13:24 on 6 Dec, evaluations 125 and 126 (`appdata/twin_final_REPORT.md`). 60 nights
is the team's plan, not a measured figure (`webapp/TWIN_REPORT.md`).

**11. Your sleep window. Is that the best schedule for me?**
No, and we never say best. It is a proposal from your own timing by rules printed on screen, stamped HYPOTHESIS. The
button turns it into a 14-night trial, so your band decides.
*Rests on:* `webapp/SCHEDULE_REPORT.md` (rules in `js/schedule/calc.js`, `RULES`).

## Accounts and Connect

**12. What do you store about me?**
A handle, a password hash, which band you linked, and the items you choose to save. No email and no name. Every file
is sealed with AES-256-GCM in a private store, and Delete means the handle cannot sign in again.
*Rests on:* `webapp/ACCOUNTS_REPORT.md` (store, `/api/me`, Delete).

**13. Who can read a band?**
Only the account that linked it. Linking needs a claim code we hand the wearer in person, or your own Sensor Bio key.
The server reads with your session's own id. We tried passing another user's id many ways; every read stayed yours.
*Rests on:* 86 checks against a stand-in API with fake keys (`features/tests/test_accounts.mjs`;
`webapp/ACCOUNTS_REPORT.md`, attack table). One real pass on the public site is on the checklist.

**14. Why is the phone-app door switched off?**
Because it was a hole. Sensor Bio's SDK token is not bound to one user, so giving one to every signed-in account would
let any visitor sign in as anyone in our organisation. We removed the code until a token can be bound.
*Rests on:* `webapp/ACCOUNTS_REPORT.md`, "What is switched off"; `app/ios/SPEC/ACCOUNTS.md`.

**15. If I type my key into Connect, where does it go?**
Only to Sensor Bio, in the Authorization header, from your own browser. We run no server in that path and keep
nothing. Your nights sit in this tab until you close it or press DISCONNECT.
*Rests on:* `webapp/CONNECT_REPORT.md` (key audit; sessionStorage only). Checked with a mock API and a dummy key, not
yet with a real visitor's key.

## Ask the receipts

**16. The checker verifies figures. The model can still be wrong in words.**
Yes. It can attach a true figure to the wrong measure, or word a limit badly. Code withholds any line with an
untraced figure or a claim the app never makes, and every line links to its card. It is a floor.
*Rests on:* the known limit in `webapp/ASK_REPORT.md`: the check shows a figure is in the cited source, not that it is
attached to the right measure there; 21 of 21 verifier tests (`features/tests/test_ask_verifier.py`).

## The evidence

**17. Has any of this been shown to work on the Sensor Bio band itself?**
Not the positive cases: paced breathing, reference breathing rates and AF episodes all come from public recordings,
and every receipt says so. Band wearers did set the irregular-rhythm threshold, one flag in 2,000 readings.
*Rests on:* 6 band wearers on validation and 4 on the final test set the threshold; 0 band AF cases
(`features/RESULTS.md`, Irregular rhythm).

**18. Your irregular-rhythm number fell from 0.815 to 0.619. Why lead with the worse one?**
The final test is the one-time run on people it had never seen, so it is the number to expect. Its interval reaches
down to about a third, and fewer than 5 band wearers set its threshold.
*Rests on:* final 0.619 [0.319, 0.903] on 62 subjects; validation 0.815 [0.701, 0.921] on 57 (`features/RESULTS.md`).

**19. If the Rhythm screen is quiet, am I fine?**
No. A low score is never reassurance, and the screen says it is not an all-clear. It flags candidate episodes worth a
second look, and one reading is never an alert.
*Rests on:* 0.619 [0.319, 0.903] of AF-like bursts flagged on the final test, so it misses some; no real band AF case
(`features/RESULTS.md`).

**20. You signed the cards with your own key. What does that show?**
Only that each card is exactly what our key signed from our research record. Not that a result is right, and with no
trusted clock it dates nothing. We hold the key, so it is not an outside audit.
*Rests on:* 21 cards, key `00435a6f8c8f74bb`, checked in the browser (`webapp/data/SCHEMA.md`, section 3).

**21. Couldn't someone pass the pacer check without trying?**
Yes. It also passes about a quarter of people whose heart rhythm naturally swings near six a minute. FOLLOWING means
the rhythm swung at the pacer's rate, not that the person tried.
*Rests on:* slow-rhythm flag fraction 0.263 [0.120, 0.423] on the final test (`features/RESULTS.md`).

**22. The research rule is 3 windows of 6. Why does your screen ask for 4?**
The screen makes a stricter call and prints both numbers. Only single 30-second windows were scored on unseen
people, so the session rule itself has no sealed test.
*Rests on:* window pass line 0.187; 3 of 6 in the protocol, 4 of 6 on screen (`features/RESULTS.md`,
`webapp/data/SCHEMA.md` 2.2).

**23. The pacer card says its primary result is 0.753. Why did you say 0.863?**
0.753 [0.544, 0.918] is the pre-registered primary, for 20-second windows. Breathe scores 30-second windows, so
0.863 [0.728, 0.987] is the number for what the screen does. Same 8 people, same signed card.
*Rests on:* `sensitivity_w20` (primary) and `sensitivity_w30`, final (`features/RESULTS.md`, Pacer check).

**24. Does the arousal score measure stress?**
No. On the final test it barely separated stress from rest, on data from a different wrist device. The app only says
it can flag candidate moments when your heart rate stepped up while you were still.
*Rests on:* AUROC 0.573 [0.482, 0.665], 18 subjects, down from 0.694 on validation (`features/RESULTS.md`).

**25. Why stop the night breathing-events screen instead of tuning it?**
The rule was written before any result, and tuning after seeing one is exactly what it prevents. Stopped by rule is
not shown never to work; with more labelled nights it can be tried again under a new rule.
*Rests on:* 0.58 [0.35, 0.81] against a required 0.65, 30 people (21 high, 9 low) (`features/RESULTS.md`; signed card
`night-breathing-events-screen`).

**26. The stopped card says the ledger has no freeze for it.**
True. Its rule is in the protocol file, written before any data for that track was downloaded, and the card checks
the file's hash. It was run on open development data only, never sealed.
*Rests on:* `research/protocol/nightbreath.json`; card provenance `matches_file_now: true`, `in_ledger: false`, split
`development` (`webapp/data/cards.json`).

**27. Does your privacy study make shared data anonymous?**
No. Sharing each night only as its change from your own average made people much harder to pick out, but with 8
people the rate afterwards could still be about one in two.
*Rests on:* 7 of 8 picked before, 1 of 8 after (exact interval 0.00 to 0.53, chance 1 of 8)
(`appdata/privacy.json`, confirmed once on the reserved half).

**28. How accurate is the breathing rate?**
At slow rates, within about one breath a minute on held-out public recordings. Overall about three a minute off,
every estimator fails above 20 a minute, and it was never checked against a reference on the band.
*Rests on:* slow 0.873 [0.485, 1.378] (23 slow breathers); overall 3.182 [2.507, 3.911] (`features/RESULTS.md`).

**29. AI agents wrote the methods. How do you know they did not peek?**
We cannot rule out every leak, so we built walls. Each candidate was frozen before sealed data, ran at low integrity
so it could not read sealed folders, and labels were decrypted only after all runs ended. Every step is in a ledger.
*Rests on:* 54 candidates, 49 sealed validation runs, 13 one-time final runs (`webapp/data/program.json`; harness in
`research/README.md`). For the personal baseline no verifier reproduction record was found
(`appdata/twin_final_REPORT.md`).

**30. Is the SDK actually used, or is the phone app vapourware?**
It is written in Swift against SensorBioSDK 7.0.0, and today is its first build on a Mac. [Say exactly what happened:
"it streamed live beats during the pitch" or "it did not pair in time".] Anything not from it was labelled REPLAY or
SIMULATED.
*Rests on:* `app/ios/SPEC/SPEC.md`, `app/ios/SPEC/MAC_DAY.md`.

**31. Did you learn anything about our band's data that we could use?**
The export stamps beat times in packets of five. Undoing that brings them to within about 1.4 ms asleep of the band's
own optical pulse, from about 35 ms. That describes the export, not a firmware fault.
*Rests on:* `appdata/beats_stopped.json` (450 of 764 open-half readings); 2.0 ms awake.

## Only if asked about the screen on stage

These depend on the night on screen; check them against the card after the pre-show sync.

**32. The night says NO NIGHT FLAG, but your band's resting heart rate is out of range. Why ignore it?**
The night flag needs 2 of its 5 night measures to move 1.5 spreads or more past your usual. The band's own resting heart
rate is a different quantity, shown against its narrower 8-in-10 range: worth a second look, and we say what moved,
not why.
*Rests on:* the Now card's own lines (`webapp/js/screens/now.js`; the wearer's `state.json`).

**33. The newest night is old. Has the app stalled?**
No. The map stripes the days with no readings instead of filling them, and a sync brings newer nights. The header
says when the newest reading came.
*Rests on:* the Now map's NO READINGS band and the header's "Newest reading" (the wearer's `state.json`).

## Likely after the slides

**34. What actually ran end to end on real Sensor Bio hardware?**
Nights and readings from the REST API, and the band's raw export, scored for beat timing and the rhythm threshold.
Not yet: any paced-breathing or AF recording on the band, and accounts with a real key. The phone app: see 30.
*Rests on:* `README.md` (three surfaces; accounts tested against a stand-in API); `features/RESULTS.md` (band wearers
set the irregular-rhythm threshold; 0 band AF cases); answers 17, 30 and 31.

**35. A trial says NO CLEAR CHANGE. Won't people drop a habit that helps?**
They might, so we never word it as "did nothing". Fourteen nights only see big changes, and the screen says so before
START. A habit that carries over to the next night shrinks the gap, which pushes toward NO CLEAR CHANGE, not a false win.
*Rests on:* catches 4 in 5 at 2.47 spreads, about 3.4 bpm on the presenter's heart rate (`webapp/TRIALS_REPORT.md`);
blocks of four with no washout night (answer 5).

**36. Why would anyone open the app on night fifteen?**
We have not shown they will: no real trial has finished. What is there: a coin each evening, a receipt at the end, the
sleep window and twin proposing the next test, and a ledger of 26 fortnights a year.
*Rests on:* `README.md` (`#/trials` row); `webapp/TRIALS_REPORT.md`.
