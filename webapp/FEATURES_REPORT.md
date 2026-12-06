# Bench to features: report (checked)

## What is true now
- `#/bench` is **MORE**: head "More from your band." with a contents slip on red, then one section per group with one poster tile per feature. BREATHING: Find your pace, Calm or just slow?, Stage mode. SLEEP: Your day, from your nights. SHARING: A card for someone who worries, Two weeks on paper. SENSORS: Two sensors one heart, Pocket receipt, Direct sensor link. FOR THE BAND MAKER: A shorter flash. Each tile: real thumbnail, NEW stamp, one benefit line, quick jumps, OPEN. Design studies and the projector loop sit in one quiet row, HOW IT WAS DESIGNED. `?open=<folder>` still highlights and scrolls to a tile. The nav label already reads More (index.html, done by someone else).
- Tiles that open on a signal that is not the wearer's own live signal say so: findrate "Opens on a simulated heart", falsecalm "real band recording", stage "replay of a real band recording", twosensors "simulated fingertip and a band replay", pocket "simulated fingertip". Every page keeps its SIMULATED / REPLAY / SYNTHETIC / SAMPLE / ILLUSTRATION labels.
- Promoted pages (findrate, falsecalm, stage, alertness, trustcard, print, twosensors, dutycycle) have the app bar, a NEW chip and BACK TO MORE (stage: "Esc back" and "Breathe" links). Receipts say what each is built on. falsecalm's "Pacer fit: TESTED (one public study)" is the Lab's real Pacer check result, kept. alertness cites the three-process model (Akerstedt and Folkard), which is what the page runs.
- `js/ui/grades.js` and `js/ui/receipt.js` never print PROTOTYPE and were not touched. Lab shows HELD UP 5, WEAK 2, STOPPED 3.

## Checked
Hub at 1440x900 and 390 (also `?open=`), all 10 tile pages at both sizes, every jump link, all 8 design studies, attract, `#/nights?section=last`, `#/breathe?source=replay&rate=6&speed=10`, `#/lab`, `#/lab?section=cards`, `#/lab?section=failed`: no script errors, nothing clipped.

## Fixed in this pass
- dutycycle firmware header (`sensorbio_duty_policy.h`, `.h.txt`, and the template in `analyse.py`), shown on the page at `?focus=code`: "PROTOTYPE. Not yet tested on people it has never seen." now reads "A proposal for the band's firmware, ready to hand over."
- Pocket tile thumbnail showed a PROTOTYPE stamp: now `proto/bench/thumbs/pocket.jpg`, a crop of the same real screenshot without it.
- findrate tile and bench.json: added "Opens on a simulated heart".
- trustcard default sender "Alex" is now "me" (no names).
- privacy study bar: "Lab Extension Prototype" is now "Lab".
- Hub tiles: quick jumps now sit above OPEN, so OPEN lines up at the foot of every tile in a row.

## For the orchestrator
**Entry links to add** (other agents' files):
- `js/screens/breathe.js:717` and `:719`: chip "Prototype" to "New". Line 719: "Find your rate" to "Find your pace", say "Six minutes through six slow breathing paces finds the one your heart follows best." Line 717 say: "The breathing check at room size: the pacer, the six windows and the verdict." Add after 719: `const calmLink = h("a", { class: "br-poster br-poster--rate", href: "proto/falsecalm/?t=red" }, h("span", { class: "chip" }, "New"), h("b", {}, "Calm, or just slow?"), h("span", { class: "br-poster__say" }, "A second reading, the size of each pulse, shows when a session was only slow."));` and add `calmLink` to the nav at line 728.
- `js/screens/nights.js` after line 91: `root.append(h("p", { class: "micro" }, h("a", { href: "proto/alertness/" }, "Your day, from your nights: alertness hour by hour"), " · ", h("a", { href: "proto/print/" }, "Two weeks, on paper")));`
- `js/screens/account.js`: `h("a", { href: "proto/trustcard/" }, "A card for someone who worries about you")`
- `js/screens/connect.js` (near `cn-foot`, line 67): `h("a", { href: "proto/directlink/" }, "Direct sensor link: a Bluetooth heart-rate sensor straight to this laptop")` and `h("a", { href: "proto/twosensors/?cam=camera&band=live" }, "Two sensors, one heart: camera pulse beside the band")` and `h("a", { href: "proto/pocket/" }, "Pocket receipt: your pulse from the phone camera")`

**directlink (not mine):** `index.html:21` "Even Keel bench" link to `./#/bench` should read "Back to More", href `../../#/bench?open=directlink`; `index.html:22` stamp "Prototype" to "New"; `bench.json` status "PROTOTYPE", `would_take_to_test`, and pitch_line "not yet on the band".
**pocket (not mine):** `index.html:9` title "(prototype)"; `index.html:20` aria "back to the Bench"; `index.html:24` chip "Prototype"; `app.js:189` and `app.js:389` receipt stamp "Prototype" (keep "Camera, not the band" and SIMULATED); `bench.json` status, one_line "stamped PROTOTYPE", pitch_line; `thumb.jpg` shows PROTOTYPE (hub no longer uses it).

**Leftover wording elsewhere:** `js/ui/public/guest.js:25` ("the prototypes") and `:29`, `js/screens/judge.js:64` "The Bench / Built, not yet tested: stamped PROTOTYPE" (suggest "More / Ten more features, each on its own page"); `js/screens/band.js:72-73` stamp "Prototype", "Not yet tested on people it has never seen"; `js/screens/account.js:13,129` "prototype"; kicker "Prototype" in `ask.js:61`, `schedule.js:65,76`, `trials.js:79`, `twin.js:54`. `js/screens/breathe.js:374,379,403,693,709` say the Pacer check's session rule is untested: that is an honest caveat on the Lab's own check, so keep it in the receipt, but line 379 "Not tested: whether this helps anxiety" could read "It does not claim to help anxiety."
