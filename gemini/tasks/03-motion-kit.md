MODEL: gemini-4-neon-xhigh
# Task: a motion kit for the receipt and the poster

Write ONLY under `webapp/proto/motion/`. One self-contained HTML file per study, plus `index.html` linking them, served under `http://127.0.0.1:8770/proto/motion/`.

Build small, reusable, beautifully timed motion studies in the app's look, each as a function another builder can lift (plain JS + CSS, Web Animations API, composite-only properties, interruptible, reduced-motion fallback), with the timing and easing written at the top of the file:
1. `receipt-print.html`: a till receipt feeding out of a slot line by line with a typewriter line, a tear at the end, and a grade stamp (HELD UP / WEAK / STOPPED) slamming down with overshoot and a slight ink smear.
2. `receipt-open.html`: a claim on a poster opens into its receipt (shared-element transition, the paper rising as a sheet) and closes back.
3. `count-up.html`: enormous condensed numerals counting to a value that is already in the markup, with digits that roll like a mechanical counter.
4. `route-mask.html`: a route change where the next poster is revealed through a growing ink shape, under 400 ms, with the old one interruptible.
5. `stamp-verdict.html`: a verdict landing ("FOLLOWING", "NOT FOLLOWING", "NOTHING THAT NEEDS A SECOND LOOK") in huge type with one confident move.
6. `light-sweep.html`: a single light sweep across a printed colour block, once, for emphasis.
Use real text from `webapp/data/evidence.json` in the receipts. Take `--live` pictures mid-animation and settled, iterate, and write `webapp/proto/motion/NOTES.md` with durations, easings and the exact function to copy for each.
