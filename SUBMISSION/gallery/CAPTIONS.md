# Devpost gallery, in upload order

Thumbnail: `cover.png` (1500 x 1000).

| # | File | Caption |
|---|---|---|
| 1 | `01_trials.png` | One habit, 14 nights, a coin each evening. |
| 2 | `02_breathing_check.png` | Breathe with the pacer. Six windows, one verdict. |
| 3 | `03_sleep_window.png` | Your sleep window, drawn from your own nights. |
| 4 | `04_twin.png` | Drag a habit. See what studies of others found. |
| 5 | `05_ask.png` | Ask. It refuses what the band cannot know. |
| 6 | `06_night_card.png` | Your newest night, set against your own usual. |
| 7 | `07_receipt.png` | Claims come with receipts. Tap one for the evidence. |
| 8 | `08_signed_cards.png` | Change one digit and the signed card prints VOID. |
| 9 | `09_stopped.png` | Ideas that failed stay on screen, stamped STOPPED. |
| 10 | `10_research_path.png` | 54 methods, 49 sealed validation runs, 13 final tests. |

Every image is 1500 x 1000 and is built from real screenshots of the running app (`src/raw/`), taken on 6 Dec after the final menu landed. What is not the wearer's own fresh signal carries its label on screen:
- Image 1: both Trials screens are the app's SAMPLE trial (made-up nights through the real engine), labelled SAMPLE.
- Image 2: simulated beats (SIMULATED) beside a replay of a real band recording (REPLAY).
- Image 5: a saved answer, shown with "Printed earlier" on the receipt.
- Image 4: the Twin's figures are the published studies' own, for other people.
- Image 9: the night breathing-events screen's own receipt, 0.58 against a rule that asked for 0.65.

Retired posters (Bench, privacy, and the earlier numbering) are in `src/retired/`, not for upload.

Re-render (from `SUBMISSION/gallery/src/`, with an Even Keel server running; pass its address, default :8770): `bash capture.sh URL`, `bash capture2.sh URL`, `bash capture3.sh URL` (screenshots, read only, one at a time), then `python render.py batch` (posters, cover, `docs/img/hero.png`, `docs/img/screens.png`). Use the venv Python, which has `aiohttp`.
