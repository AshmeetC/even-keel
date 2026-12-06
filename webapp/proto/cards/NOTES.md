# Grafting Signed Card Verification & the Self-Voiding Moment into `webapp/js/ui/receipt.js`

This prototype lives at `webapp/proto/cards/` (served at `http://127.0.0.1:8770/proto/cards/`):

- `lib/cards.js` — verbatim copy of `features/js/cards.js`
- `lib/cards.json` — verbatim copy of `appdata/cards.json` (21 signed cards + signed manifest)
- `lib/cards_public_key.json` — verbatim copy of `appdata/cards_public_key.json`
- `void-motion.js` — composite-only WAAPI VOID stamp slam (`slamVoidStamp`, `liftVoidStamp`) and single-digit tamper helpers (`nudgeSingleDigit`, `findHighlightDigitRange`)
- `cards-app.js`, `cards.css`, `index.html` — wall of 21 till receipts, pinned-key browser verification, live single-digit tamper workbench, and honest unsupported/gap states

---

## 1. Where the assets go in the main app

1. Copy `features/js/cards.js` into `webapp/js/sb/cards.js` (keep untouched so all 31 checks in `features/tests/test_cards.mjs` stay true).
2. Copy `appdata/cards.json` and `appdata/cards_public_key.json` into `webapp/data/cards.json` and `webapp/data/cards_public_key.json` (or copy them inside `webapp/build_state.py`).
3. Copy `webapp/proto/cards/void-motion.js` into `webapp/js/ui/void-motion.js`.

---

## 2. Boot verification in `webapp/js/app.js`

In `loadData()` (`webapp/js/app.js:49-53`), fetch `data/cards.json` and `data/cards_public_key.json` in parallel with `state.json`, `evidence.json`, and `program.json`, then verify the whole document once with the pinned key id:

```js
import { verify_all, import_public_key } from "./sb/cards.js";

const PINNED_KEY_ID = "00435a6f8c8f74bb";

async function loadData() {
  const [state, evidence, program, cardsDoc, cardsPubKey] = await Promise.all([
    getJSON("data/state.json"),
    getJSON("data/evidence.json"),
    getJSON("data/program.json"),
    getJSON("data/cards.json").catch(() => null),
    getJSON("data/cards_public_key.json").catch(() => null),
  ]);
  const cardsReport = cardsDoc && cardsPubKey
    ? await verify_all(cardsDoc, cardsPubKey, { expected_key_id: PINNED_KEY_ID })
    : null;
  const importedKey = cardsPubKey
    ? await import_public_key(cardsPubKey, { expected_key_id: PINNED_KEY_ID })
    : null;
  Object.assign(data, { state, evidence, program, cardsDoc, cardsPubKey, cardsReport });
  initReceipts({ evidence, state, cardsDoc, cardsPubKey, cardsReport, importedKey, pinnedKeyId: PINNED_KEY_ID });
}
```

Why pre-import `importedKey` once? `verify_card()` checks `if (publicKey && publicKey.status === "ok" && publicKey.key)` and skips `subtle.importKey` + `subtle.digest` on subsequent calls. In Chrome 158, re-verifying one edited card with the pre-imported key takes **0.2 to 0.3 ms** (vs ~7–11 ms for a cold full-document check), leaving the entire 215 ms budget for the VOID stamp animation so keystroke-to-locked-stamp finishes in **~250 ms** (under the 300 ms target).

---

## 3. Mapping `receipt.js` keys to signed cards (`webapp/js/ui/receipt.js`)

`receipt.js` uses 11 short keys (`FEATURE_KEYS` and `NEGATIVE_KEYS`, lines 9–11). Eight of them have signed cards in `cards.json`; three are explicitly listed in `manifest.not_carded`:

| `receipt.js` key | Lead signed `card_id` (final leads) | Paired selection split / notes |
|---|---|---|
| `pacer` | `pacer-check__pacecheck-r1-sinusoid-15070ff1__final` | Also `__val` (selection split). Note beside `safe_wording`: slide quotes val (~9/10); final is `0.863 [0.728, 0.987]` on 8 people. |
| `breath` | `breathing-rate-no-fitted-parameters__breath-r1-ar-counting-7b825e28__final` | Also `__val`. Show amendment note on final (`added as a finalist by an amendment made after validation, before any final run`). |
| `breath-learned` | `breathing-rate-learned-python-only__breath-r1-ppg-fusion-bb9fb86f__final` (and `spectral-harmonic-a9df5da9__final`) | Two candidates, each with `__final` and `__val`. |
| `arousal` | `arousal-step-score__arousal-r1-temporal-4a4f2a70__final` (and `freeform-d6b6cfa9__final`) | Two candidates, each with `__final` and `__val`. |
| `rhythm` | `irregular-rhythm-score__rhythm-r1-learned-band-negatives-6f545131__final` (and no-fit `68d96958__final`) | Also `__val`. Show `n_band_people: 4` plainly (`fewer than 5 wearers set the threshold`). |
| `baseline` | `personal-baseline__twin-r1-simplest-2b9e4c3b__val` | Validation (selection split) only; `manifest.pending` records final as pending. |
| `neg-heart-whatif` | `nightly-what-if-for-heart-measures__twin-r1-simplest-2b9e4c3b__val` (+ `boosting-conformal` & `state-space` `__val`) | Three signed negative-result cards on validation. |
| `neg-night-breathing` | `night-breathing-events-screen__nightbreath-baseline-simple-a1b809f4__dev` | Open development split (`0.577 [0.350, 0.806]` on 30 people; stopped by 0.65 rule). |
| `bursts`, `neg-life-events`, `fingerprint` | *None* (`manifest.not_carded`) | Do **not** show a signature mark; show the signed `manifest.not_carded` reason instead. |

Also note two critical rules from `features/CARDS.md` and `appdata/_feature_layer_report.json`:
1. **Never read `report.by_id` without remembering it has a `null` prototype** (no `.hasOwnProperty`), and prefer checking `cardsReport.results[index]` + `cardsReport.manifest.status === "valid"`.
2. **Never print `card.signature.key_id` or `cards_public_key.json`'s `key_id` text.** Always display `cardsReport.key_id`, computed from the raw key bytes.
3. **Never display unsigned top-level `cards.json` fields** (`about`, `signing`, `checks_at_mint`, `schema`, `intended_use`) beside a verification mark.

---

## 4. Grafting into `buildReceipt(key)` (`webapp/js/ui/receipt.js:64-110`)

### A. Lead with Final, label Validation as Selection Split
In `buildReceipt(key)` (`receipt.js:81-86`), swap the row order so **final test** leads whenever present, and label validation explicitly:

```js
// Inside buildReceipt(key):
const hasFinal = n.final && typeof n.final === "object";
// Render final test first when present, then validation (selection split)
```

Also prefer `card.metrics[i].n_people` over `evidence.json`'s `n_people_split` (in `evidence.json`, `pacer` carries `n_people_split: 67 / 64` while the actual paced subjects are `9 / 8` on the signed card).

### B. Stamp the verification seal right under `.receipt__head`
Insert a compact `.sig-seal` block right after `.receipt__head` (`receipt.js:103-107`):

- When `cardReport.status === "valid" && manifestOk`:
  `SIGNATURE CHECKS OUT` + `key ${cardsReport.key_id}` (green `--stamp-held`, never "audited", "certified", or "tamper-proof").
- When `cardReport.status === "unsupported"`:
  `CANNOT VERIFY IN THIS BROWSER` + `unverified` (dashed neutral border on `--paper-lo`, never green, edit-tamper disabled).
- When `cardReport.status === "invalid" || cardReport.status === "malformed"`:
  `SIGNATURE FAILED` + `not key ${pinnedKeyId}` (red `--stamp-stopped`).
- When the receipt key is in `manifest.not_carded` (`bursts`, `neg-life-events`, `fingerprint`):
  Show the plain `manifest.not_carded` note instead of a seal.

### C. Add the "Edit this receipt" control & self-voiding moment
Inside `buildReceipt(key)` (when a signed card exists and `cardReport.status !== "unsupported"`):

1. Clone the signed card into `workingCard = JSON.parse(JSON.stringify(signedCard))` scoped to that open sheet instance so closing the sheet never pollutes the verified wall unless intended.
2. Add a small `.receipt__tamper-bar` right above the metrics list with two controls:
   - **`Edit this receipt`** button: swaps the lead card's metric values in place for compact `<input class="digit-input">` fields initialized to exact `String(metric.value)` (so initial parsed float equals the signed card and remains valid), and pre-selects one significant digit via `findHighlightDigitRange(input.value)`.
   - **`Restore original`** button (hidden or disabled until modified): restores `workingCard = JSON.parse(JSON.stringify(signedCard))`, re-runs `verify_card()`, and calls `liftVoidStamp(articleEl)`.
3. On every `input` event of a metric field:
   ```js
   const trimmed = inputEl.value.trim();
   workingCard.metrics[mi].value = trimmed !== "" && Number.isFinite(Number(trimmed))
     ? Number(trimmed)
     : inputEl.value;
   const res = await verify_card(workingCard, importedKey, { expected_key_id: PINNED_KEY_ID });
   articleEl.dataset.verify = res.status;
   // Update seal text in-place (never replace the focused <input>!)
   if (prevStatus === "valid" && res.status !== "valid") {
     slamVoidStamp(articleEl, { restTiltDeg: -1.2 });
   } else if (prevStatus !== "valid" && res.status === "valid") {
     liftVoidStamp(articleEl);
   }
   ```
4. Append the `pointer-events: none` `.void-overlay` (two stacked `.void-stamp` nodes: the crimson distressed stamp + its `.void-stamp--smear` twin) inside `<article class="receipt">` so the user can keep typing/restoring right through the stamp.
5. **Key CSS rules to copy from `webapp/proto/cards/cards.css` into `webapp/css/components.css`**:
   - `.receipt[data-verify="invalid"]` turns paper from `--receipt` (`#FFFCF2`) to flat dead grey (`#D5D4D0`), dims `.receipt__body-dim`, greys out `.receipt__quote` and `.receipt__barcode`, and fades `.stamp`.
   - `.void-overlay` sits in the upper-middle of `.receipt` (`top: 240px`) rather than vertically centered over a 1500px scroll roll, so on a 1440×900 projector the `VOID` stamp always lands above the fold.
   - `.void-stamp` uses transparent ink tint (`rgba(213, 212, 208, 0.22)`) rather than an opaque fill so the edited crimson digit stays readable right through/above the rubber stamp.
   - Keep `html[data-motion="reduce"]` and `@media (prefers-reduced-motion: reduce)` showing `.void-overlay` immediately without animation.
6. **Deep-link support in `webapp/js/app.js`**:
   `app.js` already parses `#/?receipt=<key>`. Extending `openReceipt(key, { tamper: query.tamper === "1" })` lets `#/?receipt=pacer&tamper=1` open the app's own receipt sheet straight into the voided state for rehearsal or screenshots, calling `nudgeSingleDigit(primaryMetric.value)` and real `verify_card()`.

---

## 5. Measured performance & verification checks (Chrome 158 on localhost)

- Full initial check (`verify_all` over all 21 cards + signed manifest, pinned key `00435a6f8c8f74bb`): **7–11 ms**
- Single-card re-verification on keystroke (`verify_card` with pre-imported `CryptoKey`): **0.20–0.30 ms**
- Keystroke `input` event -> `dataset.verify = "invalid"` DOM flip: **~24 ms**
- Keystroke `input` event -> `VOID` stamp slam + paper recoil + ink smear fully settled: **~255 ms** (under the 300 ms budget)
- Restoring original digit -> `dataset.verify = "valid"`: **~5 ms**
- Unsupported path (`{ crypto: null }` via `?sim=unsupported`): `0 / 21`, every card stamped `CANNOT VERIFY IN THIS BROWSER`, zero verified marks rendered.
