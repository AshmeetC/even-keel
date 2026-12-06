Even Keel demo film

Render (one command, about 3 minutes):
  cd webapp/tools/film
  npm install          (first time only: playwright-core, no browser download; it drives the installed Chrome)
  npm run film         (= node film.mjs)

It uses the server at shots.json "base" (http://127.0.0.1:8791) if one answers, otherwise starts its own
(python webapp/server.py --port 8791 --no-sync; set PYTHON to choose the interpreter) and stops it at the end.
It never touches the presenter's server on 8770.

Writes, to SUBMISSION/media/:
  evenkeel_demo.mp4   1920x1080, 30 fps, H.264 + AAC, about -16 LUFS
  loop_1.gif, loop_2.gif   800 px, silent
  frames/t001.jpg ...      one frame every 5 s, to check by eye
Working files go to work/ (per-shot frames, clips, timeline.json with every cut and sound hit).

Options:
  node film.mjs --reuse        re-cut and re-mix from frames already captured (fast, 1 minute)
  node film.mjs --only cards   re-capture one shot, reuse the rest
  node film.mjs --base URL     capture from another server

How it works: each shot loads its URL in headless Chrome at 1600x900 CSS px, scale 1.2 (= 1920x1080), and the
DevTools screencast saves every painted frame with its time. Captions are drawn into the page in the app's own
type at their times, so they are captured with it. The caption is a manual popover, re-shown on every change, so
it stays above an open receipt sheet (a modal dialog) instead of being dimmed under it. ffmpeg turns each shot's
keep ranges into a 30 fps clip, joins them, and adds the sound from sound.mjs (synthesised; hits at the times
shots.json gives), high-passed at 40 Hz and normalised to -16 LUFS.

Add a shot: add an object to "shots" in shots.json, in film order:
  {
    "id": "rhythm",                       unique name (work/<id>/ holds its frames)
    "url": "/#/rhythm",                   path on the app server
    "record": 8,                          seconds to record from the moment the URL loads
    "keep": [[0.3, 7.5]],                 which seconds of the recording go in the film (several ranges = jump cuts)
    "actions": [ { "at": 3.0, "do": "click", "sel": ".some-button" } ],
         do: click (sel, nth or "last"), jsclick (sel; clicks without scrolling), key (key), scroll (y),
             scrollTo (sel, offset), eval (js), goto (url), type (sel, text, delay)
    "routes": [ { "url": "**/api/me", "json": { "signed_in": false } } ]   answer a request in this shot only
         (the account shot uses it to show the public site's signed-out sign-in screen; the laptop has no api/me)
    "captions": [ { "at": 1.0, "to": 4.0, "text": "At most eight words.", "pos": "br" } ],
         pos: bl (default), br, tl, tr; or "style": any CSS for the caption box; "tone": ink, yellow, red, paper;
         "size": font px; "fill": true for a full-width block; "silent": true for no tick
    "hits": [ { "at": 0.7, "sound": "thud" } ]      thud (stamp), tick, print (till run; count), boom
  }
All times are seconds from the moment the shot's URL starts loading. Every cut and every caption already gets a
short till tick; add "thud" where a stamp lands (step through work/clip_<id>.mp4 to find the frame).
GIFs: "gifs": [{ "name", "shot", "from", "to", "fps", "width" }] with shot-time from/to.

Rules for what goes on screen: anything replayed or simulated must show its label (REPLAY, SIMULATED);
no browser chrome, no cursor, no names or file paths appear (headless Chrome, page only).
