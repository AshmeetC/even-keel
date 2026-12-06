# Even Keel — Ten-Second Explainers (`webapp/proto/explain/`)

Five self-contained looping visual explainers in Even Keel's **HEAT POSTER** language, plus an index sheet (`index.html`). Each explainer is designed to land in under 10 seconds without narration on a 1440×900 pitch projector and stack cleanly on a 390×844 phone.

## Files

| File | Concept | Loop | Liftable function | Suggested screen to embed |
|---|---|---|---|---|
| `index.html` | Poster catalog linking all five explainers | — | — | Pitch rehearsal / standalone deck |
| `rsa.html` | Breathing rate recovered from heartbeat gaps (RSA) | 9.6 s | `mountRsaExplainer(container, opts)` | `Now` (Night breathing) or `Breathe` |
| `pacer-check.html` | Pacer guide, locked vs drifting rhythm, six 30 s windows, 4-of-6 rule | 10.0 s | `mountPacerExplainer(container, opts)` | `Breathe` |
| `one-in-2000.html` | 1-in-2,000 threshold on thousands of readings: lone crossings vs cluster | 10.0 s | `mountOneIn2000Explainer(container, opts)` | `Rhythm` |
| `sealed-test.html` | Open dev -> freeze under seal -> single run on unseen people -> printed receipt | 10.0 s | `mountSealedTestExplainer(container, opts)` | `Lab` (The method) |
| `short-night.html` | Why "lowest stretch of the night" reads higher on a short night, vs fixed 0.5–4.0 h window | 10.0 s | `mountShortNightExplainer(container, opts)` | `Now` (Nightly / sleep metrics) or `Lab` |

All screenshots from three rounds of visual iteration live under `webapp/proto/explain/shots/` (`r1/`, `r2/`, `r3/`).

---

## Shared Integration Contract (Lift Pattern)

Every explainer HTML file marks its copy-ready CSS and JavaScript between explicit comments:

- CSS: `/* === LIFT: <NAME> EXPLAINER CSS === */` … `/* === END LIFT: <NAME> EXPLAINER CSS === */`
- JS: `/* === LIFT: <fnName> === */` … `/* === END LIFT: <fnName> === */`

Every liftable function shares the exact same zero-dependency signature:

```js
const ctrl = mountXxxExplainer(containerEl, {
  reduced: false,      // true renders the labelled reduced-motion still immediately
  durationMs: 10000,   // optional override of loop length (default 9600 for rsa, 10000 for others)
  holdAtMs: undefined, // optional fixed timestamp in ms to freeze on a specific beat
});

// Returned controller:
ctrl.play();           // resume loop (no-op when reduced === true)
ctrl.pause();          // pause loop at current frame
ctrl.seek(ms);         // jump to exact millisecond in the loop
ctrl.setReduced(bool); // switch live between looping and labelled still
ctrl.destroy();        // stop rAF, clear fallback timer, remove listeners (call in screen cleanup!)
```

### URL Controls (Built into Every Standalone Page)
- `?motion=reduce` — boots straight into the **labelled reduced-motion still** (all key marks and callouts visible simultaneously, wearing the `REDUCED MOTION STILL` chip).
- `?t=<ms>` — freezes the explainer at an exact millisecond (e.g. `?t=3800` mid-way, `?t=8500` settled) for rehearsal or review.
- **Virtual-clock / no-frame safety:** For the first 3 s (checked every 500 ms, matching `webapp/js/ui/motion.js`), if fewer than 3 animation frames fire in a 500 ms window (for example Chrome's stock virtual-clock `--screenshot` or a backgrounded tab), the explainer stops its loop and renders the complete labelled still so nothing stays hidden.

### Composite-Only Engineering
- **Zero layout or paint animations:** Every frame updates ONLY `transform` (`translateX`, `translateY`, `scale`, `scaleX`, `scaleY`), `opacity`, and `clip-path: inset(...)`.
- No `stroke-dashoffset`, no SVG path `d` mutations, no `width`/`height`/`left`/`top` animation, and no per-frame DOM text rewrites.
- In `one-in-2000.html`, the 4,000-dot base field is painted **once** onto an off-loop static `<canvas>` at mount; during playback only `clip-path`, `transform`, and `opacity` move.
- All fonts load locally from `../../fonts/` (`Archivo`, `Atkinson Hyperlegible`, `Inconsolata`), using the exact `tokens.css` HEAT POSTER palette, 3 px ink rules, hard printed offset shadows, and multiply paper grain.

---

## Function-by-Function Lift Guide & Data Provenance

### 1. `mountRsaExplainer(container, options)` — `rsa.html`
- **What to lift:** `.ek-rsa*` CSS block + `mountRsaExplainer` function (no external imports).
- **Timeline (9,600 ms):**
  - `0–7,300 ms`: Left-to-right clip-path uncover of two complete breath cycles (`BREATHE IN` solid yellow columns, `BREATHE OUT` bone paper), heartbeat QRS spikes popping as the red playhead passes, color-coded gap brackets (`SHORT GAPS · FASTER` in red under inhale, `WIDE GAPS · SLOWER` in cobalt blue under exhale), vertical blue breath-phase gauge scaling via `scaleY`, and synchronous reveal of the recovered rate curve underneath.
  - `7,300–9,600 ms`: Settled hold showing `GAP WAVE = BREATH WAVE`, `PEAKS = BREATH RATE`, and `2 PEAKS = 2 breaths`.
- **Numbers shown (source: `features/RESULTS.md`, `breath_rate` / `breath-r1-ar-counting-7b825e28`):**
  - `0.9` breaths/min slow-rate MAE (final `0.873 [0.485, 1.378]`, 23 slow breathers of 64 unseen final people)
  - `45 s` heartbeat burst
  - `3.2` breaths/min error across all rates (final `3.182 [2.507, 3.911]`)
- **Limits & labels kept:** Wave and heartbeats wear `ILLUSTRATION`; footer states public recordings only, never checked against a reference on the band, not accurate at normal or fast rates.

### 2. `mountPacerExplainer(container, options)` — `pacer-check.html`
- **What to lift:** `.ek-pacer*` CSS block + `mountPacerExplainer` function.
- **Timeline (10,000 ms):**
  - `0–7,400 ms`: Synchronized left-to-right sweep of the cobalt-blue `PACER WAVE` guide and two stacked heartbeat tracks (`LOCKS ON` vs `DRIFTS OFF`) aligned pixel-for-pixel across six 30-second window columns (`W1`–`W6`). Each window fills via `scaleX(0 -> 1)` and stamps `PASS` (yellow) or `MISS` (paper) as its 30 s boundary closes while the right-hand tally advances (`0/6` -> `4/6` vs `1/6`).
  - `7,400–10,000 ms`: Overshoot stamp settle (`4/6 FOLLOWING` on yellow vs `1/6 NOT FOLLOWING` on ink).
- **Numbers shown (source: `features/RESULTS.md`, `pacer_score / pacer_session` / `pacecheck-r1-sinusoid-15070ff1`):**
  - `6` × `30 s` windows, threshold `0.187`, stricter app pass rule `4 of 6` (`4/6`)
  - `86%` paced windows caught on final test (`0.863 [0.728, 0.987]`, 8 final paced people)
  - `2.7%` wrong-rate false flags (`0.027 [0.010, 0.066]`)
  - `26%` of people with a natural ~6/min (0.1 Hz) rhythm also flagged (`0.263 [0.120, 0.423]`)
- **Limits & labels kept:** Waveforms wear `ILLUSTRATION`; footer states one public ECG study only, never recorded on the band itself, does not separate pacing from a natural 0.1 Hz rhythm.

### 3. `mountOneIn2000Explainer(container, options)` — `one-in-2000.html`
- **What to lift:** `.ek-2000*` CSS block + `mountOneIn2000Explainer` function.
- **Timeline (10,000 ms):**
  - `0–1,700 ms`: Transform/clip uncover of a static 4,000-dot illustrative field on black ink (painted once at mount).
  - `1,600–2,600 ms`: Yellow `THE LINE · 1 IN 2,000` rule sweeps across via `scaleX`.
  - `2,800–5,600 ms`: Act 1 — two isolated red crossings pop days apart with a bracket (`2 LONE CROSSINGS · DAYS APART`) and highlight the yellow bottom card (`4,000 ÷ 2,000 = 2 by chance`, no alert from a single reading).
  - `5,700–8,000 ms`: Act 2 — tight cluster of 4 crossings erupts inside a solid dashed red frame with a yellow pulse ring and `CLUSTER · SECOND LOOK` banner, snapping the solid red comparison card active.
  - `8,000–10,000 ms`: Settled hold showing both lone crossings and cluster side-by-side.
- **Numbers shown (source: `features/RESULTS.md` & `appdata/rhythm_learned_parity.json`, `rhythm-r1-learned-band-negatives-6f545131`):**
  - `1 in 2,000` band false-flag budget set on unseen wearers (`6` val / `4` final band people)
  - `81.5%` val / `61.9%` final AF-like bursts flagged on degraded public ECG (`57` / `62` subjects)
  - `0.2%` val / `0.5%` final normal-rhythm bursts flagged (`38` sinus subjects)
- **Limits & labels kept:** Dot field wears `ILLUSTRATION · 4,000 READINGS`; footer states never tested on a real band AF case, flags candidate irregular-rhythm episodes, never diagnoses, and a low score is not reassurance.

### 4. `mountSealedTestExplainer(container, options)` — `sealed-test.html`
- **What to lift:** `.ek-seal*` CSS block + `mountSealedTestExplainer` function.
- **Timeline (10,000 ms):** Four saturated Heat Poster columns stay full-opacity throughout while the internal sequence plays left-to-right:
  - `0–2,000 ms` (`1. BUILD`, orange): Open people populate; `CANDIDATE BUILT` emerges (`54` competing methods).
  - `2,000–4,000 ms` (`2. LOCK`, black ink): Method bar slides in, `NO RETUNING` / `FIXED THRESHOLD` jaws clamp shut via `translateY`, and yellow `SEALED` slams across cleanly.
  - `4,000–6,000 ms` (`3. TEST ONCE`, cobalt blue): Yellow scan beam sweeps across unseen strangers once (`translateX`), revealing `1× FINAL RUN` (`13` one-time final runs).
  - `6,000–8,000 ms` (`4. PRINT PROOF`, paper): Jagged-edge till receipt feeds downward out of a black thermal slot in 12 crisp mechanical steps (`translateY`), printing real sealed `breath_rate` numbers (`64 people`, `0.87 /min`, `0.49–1.38`, `3.18 /min`), followed by the green `HELD UP` rubber stamp slamming in with overshoot.
  - `8,000–10,000 ms`: Settled hold.
- **Numbers shown (source: `webapp/data/program.json` & `features/RESULTS.md`):**
  - `54` competing methods, `49` sealed validation runs, `13` one-time final tests
  - Receipt example (`breath_rate`): `64` final people, slow MAE `0.87 [0.49, 1.38] /min`, all rates `3.18 /min`
  - Negative result cited in footer: night breathing screen `0.58 < 0.65` stop rule (`STOPPED`)
- **Limits & labels kept:** Person silhouettes wear `ILLUSTRATION · PERSON SPLIT`; receipt note states `Public ECG only. Not checked on band.`

### 5. `mountShortNightExplainer(container, options)` — `short-night.html`
- **What to lift:** `.ek-short*` CSS block + `mountShortNightExplainer` function.
- **Timeline (10,000 ms):**
  - `0–2,200 ms`: Identical illustrative heart-rate curve draws synchronously across two side-by-side panels (`LONG NIGHT · 8 HOURS` vs `SHORT NIGHT · 4.5 HOURS`, with `4.5–8 h` hatched `NIGHT ENDED` in Even Keel's sea hatch).
  - `2,300–5,200 ms`: Act 1 — red `LOWEST STRETCH (HR 6)` vs `LOWEST BEFORE 4.5 H` markers expose the vertical `HIGHER` gap even though the underlying curve never changed; red explanation card turns active.
  - `5,300–7,800 ms`: Act 2 — solid yellow `FIXED WINDOW · 0.5–4.0 H` columns grow upward via `scaleY` on both panels, and a cobalt-blue horizontal bridge snaps across at identical height (`EXACT MATCH`); blue explanation card turns active.
  - `7,800–10,000 ms`: Settled hold displaying both comparisons together.
- **Numbers shown (source: `appdata/nightly_evidence.json` & `appdata/_feature_layer_report.json`, `"nightly"`):**
  - `9` open-half band wearers, `91` nights of `4 hours or more`
  - Slope gap (band minus fixed window): `−0.78 bpm/h` (`95% interval −1.29 to −0.29`)
  - Band resting HR slope: `−0.51 bpm/h` (`−1.11 to −0.12`)
  - Fixed `0.5–4.0 h` window HR slope: `+0.26 bpm/h` (`−0.50 to +0.85`, wide interval)
- **Strict wording limits observed (from `_feature_layer_report.json` `nightly.verified.must_not_claim`):**
  - Labelled `DESCRIPTIVE CHECK · NOT SEALED` (open half only, not pre-registered, not the wearer's own nights).
  - Uses a `4.5 h` short night (not under 4 h) and explicitly states `Nights under 4 h not scored`.
  - Never claims the fixed-window figure is artifact-free, validated, or free of a night-length effect.
  - Never calls the fixed-window figure a "resting heart rate" or a "corrected" version of the band's (described as a separate figure shown beside the band's).
  - Never asserts how the band computes resting HR (`Band formula undocumented`; curve framed as `ILLUSTRATION · IDENTICAL CURVE` of a lowest-stretch rule).

---

## Visual Iteration Log (3 Rounds with `shot.py --live`)

- **Round 1 (`shots/r1/`):** Captured `index` + mid-way (`--live --wait 3800`), settled (`--live --wait 8500`), reduced-motion stills (`?motion=reduce`), and phone checks. Caught:
  1. `rsa`: left-margin labels touched the vertical axis; gap bars overlapped callout pills; `PEAKS MATCH BREATHS = RATE` overlapped the blue wave; blue sidebar stayed on `INHALE` when settled.
  2. `pacer-check`: top blue `PACER WAVE` spanned across the verdict column instead of aligning its 6 window dividers with `W1`–`W6` below.
  3. `one-in-2000`: first lone red dot overlapped `THE LINE · ONLY 1 IN 2,000 CROSSES`; cluster highlight used a translucent wash; dimmed Act 2 card turned pale salmon.
  4. `sealed-test`: `FROZEN METHOD` text peeked behind `SEALED`; dimmed columns 3–4 turned cobalt blue into pastel periwinkle; `HELD UP` stamp sat too close to receipt edge.
  5. `short-night`: wide SVG Archivo headers collided with right-aligned subtitles; `EXACT MATCH` touched its box edges; bottom footer clipped below 900 px; dimmed blue card lost contrast.
  6. Mobile (`390×844`): header wrapped onto 3 tall rows.
- **Round 2 (`shots/r2/`):** Fixed every Round 1 bug (condensed SVG Archivo typography classes, aligned 3-column pacer grid, solid flat fill overlays replacing opacity dimming on cards and steps, cleared all overlaps, fitted `short-night` inside 1440×900, reorganized phone header). Caught remaining micro-details: phone nav still wrapped `SHORT NIGHT` onto line 2; `rsa` `PEAKS` banner grazed the blue curve by ~4 px; `sealed-test` `HELD UP` grazed `"band."`; `one-in-2000` and `short-night` had unneeded mobile `aspect-ratio` overrides; `short-night` footer orphaned `"it."`; `pacer-check` stacked two black rule bars.
- **Round 3 (`shots/r3/`):** Fixed every Round 2 micro-detail across all files (`nowrap` single-row mobile nav at 390 px, cleared `rsa` peak callout and `sealed-test` receipt stamp, replaced `pacer-check` duplicate rule bar with live scoring phase badge, matched phone plot aspect ratios, balanced `short-night` 2-line footer). Verified all 22 Round 3 captures (`mid`, `settled`, `reduced`, and `phone` for every page) with `script errors: none`.
