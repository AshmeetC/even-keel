MODEL: gemini-4-neon-xhigh
# Task: three water-ripple breathing pacers in the "Heat poster" language

Write ONLY under `webapp/proto/pacer/`. Each is one self-contained HTML file served at `http://127.0.0.1:8770/proto/pacer/<name>.html`.

The Breathe screen paces a person's breathing (default 6 breaths a minute; 5 and 10 selectable) with a water ripple and shows, window by window, whether their heartbeat is following. The pacer is the thing a room full of judges will stare at for a minute. Make three different attempts, each exposing the same tiny API on `window.pacer`: `setRate(breathsPerMinute)`, `start()`, `stop()`, `phase()` (0 to 1 through one breath, exact to the millisecond against `performance.now()`, never drifting), `onBreath(cb)`:
1. `ripple-print.html`: concentric rings as bold printed ink on paper, swelling on the inhale and releasing on the exhale, with grain and a heat-colour block.
2. `ripple-water.html`: a real water surface (canvas or WebGL height field) whose wave is driven by the breath, rendered as a duotone print.
3. `ripple-type.html`: the words IN and OUT at enormous condensed scale breathing with the ring (variable width or scale), for people who are not looking closely.
Each must make inhale and exhale unmistakable without reading, stay calm, hold 60 fps, respect prefers-reduced-motion (a slow cross-fade instead of motion), and include a small heart-rhythm trace driven by simulated beats (label it SIMULATED) so the two rhythms can be seen together. Take pictures with `--live` at several `--wait` values, iterate at least three rounds, and write `webapp/proto/pacer/NOTES.md` with what works, frame cost, and how to graft each into `webapp/js/screens/breathe.js`.
