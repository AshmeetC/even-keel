# Rules for every task in this folder

You are one of several AI agents working on **Even Keel**, Team 18's entry for the "Hack the Waveform"
hackathon (Sensor Bio wrist band). Demo is tonight: a 3-minute pitch from a Windows laptop on a
projector (1440x900), judged on Creativity 35, SDK and biometric data 25, Working demo 20, Polish 20.
Other agents (Claude) are editing the main app at the same time. A director reviews what you produce
and decides what gets merged.

## The product
"Even Keel, the health app that shows its receipts": it tells a wearer the few things a wrist band can
actually tell them, each with proof they can open (a till receipt: how many never-before-seen people
the method was tested on, the result with its interval, what it cannot tell you, a grade stamp
HELD UP / WEAK / STOPPED), and it lists what it refuses to say because the idea failed testing.

## The look (decided by the client)
"HEAT POSTER": warm bone paper, enormous condensed black type (Archivo, local), one loud block of
saturated heat colour per section cut square and ruled in ink, visible grain, literal till receipts.
Read `webapp/DESIGN.md`, `webapp/LEAD_NOTES.txt`, `webapp/css/tokens.css` and look at
`webapp/js/screens/now.js` before designing anything. Striking beats tidy; nothing may look like a
dashboard of cards.

## Facts and wording
- Every number must come from `webapp/data/state.json` (the wearer's own data), `webapp/data/evidence.json`,
  `webapp/data/program.json`, or `features/RESULTS.md`. Never invent a number. Label anything simulated.
- The band is a wellness device: "flags a candidate episode", never "detects" or "diagnoses"; no
  medical advice. Follow the do-not-claim lists in `features/RESULTS.md`.

## Boundaries (hard)
- Write ONLY where the task says. Never edit files outside those paths.
- Never read `.env`, anything under `E:\sensorbio\raw` or `E:\sensorbio\data`, `~\.sbr_director`,
  or `~\.evenkeel_keys`. Never print a key or a user id.
- No git commits, pushes, or branch changes. No package installs, no downloads, no CDN links in code.
- Plain HTML, CSS and ES modules only; local fonts in `webapp/fonts/`.
- The app is served at `http://127.0.0.1:8770/` (the `webapp` folder is the web root; do not start or
  stop servers on that port).
- Pictures: `E:\sensorbio\research\venv\Scripts\python.exe webapp\tools\shot.py "<url>" <out.png> --w 1440 --h 900 --scale 1 --wait 5000`
  (phone: `--w 390 --h 844 --scale 2`; `--live` runs in real time). Look at your own pictures and
  iterate at least three rounds before finishing.

## When you finish
End your reply with: what you made (paths), how you checked it, and what still falls short, honestly.
