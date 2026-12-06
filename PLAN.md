# Hackathon plan and open decisions (saved 2026-11-22)

SHP x Sensor Bio Biometric Data Hackathon, Team 18. Ash is the band wearer.
Goal: win, not just build something mildly useful.

## Dates

- Sun Nov 22, 11:59 PM: consent form + team check-in due.
- Until Dec 4: data collection (sync the app daily, charge every 2 days).
- Dec 4 to 6: build weekend. Demo day Sun Dec 6.
- Judging criteria not yet published; ask in Slack #help what judges weigh.

## Setup status

- Toolkit built and dependencies installed (see README.md).
- NOT done yet: API key (create in dashboard -> Developer Tools -> API Keys,
  paste into .env), and a first raw export to confirm data is landing.
  On Nov 22 the dashboard row for "ash c" showed no metrics, so this check matters.
- analyze_ppg.py has only been run on synthetic data.

## Project direction

Ruled out as too thin: breathing-reminder texts (already a built-in Signal
Studio feature, and data is not real-time), AI coach chatbot, plain
energy-aware calendar (a 20-minute wrapper unless validated against
reaction-time tests).

Principle agreed: train on public datasets, use the two weeks of personal data
as baseline + real-world test set + demo. One person for two weeks cannot train
a model.

Shortlist:

1. **Sleep apnea screening (current pick).** Huge undiagnosed population; sleep
   mode already records green/red/IR at 50 Hz (60 s every 2 min) plus continuous
   accelerometer. Train and validate on public clinical sleep data; own 14 nights
   show the false-alarm rate on a healthy sleeper. Risks: hardest signal work,
   uncalibrated sensor may not give clean oxygen estimates, wearer has no apnea
   so proof must come from public data. A diagnosed snorer wearing a band for a
   couple of nights would make the demo. Frame as screening research, not
   diagnosis.
2. **Irregular heartbeat (AFib) screening (fallback).** Works from 45 s bursts,
   open public data, much more certain to work in 48 hours, but less novel.
3. **Developer toolkit for the platform.** Likely adoptable by Sensor Bio, flat
   for non-engineers.

## Next steps

1. Sign consent form; teammates react to the check-in post.
2. Create API key, run check_setup.py.
3. Raw export of last night (PPG + Accelerometer) into raw/.
4. Go/no-go check: can a clean breathing signal and relative oxygen trend be
   extracted from one night? Clean -> apnea. Not clean -> AFib.
5. Apply now for public sleep dataset access (some take days), e.g. MESA;
   verify license and access terms for each dataset.
6. Keep a ten-second daily note and do 3-minute spot checks at known moments.
