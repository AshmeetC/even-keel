MODEL: gemini-4-neon-xhigh
# Task: signed receipts, and the receipt that voids itself

Write ONLY under `webapp/proto/cards/`. Every result in the app has a signed evidence card (`appdata/cards.json`, public key `appdata/cards_public_key.json`, verifier `features/js/cards.js`; read `features/CARDS.md` and the "cards" entry of `appdata/_feature_layer_report.json`, especially what a signature does and does not prove, and that the key id `00435a6f8c8f74bb` must be pinned). Copy what you need into `webapp/proto/cards/lib/` and build `index.html`, served at `http://127.0.0.1:8770/proto/cards/`:
- a wall of till receipts, one per card, each verified in the browser on load and stamped (a small "SIGNATURE CHECKS OUT" mark with the key id; never "audited", "certified" or "tamper-proof");
- the pitch moment: an "edit this receipt" control that lets the presenter change one digit of a result on screen; the page re-verifies and the receipt visibly voids itself (a VOID stamp slams down, the paper greys) and restoring the digit restores it. Make this moment unforgettable and fast (under 300 ms from keystroke to stamp);
- honest states: "cannot verify in this browser" where WebCrypto Ed25519 or a secure context is missing (never shown as verified);
- final results lead where a card has them, validation labelled as the selection split.
URL flags: `?card=<id>` opens one, `?tamper=1` shows the voided state for a screenshot. Pictures, three rounds, and `NOTES.md` with how to graft the verification and the void moment into `webapp/js/ui/receipt.js`.
