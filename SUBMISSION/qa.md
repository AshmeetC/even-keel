# Even Keel: the twenty hardest questions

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
It shows each card is exactly what our key signed from our research record, our receipt that nothing changed since.
It does not prove that a result is right, and with no trusted clock it does not date anything. The same team ran the research and holds the key, so it is not an outside audit, and the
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
*Rests on:* 0.58 [0.35, 0.81] against a required 0.65, 21 people with a high breathing-events index and 9 with a low
one (30 people, one value each) (`features/RESULTS.md`; signed card `night-breathing-events-screen`).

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
sealed folders. Labels were decrypted only after all candidate runs had ended. Every step went into a ledger. A separate verifier
agent, which did not build the method, tried to break every finalist before its final test.
*Rests on:* 54 candidates, 49 sealed validation runs, 13 one-time final runs, 965 ledger entries, about 70 worker
agents (`webapp/data/program.json`; harness in `research/README.md`).

**16. The pacer card says its primary result is 0.753. Why did you say 0.863?**
The primary result written down before the test was for 20-second windows: 0.753 [0.544, 0.918] on the final test.
Breathe scores 30-second windows, so 0.863 [0.728, 0.987] is the number for what the screen does. Both come from
the same 8 people, and both are printed on the same signed card.
*Rests on:* `sensitivity_w20` (marked primary) and `sensitivity_w30`, final test (`features/RESULTS.md`, Pacer check;
`webapp/data/cards.json`).

**17. The night says NO NIGHT FLAG, but further down your own band's resting heart rate is out of range. Why ignore it?**
The night flag reads heart rate and beat-to-beat variation over the same fixed 0.5 to 4 h stretch of every night, plus
breathing, skin temperature and blood oxygen, against 8 to 9 earlier nights; none moved 1.5 spreads or more past the usual, and a
flag needs 2 to move together. The band's own resting heart rate and HRV are a different quantity, shown below against their own
narrower range, where 2 of 3 sit outside it: worth a second look, and we say what moved, not why.
*Rests on:* the morning of Sun Nov 29 on `#/`: resting heart rate 50.1 bpm above 44.1 to 49.6, HRV 79 ms below 83 to
113, sleep score 55 as expected for 4 h 06 min; night check 0 of 5 moved (the wearer's `state.json`, not a signed card).

**18. The newest night is a week old. Has the app stalled?**
No: the map shows no readings from Nov 30, 3 AM to Dec 3, 4 PM (band off or not synced), and the screen letters that gap
instead of filling it. Readings start again on Dec 3, but no newer night has come back from the Sensor Bio API yet;
a sync brings newer nights, and the card would then lead with the newest one. (Only if the card still shows Nov 29.)
*Rests on:* the Now map, "NOV 30, 3 AM TO DEC 3, 4 PM / NO READINGS"; header "Newest reading Fri Dec 4, 8 PM"; newest night on
file Sun Nov 29 (the wearer's `state.json`).

**19. You say the stopping rule came before any result, but the stopped card says the ledger has no freeze for it.**
The rule is in the protocol file, written before any data for that track was downloaded, and the card checks its hash
against the file as it is now (they match). Unlike the other tracks it has no separate freeze line in the ledger, and
it was run on open development data only, never sealed.
*Rests on:* `research/protocol/nightbreath.json` ("registered 2026-12-05, before any data for this track was
downloaded"); the card's provenance: `matches_file_now: true`, `in_ledger: false`, split `development`
(`webapp/data/cards.json`).

**20. Why is there a deep-blue spot at the end of the map, and why does LATEST say Thursday when the map runs to Friday?**
The deep-blue spot at Fri Dec 4, 8 PM is the median of the band's 5-minute REST heart rate for that hour, 37.6 bpm
(38 on screen), a heart-rate-only reading; the app shows it as the band gave it. The LATEST pin is the latest full
reading, Thu Dec 3, 7:05 PM, 78 bpm, and the line under the big 78 says the heart-rate-only readings follow to Fri
Dec 4, 8 PM.
*Rests on:* `hr_grid` (Dec 4, hour 20: 37.6) and `latest` (78.125 bpm, not partial) in the wearer's `state.json`;
`webapp/data/SCHEMA.md` (`hr_grid` is the median of the band's 5-minute REST heart rate per hour).
