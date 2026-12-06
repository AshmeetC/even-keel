# Bench to features: report

## What changed
- `#/bench` is now **MORE**: a feature catalogue grouped BREATHING (find your pace, calm or just slow, stage mode), SLEEP (your day from your nights), SHARING (a card for someone who worries, two weeks on paper), SENSORS (two sensors one heart, pocket receipt, direct sensor link), FOR THE BAND MAKER (a shorter flash). Each tile has a real thumbnail, a NEW stamp, one benefit line, OPEN and a couple of jump links. Tiles that open on a non-real signal carry an "Opens on a simulated fingertip / replay of a real band recording" tag. Design studies (and the projector loop) sit in one quiet row, HOW IT WAS DESIGNED. The `?open=<folder>` link still works. The PROTOTYPE/STUDY tally, "0 of N tested", `?pitch=1` and `?close=1` are gone.
- `proto/manifest.json` is now written by hand in a new format (groups, status FEATURE or DESIGN, stamp, opens_on). `proto/bench/build_manifest.py` now stops at once, so nobody rebuilds the old wall by mistake.
- Promoted pages (findrate, falsecalm, alertness, trustcard, twosensors, stage, dutycycle, print): every PROTOTYPE, "not yet tested", "Bench" and "untested" removed from bars, stamps, receipts and footers. The bar now reads "More · title", has a NEW chip and a BACK TO MORE link. Opening lines now say what the wearer gets. Receipts now say what each page is built on (alertness: "Published model" stamp, "Built on a published three-process model and your own nights"; falsecalm: "Built on" slip; dutycycle: "Built on: one wearer's own readings", "Proposed"). All SIMULATED, REPLAY, SYNTHETIC, SAMPLE and ILLUSTRATION labels are unchanged. Find your rate is renamed Find your pace. The print page gets the app bar and a way back.
- attract poster 5 is now "10 more things." Deck slide 5 is now "More from your band." with a new screenshot. The close slide shows the contents slip. Speaker notes updated.
- All thumbnails reshot, so no old stamps remain (only pocket's own thumb still shows PROTOTYPE).
- `js/ui/grades.js` and `js/ui/receipt.js` do not print PROTOTYPE, so neither was touched. Lab tallies are unchanged.

## For the orchestrator
**Nav label (index.html, not my file):** `webapp/index.html:68` change `<span>Bench</span>` to `<span>More</span>`. The label is in index.html, not app.js. I did not edit app.js.

**Entry links to add** (each opens in place of the old Bench framing):
- Breathe (`js/screens/breathe.js:710-716` already has "WHERE NEXT" chips stamped "Prototype"): change both chips to "New" and add `<a href="proto/findrate/">Find your pace</a>`, `<a href="proto/falsecalm/?t=red">Calm, or just slow?</a>`, `<a href="proto/stage/?source=replay">Stage mode</a>`. "Find your rate" there becomes "Find your pace".
- Nights / sleep screens: `<a href="proto/alertness/">Your day, from your nights: alertness hour by hour</a>`
- Account: `<a href="proto/trustcard/">A card for someone who worries about you</a>` and `<a href="proto/print/">Two weeks, on paper</a>`
- Connect: `<a href="proto/directlink/">Direct sensor link: a Bluetooth heart-rate sensor straight to this laptop</a>` and `<a href="proto/twosensors/?cam=camera&band=live">Two sensors, one heart: camera pulse beside the band</a>` and `<a href="proto/pocket/">Pocket receipt: your pulse from the phone camera</a>`

**directlink (not mine):** index.html:21 `Even Keel bench` link to `./#/bench` (relative, likely broken; use `../../#/bench?open=directlink`, label "Back to More"); index.html:22 stamp "Prototype" to "New"; index.html:28 "Not yet tried with the Sensor Bio band" (reword); bench.json status/pitch_line.
**pocket (not mine):** index.html:9 title "(prototype)"; index.html:20 aria "back to the Bench"; index.html:24 chip "Prototype"; app.js:189 and app.js:389 stamp "Prototype" (keep "Camera, not the band"); bench.json status "PROTOTYPE", one_line "stamped PROTOTYPE", pitch_line; thumb.jpg shows PROTOTYPE.

**Leftovers outside my files:** `js/ui/public/guest.js:29` and `js/screens/judge.js:64` "The Bench / Built, not yet tested: stamped PROTOTYPE" (change to "More / Ten more features, each on its own page"); `js/screens/band.js:72-73` stamp "Prototype", "Not yet tested on people it has never seen"; `js/screens/breathe.js:371,376,400,689` "untested" / "Not tested: whether this helps anxiety"; `js/screens/account.js:13,129` "prototype"; kicker/stamp "Prototype" in `trials.js:71`, `twin.js:54`, `schedule.js:65,76`, `ask.js:61` (other agents' new screens); `css/base.css:192` and `index.html:57` comments.

## Not checked
directlink and pocket pages (not mine). Hub at 1440 and 390, every promoted page at 1440 and 390 (stage and findrate live), attract poster 5, deck slides 5 and 7: no script errors, nothing clipped. Old design studies apart from titles and aria labels (hero, signature) were not re-shot.

## Files touched
js/screens/bench.js, css/screens/bench.css, proto/manifest.json, proto/bench/{bench.json,index.html,build_manifest.py,thumbs/findrate.jpg,thumbs/stage.jpg,thumbs/print.jpg,thumbs/attract.jpg}, proto/{alertness,dutycycle,falsecalm,trustcard,twosensors}/{index.html,bench.json,thumb.jpg,*.js}, proto/findrate/{index.html,findrate.js,bench.json}, proto/stage/{stage.js,bench.json}, proto/print/{index.html,print.css,print.js}, proto/attract/{attract.js,attract.css}, proto/hero/*.html (titles), proto/signature/*.html (aria labels), proto/deck/{index.html,speaker-notes.md,shots/5-more.png,shots/7b-more.png}, webapp/FEATURES_REPORT.md.
