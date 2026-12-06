# Twin prospective final: tested report (6 Dec 2026, rewritten 13:45 local by the independent tester)

## Verdict
The final is real and the files match the harness's own records. Two wording errors in `twin_final.json` were fixed
(freeze time, and "synced" against "could be scored"); one honesty gap was closed (the sleep-score forecast is given
the hours actually slept). Nothing was rerun. The web app still says the final is pending, and on the Now screen that
sentence is now false: see "Wire up", item 1.

## What was verified, and how
- One final run per finalist. `E:\sensorbio\research\registry\ledger.jsonl` holds exactly one `evaluate_start` on
  split `final` for each: evaluation 125 (twin-r1-simplest-2b9e4c3b) and 126 (twin-r1-state-space-b439918d), both
  `exit ok`, benchmark `v1-final`. The lock acquire and release just before 125 come from the harness freeze. No
  evaluation started.
- The freeze came before the data. Candidates were registered (frozen) at 18:53 and 18:57 local on 5 Dec. The protocol
  was frozen at 19:20 and the finalists promoted at 19:28. The pull ran at 13:24 on 6 Dec. The cutoff is 2026-12-05
  (night date = wake date), so only nights waking on 6 Dec were scored. The builder's "frozen at 19:20" is
  the protocol time; it is now corrected in the note.
- Counts. I aggregated `E:\sensorbio\data\org_final_2026-12-06\final_counts.json` and printed no ids. Of 58 users,
  8 had sleep after the cutoff, 7 a usable night and 6 a scored night (one each, all waking 2026-12-06). Those 6 had
  12, 13, 14, 14, 14 and 14 earlier nights, 87 nights in all. This matches the build log (6 subjects, 87 nights, 6
  forecast nights, 4 open and 2 sealed) and `benchmark.json`, which records 0 history files drifted.
- Numbers. A script compared all 11 rows of `twin_final.json` with `results\*\final.json` and `val.json`, and all
  match. I also ran `features/tests/build_results.py` into the scratchpad (not over the repo) and diffed the output.
  `results.json` and `RESULTS.md` match the harness exactly. Only the hand-edited "people" strings and the caveat
  differ.
- Protocol (`research/protocol/twin.json`). The rule text, the skill definition, "every person included" and "one
  final eval per candidate" all match. The protocol sets no minimum group size. 6 is at least the task's floor of 5.
- Pitch pages on http://127.0.0.1:8770/. I took screenshots at 390 px of all 8 rehearsed URLs, and of
  `#/lab?section=cards` at 1280 with `--live`. None had a script error, and none changed, because no web file was
  touched.
- Wiring dry run. I ran a static overlay server on port 8853, now stopped. It served `features/results.json` as
  `data/evidence.json` and used the patched grades line below. Now, Lab and cards loaded with no script errors. The
  Lab receipt showed "final test 0.247 [0.226, 0.271]" and "final 6 people, 1 new night each", with no Final
  pending stamp.

## Not verified
- I could not find a record that a verification worker reproduced the finalists, as the protocol asks. There is no
  `verify_twin_finalists.json`, while arousal has one. I did not read DIRECTOR.md. A third promoted candidate,
  boosting-conformal-2e72ff29, was not a finalist. The protocol says "at most", so this is allowed, but I could not
  check why it was left out.
- I did not hash `data\org` or the snapshot myself. I relied on the harness's drift record.

## Wire up (orchestrator; do 1 to 3 together)
1. `webapp/js/ui/grades.js` line 13 becomes:
   `"baseline": { grade: "held", why: "Tested once on nights that had not happened when it was frozen, on only a handful of people with one night each. Given the hours slept, the sleep-score part held up again. For heart measures it adds nothing to your own average." },`
2. Copy `features/results.json` over `webapp/data/evidence.json`. That is all the command-line `build_state.py` does
   for this file. Until this is done, Now says "The one-time final test has not been run yet."
3. Optional, Now screen (`webapp/js/screens/now.js` line 370). Replace `${pending ? " The one-time final test has not been run yet." : ""}` with
   `${pending ? " The one-time final test has not been run yet." : (inside.final && typeof inside.final === "object" ? ` On the one-time final test, ${fmt.int(inside.final.n_subjects)} people with one new night each: ${fmt.num(inside.final.value * 100)}% (95% interval ${fmt.num(inside.final.ci95[0] * 100)} to ${fmt.num(inside.final.ci95[1] * 100)}%). A small test.` : "")}`
4. The Nights screen never mentions the baseline final, so it needs no change. The pending marks are on Now (the
   receipt tab and the claim line), on Lab (the roll asterisk, the "Final pending" stamp and the receipt) and in the
   receipt overlay. Items 1 and 2 clear all of them.
5. The signed cards (`#/lab?section=cards`, a pitch page) still list "Personal baseline, Final: the registry holds no
   result for this split yet". That reason was signed when it was true. Do not edit `cards.json`. Either re-mint,
   which changes "21 of 21" in the rehearsed pitch, or have the UI say the reason is "as signed".
6. README line 22: set the Final cell to `0.247 [0.226, 0.271]` and People to `6 final people, one new night each / 8 val people, 68 nights`. Append
   to the caveat: "The final test is small: 6 people with one new night each, so its interval is likely too narrow."
   Line 29: "...on sealed validation (8 people, 68 nights) and again on the one-time final test (6 people, one new
   night each), so...". Lines 3 and `SUBMISSION/devpost.md` line 9: drop "final test pending," because no feature
   is pending any more.
7. `SUBMISSION/qa.md` lines 59 to 61: change "its final test is still pending" to "its one-time final test (6 people,
   one new night each) agreed with validation". In Rests on, change "final pending" to "final 0.247 [0.226, 0.271], 6 people, one new night each".
8. `features/tests/build_results.py` lines 81 to 85: use the people string "val 8 people, 68 nights; final 6 people,
   1 new night each" and the caveat from results.json. Otherwise a rebuild drops that wording; the numbers stay
   right. Change `features/CARDS.md` line 52 to say that the registry now holds the final (evaluation 125) and that
   no card has been minted for it.

## Files touched
- This tester: `appdata/twin_final.json` (wording only: note, plain, one result label, safe_to_show, one
  honest_reading line, one new must_not_claim line; no numbers) and `appdata/twin_final_REPORT.md` (this file).
- The builder, earlier: `appdata/twin_final.json`, the Personal baseline row of `features/RESULTS.md` and
  `features/results.json`, and on E: `data\org_final_2026-12-06\**`, `research\benchmarks\twin\v1-final\**`,
  `results\twin-r1-*\final.json`, registry and ledger entries, and the logs `batch_twin_final.log` and
  `twin_final_{pull,build,register}_2026-12-06.log`.
