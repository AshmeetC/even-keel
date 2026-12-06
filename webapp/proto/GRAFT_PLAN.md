# Graft plan: prototypes against the built app

Judged 2026-12-06, about 05:40 to 06:00, by eye at 1440x900 and 390x844 (pictures in `webapp/shots/judge_*.png`), plus the code of everything that came close. Every prototype page loaded with no script errors (`tools/shot.py --live`).

**Bottom line.** The built screens win almost everywhere. Now, Breathe, Rhythm and Lab are already louder and more truthful than the hero, pacer and motion studies, so those stay out. What is worth doing tonight is small:
1. Finish two Lab chapters that are already written inside the app. Each needs one detail from its prototype.
2. Optionally, add opt-in pacer sound.
3. Before any of that, fix four weak spots in the built app that these prototypes exposed (section 3). The first two show on every screen and on the Lab.

---

## 1. Verdicts

| Prototype | Verdict | Why |
|---|---|---|
| hero/relief-light | LEAVE | Standing still, it is the built map with a slightly stronger emboss, and the built map is bigger, bleeds off the edge and letters NO READINGS large. Swapping thermal.js's paint for a WebGL renderer with a loop that never stops is all risk and no visible gain on a projector. |
| hero/ink-draw | LEAVE | Once it settles it looks the same as the built map. For the first 1.3 s it shows grey cloudy paper with thin contours (`judge_p_inkdraw_600.png`), which reads as "still loading" and breaks the no-grey rule. The built curtain entrance already uncovers colour from the first frame. |
| hero/strata | LEAVE | The most distinctive of the three (cut-paper terraces, pointer parallax). But it replaces the whole map renderer, bakes 17x3 canvases (180 to 280 ms, 50 to 80 MB), and moves peaks off their grid cells when tilted. Not hours before a demo, and the built map is already striking. |
| pacer/ripple-print | LEAVE | Calm and on-brand, but it is only a pacer. The built Breathe screen has the pacer, the giant IN/OUT count, the live tape, the six windows and the verdict, all in one view. A thin ring diagram loses to the built yellow disc on blue. |
| pacer/ripple-water | LEAVE | A dark navy and black glowing field (`judge_p_pacer_ripple-water.png`). That is not heat poster, and it costs 1.3 ms a frame of CPU. The built pacer already says "breathe with the water" in flat print. |
| pacer/ripple-type | LEAVE | In any still frame the IN/OUT crossfade reads as a smeared "OINT" (`judge_p_pacer_ripple-type.png`). The built giant IN/OUT word with its countdown is already the large-type mode. |
| motion/receipt-print | LEAVE | The built receipt already prints line by line (`print-lines`, 820 ms, steps) and slams its stamp with overshoot. The slot, tear and smear add little. Its sample receipt also prints "64 unseen people" for a result scored on 8. |
| motion/receipt-open | LEAVE (tonight) | The best of the six. A receipt that unfurls out of the tab you clicked makes "every claim opens to its proof" visible. But it rewrites the open and close of sheet.js, the core interaction, and fights the existing print-lines clip. Do it after the pitch. |
| motion/count-up | LEAVE | The hero numeral already rises behind a mask with its true value. An odometer flashes digits that are not the reading, which is a bad look in an app sold on honesty. |
| motion/route-mask | LEAVE | Both screens would have to be mounted at once (duplicate ids, cleanup ordering), and every tab click waits 360 ms. Route changes are rare in a three-minute pitch. Its sample card also says "64 unseen people". |
| motion/stamp-verdict | LEAVE | Breathe's verdict already lands with a stamp-like pop (breathe.js line 252), and Rhythm's headline already rises. No visible gain. |
| motion/light-sweep | LEAVE | A specular sheen is a glossy-screen effect, not print, and the map already carries a light sweep. |
| cards | GRAFT PART | The in-app chapter `js/screens/lab/chapters/cards.js` already does the whole moment, and does it better (`judge_app_chapter_cards.png`, `_void.png`): one huge digit, 21 of 21, Edit this receipt, VOID. It is simply not switched on yet (`ext.js` has `render: null`). Take one thing from the prototype: land the VOID stamp at a fixed height near the top of the slip. In the app it lands at 66% of a tall slip, so at 1440x900 most of it falls below the fold. |
| privacy | GRAFT PART | The in-app chapter `js/screens/lab/chapters/privacy.js` is already loud and careful (`judge_app_chapter_privacy*.png`), and also not switched on. Take one sentence from the prototype: put the upper bound inside the before/after block. As built, "1 of 8" sits right next to "Chance is 1 of 8", and the "could still be about one in 2" only appears further down. Do not lift the prototype's copy, which says "falls to chance" (negated) and uses dashes. |
| sound | GRAFT | Well built and safe. It makes no sound until a click, stops with a 280 ms fade, disconnects its nodes, and is quiet (about -24 dBFS at peak at volume 0.45). It adds a sense the app does not have yet, but only as an opt-in Sound toggle on Breathe, off by default. If the presenter will not press it on stage, skip it. |
| qr | LEAVE | It works: the test suite passes, and my screenshot of `demo.html` decodes to `http://127.0.0.1:8770`. But that localhost URL is useless on a judge's phone. Serving on the LAN (`--host 0.0.0.0`) lets any phone on the venue wifi press Sync (POST /api/sync has only an Origin check) and push heartbeats unless `--live-token` is set. Not worth it during a pitch. |
| signature (seal, barcode, glyph) | LEAVE | The built Signature chapter (heat-coloured spiral plus a pink 0.94 block, `judge_app_lab_sig.png`) already does this job. The seal is a fine alternative but no better for a judge. Putting the barcode on every receipt would mix the wearer's own data into receipts about tests on strangers. |
| explain | LEAVE | Clear, properly labelled ILLUSTRATION. But Breathe and Rhythm already show the same ideas with real data, and real data beats illustration. Small bug: in pacer-check's drift row, the open window W4 shows a yellow sliver at the cursor, which is the colour a passing window gets. |
| band | LEAVE | It is already being ported into the app. `js/screens/band.js` and `band/sections.js` were edited at 05:35 to 05:43, but there is no `/band` route yet. Do not graft it a second time. |
| deck | LEAVE (not an app graft) | A strong standalone deck in the house look. Before using it, see the notes in section 3, item 7. |
| twosensors | skipped | The folder is empty. |

---

## 2. Graft instructions, in order of value for the pitch

Before any graft, do section 3 items 1 and 2 (about 15 minutes). They affect every screen.

### Graft A: signed cards, switched on, with VOID landing above the fold (about 20 min)

The source is the idea in `proto/cards/cards.css` lines 457 to 469 (`.void-overlay`, set at a fixed `top: 340px` while editing so the stamp lands over the metrics and stays above the fold). No prototype JS is lifted. The in-app chapter and `js/ui/cardcheck.js` already verify signatures and void the card.

1. **Switch the chapter on.** Do this only if nobody else has yet. The chapter files were written at 05:38 to 05:41, so ask the owner first and do not do it twice.
   - File: `webapp/js/screens/lab/ext.js`.
   - Add at the top: `import { render as renderCards } from "./chapters/cards.js";`
   - In the `cards` entry, change `render: null` to `render: renderCards`.
   - The data files `data/cards.json` and `data/cards_public_key.json` are already there. `render()` loads `css/screens/lab-chapters.css` itself and pins `state.thresholds.cards_key_id`.
2. **Land the stamp where it can be seen.**
   - File: `webapp/css/screens/lab-chapters.css`, rule `.lc-void` (line 100 to 101).
   - Change `top: 66%;` to `top: min(66%, 25rem);`
   - The stamp is centred by `translate(-50%, -50%)`, so its middle sits about 400px down the slip. That is just under the big edited digit, so the red digit stays readable above it.
   - Leave the `lc-void` keyframes and the reduced-motion rule (line 161) alone.
3. **Check:**
   - `tools/shot.py "http://127.0.0.1:8770/#/lab?section=cards&tamper=1" shots/check_cards.png --w 1440 --h 900 --scale 1 --wait 5000 --live`, then the same at `--w 390 --h 844 --scale 2`.
   - The whole word VOID must be inside the viewport, the edited digit readable, the count red "20 of 21", and no script errors.
   - Then click "Restore the digit": it goes back to 21 of 21.
   - Also look at `#/lab?section=cards&motion=reduce`: everything settled, no animation.
   - Wording is already safe ("not an outside audit"). Keep it, and never add "certified" or "tamper-proof".
4. **Pitch use:** deep link `#/lab?section=cards&tamper=1`, or press "Edit this receipt" live.

### Graft B: privacy chapter, switched on, with the upper bound in the block (about 15 min)

The source is `proto/privacy/privacy.js` line 127, the AFTER note "Interval still runs up to ... (about 1 in 2)". Take only the idea. The prototype hard-codes "1 in 2", so compute it here.

1. **Switch the chapter on**, with the same caveat about the owner as Graft A.
   - File: `webapp/js/screens/lab/ext.js`.
   - Add `import { render as renderPrivacy } from "./chapters/privacy.js";` and set `render: renderPrivacy` in the `privacy` entry.
   - `data/privacy.json` and `data/privacy_open.json` are already there.
2. **Put the upper bound in the block.**
   - File: `webapp/js/screens/lab/chapters/privacy.js`, the `block` built at lines 69 to 73.
   - Replace the `lc-priv__chance` paragraph text with:
     `` `Chance is ${ofPeople(chance, people)}. ${fmt.plural(people, "person", "people")} in the held-back group. Afterwards it could still be as high as ${fmt.num(A.exact_hi, 2)}, about one in ${fmt.int(Math.round(1 / A.exact_hi))}: harder to pick out, not anonymous.` ``
   - Guard it: when `!(A.exact_hi > 0)`, keep the old sentence.
   - Append the same clause to the block's `aria-label` on line 69.
   - It must read `exact_hi`, never `hi` (the file header says so).
3. **Check:**
   - `tools/shot.py "http://127.0.0.1:8770/#/lab?section=privacy" shots/check_priv.png --w 1440 --h 900 --scale 1 --wait 5000 --live`, and at 390.
   - The sentence must fit under the red block without overflow at 390.
   - Grep the chapter for "anonymous": the word must only ever appear as "not anonymous". There must be no "falls to chance".

### Graft C: opt-in pacer sound on Breathe (about 40 min; cut it first if short of time)

The source is the whole module `proto/sound/pacer-sound.js`, export `createPacerSound(ctx, options)`. Do not take `pacer-sound.html`.

1. **Copy the module.** Copy `proto/sound/pacer-sound.js` to `webapp/js/screens/breathe/sound.js`. It needs no imports.
2. **Let it start mid-breath.** Change one function so the sound can start in phase with the disc:
   - In `start()` (line 704), take a parameter: `function start(phase0) {`.
   - Inside the `ensureResumed` callback, replace `anchorPhase = 0;` with:
     `anchorPhase = Number.isFinite(phase0) ? ((phase0 % 1) + 1) % 1 : 0;`
   - Both use the same contour, `0.5*(1-cos 2πph)`, and both are 50% in and 50% out, matching `paintPacer()` in breathe.js lines 106 to 121.
3. **Wire it in** `webapp/js/screens/breathe.js`:
   - **Import:** `import { createPacerSound } from "./breathe/sound.js";`
   - **State** next to line 61: `let audio = null, sound = null, soundOn = false;`
   - **Toggle button**, appended beside the speed segment (`speedSeg`) in the controls: `h("button", { class: "btn btn--quiet br-sound", type: "button", "aria-pressed": "false" }, "Sound off")`.
   - On click:
     - If `!audio`, create `audio = new (window.AudioContext || window.webkitAudioContext)()` and `sound = createPacerSound(audio, { rate: S.rate, volume: 0.35, preset: "warm-tide" })`. Do this only here, so the context exists only after a gesture.
     - Then set `soundOn = !soundOn`, update the label ("Sound on" / "Sound off") and `aria-pressed`, and call `syncSound()`.
     - Do not persist it in `prefs`: a reload must start silent.
   - **The sync function:**
     `function syncSound() { if (!sound) return; sound.setRate(S.rate); const want = soundOn && running && S.speed === 1; const on = sound.getState().running; if (want && !on) sound.start(frac(clock / (60 / S.rate))); else if (!want && on) sound.stop(); }`
   - **When to call it:** at the end of `start()`, `restart()` and `finish()`, in the speed segment handler (line 275), and in the rate handler (line 273), which already calls `restart()`.
   - **Window tick:** in `frame()`, right after `const sealed = session.advance(clock);` (line 386), add `if (sealed.length && soundOn && S.speed === 1) sound.mark("window");`
   - **Verdict tone:** in `finish()`, after `const sm = session.summary();`, add `if (sound && soundOn && S.speed === 1) sound.mark(sm.following ? "following" : "not_following");`. The following `syncSound()` stops the breath voice.
   - **Background tab:** `const onVis = () => { if (document.hidden && sound) sound.stop(); };` then `document.addEventListener("visibilitychange", onVis);` plus a matching `off.push` to remove it. Its scheduler is a 35 ms `setInterval`, which background tabs throttle.
   - **Cleanup:** `off.push(() => { if (sound) sound.dispose(); if (audio) audio.close(); });`. `dispose()` does not close the context.
4. **Styling.** Use `.btn--quiet` as it is, with no new colours. The label must be words, not an icon alone.
5. **Check:**
   - Reload `#/breathe?source=sim`: no AudioContext warning in the console, and silence.
   - Press Start, then Sound: the tone rises while the disc grows (In) and falls on Out.
   - Switch to 10x: silent. Back to 1x: it rejoins in phase.
   - Wait for a window to close: one soft tick.
   - Navigate to Now with sound on: silent at once.
   - At session end: one chord or one neutral tone, then silence.
   - Run `tools/shot.py --live` on `#/breathe`: no script errors.
   - On the pitch laptop, confirm which output the HDMI projector takes audio from, at room volume.

---

## 3. Weak spots in the BUILT app that the prototypes exposed

1. **Display headlines lose their word spaces (fix first, about 10 min).**
   - At font-stretch 62 to 68% with negative tracking, the space between words almost closes. You see "IN STEPSO FAR." (Breathe verdict, `judge_app_breathe_1440.png`), "DRAWN ASLAND." (Now, both sizes), "BREATHEWITH THEWATER." (Breathe at 390), and "NEEDSA" / "SECONDLOOK." (Rhythm).
   - On a projector these read as typos.
   - Fix: in `webapp/css/base.css` line 31, add `word-spacing: 0.1em;` to `h1, h2, h3, .display`. Add the same to `.br-verdict__word` (breathe.css line 130), `.now-morning__act` (now.css line 205) and `.syncpanel__title` (components.css line 293).
   - Then reshoot `#/`, `#/breathe?source=sim&state=locked`, `#/rhythm` and `#/lab` at 1440 and 390, and check that no headline gains an extra line.
2. **Lab throws on a cold load (about 3 min).**
   - `js/screens/lab.js` line 85 (`sections[ext.after] = sec;`) replaces `sections.wall` with the hidden cards section. The `document.fonts.ready` callback on line 62 then calls `sections.wall.hang()` and throws "sections.wall.hang is not a function".
   - Seen in a fresh Chrome (Playwright) on the first load of `#/lab`. `shot.py` does not report it.
   - Effect: the evidence wall is never re-balanced once the fonts arrive, and a red error sits in the console.
   - Fix: after line 58 add `const wallEl = sections.wall;`, and use `wallEl.hang()` on lines 61 and 62.
3. **The receipt overstates its headcount (about 5 min).**
   - The Pacer check receipt says "Sealed validation: 67 people. One-time final test: 64 people." That is the split. Sensitivity was scored on 9 and 8 paced people, as the next line says, and the signed card in the Lab says 8.
   - A judge who reads both sees a contradiction in the app that "shows its receipts".
   - Fix in `js/ui/receipt.js` lines 79 to 80: say `Sealed validation split: N people.` and `One-time final split: N people.`, then add `Each line below says who it was scored on.`
4. **The VOID stamp lands below the fold.** This is Graft A.
5. **A route that fails to load shows a raw error ("Failed to fetch dynamically imported module").**
   - Seen when eight browsers loaded the app at once. That is unlikely on stage, but the error page is bare.
   - Optional (about 5 min): in `js/app.js` around line 167, retry `ROUTES[path]()` once after 300 ms before showing the error.
6. **The receipt scrim darkens the poster to a muddy brown-grey** (`judge_app_receipt_3000.png`). Optional, after the pitch: a flat ink scrim (for example `--ink` at 0.78) would keep the no-grey rule.
7. **Deck notes** (it is not part of the app, but it will be on the same projector):
   - Slide 3's receipts use 10 to 11px mono that nobody can read from the back.
   - Slide 3's heading "AF-like bursts flagged" should match the app's "irregular-rhythm candidates".
   - Slide 4's "Ceiling audit" should say "Ceiling check".
8. **Not routed, for the lead to know:**
   - `js/screens/band.js` exists without a `/band` route. Someone is mid-port.
   - `#/cardcheck`, described in `js/ui/cardcheck.js`, falls back to Now.

---

## 4. If there were only ninety minutes

Spend the first 15 minutes on section 3 items 1 and 2: the word spaces and the Lab crash. They are visible on every screen and cost almost nothing. Then:

1. **Graft A: signed cards on, VOID above the fold** (20 min). This is the strongest "shows its receipts" moment in the whole project.
2. **Graft B: privacy chapter on, upper bound in the block** (15 min). It is a one-sentence truth fix on a chapter that is already finished.
3. **Section 3 item 3, then Graft C if time remains.** Spend 5 minutes on the receipt headcount wording. Then, only if the presenter will press it on stage, spend 40 minutes on Graft C, the opt-in pacer sound. Otherwise stop: the rest of the prototypes lose to what is already built.
