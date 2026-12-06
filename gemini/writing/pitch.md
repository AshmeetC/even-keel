# Even Keel — 3-Minute Pitch Scripts (180 Seconds)

Designed for a Windows laptop driving a 1440×900 projector at `http://127.0.0.1:8770/`. Target speaking pace is ~130–140 words per minute (~390–420 spoken words per version) so clicks, scrolls, and till-receipt animations breathe cleanly. Every number comes from `features/RESULTS.md`, `features/results.json`, or `webapp/data/program.json`, with 95% intervals where they exist.

---

## Version 1: Safe (Zero Live-Hardware Risk)

*Best when Wi-Fi or Bluetooth in the room is unpredictable. Runs 100% from the local server and real exported wearer data, with one optional REST API sync button.*

### Pre-flight
Open `http://127.0.0.1:8770/#/` at 1440×900, 100% zoom. Confirm the thermal relief map and receipt slip render cleanly.

### Script (0:00–3:00)

**[0:00–0:18]**
- **On screen:** `#/` (`Now` hero). Warm bone paper, huge condensed latest-reading numeral beside the thermal relief map of heart rate by day and hour, with the till slip resting on the empty paper.
- **Say:** "Most wrist-band apps give you confident daily scores and hide whether the math works on people it has never seen. We built Even Keel—the wellness app for the Sensor Bio band that shows its receipts, and tells you what it refuses to say."

**[0:18–0:42]**
- **On screen:** Hover two cells on the thermal relief map (sleep valley in blue vs waking day in pink/orange), then scroll to `You, against your usual` (three color blocks: Resting HR, HRV, Sleep score).
- **Say:** "This is one wearer's real band history drawn as terrain—sleep in blue, waking hours in pink and orange, gaps left blank as paper, never guessed across. Below it are personal 80% usual ranges. On 8 unseen people over 68 nights of sealed validation, 77.4% of nights—interval 75.1% to 79.7%—landed inside those ranges; the final test is still pending."

**[0:42–1:12]**
- **On screen:** Scroll to `Tonight`. Drag the hours-asleep slider up to 7 hours and past it (line climbs at 15.3 points/hour, then goes flat). Immediately below it, pause on the black refusal block stamped `STOPPED`.
- **Say:** "Slide hours asleep and expected sleep score rises 15.3 points per hour up to 7 hours—validation skill 0.706, interval 0.564 to 0.824—mostly reflecting the band's own formula, not proof of causation. Right underneath is a black `STOPPED` block. We tested forecasting tomorrow's resting heart rate and HRV. Skill over a person's own average was 0.000, interval 0.000 to 0.000. So we cut it."

**[1:12–1:38]**
- **On screen:** Click the `Receipt` tab on Night breathing (`breath`), opening the torn-paper till receipt sheet showing `HELD UP`, sample sizes, intervals, and caveats. Close the sheet.
- **Say:** "Every claim on screen opens to a literal till receipt. Our no-fit breathing rate runs in plain JavaScript from 45-second heartbeat bursts alone. On 64 unseen people in the final test, error was 0.873 breaths a minute at slow rates—interval 0.485 to 1.378—and 3.182 overall, interval 2.507 to 3.911. The receipt also states the limit: public recordings, never yet verified against a reference on the band."

**[1:38–2:12]**
- **On screen:** Click `Rhythm` (`#/rhythm`). Show the persistence verdict, the threshold line across scored bursts, and open the `rhythm` till receipt showing both validation and final-test rows side by side.
- **Say:** "On Rhythm, a 59-feature LightGBM model screens 45-second bursts against a 1-in-2000 false-flag budget calibrated on unseen band wearers, keeping normal-rhythm flags at 0.005, interval 0.000 to 0.021, across 38 sinus subjects. We never hide drops: AF-like burst flagging fell from 0.815—interval 0.701 to 0.921—on validation to 0.619, interval 0.319 to 0.903, on the final test. It flags candidate episodes requiring persistence; it is never a medical test."

**[2:12–2:45]**
- **On screen:** Click `Lab` (`#/lab`). Scroll quickly past `The evidence wall`, stop on `What failed` (`STOPPED` stamps), then `The method` (54 candidates, 49 validation runs, 13 final runs, 965 ledger entries, ~13 GB raw exports across 50 bands) and `The signature`.
- **Say:** "The Lab holds the full audit trail: 54 candidates across 6 tracks, 49 sealed validation runs, 13 one-time final tests split by person, backed by the Sensor Bio REST API, ~13 gigabytes of raw CSV exports across 50 bands, and a phone SDK relay for live beats. We stopped a night breathing-events screen at 0.58 AUROC—interval 0.35 to 0.81—against a pre-registered 0.65 gate, and caught a short-night resting HR calculation artefact: p = 0.0005 in band summaries, p = 0.3943 over a matched window."

**[2:45–3:00]**
- **On screen:** Pause on `The signature` (`0.94 [0.81, 1.00]`) or return to `#/` showing the thermal poster.
- **Say:** "We also confirmed physiology identifies a wearer across nights at 0.94 top-1 accuracy—interval 0.81 to 1.00, chance 0.125—which is why Even Keel keeps individual data local. Honest numbers, open receipts, and clear limits. Thank you."

### Fallback if the live part fails
- **Trigger:** Clicking `Sync band` (REST API refresh) fails, times out, or returns an offline error.
- **Action:** Leave the error banner visible (it is plain-language by design) and continue immediately on the local preloaded snapshot without reloading.
- **Fallback line:** "The venue network blocked the live Sensor Bio API pull just now, so Even Keel keeps the last synced snapshot on screen and tells you its exact timestamp rather than faking fresh data—let's walk through those real readings."

---

## Version 2: Bold (Receipts and Failures First)

*Best for standing out against other wearable pitches. Flips the narrative: leads with what failed and the privacy shock, then earns trust by showing the surviving features.*

### Pre-flight
Start directly on `http://127.0.0.1:8770/#/lab?section=failed` at 1440×900.

### Script (0:00–3:00)

**[0:00–0:25]**
- **On screen:** `#/lab?section=failed` (`What failed` chapter — bold black blocks and red `STOPPED` stamps).
- **Say:** "Every team tonight can put a stress meter or a sleep forecast on a wrist band. We are going to start with three features we killed. Nightly resting heart rate and HRV forecasting: 0.000 skill over a person's own average—interval 0.000 to 0.000—on 8 unseen people over 68 nights. Cut."

**[0:25–0:52]**
- **On screen:** Point to the night breathing-events and life-events entries under `What failed`, then scroll down to `The signature` (`0.94 [0.81, 1.00]`).
- **Say:** "Night breathing-events screen: 0.58 AUROC—interval 0.35 to 0.81—below our pre-registered 0.65 gate. Cut. Short-night resting HR spike: p = 0.0005 in band summaries, p = 0.3943 over a matched window—an artefact of how the band computes it. Cut. Meanwhile, physiology alone identified 8 wearers across separate nights at 0.94 top-1 accuracy, interval 0.81 to 1.00, versus 0.125 chance."

**[0:52–1:18]**
- **On screen:** Scroll up to `The method` (`#/lab?section=method`) showing the research counts (54 candidates, 49 sealed validation runs, 13 one-time final tests, 965 ledger entries, 50 bands, ~13 GB raw exports).
- **Say:** "That is why we built Even Keel: a Sensor Bio wellness app that earns trust by showing its receipts. Using the REST API, ~13 gigabytes of raw 50 Hz optical and beat-interval exports across 50 bands, and the phone SDK for live beats, we ran 54 candidates through 49 sealed validation runs and 13 one-time final tests—every split by unseen person, every finalist attacked by an independent verifier."

**[1:18–1:48]**
- **On screen:** Click `Now` (`#/`). Let the thermal relief map fill the screen; scroll smoothly past `You, against your usual` to the `Tonight` slider and its black `STOPPED` refusal block underneath.
- **Say:** "Here is what survived, set like a printed heat poster rather than a dashboard of fake gauges. Your real heart rate as terrain—gaps left empty, never smoothed over. Personal 80% usual ranges covering 77.4% of unseen nights, interval 75.1% to 79.7%, final test pending. A sleep-score slider moving 15.3 points per hour up to 7 hours—validation skill 0.706, interval 0.564 to 0.824—with our refusal to forecast heart measures printed right below it."

**[1:48–2:22]**
- **On screen:** Scroll to Night breathing, click `Receipt` (`breath`) to pop open the till receipt, then navigate to `Rhythm` (`#/rhythm`) and open the `rhythm` receipt.
- **Say:** "Click any claim and a till receipt rises out of the paper with both splits—including where final tests dropped. No-fit breathing from 45-second beat bursts hit 0.873 breaths/min error at slow rates—interval 0.485 to 1.378—and 3.182 overall, interval 2.507 to 3.911. Irregular-rhythm screening dropped from 0.815—interval 0.701 to 0.921—on validation to 0.619, interval 0.319 to 0.903, on final test at a 1-in-2000 unseen-wearer budget, flagging 0.005 of normal bursts, interval 0.000 to 0.021."

**[2:22–2:46]**
- **On screen:** Click `Lab` (`#/lab?section=wall`) showing the full evidence wall with `HELD UP`, `WEAK`, and `STOPPED` stamps side by side—highlight the `WEAK` stamp on `Arousal step score`.
- **Say:** "Look at the arousal step score: temporal AUROC dropped from 0.694—interval 0.587 to 0.804—to 0.573, interval 0.482 to 0.665, grazing a coin flip. Other apps call that a stress score. We stamp it `WEAK`, call it a candidate heart-rate step while still, and show the interval."

**[2:46–3:00]**
- **On screen:** Hold on `The evidence wall` (`#/lab?section=wall`), all grade stamps visible across the 1440×900 projector.
- **Say:** "Wearable companies win long-term trust when users know what a band can—and cannot—prove. Even Keel is the first wrist-band app that hands you the receipt. Thank you."

### Fallback if the live part fails
- **Trigger:** Live REST sync or browser receipt-sheet animation/state fails or lags on the projector laptop.
- **Action:** Append `?motion=reduce` to the URL (`#/lab?section=wall&motion=reduce`) so all charts, maps, and receipts render immediately in settled state with zero animation frames needed.
- **Fallback line:** "Let me switch straight to reduced-motion mode so the projector shows every receipt settled at full contrast—every number is loaded straight from our sealed `evidence.json` and `program.json` files."

---

## Version 3: Built Around a Live Breathing Demo (Phone SDK + Local Relay)

*Best when the Sensor Bio band is paired to the phone, the phone app is pushing live beats to `server.py` (`POST /api/live/push`), and you want judges to watch real heartbeats score live in the browser.*

### Pre-flight
1. Start `server.py` with `--host 0.0.0.0 --live-token <token>` on a trusted hotspot shared by laptop and phone; confirm `/api/live/status` reports `connected: true` before stepping on stage.
2. Open `http://127.0.0.1:8770/#/` in Tab 1 and `http://127.0.0.1:8770/#/breathe` in Tab 2 (or use the top nav).
3. Presenter wears the Sensor Bio band snugly on a still forearm, ready to breathe at 6 breaths/min (six 30-second windows = 3 minutes total; on stage we demonstrate the first two live 30-second windows = 60 seconds while narrating, or let a teammate wear the band and follow the pacer silently while the speaker talks!). *Strongly recommended: Teammate A wears the band and breathes silently on stage while Teammate B speaks, because talking breaks paced breathing rhythm.*

### Script (0:00–3:00)

**[0:00–0:20]**
- **On screen:** `#/` (`Now` hero — thermal relief map + giant latest reading + till slip).
- **Say:** "Most wearable apps show confident scores without proof. Even Keel is a Sensor Bio wellness app that attaches a till receipt to every claim—and streams live heartbeats right off the wrist to prove our breathing pacer works in real time. Let's run it live."

**[0:20–0:35]**
- **On screen:** Click `Breathe` (`#/breathe`). Live status badge shows phone SDK connected and beats arriving via Server-Sent Events (`/api/live/stream`). Click `Start` at 6 breaths/min. Teammate A (wearing the band, still forearm) begins inhaling and exhaling with the pacer.
- **Say:** "My teammate is wearing the Sensor Bio band right now. Our phone app uses the Sensor Bio mobile SDK to stream live beat-to-beat intervals once a second to our local server and straight into this browser—no cloud round trip, plain JavaScript scoring every beat."

**[0:35–1:05]**
- **On screen:** `#/breathe` — first 30-second window filling live with beat intervals and rising/falling heart-rate oscillation; rolling `pacer_score` updates every second against the 0.187 threshold (set at 5% false positives on open dev negatives). At `0:55`, Window 1 seals.
- **Say:** "We are not using a microphone or chest strap. As you breathe slowly at 6 breaths a minute, the gaps between heartbeats stretch and shrink in rhythm. A full session runs six 30-second windows and calls 'following' when at least 3 pass the 0.187 threshold—4 for a stricter call. Window one just sealed right there on screen."

**[1:05–1:38]**
- **On screen:** `#/breathe` — Window 2 building live alongside the 45-second `breath_rate` estimate (updating at 45 s from the same beat intervals). Open the `pacer` receipt tab briefly while Window 2 seals at `1:25`.
- **Say:** "While window two scores, here is the receipt. On held-out ECG data from one public study, 30-second `pacer_score` sensitivity fell from 0.927—interval 0.792 to 1.000—on validation to 0.863, interval 0.728 to 0.987, on the 8 paced final-test people, with wrong-rate flags at 0.027, interval 0.010 to 0.066. It also accepts 0.263—interval 0.120 to 0.423—of people with a natural 0.1 Hz rhythm, and until tonight nobody had recorded paced breathing on the band itself. At 45 seconds, no-fit `breath_rate` prints too—final slow-rate error 0.873 breaths/min, interval 0.485 to 1.378."

**[1:38–2:12]**
- **On screen:** Click `Now` (`#/`) to show the `Tonight` slider and black `STOPPED` refusal block, then click `Rhythm` (`#/rhythm`) showing the 1-in-2000 unseen-wearer threshold and opening its receipt.
- **Say:** "The rest of the app combines the REST API and ~13 gigabytes of raw CSV exports across 50 bands. We tested 54 candidates through 49 sealed validation runs and 13 one-time final tests split by unseen person. When a score drops, we show it: irregular-rhythm flagging fell from 0.815—interval 0.701 to 0.921—to 0.619, interval 0.319 to 0.903, at a 1-in-2000 unseen-wearer budget with 0.005 normal-rhythm flags, interval 0.000 to 0.021. It flags candidate episodes with persistence; it is never a medical test."

**[2:12–2:45]**
- **On screen:** Click `Lab` (`#/lab?section=failed`) showing the `STOPPED` blocks and `WEAK` arousal stamp, then scroll to `The signature` (`0.94 [0.81, 1.00]`).
- **Say:** "When an idea fails, we cut it and show why. Heart forecasting: 0.000 skill, interval 0.000 to 0.000, across 8 people and 68 nights—stopped. Night breathing-events: 0.58 AUROC, interval 0.35 to 0.81, below our 0.65 gate—stopped. Short-night resting HR spike: p = 0.0005 in band summaries, p = 0.3943 over a matched window—an artefact, stopped. Arousal step score fell from 0.694—interval 0.587 to 0.804—to 0.573, interval 0.482 to 0.665—stamped `WEAK`."

**[2:45–3:00]**
- **On screen:** Return briefly to `#/breathe` (showing the live session windows accumulated so far) or hold on `#/lab`.
- **Say:** "We also confirmed physiology identifies a wearer across nights at 0.94 top-1 accuracy—interval 0.81 to 1.00—so individual data stays local. Live beats from the Sensor Bio SDK, honest receipts for every number, and zero hype. Thank you."

### Fallback if the live part fails
- **Trigger A (before starting at 0:20):** Phone SDK relay disconnects, Wi-Fi drops, or `beats` stop arriving from the band.
  - **Action:** Click the `Replay band recording` (or `Simulated` paced stream, clearly tagged with the `.chip--sim` badge `SIMULATED` / `REPLAYED`) on `#/breathe` so the exact same `pacer_score` and `breath_rate` JavaScript engine runs visibly across 30-second windows.
  - **Fallback line:** "The conference hotspot dropped the live phone relay just now, so I am switching to a replayed band recording—clearly marked right here—running through the exact same browser `pacer_score` engine; remember, none of our recorded band bursts were paced, so you should watch the windows honestly score as not following."
- **Trigger B (mid-demo at 0:55):** Live beats arrive, but motion/nerves prevent Window 1 from passing the 0.187 threshold on stage.
  - **Action:** Do NOT pretend it passed; point straight at the failed window score and the 0.187 line.
  - **Fallback line:** "Look—window one did not clear the 0.187 threshold, and that is actually the point of Even Keel: stage nerves and wrist motion break respiratory alignment, so instead of faking a green 'calm' badge, the pacer tells you honestly that the signal did not lock."
