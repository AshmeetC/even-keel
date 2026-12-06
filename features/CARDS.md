# Evidence cards (signed receipts)

`appdata/cards.json` holds one signed card per packaged result: 17 feature cards (9 validation, 8 final) and
4 negative-result cards (3 validation, 1 on an open development split). `appdata/cards_public_key.json` is the
key that checks them. The app verifies in the browser with `features/js/cards.js`.

## What a valid signature proves
- The card is exactly what the team's key signed. Change one digit of a metric, the candidate id, the
  do-not-claim list, a hash, the split or the time, and verification fails (tested: about 47,000 single edits).
- When the cards were minted, `mint_cards.py` copied every number from the research registry's result files and
  refused to sign unless all of this held: the ledger has a clean evaluation with the same id; the frozen
  candidate's files still hash to the value the ledger recorded when the candidate was registered; the protocol
  hash stored with the result is the protocol file on disk, or an earlier version the ledger explains; and every
  number in `features/results.json` equals the registry's number.
- Together: the numbers on the cards are the ones the research registry recorded, signed by the team's key.

## What it does not prove
- **It is not a third-party audit.** The same team ran the research, keeps the registry and holds the key.
  Whoever holds the key can sign anything, including a wrong card.
- It says nothing about whether a result is right, whether the benchmark is sound, or whether a feature works
  on the band. Those limits are in each card's `caveat` and `do_not_claim`.
- It does not prove whose key it is. The public key sits next to the cards, so someone able to replace both
  files could sign their own. The key id only means something if it is also published elsewhere (slide, repo).
- No trusted clock. `evaluated_at` is copied from the ledger, a plain local file its owner could edit;
  `minted_at` is the minting machine's time.
- It covers the cards only: not the app's code, not the wearer's own readings, not text outside the cards.
- Only the cards and the manifest are signed. The top of `cards.json` (`about`, `signing`, `checks_at_mint`,
  `intended_use`, `schema`) and the descriptive fields of the key file are not: an edit there is not flagged, so
  the app must not show them beside a "signature matches" badge.
- A card does not say how many candidates were compared. Per track, 6 to 14 candidates were scored on validation
  and the packaged ones were chosen from those, so validation numbers flatter; 2 to 5 per track were scored on
  the final split (for Personal baseline 2, on 6 Dec, with no card minted yet). Quote the final number where there is one.
- The ledger records that an evaluation ran, not its numbers (it holds no digest of a result file). The cards
  were compared with the result files and with the registry database's own copy of the metrics; all agree, but
  all three are files the team keeps.
- The signature covers content, not file bytes. Reformatting the file, or editing a digit so that the text is
  still the same floating-point number, changes nothing and is not flagged.
- `unsupported` means unverified. The app must never show such a card as verified.

## What is on a card
`candidate_id`; `code_sha256` (hash over the frozen candidate's files, recipe in `provenance.code.recipe`, equal
to the ledger's `tree_sha256`); `protocol_sha256` (as recorded for that evaluation); `split` (validation, final,
or development for one negative result); `metrics` (label, registry key, value, `ci95`, `n_people` and the stored
counts, exactly as stored, plus the protocol's definition and whether it is the primary metric);
`evaluated_at` (the ledger's evaluate_end time, UTC); `intended_use` ("wellness, not diagnosis");
`do_not_claim`; `caveat` and `safe_wording` from `results.json`; `provenance` (file hashes, benchmark and harness
hashes, ledger line); `signature`. The signed `manifest` lists every card, so a removed card is noticed.

Things to know when reading them:
- The three breathing validation cards ran under the protocol as first frozen; it was amended afterwards (two
  finalists added for reporting, before any final evaluation). Each of those cards says so in `provenance.protocol`.
- Personal baseline has no final card. The registry now holds its one-time final result (evaluation 125, 6 Dec),
  but no card has been minted for it, so the signed manifest still lists it under `manifest.pending` as it was
  signed.
- Not carded (`manifest.not_carded`): the burst cutter (no tournament), and the Life events and Fingerprint
  findings, whose evidence is kept outside the registry.
- The rhythm final cards store `n_band_people: 4` (the wearers whose readings set the threshold). It is a count
  only; no value describing that group is on a card. Any metric averaged over fewer than 5 people would be
  blanked automatically; none was.

## Run
```
E:\sensorbio\research\venv\Scripts\python.exe features\tools\mint_cards.py           # mint (reads only)
E:\sensorbio\research\venv\Scripts\python.exe features\tools\mint_cards.py --check   # re-derive and compare
cd features && node tests\test_cards.mjs                                              # verify + tamper tests
```
```js
import { verify_all } from "./js/cards.js";
const report = await verify_all(cardsJson, publicKeyJson, { expected_key_id: "00435a6f8c8f74bb" });   // never throws
// report.status: "valid" | "invalid" | "unsupported";  report.by_id[card_id].status per card
// report.results[i] belongs to the i-th card;  report.key_id is computed from the key's bytes
```
How the verifier treats the awkward cases:
- **Key id.** `report.key_id` is the first 16 hex characters of the SHA-256 of the key's bytes, computed in the
  browser. A key file whose `key_id` text does not belong to its key is refused. Pass `expected_key_id` (the id
  printed on the slide, written into the app's code) and any other key fails. Without it, cards re-signed
  throughout with someone else's key still verify, under that other key's id: the pin is what ties the badge to
  the team.
- **Same id twice.** If two cards carry one id, neither is reported valid, so a forged card cannot borrow the
  genuine card's verdict.
- **Hidden keys.** Every key of a card is signed, including one named `__proto__`. The `signature` block may
  hold only `alg`, `key_id` and `value`; anything else there makes the card malformed.
- **Re-serialising.** Key order, whitespace, `0.50` for `0.5` and `\u` escapes do not change a card and still
  verify. Any change of content fails, however it is written.
Signed bytes: the card without `signature`, as JSON with sorted keys, no spaces, UTF-8, numbers as JavaScript
prints them (RFC 8785). Signature: Ed25519, base64. The private key is at `~/.evenkeel_keys/cards_ed25519.pem`
(outside the project, unencrypted, protected only by the Windows account); it is created once and reused.

Browser support for Ed25519 in WebCrypto: Chrome and Edge 137+, Firefox 129+, Safari 17+, and only on https or
localhost. Anything else gets the `unsupported` state ("cannot verify in this browser"), not an error.
Actually run here: Node 22 (the full test) and Chrome 158 on localhost (all 21 cards valid, an edited card
rejected). Firefox and Safari were not run; their version numbers come from caniuse.

## Independent check
A second agent, which did not build the cards, checked them and tightened `cards.js`; `cards.json` and the key
were left exactly as minted.
- All 150 metric numbers (value and both interval bounds of 50 metrics) and all 127 stored counts on the 21
  cards equal the result files digit for digit, and the 150 numbers equal the registry database's copy.
- The frozen folders of all 12 candidates were hashed again with separate code: each equals the card's
  `code_sha256` and the ledger's registration record.
- All 21 card signatures and the manifest's verify through a second route (own canonical form, Node's `crypto`
  module instead of WebCrypto).
- Forgery attempts found three gaps in the first `cards.js`, now closed and tested (31 checks in
  `tests\test_cards.mjs`): an extra top-level `__proto__` key was ignored; a forged card placed before a genuine
  card with the same id was reported valid through `by_id`; and the key file's `key_id` text was trusted.
- The fixed verifier was run in headless Chrome 158 on localhost: 21 of 21 valid with the key id pinned; an
  edited card, a hidden key, a duplicated id, a mislabelled key file and a wrong pin were all rejected.
- The private key was searched for (PEM body, raw seed in hex and base64) in 28,770 files: the project, the
  session transcripts, the temp folder and the research logs, registry and results. No trace.
- The key file's access list is the profile default (system, administrators, the account); it was not tightened.
- Not checked: the science behind any number, Firefox and Safari.
