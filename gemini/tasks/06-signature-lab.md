MODEL: gemini-4-neon-xhigh
# Task: the wearer's "signature" mark

Write ONLY under `webapp/proto/signature/`. The research found that a person's nightly physiology identifies them (see "Fingerprint" in `features/RESULTS.md`; state it only with its interval and chance level). The Lab screen will show a generative mark drawn deterministically from the wearer's own data beside that result. Make three self-contained prototypes served under `http://127.0.0.1:8770/proto/signature/`, each reading `fetch('/data/state.json')` and drawing from `hr_grid`, `nights` and `readings` (no randomness that is not seeded from the data):
1. `seal.html`: a radial seal, like a notary's stamp or a record label, from the 24-hour heart-rate profile, in poster ink and one heat colour.
2. `barcode.html`: the fortnight as a receipt barcode or strip that is recognisably different for different data, printed at the foot of a receipt.
3. `glyph.html`: an abstract monogram built from the wearer's usual ranges, bold enough to work at 48 px and at 600 px.
Show for each what it encodes in one plain sentence. Prove it changes with the data by rendering it for three perturbed copies of the data side by side (label them PERTURBED). Take pictures, iterate at least three rounds, write `webapp/proto/signature/NOTES.md` with how to graft each into `webapp/js/screens/lab.js`.
