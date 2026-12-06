MODEL: gemini-4-neon-xhigh
# Task: three hero prototypes that push the "Heat poster" map further

Write ONLY under `webapp/proto/hero/`. Each prototype is one self-contained HTML file (inline CSS and JS, local fonts from `/fonts/`), served at `http://127.0.0.1:8770/proto/hero/<name>.html`, loading the wearer's data with `fetch('/data/state.json')` and drawing `hr_grid` (bpm[day][hour], nulls where there are no readings).

The current hero (see `webapp/js/screens/now.js`, `webapp/js/ui/thermal.js` if present, `webapp/js/ui/contour.js`, `webapp/js/ui/heat.js`) is a printed thermal relief map: smooth surface through each hourly median, heat-scale fill, hillshading, 5 bpm terraces, contour lines, a coastline round the gaps. Make three clearly different attempts at making it unforgettable while staying a printed poster object on bone paper, not a glowing dark dashboard:
1. `relief-light.html`: a WebGL (or canvas) relief whose light source moves slowly, with riso-style grain and misregistered ink plates; pointer or arrow keys read out the real cell value.
2. `ink-draw.html`: the map draws itself like a plotter or a print coming off a press in the first three seconds (contours first, then ink flooding terrace by terrace), then rests; replay on click.
3. `strata.html`: the same data as stacked cut-paper layers with real depth (parallax on pointer or tilt), one layer per 5 bpm.
Each must: use the real data and the app's heat scale (read `heat.js`), handle gaps honestly ("no readings"), hold 60 fps on an ordinary laptop, respect prefers-reduced-motion, and show the latest reading (`state.latest.bpm`, real value in the markup from first paint) as a huge condensed numeral.
Take pictures at 1440x900 and 390x844 with the screenshot tool, look at them, and iterate at least three rounds each. Also write `webapp/proto/hero/NOTES.md`: for each prototype, what works, what does not, the frame cost, and exactly how to graft it into `now.js` (which functions to replace).
