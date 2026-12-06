# Long view evidence audit (2026-12-06)

Checked: the 23 entries (22 papers) in `app/web/data/longview.json -> evidence.relationships`, each against the paper itself.
Result: 20 papers kept (2 of them with corrections), 2 dropped. Output: `appdata/longview.json` (31 outcome curves, 26 with points, 12 a wearer can be placed on).

How each was read: open full text as XML from Europe PMC or NCBI (12 papers), searched for every number; publisher abstract as held by Europe PMC / PubMed where the full text is not open (8 papers); a page-fetch summariser for the Zhang 2016 full text and the Banach corrigendum. Erratum and retraction links were looked up in Europe PMC metadata for all 22 papers. The exact sentence or table used is stored per curve under `verification.evidence`.

## One line per study

| # | Earlier id | Verdict | Why |
|---|---|---|---|
| 1 | steps_allcause_paluch2022 | kept | Lancet Public Health 2022;7:e219. Full text: 47,471 adults, 3,013 deaths, median 7.1 y; quartile medians 3,553 / 5,801 / 7,842 / 10,901 with HR 0.60 (0.51-0.71), 0.55 (0.49-0.62), 0.47 (0.39-0.57). All matched. |
| 2 | steps_allcause_cvd_stens2023 | kept (abstract only) | JACC 2023;82:1483. Abstract: 111,309 people, 12 studies; vs 2,000 steps: 2,517 -> 0.92 (0.84-0.999), 8,763 -> 0.40 (0.38-0.43); CVD 2,735 -> 0.89 (0.79-0.999), 7,126 -> 0.49 (0.45-0.55). All matched. Full text blocked (403): follow-up length not seen. Split into two curves. |
| 3 | steps_allcause_cvdmort_banach2023 | kept, no curve points | Eur J Prev Cardiol 2023;30:1975. Abstract: 226,889 people, 17 cohorts, median 7.1 y; per 1,000 steps 0.85 (0.81-0.91), per 500 steps CV death 0.93 (0.91-0.95). Corrigendum read: it only changes a cut-off from 3,967 to 3,867. Quartile results have no intervals, so not entered. |
| 4 | steps_multi_ding2025 | **dropped** | Lancet Public Health 2025;10:e668. A published correction exists (2025;10:e731) and could not be opened (403); full text blocked too. Abstract values were seen (7,000 vs 2,000 steps: 0.53, 0.46-0.60) but whether the correction changed them is unknown. |
| 5 | steps_cvd_paluch2023 | kept | Circulation 2023;147:122. Table 2: 20,152 adults, 1,523 events, mean 6.2 y; quartile medians 1,985 / 4,178 / 6,327 / 10,090 with HR 0.81 (0.71-0.93), 0.67 (0.58-0.78), 0.57 (0.45-0.74). Age-group ratios matched. All devices waist-worn. |
| 6 | steps_wrist_ukb_delpozocruz2022 | kept, no curve points | JAMA Intern Med 2022;182:1139. Full text: 78,500 adults, 2,179 deaths, median 7 y; only log-hazard change per 2,000 steps is printed (-0.08, -0.10, -0.04; cancer mortality -0.11 added). No hazard-ratio points, so nobody is placed on it. |
| 7 | mvpa_allcause_ekelund2019 | kept | BMJ 2019;366:l4570. Full text: 36,383 adults, 2,149 deaths, median 5.8 y; quarters 0.64 (0.55-0.74), 0.55 (0.40-0.74), 0.52 (0.43-0.61); spline 0.39 (0.26-0.59) at about 24 min/day. All matched. Quarter minute values are in a supplement (not read). |
| 8 | mvpa_allcause_cvd_garcia2023 | kept | Br J Sports Med 2023;57:979. Table 1: all nine relative risks at 4.375 / 8.75 / 17.5 mMET-h/week matched (e.g. all-cause 0.77, 0.69, 0.66). Self-reported activity: nobody is placed on it. Split into three curves. |
| 9 | mvpa_cvd_ukb_ramakrishnan2021 | **corrected** | PLoS Med 2021;18:e1003487. The earlier file had the pre-correction ratios (moderate 0.71 / 0.59 / 0.46; vigorous 0.70 / 0.54 / 0.41). The published correction (e1003809, an age-adjustment coding error) gives moderate 0.79 (0.73-0.86), 0.70 (0.64-0.76), 0.58 (0.53-0.65); vigorous 0.79 (0.72-0.86), 0.65 (0.59-0.72), 0.56 (0.50-0.62). Now used. |
| 10 | sleepdur_allcause_cvd_yin2017 | kept | J Am Heart Assoc 2017;6:e005947. Table 2: all 17 relative risks from 3 h to 11 h matched; 3,582,016 participants. Self-reported sleep: a band value is not placed on it. Split into two curves. |
| 11 | sleepdur_allcause_device_windred2024 | kept | Sleep 2024;47:zsad253. Tables 1 and 3: 60,977 adults, 1,859 deaths, mean 6.30 y; duration fifths (medians 5.54 to 7.94 h) 0.82, 0.83, 0.76, 0.76 with intervals, and cardiometabolic 0.73, 0.67, 0.59, 0.56. All matched; each fifth's printed range added. |
| 12 | sleepdur_cvd_device_ukb_sleep2024 | kept (abstract only) | Zhou et al., Sleep 2024;47:zsae157. Abstract: 92,261 adults, median 7.0 y; under 7 h vs 7-9 h: incident CVD 1.06 (1.02-1.10), CVD death 1.29 (1.14-1.47). Matched. Over 9 h has no ratio in the abstract. |
| 13 | sleepdur_allcause_device_liang2023 | **dropped** | J Gerontol A 2023;78:1717. The reference level could not be verified: the abstract gives 'short' 1.27 (1.11-1.45) and 'long' 1.16 (1.06-1.28) without the hours that define them; full text not open. |
| 14 | sleepreg_allcause_windred2024 | kept | Same paper as 11. Tables 1 and 2: regularity fifths (median index 65.10 to 89.80) 0.80, 0.75, 0.72, 0.70 with intervals; cardiometabolic 0.78, 0.72, 0.69, 0.62. All matched; printed ranges added. |
| 15 | sleepreg_mace_chaput2025 | **corrected** | J Epidemiol Community Health 2025;79:257. 72,269 adults, 4,887 events, mean 7.8 y; irregular 1.26 (1.16-1.37) matched. The middle category is printed as 1.08 (1.01 to 1.70) in abstract and text; that upper bound is inconsistent with the estimate, so it is withheld (null) rather than charted. |
| 16 | sleeponset_cvd_nikbakhtian2021 | kept | Eur Heart J Digit Health 2021;2:658. Tables 2 and 3: 88,026 adults, 3,172 cases, mean 5.7 y; before 22:00 1.24 (1.10-1.39), 23:00-23:59 1.12 (1.01-1.25), midnight or later 1.25 (1.02-1.52); sex-specific ratios matched. |
| 17 | rhr_allcause_cvdmort_zhang2016 | kept, context only | CMAJ 2016;188:E53. Abstract: 46 studies, 1,246,203 people; 60-80 bpm 1.12 / 1.08 and above 80 bpm 1.45 / 1.33 vs lowest category; per 10 bpm 1.09 and 1.08. Trim-and-fill 1.04 and 1.03 confirmed in the full text. Clinic readings: nobody is placed on it. |
| 18 | rhr_multi_aune2017 | kept (abstract only), context only | Nutr Metab Cardiovasc Dis 2017;27:504. Abstract: 87 studies; per 10 bpm all-cause 1.17 (1.14-1.19), CVD 1.15, CHD 1.07, stroke 1.06, heart failure 1.18. All matched. |
| 19 | rhr_mortality_ukb_raisiestabragh2020 | kept, context only | PLoS One 2020;15:e0233898. Full text (earlier build had only the abstract): 502,534 people; per 10 bpm all-cause 1.22 men / 1.19 women, CV death 1.17 / 1.14. All matched. |
| 20 | hrv_firstcvd_hillebrand2013 | kept (abstract only), context only | Europace 2013;15:742. Abstract: 8 studies, 21,988 people; 10th vs 50th percentile of SDNN 1.50 (1.22-1.83), 90th 0.67 (0.41-1.09). Matched. |
| 21 | hrv_mortality_jarczok2022 | kept (abstract only), context only | Neurosci Biobehav Rev 2022;143:104907. Abstract: 38,008 participants; lowest quarter of 5-min RMSSD vs the rest 1.56 (1.32-1.85). Matched; the abstract does not say which mortality outcome that sub-analysis pooled, and the label now says so. |
| 22 | hrv_mace_mortality_ukb_orini2023 | kept, context only | Sci Rep 2023;13:18966. Full text: 51,628 adults, median 11.5 y; lowest fifth of RMSSD vs middle three: MACE 1.29 (1.10-1.51), mortality 1.16 (1.01-1.34). Matched. The paper's abstract ('64% male') and text ('54% women') disagree; both noted. |
| 23 | hrv_nocturnal_cvd_hypnolaus2022 | kept (abstract only), context only | Berger et al., Heart Rhythm 2022;19:632. Abstract: 1,784 adults, 67 events, mean 4.1 y; per SD: AC 1.59 (1.17-2.16), DC 0.63 (0.47-0.84), HRF 1.41 (1.11-1.78). Matched. |

## What changed from the earlier file

- Ramakrishnan 2021: all six hazard ratios replaced with the corrected ones (they are weaker).
- Chaput 2025: misprinted upper bound (1.70) withheld; kept in the file as `upper_as_printed`.
- Ding 2025 and Liang 2023 removed.
- Multi-outcome entries split so that every curve has one outcome, one reference level and one set of points.
- Category bounds (sleep onset hour, sleep hours, regularity index) and the printed ranges of Windred's fifths added, so a value can be matched to a published group without reading between points.
- Each curve now says whether a band value may be placed on it. Resting heart rate, heart rate variability, activity minutes and self-reported sleep: no.

## Not checked

- Supplementary tables and figure-only spline values, for any paper.
- Full text of Stens 2023, Banach 2023, Zhou 2024, Aune 2017, Hillebrand 2013, Jarczok 2022, Berger 2022 (not open), and of Ding 2025 and Liang 2023 (dropped).
- Zhang 2016 full text and the Banach corrigendum were read through a tool that summarises pages, not as raw text; their headline numbers were read directly in the abstracts.
- Corrections published after 2026-12-06 or not linked in Europe PMC.
- Whether newer or better studies exist. This is a check of the earlier list, not a new review.
- How this band's step, sleep and regularity numbers compare with any study device. No such comparison exists in the project.

## Second, independent check (2026-12-06, by a verifier that did not build the file)

Done before reading the notes above. Every paper was fetched again and the source text was searched for each ratio together with its interval.

**Result: no ratio had to be removed.** All 102 ratio-and-interval entries (curve points and per-increment estimates, 31 curves, 20 papers) are in the sources as written in `longview.json`.

- **Sources used:** open full text as XML for 12 papers (Europe PMC, or NCBI where Europe PMC returned an error), the raw text of the PMC page for Zhang 2016, and the abstract held by Europe PMC for the other 7.
- **Read in full for citation, population, exposure, outcome, reference level and every point (8 papers):** Paluch 2022, Stens 2023 (abstract), Paluch 2023, Windred 2024, Zhou 2024 (abstract), Chaput 2025, Nikbakhtian 2021, Ramakrishnan 2021 with its correction notice.
- **Ramakrishnan 2021:** the correction notice gives exactly the six ratios now served; the original article still prints the old ones (0.71 / 0.59 / 0.46 and 0.70 / 0.54 / 0.41).
- **Chaput 2025:** the abstract and the Results both print 1.08 (1.01 to 1.70). Withholding the upper bound is right.
- **Zhang 2016:** the trim-and-fill values 1.04 (1.02-1.06) and 1.03 (1.01-1.06) and "3 to 40 years" are in the raw page text. This replaces the "read through a summariser" limit above for those values.
- **Published corrections:** Europe PMC lists an erratum for Ramakrishnan 2021, Banach 2023 and Ding 2025 only, as the builder found.
- **Dropped papers:** the abstract values quoted in the reasons for Ding 2025 and Liang 2023 match their abstracts.

### Changes made to `longview.json` by this check

| Curve | Change | Why |
|---|---|---|
| rhr_cvmortality_zhang2016 | Caveat "falls from 1.09 to 1.04" now reads "from 1.08 to 1.03" | The cardiovascular curve carried the all-cause figures. |
| 10 curves (Garcia x3, Yin x2, Zhang x2, Aune, Hillebrand, del Pozo Cruz) | Second caveat no longer says "A hazard ratio" | These report a relative risk, or a log-hazard change. |
| 4 Windred 2024 curves | New caveat: ratios are from the fully adjusted model on 46,721 of the 60,977 people (1,426 deaths, 293 cardiometabolic) | The file's `n` is the whole cohort; the counts are sums of the paper's table rows. |
| sleepreg_cardiometabolic_windred2024 | Caveat on which fifths differ significantly rewritten | The paper marks the fourth fifth, 0.69 (0.48 to 1.00), as p < 0.05. |
| sleepdur_cardiometabolic_windred2024 | "Only 377 cardiometabolic deaths" now adds "293 in the fully adjusted model" | Same reason. |
| sleepreg_mace_chaput2025 | New caveat: this study's index did not count naps | Stated in the paper's limitations. Windred's index did count naps. |
| steps_allcause_paluch2022 | `other_reported`: "risk fell with more steps" reworded as an association | Causal wording. |
| sleepdur_*_yin2017 | `comparability`: dropped "usually run longer" | No source for that claim was checked. |
| top level | `not_checked` line on Zhang updated; `independent_check` block added | Record of this check. |

`counts` is unchanged. The self-test still passes (654 checks) and the wearer run gives the same counts.

### `habit_position` (longview_you.py, not edited)

- **Reproduced:** self-test 654 checks; wearer run 10 worn step days of 14 seen, 10 nights, 9 day pairs, 12 curves placed (5 / 4 / 3), 19 not placed.
- **Independent recomputation:** the four habit values were recomputed with separate code from the same pull and all four match. All 12 placements were re-derived and match.
- **No extrapolation:** 17,552 calls across the 12 placeable curves, 9,837 of them outside a curve's numeric range. No call returned a point outside the range, a non-adjacent pair, a ratio from another curve, or a number in its sentence that is not a published number of that curve.
- **Wording:** every sentence that quotes a ratio ends with "they are not about you". No field holds a ratio for the wearer.

### Problems found in `habit_position` (for the builder; not fixed here)

1. **The positions are not stable on 10 days of data.** A bootstrap 95% interval of the wearer's step median spans 2 to 3 different pairs of bracketing points, depending on the curve. The interval of the mean sleep hours crosses a boundary between Windred's fifths. The app should label every position as provisional and show the day count.
2. **The regularity index depends on a rule choice.** Counting only main nights instead of every session moves the index by more than 5 points and changes the bracketing points on the two Windred regularity curves. The fifth that contains the value and the Chaput category did not change. For Windred's curves the app should show the containing fifth (`group_containing_value`), not the bracket between medians.
3. **Chaput's index did not count naps, the band's does.** The category was the same under both rules for the wearer.
4. **A not-a-number value is placed in an open-ended category.** `place(nan)` returns "under 7 hours" on the Zhou curves, and a negative value does too. It cannot happen unless a pull holds a not-a-number minute count, but `_in_range` should reject non-finite values.
5. **Cosmetic:** ratios lose trailing zeros in sentences ("1.02 to 1.1", "ratio 0.4"), and the Nikbakhtian sentence ends "10:59 p.m..".
6. **Changing the worn-day rule to 6 clock hours** changes the step bracket; 8, 12 and 14 hours do not.

### Still not checked

- Supplementary tables, figures and spline curves, for any paper.
- Full text of the seven abstract-only papers, and the Ding 2025 correction notice.
- Whether the band's steps, sleep hours, onset time or regularity index agree with any study device. All 12 placements rest on that untested assumption.
- Whether `steps.json` holds every step of the day. Its records behave like per-minute counts (they are not a running total), but no second source of daily totals exists in the pull to compare with.
