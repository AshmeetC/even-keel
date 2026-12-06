# Even Keel — Offline Backup Deck Speaker Notes (3 Minutes Total)

Use this deck if the live web app, local server, Wi-Fi, or Bluetooth relay fails on stage. Open `gemini/deck/index.html` directly in Chrome or Edge (zero network required, all fonts local), or use a printed PDF copy. Advance with **Right Arrow**, **Space**, or **Click**; jump directly with keys **1–6** or `?slide=1` through `?slide=6`.

Target pace: ~135 words per minute (**~405 spoken words**, 180 seconds total). Every number below comes from `features/RESULTS.md`, `features/results.json`, and `webapp/data/program.json`, using final test results wherever they exist.

---

## Slide 1 — Even Keel (0:00–0:20 · 20 s · ~45 words)

**On screen:** Title poster + yellow proof receipt (54 methods, 49 validation runs, 13 final tests, 3 ideas stopped).

**Say:**
> Most wrist-band apps give you confident daily scores and hide whether the math works on people it has never seen. We built **Even Keel**, the Sensor Bio wellness app that shows its receipts, and lists what a wrist band cannot prove.

**Cue:** Click or press Right Arrow.

---

## Slide 2 — Wearables say more than they can back up (0:20–0:50 · 30 s · ~70 words)

**On screen:** Giant red `0.000` block + three ruled failure modes (score drops on strangers, formula artefacts, physiology fingerprint).

**Say:**
> Here is the problem we ran into on real data. Every model we tested to forecast tomorrow's resting heart rate or HRV scored **0.000** skill over a person's own average, interval **0.000 to 0.000**, across 8 unseen people and 68 nights. Accuracy also drops on new people, short-night summaries hide formula artefacts, and physiology identifies a wearer across nights at **0.94**, interval **0.81 to 1.00**. Users deserve proof beside every number.

**Cue:** Advance to Slide 3.

---

## Slide 3 — What Even Keel tells you (0:50–1:35 · 45 s · ~105 words)

**On screen:** Blue Evidence Wall with 5 hanging torn-edge till receipts and to-scale 95% interval bars.

**Say:**
> These are the five features Even Keel keeps, each pinned to its unseen-person result and 95% interval.
>
> **Pacer check** hit **0.863** sensitivity on 30-second windows, interval **0.728 to 0.987**, with **0.027** wrong-rate flags, interval **0.010 to 0.066**, on public ECG.
>
> **No-fit breathing rate** runs in plain JavaScript from 45-second beat bursts: **0.873** breaths per minute error at slow rates, interval **0.485 to 1.378**, and **3.182** overall, interval **2.507 to 3.911**.
>
> **Irregular rhythm** flagged **0.619** of AF-like bursts on degraded ECG at a 1-in-2000 unseen-wearer budget, interval **0.319 to 0.903**, flagging **0.005** of normal bursts, interval **0.000 to 0.021**, as candidate episodes requiring persistence, never a diagnosis.
>
> **Personal baseline** put **0.774** of nights inside each wearer's 80% range on validation, interval **0.751 to 0.797**, final test pending.
>
> And **arousal step** fell to **0.573** AUROC, interval **0.482 to 0.665**, crossing a coin flip, so we stamp it **WEAK** and never call it stress.

**Cue:** Advance to Slide 4.

---

## Slide 4 — What it refuses to tell you (1:35–2:10 · 35 s · ~80 words)

**On screen:** Full black poster stamped **STOPPED** across three cut ideas + pink privacy bar.

**Say:**
> Equally important is what Even Keel refuses to say.
>
> We cut **nightly heart forecasting** at **0.000** skill.
>
> We stopped a **night breathing-events screen** automatically when its open-split AUROC came back **0.58**, interval **0.35 to 0.81**, below our pre-registered **0.65** gate.
>
> And we cut a **short-night resting heart rate alert** after proving the spike at **p = 0.0005** vanished over a matched sleep window at **p = 0.3943**.
>
> Meanwhile, **0.94** cross-night re-identification, chance **0.125**, is why individual data stays local.

**Cue:** Advance to Slide 5.

---

## Slide 5 — How it was tested and wired to Sensor Bio (2:10–2:40 · 30 s · ~68 words)

**On screen:** Yellow research tally + 6-track method square matrix + 4-stage Sensor Bio stack diagram.

**Say:**
> Every receipt came from one sealed research program: **54** competing methods across **6** tracks, **49** sealed validation runs, **13** one-time final tests, **965** ledger entries, frozen before seeing held-out people and attacked by an independent verifier.
>
> It uses all three Sensor Bio paths: the **HTTP/2 REST API** for on-demand local sync, about **13 gigabytes** of raw exports across **50** org bands for research and burst scoring, and the **phone SDK** to relay live beats into our browser pacer.

**Cue:** Advance to Slide 6.

---

## Slide 6 — The ask and what is next (2:40–3:00 · 20 s · ~45 words)

**On screen:** Black **What we need from Sensor Bio** block + three milestones.

**Say:**
> Our next steps come straight from the caveats on our own receipts: collect paired reference breathing recordings directly on V2 bands, finish the pending personal-baseline final test and widen unseen-wearer calibration, and open programmatic beat-interval access while keeping raw physiology local. Honest numbers, open receipts, zero hype. Thank you.

---

## Quick Backup Checklist (Before Stepping on Stage)

1. Confirm `gemini/deck/index.html` opens cleanly via `file://` in Chrome/Edge at 1440×900, 100% zoom, with no network enabled.
2. Press **1** through **6** once to verify every slide and confirm all local fonts (`Archivo`, `Atkinson Hyperlegible`, `Inconsolata`) render crisply.
3. Optional PDF backup: press **Ctrl+P**, choose **Save as PDF**, set **Margins: None** and enable **Background graphics** (6 exact 1440×900 pages).
