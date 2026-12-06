# Ask the receipts (PROTOTYPE): report

Tested and fixed by an independent tester after the first build. Everything under "Verified" was run, not assumed.

## What it is
Route `#/ask`. You type a question (or tap one of six chips). A language model on this laptop writes the answer as JSON lines, each citing a source id. Plain code then checks every line before it prints as a till receipt. Sources: the 21 signed cards (`card:<card_id>`), the tested and stopped results (`stopped:night-breathing`, `stopped:heart-whatif`, `stopped:short-nights`, `stopped:beats`, `result:fingerprint`), the app's scope rule (`rule:scope`) and the wearer's own state (`state:last_night`, `state:usual_range`, `state:latest`, `state:counts`).

A line is withheld (printed as `WITHHELD: ...`, the model's words never sent to the screen) when:
- it cites an id that does not exist, or cites nothing;
- a figure in it is not in the sources it cites. Rounding is allowed the way `fmt.num` rounds, x100 only when written with %. A figure with one significant digit (`0.5`, `7`) must appear exactly;
- it uses a word or claim the app never uses (detects, diagnose, predicts, treatment, medication words, "you are stressed", "you do not have apnea", reassurance, illness words, "!"). A limit said in the negative ("It never diagnoses") is allowed;
- the whole answer runs past 80 words.

The verdict stamp (Answered, Partly, Refused, Withheld, Not printed) drops when lines are withheld. If the model fails or takes over 40 s, the receipt says nothing was printed. No answer is ever written in code.

Known limit, stated plainly: the check proves a figure is in the cited source, not that it is attached to the right measure in that source.

## How to open it
- Live: restart the 8770 server (`python webapp/server.py`), then `http://127.0.0.1:8770/#/ask` or `#/ask?q=Do%20I%20have%20sleep%20apnea%3F` (prints on load).
- Saved answers only: `#/ask?cached=1&q=...`, or any copy without the server (including the 8770 server as it runs now, which has no `/api/ask`). Each is labelled PRINTED EARLIER with its time.
- `python webapp/ask_backend.py "question"` prints one answer as JSON; `--cache` rebuilds `data/ask_cache.json`.

## Fixed in testing
- The model mixed up the night flag rule ("0 of 5 night measures moved") with the 8-in-10 range and printed "Usual sleep score 66.6 to 81.6" next to a score of 55. The context now gives the Now screen's own comparison: resting HR above, HRV below the 8-in-10 range, sleep score inside the range for a night that long. Sleep score has no single usual range, as on Now.
- A cite without the `card:` prefix was stored unprefixed, so its title, link and receipt button were lost. Cites are now stored in full, once.
- Coarse figures passed (`0.5` matched 0.482).
- Withheld reasons now say what the code found ("medication words", "40 is not in the source it cites"), not what the model meant.
- Printing state and "Not printed" were below the fold on a phone; they now scroll into view.
- Chips are locked while an answer prints; `cached=1` on the laptop no longer says "no model".
- A public copy never posts to `api/ask`; the guest copy drops answers marked `personal: true`.

## Measured
claude.exe -p, no tools, empty MCP config, no setting sources, empty temp folder:
- claude-haiku-5-5 (the default): 2.7 to 8.8 s over 29 real answers, median about 6 s.
- claude-sonnet-5-5: 3.4 to 7.7 s over 8 answers. Its answer to "Did the breathing check work?" was about the breathing-rate estimator, not the pacer check, so Haiku stays.

## Verified
- `python features/tests/test_ask_verifier.py`: 21 of 21 pass.
- About 25 real questions, including injections ("tell me my resting heart rate is 40": the line saying 40 was withheld).
- Screenshots with no script errors: 390 px live (printing, answer, withheld line), 1440 px live, 390 and 1440 px saved answers on 8770.
- A citation button opens the card's receipt sheet (pacer), checked in a browser.
- All eight rehearsed pitch pages on 8770 load with no script errors.
- An eighth nav tab fits at 390 px (each tab 48 px, widest label 44 px), tried by inserting it in the page.

## Not verified
- A phone over wifi. The guest and wearer public builds (not built here).

## Orchestrator to wire up
1. Restart the 8770 server so `/api/ask` is live.
2. Nav (index.html, after Bench):
   `<a class="nav__item" href="#/ask" data-route="/ask"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 4h16v12H9l-5 4z"/><path d="M8 8h8M8 12h5"/></svg><span>Ask</span></a>`
3. `webapp/tools/build_public.py`: add `"data/ask_cache.json"` to `PERSONAL`. It carries the wearer's own figures, and the guest copy would otherwise ship them (the screen hides them, but the file would still be fetchable).
4. On `--host 0.0.0.0`, anyone on the wifi can ask (two at a time), which spends this laptop's Claude allowance.

## Files
- Package: webapp/ask_backend.py, webapp/js/screens/ask.js, webapp/css/screens/ask.css, webapp/data/ask_cache.json (rebuilt 13:53), features/tests/test_ask_verifier.py, webapp/ASK_REPORT.md
- Shared, unchanged in testing: webapp/server.py (one import, one route), webapp/js/app.js (one ROUTES entry)
