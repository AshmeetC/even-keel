# Devpost gallery, in upload order

Thumbnail: `cover.png` (1500 x 1000).

| # | File | Caption |
|---|---|---|
| 1 | `01_night_card.png` | Your newest night, set against your own usual. |
| 2 | `02_breathing_check.png` | Breathe with the pacer. Six windows, one verdict. |
| 3 | `03_receipt.png` | Claims come with receipts. Tap one for the evidence. |
| 4 | `04_signed_cards.png` | Change one digit and the signed card prints VOID. |
| 5 | `05_stopped.png` | Ideas that failed stay on screen, stamped STOPPED. |
| 6 | `06_privacy.png` | Harder to pick out, not anonymous. |
| 7 | `07_bench.png` | Untested ideas sit on the Bench, stamped PROTOTYPE or STUDY. |
| 8 | `08_research_path.png` | 54 methods, 49 sealed validation runs, 13 final tests. |

Every image is 1500 x 1000 and is built from real screenshots of the running app (`src/raw/`). Image 2 shows simulated beats (labelled SIMULATED on screen) beside a replay of a real band recording (labelled REPLAY). Image 5 is the night breathing-events screen's own receipt: 0.58 against a rule that asked for 0.65. Image 6 prints the privacy verifier's safe sentence from `webapp/data/SCHEMA.md` word for word.

Re-render (from `SUBMISSION/gallery/src/`, app running on :8770): `bash capture.sh`, then `bash capture2.sh` (screenshots, read only), then `python render.py batch` (posters, cover, `docs/img/hero.png`, `docs/img/screens.png`). Use the venv Python, which has `aiohttp`.
