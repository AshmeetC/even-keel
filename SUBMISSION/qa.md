# Even Keel: the sixteen hardest questions

Two sentences each, true as written. **Rests on** gives the number and where it is written down. Final-test numbers
lead; validation numbers are the selection split, where 6 to 14 candidates were compared. Never say "detects",
"diagnoses", "anonymous", "audited" or "validated on the band".

---

**1. Has any of this been shown to work on the Sensor Bio band itself?**
No positive case has been recorded on the band: the paced breathing, the reference breathing rates and the AF
episodes all come from public recordings, and every receipt says so. What band wearers did set is the irregular-rhythm
threshold (one flagged reading in 2,000), from people the model had never seen.
*Rests on:* 6 band wearers on validation and 4 on the final test set the threshold, and there are 0 band AF cases
(`features/RESULTS.md`, Irregular rhythm).

**2. Your irregular-rhythm number fell from 0.815 to 0.619. Why lead with the worse one?**
The final test is a one-time run on people the method had never seen, so it is the number to expect. Its interval
reaches down to about a third, and fewer than 5 band wearers set its threshold. We do not know which of those
explains the drop, and that is why we show both.
*Rests on:* final 0.619 [0.319, 0.903] on 62 subjects and validation 0.815 [0.701, 0.921] on 57 (`features/RESULTS.md`).

**3. If the Rhythm screen is quiet, am I fine?**
No. A low score is never reassurance, and the screen says it is not an all-clear. The screen flags
candidate episodes worth a second look, and one reading on its own is never an alert.
*Rests on:* it flagged 0.619 [0.319, 0.903] of AF-like bursts on the final test, so it misses some, and it has never
seen a real band AF case (`features/RESULTS.md`).

**4. You signed the cards with your own key. What does that prove?**
It proves that each card's numbers match our research record and were not edited after signing. It does not prove
that a result is right. The same team ran the research and holds the key, so it is not an outside audit, and the
key is an unencrypted file on this laptop.
*Rests on:* 21 cards, key `00435a6f8c8f74bb`, checked in this browser (`webapp/data/SCHEMA.md`, section 3).

**5. Couldn't someone pass the pacer check without trying?**
Yes. It also accepts about a quarter of people whose heart rhythm naturally swings near six a minute, so FOLLOWING
means the rhythm swung at the pacer's rate, not that the person tried. We do not claim it tells pacing from that
natural rhythm.
*Rests on:* slow-rhythm flag fraction 0.263 [0.120, 0.423] for people with a natural 0.1 Hz rhythm on the final test (`features/RESULTS.md`).

**6. The research rule is 3 windows of 6. Why does your screen ask for 4?**
The screen makes a stricter call than the research protocol and prints both numbers under the windows. Only single
30-second windows were scored on people the method had never seen, so the session rule itself is untested.
*Rests on:* window pass line 0.187, 3 of 6 in the protocol, 4 of 6 on the screen (`features/RESULTS.md`, `webapp/data/SCHEMA.md` 2.2).

**7. Is the arousal score a stress detector?**
No. On the final test it barely separated stress from rest, on data from a different wrist device. The app only says
it can flag candidate moments when your heart rate stepped up while you were still.
*Rests on:* AUROC 0.573 [0.482, 0.665] on 18 subjects, down from 0.694 on validation (`features/RESULTS.md`).

**8. Why stop the night breathing-events screen instead of tuning it until it worked?**
The go/no-go rule was written before any result existed, and tuning after seeing the result is exactly what the rule
prevents. Stopped by rule is not the same as shown never to work, so with more labelled nights it can be tried
again under a new rule written first.
*Rests on:* 0.58 [0.35, 0.81] against a required 0.65, 21 severe and 9 clear nights (`features/RESULTS.md`).

**9. Does the personal baseline predict anything?**
No. Its skill over a plain own average comes almost entirely from sleep score, which is mostly the band's own formula
applied to hours asleep. For resting heart rate it adds nothing, and its final test is still pending. The app uses it
only to show your usual range.
*Rests on:* validation skill 0.235 [0.188, 0.275], resting-HR skill 0.000, 8 people and 68 nights, final pending
(`features/RESULTS.md`).

**10. Does your privacy study make shared data anonymous?**
No. Sharing each night only as its change from your own average made people much harder to pick out, but with 8
people the rate afterwards could still be about one in two. It was tested over about 2.5 weeks, and on invented
data with a drifting baseline it failed completely.
*Rests on:* the best of three attackers picked the right person 7 of 8 times before and 1 of 8 after (exact interval 0.00
to 0.53, chance 1 of 8); flags agreed 96% (`appdata/privacy.json`, confirmed once on the reserved half).

**11. Your Nights screen shows a different night heart rate from the band's. Are you saying the band is wrong?**
No. We do not say the band's figure is wrong or why it moves, and the fixed-window figure is a different quantity,
not a corrected one. Among 9 band wearers, the band's resting heart rate read about 0.5 bpm lower for each extra
hour of night, while a heart rate taken over the same fixed window each night did not fall the same way. That is a
descriptive check, not a sealed test.
*Rests on:* difference 0.78 bpm per hour, 95% interval 0.29 to 1.29, 9 wearers, 91 nights of 4 h or more (`webapp/data/SCHEMA.md` 2.4).

**12. Did you learn anything about our band's data that we could use?**
While awake, the intervals the band reports cover about 0.28 of a reading on average, and 27% of awake readings have
none (0.69 to 0.75 asleep). The export stamps beat times in packets of five rows. Undoing that brings the beat times
to within about 1.4 ms (asleep) and 2.0 ms (awake) of the pulse onsets in the band's own optical signal, against
about 35 ms as delivered. This describes the export, measured on open-half readings, and is not a claim that the
firmware is faulty.
*Rests on:* `appdata/beats_stopped.json` (450 of 764 open-half readings for the timing result).

**13. Is the SDK actually used, or is the phone app vapourware?**
The phone app is written in Swift against SensorBioSDK 7.0.0 and specified screen by screen, and today is the first
day it is compiled and run on a Mac. [Then say exactly what happened today, for example "it streamed live beats to
this laptop during the pitch" or "it did not pair in time".] Beats shown tonight were called live only if they came
through it. Anything else on screen was labelled REPLAY or SIMULATED.
*Rests on:* SDK tag 7.0.0, one push a second (`app/ios/SPEC/SPEC.md`, `app/ios/SPEC/MAC_DAY.md`).

**14. How accurate is the breathing rate?**
At slow rates it is within about one breath a minute on held-out public recordings. Overall it is about three a
minute off, every estimator fails above 20 a minute, and it has never been checked against a reference on the band.
*Rests on:* slow-rate error 0.873 [0.485, 1.378] (23 slow breathers) and overall 3.182 [2.507, 3.911] breaths a minute on
the final test (`features/RESULTS.md`).

**15. AI agents wrote the methods. How do you know they did not peek at the test data?**
Every candidate was frozen before it met sealed data, and ran at Windows low integrity so that it could not read the
sealed folders. Labels were decrypted only after all candidate runs had ended. Every step went into a ledger, and an
independent verifier tried to break each finalist before its single final run.
*Rests on:* 54 candidates, 49 sealed validation runs, 13 one-time final runs, 965 ledger entries, about 70 worker
agents (`webapp/data/program.json`; harness in `research/README.md`).

**16. The pacer card says its primary result is 0.753. Why did you say 0.863?**
The primary result written down before the test was for 20-second windows: 0.753 [0.544, 0.918] on the final test.
Breathe scores 30-second windows, so 0.863 [0.728, 0.987] is the number for what the screen does. Both come from
the same 8 people, and both are printed on the same signed card.
*Rests on:* `sensitivity_w20` (marked primary) and `sensitivity_w30`, final test (`features/RESULTS.md`, Pacer check;
`webapp/data/cards.json`).
