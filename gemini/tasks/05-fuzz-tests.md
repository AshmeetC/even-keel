MODEL: gemini-4-neon-high
# Task: try to break the feature code

Write ONLY under `gemini/tests/`. The app's tested feature code is `webapp/js/sb/*.js` (dependency-free ES modules; calls in `features/README.md`). Do NOT edit it. Write Node test files (`*.mjs`, run with `node`) that attack it:
- property tests with a seeded random generator: for thousands of random interval series (realistic, and hostile: empty, one value, NaN, Infinity, negative, huge, strings, constant, alternating, 5000 values) every function either returns a finite number or its documented "no answer" value and never throws or hangs;
- invariants that should hold: determinism; `pacer_score` highest near the true modulation rate for synthetic series with a known breathing rate, and low for a rate 3 a minute away; `breath_rate` within 1 of the truth for clean synthetic series from 6 to 20 a minute; `rhythm_score` higher for shuffled or random intervals than for steady ones; `cut_bursts` never losing or duplicating a beat; `personal_baseline` ranges ordered lo < value < hi and widening with fewer nights;
- timing: each function's cost for typical input.
Run them. Write `gemini/tests/REPORT.md`: every failure with the smallest input that reproduces it, whether it is a real defect or a documented limit, and a suggested one-line fix. Do not fix anything yourself.
