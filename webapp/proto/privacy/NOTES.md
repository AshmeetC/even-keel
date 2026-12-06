# Grafting the Privacy Chapter into Lab (`webapp/js/screens/lab.js`)

This prototype is built so the entire chapter is a single self-contained ES module (`privacy.js`) and scoped stylesheet (`privacy.css`, all classes prefixed `.priv-*` / `.lab-priv`) that plugs directly into the `privacy` slot already reserved in `webapp/js/screens/lab/ext.js`.

## 1. Files to copy into the main app

1. **Data files** (from `appdata/`, or keep in sync with `build_state.py` / copy step):
   - `appdata/privacy.json` -> `webapp/data/privacy.json`
   - `appdata/privacy_open.json` -> `webapp/data/privacy_open.json`
   - *Rule from `_feature_layer_report.json`:* read all status lines, confirmed/open headline metrics, per-attacker exact intervals, flag agreement, safe wording, and limits from `privacy.json`. Use `privacy_open.json` **only** for the 13-candidate scatter, with `privacy.json`'s status line displayed beside it.
2. **Module**:
   - Copy `webapp/proto/privacy/privacy.js` -> `webapp/js/screens/lab/privacy.js`
   - Update its four UI import paths from `../../js/ui/...` to `../../ui/...`:
     ```js
     import { h, s } from "../../ui/dom.js";
     import { fmt } from "../../ui/format.js";
     import { scaleLinear, autosize } from "../../ui/chart.js";
     import { reveal } from "../../ui/reveal.js";
     ```
3. **Styles**:
   - Append `webapp/proto/privacy/privacy.css` to `webapp/css/screens/lab.css` (drop the first `.priv-proto-bar` and `.priv-proto-page` rules, which are prototype-only chrome).
   - No CSS variables or global rules are added or altered; all rules rely strictly on existing tokens in `webapp/css/tokens.css`, `webapp/css/base.css`, and `webapp/css/components.css`.

## 2. Wiring into `webapp/js/screens/lab/ext.js`

`webapp/js/screens/lab.js` lines 81–95 already iterate over `EXTENSIONS` from `js/screens/lab/ext.js`:
- It creates `<section class="section lab-ext" id="lab-privacy" hidden data-chapter="privacy" data-label="The privacy study">` right after the `signature` chapter (`after: "signature"`).
- It fetches `ext.data` through `loadExtensionData(ext.data)` and calls `ext.render(sec, data, ctx)`.
- If `ext.render` returns a cleanup function, `lab.js` pushes it onto `off` and calls it on unmount.
- It then calls `drawIndex()` so "The privacy study" appears automatically in the Lab chapter nav, and handles `#/lab?section=privacy`.

Because the privacy chapter needs **both** `data/privacy.json` (confirmed results) and `data/privacy_open.json` (13-candidate scatter), add a tiny adapter export in `js/screens/lab/privacy.js` (or handle the secondary fetch inside `render`):

```js
// In webapp/js/screens/lab/privacy.js
import { loadExtensionData } from "./ext.js";

export function render(section, confirmed, ctx) {
  let stop = null;
  let alive = true;
  loadExtensionData("data/privacy_open.json").then(open => {
    if (!alive || !section.isConnected) return;
    stop = renderPrivacyChapter(section, {
      confirmed,
      open: open || { candidates: [], sample: { people: 9, chance: 1 / 9 } },
    });
  });
  return () => { alive = false; if (stop) stop(); };
}
```

Then in `webapp/js/screens/lab/ext.js`, import and wire the single `privacy` entry:

```js
import { render as renderPrivacy } from "./privacy.js";

export const EXTENSIONS = [
  { id: "cards",    title: "Signed cards",      after: "wall",      data: "data/cards.json",    render: null },
  { id: "own-band", title: "Your own band",     after: "path",      data: null,                 render: null },
  { id: "privacy",  title: "The privacy study", after: "signature", data: "data/privacy.json",  render: renderPrivacy },
  { id: "longview", title: "The long view",     after: "signature", data: "data/longview.json", render: null },
];
```

Notice `lab.js` does **not** need any edits at all—the extension hook (`ext.js`) was built specifically for this. If `data/privacy_open.json` is omitted, the chapter still renders cleanly (with an empty scatter fallback) or you can hide the scatter subsection when `!open?.candidates?.length`.

## 3. Optional polish when grafting into `lab.js`

- **URL state (`ctx.setQuery`)**: Optionally read/write `?half=open|confirmed` and `?cand=<id>` via `ctx.query` / `ctx.setQuery` so the presenter can deep-link directly to the open-half attacker view or a specific candidate on the scatter.
- **Receipt drawer integration**: The chapter renders a literal till receipt inline with the verbatim `statement.safe_wording` and provenance hashes. If you also want a clickable `receiptTab("privacy")` that opens in the global receipt sheet (`js/ui/receipt.js`), add a `"privacy"` entry to `evidence.json` / `receipt.js` referencing `privacy.json`.
- **Full-bleed black limits band**: `.priv-limits` uses negative horizontal margins (`margin-inline: calc(var(--gutter) * -1)`) to bleed edge-to-edge inside `.section`, which already has `padding-inline: var(--gutter)`. Inside `lab.js`, `.section` also has `padding-bottom: var(--s8)` on desktop; `.lab-priv` overrides `padding-bottom: 0` so the black limits band sits flush against the next chapter's 3px ink top border.

## 4. Guardrails preserved in this implementation

Every number is read at runtime from `privacy.json` / `privacy_open.json` (zero hardcoded metrics):
- **Never "anonymous" or "falls to chance"**: always paired with `"harder to pick out, not anonymous"` and exact Clopper-Pearson intervals (`exact_lo` / `exact_hi`), showing the upper bound reaching `0.53` (reserved) and `0.60` (open).
- **Never a zero-width interval**: Gradient-boosted trees on the reserved half hits `0 of 8`; the bootstrap `[0.00, 0.00]` is never drawn—exact Clopper-Pearson `[0.00, 0.37]` is drawn and noted.
- **Empirical utility scoped honestly**: leads with off-usual flag agreement (`96%` reserved `[0.93, 0.99]`, `136` checks; `94%` open `[0.88, 0.98]`, `154` checks) for resting HR and HRV only; rank agreement `1.00` is explained as true by construction, not as an empirical finding; absolute bpm/ms loss is stated.
- **Time horizon & drift limit**: scoped to **about 2.5 weeks of nights**, with the verifier's synthetic personal-trend drift check (`1.00` and `0.97`) explicitly badged `.chip--sim` (`Invented data`).
