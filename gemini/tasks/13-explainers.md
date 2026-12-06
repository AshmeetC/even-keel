MODEL: gemini-4-neon-xhigh
# Task: ten-second explainers

Write ONLY under `webapp/proto/explain/`. Judges have three minutes; each idea must land in ten seconds without narration. Build small looping explainer animations in the app's poster look (SVG or canvas, composite-only, reduced-motion fallback as a labelled still), one self-contained HTML file each plus an `index.html`:
1. `rsa.html`: "your heartbeat speeds up as you breathe in and slows as you breathe out": a breath wave and beats whose gaps stretch and shrink with it; this is how breathing rate is read from heartbeat timing alone.
2. `pacer-check.html`: a pacer wave, a heart rhythm that follows it (locks) and one that does not; six windows filling; "4 of 6" rule.
3. `one-in-2000.html`: thousands of dots and a line placed so only 1 in 2000 crosses; why two crossings in thousands of readings is what chance predicts, and why a cluster would be different.
4. `sealed-test.html`: methods built on some people, locked, then tested once on people never seen; the result printed as a receipt.
5. `short-night.html`: why a resting heart rate taken as "the lowest stretch of the night" reads higher on a short night even when nothing changed, and how a fixed window avoids it (descriptive; see the "nightly" entry of `appdata/_feature_layer_report.json` for the exact wording limits).
Every number shown must come from `features/RESULTS.md` or `appdata/*.json`; label anything illustrative as ILLUSTRATION. Pictures with `--live` mid-way and settled, three rounds, `NOTES.md` with the function to lift for each.
