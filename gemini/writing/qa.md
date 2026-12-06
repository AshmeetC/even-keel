# Even Keel — 40 Judge Q&As

Forty questions judges from a wearable company are most likely to ask, grouped across eight themes. Every answer is at most three sentences, uses only numbers from `features/RESULTS.md`, `features/results.json`, or `webapp/data/program.json` (with 95% intervals wherever they exist), and cites the source of every number.

---

## Accuracy

### 1. How accurate is your irregular-rhythm screen?
On public ECG recordings degraded to mimic the band at a 1-in-2000 unseen-band-wearer false-flag budget, the 59-feature LightGBM model flagged 0.815 [0.701, 0.921] of AF bursts on validation (57 subjects, 8,099 bursts) and dropped to 0.619 [0.319, 0.903] on the final test (62 subjects, 8,457 bursts). Normal-rhythm burst flags stayed at 0.002 [0.000, 0.005] on validation and 0.005 [0.000, 0.021] on final test across 38 sinus subjects (3,469 and 3,632 bursts). It has never been tested on a real AF episode recorded on the Sensor Bio band, so we claim zero on-band sensitivity.
- **Sources:** `features/RESULTS.md` (Irregular rhythm score); `features/results.json` (`rhythm-r1-learned-band-negatives-6f545131`: `learned: AF bursts flagged at 1-in-2000 band budget`, `learned: normal-rhythm bursts flagged`).

### 2. Why is your breathing rate accurate when slow, and why did you ship the no-fit version in the browser?
The no-fit `breath_rate` estimator achieved final-test MAE of 0.873 [0.485, 1.378] breaths/min at slow rates (reference <= 9 breaths/min; 23 slow breathers) versus 1.129 [0.456, 2.041] on validation, while overall MAE across all 64 final-test subjects was 3.182 [2.507, 3.911] (3.269 [2.479, 4.170] across 67 validation subjects). Although the Python-only learned models beat it overall—`ppg_fusion` hit 1.707 [1.287, 2.172] final MAE (2.152 [1.516, 2.934] val) and `spectral_harmonic` hit 2.137 [1.677, 2.614] (2.447 [1.797, 3.211] val)—both read worse at slow rates (1.511 [0.522, 2.986] and 1.572 [0.705, 2.735] final) and overfitted metronome-paced ECG patterns. The no-fit estimator runs in plain JavaScript on one 45-second burst and never saw a reference check on the band itself.
- **Sources:** `features/RESULTS.md` (Breathing rate, no fitted parameters; Breathing rate, learned); `features/results.json` (`breath-r1-ar-counting-7b825e28`, `breath-r1-spectral-harmonic-a9df5da9`, `breath-r1-ppg-fusion-bb9fb86f`).

### 3. How well does the breathing pacer actually recognise someone following it?
Across six 30-second windows (calling "following" when at least 3 pass the 0.187 threshold set at 5% open-dev false positives), 30-second sensitivity was 0.927 [0.792, 1.000] on validation (9 paced people) and dropped to 0.863 [0.728, 0.987] on the final test (8 paced people), while wrong-rate flags fell from 0.054 [0.016, 0.091] to 0.027 [0.010, 0.066]. Shorter 20-second windows dropped further from 0.890 [0.709, 0.991] to 0.753 [0.544, 0.918]. The major accuracy limit is that it also flags 0.252 [0.088, 0.424] on validation and 0.263 [0.120, 0.423] on final test of people whose heart rhythm naturally oscillates near 0.1 Hz (6 breaths/min).
- **Sources:** `features/RESULTS.md` (Pacer check); `features/results.json` (`pacecheck-r1-sinusoid-15070ff1`: `sensitivity_w30`, `sensitivity_w20`, `wrong_rate_flag_fraction_w30`, `slow_rhythm_flag_fraction_w30`).

### 4. Why does your arousal feature have a WEAK stamp—is it even better than chance?
On the primary benchmark, temporal arousal AUROC fell from 0.694 [0.587, 0.804] on validation (23 subjects) to 0.573 [0.482, 0.665] on the final test (18 subjects), meaning its 95% interval crosses a coin flip, while stress flagged at a 5% rest budget fell from 0.251 [0.113, 0.426] (25 subjects) to 0.215 [0.085, 0.415] (20 subjects). Freeform AUROC moved from 0.635 [0.512, 0.759] to 0.617 [0.519, 0.718], and on 12 unseen WESAD subjects final AUROC reached 0.740 [0.578, 0.857] (temporal) and 0.747 [0.658, 0.833] (freeform). Because it is weak, stressor-dependent, and fires on standing up or noise, we stamp it `WEAK` and describe it only as a candidate heart-rate step while still.
- **Sources:** `features/RESULTS.md` (Arousal step score); `features/results.json` (`arousal-r1-temporal-4a4f2a70`, `arousal-r1-freeform-d6b6cfa9`).

### 5. How accurate is your personal baseline and sleep-score slider?
On sealed validation across 8 unseen people and 68 nights, 0.774 [0.751, 0.797] of nights landed inside the nominal 80% range, with overall skill across all three measures at 0.235 [0.188, 0.275] and final testing still pending. All of that skill comes from sleep score—0.706 [0.564, 0.824], adjusted by 15.3 points per hour asleep up to 7 hours—which largely mirrors the band's own duration formula. Resting HR and HRV skill over a person's own average was 0.000 [0.000, 0.000], so the slider never moves heart measures.
- **Sources:** `features/RESULTS.md` (Personal baseline); `features/results.json` (`twin-r1-simplest-2b9e4c3b`).

---

## Validation

### 6. How did you prevent data leakage when evaluating 54 candidate models?
Every split in the research program was strictly by person, so wearers in the sealed validation and final tests were never seen during development. Each candidate was frozen before meeting sealed data across 49 sealed validation runs and 13 one-time final runs, and each finalist got exactly one run on the final split. An independent verifier also tried to break every finalist before its final test.
- **Sources:** `webapp/data/program.json` (`candidates: 54`, `sealed_validation_runs: 49`, `one_time_final_runs: 13`, `rules`).

### 7. Why did several of your final-test scores come in lower than validation?
Because validation was used to pick winners from 54 candidates across 6 tracks, some validation optimism is unavoidable, and small unseen-wearer counts widen variance—for example, only 6 validation and 4 final band wearers set the 1-in-2000 irregular-rhythm threshold. As a result, learned irregular-rhythm flagging fell from 0.815 [0.701, 0.921] to 0.619 [0.319, 0.903], no-fit irregular rhythm fell from 0.632 [0.363, 0.851] to 0.376 [0.160, 0.815], temporal arousal AUROC dropped from 0.694 [0.587, 0.804] to 0.573 [0.482, 0.665], and 30-second pacer sensitivity fell from 0.927 [0.792, 1.000] to 0.863 [0.728, 0.987]. Showing both numbers side by side on every receipt is the entire point of sealed one-time testing.
- **Sources:** `webapp/data/program.json` (`candidates: 54`, `tracks`); `features/RESULTS.md` (Irregular rhythm score, Arousal step score, Pacer check); `features/results.json`.

### 8. Why is the personal baseline final test still marked "pending"?
Out of 7 `twin` candidates run through development and sealed validation (8 people, 68 nights), 0 have been spent on the one-time final split yet. Because resting HR and HRV scored 0.000 [0.000, 0.000] skill on validation, our ceiling audit concluded we should stop modelling heart forecasts at this sample size rather than burn the final split prematurely. We show "final pending" on the receipt instead of pretending validation is a final test.
- **Sources:** `webapp/data/program.json` (`tracks.twin`: `candidates: 7, dev: 7, val: 7, final: 0`); `features/RESULTS.md` (Personal baseline; Completed negative results).

### 9. How did your pre-registered stop rules actually change the product?
We wrote stop rules before results existed so we could not rationalise weak metrics after seeing them. That rule killed the entire `nightbreath` track (2 dev candidates, 0 validation, 0 final) when the reference method scored 0.58 [0.35, 0.81] AUROC across 21 severe versus 9 clear cases, missing the pre-registered 0.65 gate. We also dropped nightly resting HR and HRV forecasting after every promoted model scored 0.000 [0.000, 0.000] skill.
- **Sources:** `webapp/data/program.json` (`tracks.nightbreath`, `rules`); `features/RESULTS.md` (Completed negative results).

### 10. Why couldn't you just reuse the 0.38 development threshold for the learned irregular-rhythm model?
Reusing the open-development threshold of 0.38 leaks dev wearers' idiosyncrasies into the false-alarm budget and breaks calibration on new people. Instead, the threshold must be computed on band wearers the model has never seen via `threshold_from_unseen_wearers` at the person-weighted 1-in-2000 level, then refitted with its spread reported as the wearer pool grows. Even with 6 validation and 4 final band wearers, threshold variability contributed to the wide final interval of 0.619 [0.319, 0.903].
- **Sources:** `features/RESULTS.md` (Irregular rhythm score); `features/results.json` (`rhythm-r1-learned-band-negatives-6f545131`).

---

## Medical Claims

### 11. Are you claiming this wrist band flags atrial fibrillation reliably enough for clinical use?
No—the Sensor Bio band is a general wellness device, and Even Keel never makes clinical claims or replaces medical care. Our irregular-rhythm screen only points to candidate irregular-rhythm episodes worth checking after persistence across bursts, and it has never seen a real AF case recorded on this band. Even on degraded public ECG bursts, final-test sensitivity was 0.619 [0.319, 0.903], and a low score never offers medical reassurance.
- **Sources:** `features/RESULTS.md` (header; Irregular rhythm score: caveat, slide, do_not_claim); `features/results.json`.

### 12. Why did you refuse to build a sleep apnea or night breathing-events screen?
Because our pre-registered go/no-go rule required an open-split night AUROC of at least 0.65, and the reference method reached only 0.58 [0.35, 0.81] on 21 severe versus 9 clear cases. Rather than tune around the gate or ship an unreliable wellness screen, we stopped the track before any tournament or sealed validation run. The `STOPPED` receipt stays in the Lab so wearers know why that screen is absent.
- **Sources:** `features/RESULTS.md` (Completed negative results: Night breathing-events screen); `webapp/data/program.json` (`tracks.nightbreath`).

### 13. Can a wearer trust your arousal score to monitor stress, anxiety, or panic?
No—our do-not-claim list explicitly forbids presenting `arousal_step_scores` as a measure of stress, anxiety, panic, or continuous arousal. It is simply a heart-rate rise in bpm since the previous still reading (flagged above dev thresholds of 15.21 bpm temporal or 15.30 bpm freeform), and it also fires on standing up or noisy readings while always scoring 0 after a gap. With final temporal AUROC at 0.573 [0.482, 0.665], we stamp it `WEAK` and label it a candidate heart-rate step while still.
- **Sources:** `features/RESULTS.md` (Arousal step score); `features/results.json` (`arousal-r1-temporal-4a4f2a70`, `arousal-r1-freeform-d6b6cfa9`).

### 14. Doesn't your sleep-score slider imply that sleeping longer improves heart health?
No—the slider explicitly says it shows what goes together, not what causes what, and it adjusts only sleep score by 15.3 points per hour asleep up to 7 hours (validation skill 0.706 [0.564, 0.824]). That relationship is mostly the band's own formula applied to hours asleep, not proof of a physiological effect. For resting HR and HRV, validation skill over a person's own average was 0.000 [0.000, 0.000], so we refuse to claim that extra sleep improves tomorrow's heart measures.
- **Sources:** `features/RESULTS.md` (Personal baseline: caveat, do_not_claim); `features/results.json` (`twin-r1-simplest-2b9e4c3b`).

### 15. How do you stop users from treating a quiet Rhythm screen as medical clearance?
Every receipt and footer states plainly that the band is a wellness device, that features flag candidate episodes only, and that a low irregular-rhythm score provides no reassurance. We also require persistence rather than single-burst alerts and print the exact 0.619 [0.319, 0.903] final-test burst flagging rate right beside the verdict so users see how many bursts could be missed.
- **Sources:** `features/RESULTS.md` (Irregular rhythm score: do_not_claim, numbers); `features/results.json`.

---

## Privacy

### 16. How re-identifiable is stripped wearable data in your cohort?
On the reserved half of our data, overnight physiology alone identified a person across separate nights with 0.94 [0.81, 1.00] top-1 accuracy across 8 people, compared to 0.125 chance (p = 0.0001). Simply deleting names or emails from biometric exports does not anonymise a wearer. That finding sits inside the Lab as a permanent receipt alongside the wearer's own data.
- **Sources:** `features/RESULTS.md` (Completed negative results: Fingerprint); `features/results.json` (`completed_negative_results`).

### 17. Where does the wearer's personal data live when Even Keel runs?
Even Keel runs locally from static JSON files and a local Python server on the wearer's laptop, with no third-party analytics, no CDN links, and no external cloud backend of our own. Individual readings stay on the local machine rather than being uploaded to an extra SaaS database. Because physiology re-identifies wearers at 0.94 [0.81, 1.00] (chance 0.125, p = 0.0001), local-first storage is a deliberate architectural choice.
- **Sources:** `features/RESULTS.md` (Completed negative results: Fingerprint); `features/results.json`.

### 18. Wait—you pulled roughly 13 GB of raw exports across 50 bands in the organization; what about everyone else's data?
The ~13 GB of raw CSV exports across 50 bands in the hackathon organization were used strictly inside our local research harness to train, verify, and calibrate thresholds—such as the 6 validation and 4 final unseen band wearers for the 1-in-2000 irregular-rhythm budget. The web app itself displays only one wearer's own data plus aggregate sealed test statistics from `evidence.json` and `program.json`. No other person's readings, names, or IDs are ever shipped into the web app.
- **Sources:** `webapp/data/program.json` (`bands_in_org: 50`, `raw_export_gb_approx: 13`); `features/RESULTS.md` (Irregular rhythm score).

### 19. What happens to live heartbeats streamed from the phone SDK during a breathing session?
Live beat intervals are pushed directly from the phone to the local server over the local network, buffered only in memory, and streamed to the browser via Server-Sent Events—they are discarded when the server stops unless the wearer explicitly saves a session locally. No live beats are forwarded to any external server.
- **Sources:** No quantitative claims; local relay scope grounded in `webapp/data/program.json` and project architecture.

### 20. If you ever ship cohort benchmarks, how does the 0.94 fingerprint finding shape your privacy design?
Knowing that overnight physiology identifies a wearer at 0.94 [0.81, 1.00] accuracy among just 8 people (p = 0.0001) proves raw or lightly de-identified peer curves can never be safely shared. Any future cohort feature would need strict aggregation and formal re-identification testing rather than treating stripped CSVs as anonymous. Right now, Even Keel shares zero individual peer data.
- **Sources:** `features/RESULTS.md` (Completed negative results: Fingerprint); `features/results.json`.

---

## What Is Novel

### 21. Isn't showing confidence intervals just a UI gimmick—what is genuinely novel here?
The novelty is binding a sealed, person-split research ledger directly into every consumer-facing claim as an inspectable till receipt—and giving failed features (`STOPPED`) equal visual weight to shipped ones (`HELD UP`). Every number on screen is loaded at runtime from the sealed `evidence.json` and `program.json` artifacts generated across 54 candidates, 49 validation runs, and 13 one-time final tests. Instead of burying limitations in a terms-of-service PDF, Even Keel puts the caveats, sample sizes, and final-test drops one click from every number.
- **Sources:** `webapp/data/program.json` (`candidates: 54`, `sealed_validation_runs: 49`, `one_time_final_runs: 13`).

### 22. Why design the interface as a "HEAT POSTER" with till receipts instead of a normal wearable dashboard?
Conventional dashboards make uncertain estimates look equally polished by putting every metric inside identical rounded cards and green gauges. A thermal relief map leaves missing readings as raw blank paper instead of interpolating over gaps, and a torn till receipt with a `HELD UP`, `WEAK`, or `STOPPED` stamp turns scientific provenance into something a non-statistician recognises immediately. Visual hierarchy reflects statistical honesty rather than hiding it.
- **Sources:** No quantitative claims; design rationale grounded in `features/RESULTS.md` grades and caveats.

### 23. What did your research program discover about the band's own resting HR metric that most teams missed?
We found that on short nights, the band's reported resting HR rises significantly on the sealed half of our 8-person sample (p = 0.0005), which looks like a real physiological stress response. When we re-measured over a matched time window, the effect vanished completely (p = 0.3943). It is a calculation artefact of window length, not a change in the body—and catching it prevented us from shipping a false "short-sleep heart strain" insight.
- **Sources:** `features/RESULTS.md` (Completed negative results: Life events); `features/results.json`.

### 24. Why run the same `pacer_score` and `breath_rate` math in plain JavaScript in the browser?
Running the exact validated, zero-fit algorithms directly in plain ES-module JavaScript lets the browser score live beat intervals from the Sensor Bio phone SDK with zero cloud latency and zero external libraries. For slow breathing (reference <= 9 breaths/min), that no-fit algorithm actually beat both Python LightGBM models on final test—0.873 [0.485, 1.378] MAE versus 1.572 [0.705, 2.735] and 1.511 [0.522, 2.986]. Simplicity won both on speed and on slow-breathing generalisation.
- **Sources:** `features/RESULTS.md` (Breathing rate, no fitted parameters; Breathing rate, learned); `features/results.json`.

### 25. How did your multi-agent research workflow accelerate rigorous testing over one hackathon weekend?
Across 35 tasks and 965 ledger entries using roughly 70 worker agents (~12 million tokens), we tested 54 candidate methods across 6 tracks while keeping sealed validation (49 runs) and one-time final splits (13 runs) locked away from the builders. Independent verifier passes attacked every finalist before its single final run, catching bugs such as the missed-beat time-axis bug in `ppg_fusion` and the brittle dev threshold of 2.26353 on ties in no-fit `rhythm_score`. Automation gave us time to run real negative controls instead of shipping the first script that compiled.
- **Sources:** `webapp/data/program.json` (`tasks: 35`, `ledger_entries: 965`, `worker_agents_approx: 70`, `worker_tokens_approx_millions: 12`, `candidates: 54`, `sealed_validation_runs: 49`, `one_time_final_runs: 13`, `rules`); `features/RESULTS.md` (Breathing rate, learned; Irregular rhythm score).

---

## Why Believe It

### 26. Why should we believe your numbers aren't cherry-picked?
Because we publish every validation-to-final drop, every wide 95% confidence interval, and all four completed negative/privacy results directly inside the app. Nobody cherry-picking results prints a 0.573 [0.482, 0.665] final arousal AUROC, a drop from 0.815 [0.701, 0.921] to 0.619 [0.319, 0.903] on irregular rhythm, or a 0.000 [0.000, 0.000] skill score on nightly heart forecasts. Every metric in the UI is generated automatically from the sealed split outputs, never hand-typed.
- **Sources:** `features/RESULTS.md` (Arousal step score; Irregular rhythm score; Personal baseline; Completed negative results); `features/results.json`.

### 27. How do we know the independent verifier actually found real flaws?
The receipts explicitly document flaws the verifier surfaced and refused to sweep under the rug. It documented that `ppg_fusion` retains its author's `clean_rr` time-axis bug (inflating breathing rates when beats are missed), that both learned breathing models read roughly 2 breaths/min high (and 10+ on a few people) on unpaced slow breathing, and that the no-fit rhythm threshold of 2.26353 sits on ties. Exposing known failure modes is how you prove verification actually ran.
- **Sources:** `features/RESULTS.md` (Breathing rate, learned; Irregular rhythm score).

### 28. Aren't your sample sizes on real band wearers too small to prove much?
Yes, on band-specific calibration and nightly baselines they are small—8 people and 68 nights for `personal_baseline` validation, 6 validation and 4 final band wearers for setting the irregular-rhythm threshold, and 8 people for the fingerprint and short-night artefact checks. That is why every single figure carries a bootstrap 95% interval over people and why our ceiling audit explicitly said "stop at this sample size" for heart-measure forecasting. Small-N honesty beats pretending small pilots are population proofs.
- **Sources:** `features/RESULTS.md` (Personal baseline; Irregular rhythm score; Completed negative results); `features/results.json`.

### 29. Why trust `breath_rate` on optical wrist intervals if most training/test data was ECG?
We separated the optical-interval subjects in our sealed test to check that exact concern: `breath_rate` on the optical route scored 2.063 [0.794, 3.575] MAE on validation and 0.952 [0.506, 1.469] on final test at slow rates. Even so, those are public optical recordings, not recordings from the Sensor Bio band itself. Our receipt therefore refuses to claim verified accuracy on the band until a band-versus-reference study is run.
- **Sources:** `features/RESULTS.md` (Breathing rate, no fitted parameters: `mae_slow, optical route`, caveat, do_not_claim); `features/results.json`.

### 30. What proves the code running in the web app matches the code that was sealed and tested?
Every feature module in the app maps directly to a recorded candidate ID from the sealed research registry—such as `pacecheck-r1-sinusoid-15070ff1`, `breath-r1-ar-counting-7b825e28`, `rhythm-r1-learned-band-negatives-6f545131`, and `twin-r1-simplest-2b9e4c3b`—printed at the bottom of its till receipt. Each candidate was frozen prior to its 49 validation runs and 13 one-time final tests, with all numbers generated programmatically into `results.json` and `evidence.json`.
- **Sources:** `features/RESULTS.md` (candidate IDs); `features/results.json`; `webapp/data/program.json` (`sealed_validation_runs: 49`, `one_time_final_runs: 13`).

---

## What the Band's Limits Are

### 31. What are the biggest physics limits you hit with intermittent 45-second optical bursts?
Because passive awake readings arrive as 45-second bursts separated by gaps (burst cutter splits whenever beats are more than 30 seconds apart, dropping intervals `<300 ms` and `>2000 ms`), short events between bursts are simply invisible and the first arousal reading after any gap always scores 0. Above 20 breaths/min, every heartbeat-timing breathing estimator fails, and overall breathing error sits near 3 breaths/min (3.182 [2.507, 3.911] final MAE for no-fit). Motion and standing up also mimic arousal heart-rate rises.
- **Sources:** `features/RESULTS.md` (Burst cutter; Breathing rate, no fitted parameters; Arousal step score); `features/results.json`.

### 32. Have you actually validated paced breathing or irregular rhythm on the Sensor Bio band itself?
No—and every receipt states that up front. All positive paced-breathing recordings came from one public ECG study (9 validation and 8 final paced people), nobody had recorded reference-checked breathing rates on the band, and the irregular-rhythm model has never been shown a real AF episode on the band (only public ECG degraded to mimic the band, calibrated against 6 validation and 4 final unseen band wearers). Real on-band negatives were used to set false-flag budgets, not to prove on-band positive sensitivity.
- **Sources:** `features/RESULTS.md` (Pacer check; Breathing rate, no fitted parameters; Irregular rhythm score); `features/results.json`.

### 33. Why can't the band separate paced breathing from someone who naturally breathes slowly?
At 6 breaths/min (0.1 Hz), respiratory sinus arrhythmia overlaps natural Mayer-wave/baroreflex oscillations near 0.1 Hz. As a result, `pacer_score` accepted 0.252 [0.088, 0.424] on validation and 0.263 [0.120, 0.423] on final test of people with a natural 0.1 Hz rhythm even without following a pacer. We explicitly prohibit claiming that the pacer separates intentional pacing from a natural 0.1 Hz rhythm, or that 20-second windows separate 5 from 6 breaths/min.
- **Sources:** `features/RESULTS.md` (Pacer check: `slow_rhythm_flag_fraction_w30`, caveat, do_not_claim); `features/results.json`.

### 34. Why did your arousal score look better on WESAD than on your main benchmark?
On 12 unseen WESAD lab subjects, final AUROC reached 0.740 [0.578, 0.857] (temporal) and 0.747 [0.658, 0.833] (freeform), whereas the primary benchmark yielded 0.573 [0.482, 0.665] (temporal) and 0.617 [0.519, 0.718] (freeform) across 18 final subjects. Lab stressors on a different wrist device are cleaner and sharper than everyday free-living shifts, and the step score mostly catches the start of a stressful stretch while also firing on standing up and noise. That gap is why we forbid claiming lab-device accuracy on the band.
- **Sources:** `features/RESULTS.md` (Arousal step score); `features/results.json` (`arousal-r1-temporal-4a4f2a70`, `arousal-r1-freeform-d6b6cfa9`).

### 35. Why did your team avoid claiming HRV drives the arousal score or nightly forecasts?
Because testing proved HRV added zero predictive skill in both places at our sample size. The arousal step score uses plain heart-rate rise in bpm (thresholds 15.21 bpm temporal, 15.30 bpm freeform)—not HRV—and nightly personal-baseline models scored 0.000 [0.000, 0.000] skill over a person's own average for resting HR and HRV across 8 people and 68 nights. Listing HRV as a magic signal when it did not help would contradict our own receipts.
- **Sources:** `features/RESULTS.md` (Arousal step score: do_not_claim; Personal baseline; Completed negative results); `features/results.json`.

---

## Business

### 36. Why would a wearable company want an app that admits its features have limits or failed?
Wearable churn happens when users notice bogus "high stress" alerts while standing up or "low recovery" scores that contradict how they feel—eroding trust in the hardware itself. Showing transparent receipts (`HELD UP`, `WEAK`, `STOPPED`) turns honest engineering into a brand differentiator and protects hardware teams from over-promised marketing claims. Users trust a band more when it tells them clearly what it knows and what it does not.
- **Sources:** `features/RESULTS.md` (Arousal step score caveat; Completed negative results).

### 37. How does Even Keel fit into Sensor Bio's B2B or clinical-research ecosystem?
Research sponsors, wellness platforms, and enterprise health teams need reproducible audit trails before deploying band features—not opaque proprietary scores. Even Keel's architecture separates the sealed evaluation registry (54 candidates, 49 validation runs, 13 one-time final tests, 965 ledger entries) from the lightweight client, so Sensor Bio or its B2B customers can drop updated `evidence.json` receipts into the UI whenever larger studies finish. It doubles as both a wearer interface and a living model card.
- **Sources:** `webapp/data/program.json` (`candidates: 54`, `sealed_validation_runs: 49`, `one_time_final_runs: 13`, `ledger_entries: 965`).

### 38. How does this reduce regulatory and liability risk for a general wellness band?
By baking every `do_not_claim` boundary directly into the product copy and receipt schema, Even Keel keeps every output firmly inside general wellness territory—flagging candidate episodes, requiring persistence on rhythm, and forbidding reassurance from low scores. It also blocks shipping unvalidated screens like the stopped 0.58 [0.35, 0.81] AUROC night breathing-events screen before they ever reach consumers. Governance happens in code and data, not just in legal disclaimers.
- **Sources:** `features/RESULTS.md` (Irregular rhythm score; Completed negative results: Night breathing-events screen); `features/results.json`.

### 39. What is the real cost to take Even Keel from hackathon prototype to a shipping product?
The client itself is zero-framework HTML, CSS, and plain ES modules, so hosting and maintenance costs are minimal—the real investment is targeted validation data collection. Specifically, Sensor Bio would need on-band paced-breathing recordings, reference breathing-rate recordings, a larger unseen-wearer pool to refit the 1-in-2000 irregular-rhythm threshold beyond the current 6 validation and 4 final band wearers, and a completed final test on `personal_baseline` beyond 8 people and 68 nights. The harness is already built to plug those studies straight into updated receipts.
- **Sources:** `features/RESULTS.md` (Pacer check; Breathing rate, no fitted parameters; Irregular rhythm score; Personal baseline); `features/results.json`.

### 40. Could competitors just copy the "till receipt" UI without doing the hard science?
Anyone can copy torn-paper CSS, but competitors cannot easily copy pre-registered stop rules, person-split sealed test ledgers, and the willingness to stamp a headline feature `WEAK` (like 0.573 [0.482, 0.665] arousal AUROC) or `STOPPED` (like 0.000 [0.000, 0.000] nightly heart-forecast skill). If a competitor fakes receipts without publishing unseen-person final splits and caveats, independent verification will expose them quickly. The moat is the discipline to ship only what survives sealed testing and to show the work.
- **Sources:** `features/RESULTS.md` (Arousal step score; Personal baseline; Completed negative results); `webapp/data/program.json` (`rules`).
