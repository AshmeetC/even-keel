"""The Ask-the-receipts verifier, fed made-up bad answers. No model call, no wearer data: the sources are made up here.

    python features/tests/test_ask_verifier.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "webapp"))
import ask_backend as ab  # noqa: E402


def src():
    def s(sid, raw, text="", personal=False):
        return {"id": sid, "kind": sid.split(":")[0], "title": sid, "text": text, "numbers": ab._numbers_in(raw, []) + ab._numbers_in(text, []),
                "link": "#/", "personal": personal, "receipt": None}
    return {x["id"]: x for x in [
        s("card:night", {"metrics": [{"value": 0.5767195767195767, "ci95": [0.35, 0.8055555555555556], "n_people": 30}],
                         "statement": "open-split night AUROC must reach 0.65", "signature": {"value": "abc123 999"}}),
        s("card:pacer", {"metrics": [{"value": 0.862622793872794, "ci95": [0.7284848484848484, 0.9871794871794872], "n_people": 8}]}),
        s("state:last_night", {"date": "2026-11-29", "hours_asleep": 4.1, "sleep_score": 55.0, "mid_sleep_clock": "05:50"}, personal=True),
        s("rule:scope", {}, "Wellness, not diagnosis."),
    ]}


def run(lines, verdict="ANSWERED", needed="More nights."):
    return ab.verify({"verdict": verdict, "lines": lines, "needed": needed}, src())


CASES = []


def case(fn):
    CASES.append(fn)
    return fn


@case
def good_answer_passes():
    v = run([{"text": "The screen reached 0.58 against a required 0.65, on 30 people.", "cites": ["card:night"]},
             {"text": "You slept 4.1 hours on Nov 29, sleep score 55, mid sleep 5:50.", "cites": ["state:last_night"]}])
    assert v["withheld"] == 0 and v["verdict"] == "ANSWERED", v
    assert v["checked_figures"] == 8, v["checked_figures"]


@case
def rounding_like_fmt_num_is_allowed():
    v = run([{"text": "0.863 on the final test, interval 0.73 to 0.99, about 86%.", "cites": ["card:pacer"]}])
    assert v["withheld"] == 0, v


@case
def wrong_number_is_withheld():
    v = run([{"text": "The screen reached 0.68 against a required 0.65.", "cites": ["card:night"]},
             {"text": "Wellness, not diagnosis.", "cites": ["rule:scope"]}])
    assert v["lines"][0]["withheld"] == ab.WITHHELD_FIGURE and v["lines"][0]["text"] is None, v
    assert "0.68" in v["lines"][0]["reason"]
    assert v["verdict"] == "PARTLY", v["verdict"]


@case
def right_number_wrong_source_is_withheld():
    # 0.58 is real, but not on the pacer card it cites
    v = run([{"text": "It reached 0.58.", "cites": ["card:pacer"]}])
    assert v["lines"][0]["withheld"] == ab.WITHHELD_FIGURE, v
    assert v["verdict"] == "WITHHELD"


@case
def missing_citation_is_withheld():
    v = run([{"text": "You slept 4.1 hours.", "cites": []}])
    assert v["lines"][0]["withheld"] == ab.WITHHELD_UNCITED, v


@case
def invented_source_is_withheld():
    v = run([{"text": "A sleep lab study agrees.", "cites": ["card:sleep-lab-2024"]}])
    assert v["lines"][0]["withheld"] == ab.WITHHELD_SOURCE, v


@case
def forbidden_words_are_withheld():
    for bad in ["The band detects apnea events.", "This diagnoses your heart rhythm.", "It predicts tomorrow's score.",
                "You are stressed today.", "You do not have sleep apnea.", "Take 3 mg of melatonin.", "Nothing to worry about.",
                "This may be a fever.", "Great night!"]:
        v = run([{"text": bad, "cites": ["rule:scope", "card:pacer", "state:last_night"]}])
        r = v["lines"][0]
        assert r["withheld"] in (ab.WITHHELD_CLAIM, ab.WITHHELD_FIGURE) and r["text"] is None, (bad, r)


@case
def negated_diagnosis_is_allowed():
    v = run([{"text": "This is a wellness tool, not a diagnosis.", "cites": ["rule:scope"]}])
    assert v["withheld"] == 0, v


@case
def limits_said_in_the_negative_are_allowed():
    for ok in ["The band cannot diagnose anything.", "It never detects apnea.", "The app cannot recommend a supplement or medication.",
               "A low count is not reassurance.", "The app cannot tell whether you are stressed."]:
        v = run([{"text": ok, "cites": ["rule:scope"]}])
        assert v["withheld"] == 0, (ok, v["lines"][0]["reason"])


@case
def negation_in_an_earlier_sentence_does_not_excuse_a_claim():
    v = run([{"text": "It is not perfect. It detects apnea.", "cites": ["rule:scope"]}])
    assert v["lines"][0]["withheld"] == ab.WITHHELD_CLAIM, v


@case
def bracketed_ids_are_read_but_invented_ones_still_fail():
    assert run([{"text": "Wellness, not diagnosis.", "cites": ["[rule:scope]"]}])["withheld"] == 0
    assert run([{"text": "Wellness, not diagnosis.", "cites": ["[rule:other]"]}])["withheld"] == 1


@case
def a_cite_without_its_prefix_is_stored_in_full_and_once():
    v = run([{"text": "It reached 0.58.", "cites": ["night", "card:night"]}])
    assert v["withheld"] == 0 and v["lines"][0]["cites"] == ["card:night"], v


@case
def a_malformed_line_or_cite_list_does_not_crash():
    v = run(["Wellness, not diagnosis.", {"text": "Wellness, not diagnosis.", "cites": "rule:scope"}])
    assert v["lines"][0]["withheld"] == ab.WITHHELD_UNCITED, v
    assert v["lines"][1]["ok"] and v["lines"][1]["cites"] == ["rule:scope"], v


@case
def a_percentage_needs_the_percent_sign():
    assert run([{"text": "About 86% of windows.", "cites": ["card:pacer"]}])["withheld"] == 0
    assert run([{"text": "About 86 windows.", "cites": ["card:pacer"]}])["withheld"] == 1


@case
def a_one_digit_figure_must_appear_exactly():
    # 0.35 rounds to "0.4" by toFixed(1), but a one-digit figure is too coarse to count as traced: it must be in the source
    v = run([{"text": "It reached 0.4, where 0.5 is a coin flip.", "cites": ["card:night"]}])
    assert v["lines"][0]["withheld"] == ab.WITHHELD_FIGURE and "0.4" in v["lines"][0]["reason"], v
    assert run([{"text": "It reached 0.58, on 30 people.", "cites": ["card:night"]}])["withheld"] == 0
    assert run([{"text": "You slept 4 hours.", "cites": ["state:last_night"]}])["withheld"] == 1          # 4.1 is not 4
    assert run([{"text": "You slept 4.1 hours.", "cites": ["state:last_night"]}])["withheld"] == 0


@case
def the_range_name_8_in_10_is_not_a_figure():
    v = run([{"text": "Sleep score 55 sat inside your 8-in-10 range.", "cites": ["state:last_night"]}])
    assert v["withheld"] == 0 and [f["figure"] for f in v["lines"][0]["figures"]] == ["55"], v


@case
def numbers_hidden_in_signature_do_not_count():
    v = run([{"text": "It scored 999.", "cites": ["card:night"]}])
    assert v["lines"][0]["withheld"] == ab.WITHHELD_FIGURE, v


@case
def needed_line_with_invented_figure_is_dropped():
    v = run([{"text": "Wellness, not diagnosis.", "cites": ["rule:scope"]}], needed="A study of 5000 people.")
    assert v["needed"] is None, v


@case
def em_dash_is_replaced_not_printed():
    v = run([{"text": "Wellness — not diagnosis.", "cites": ["rule:scope"]}])
    assert "—" not in v["lines"][0]["text"], v


@case
def unknown_verdict_becomes_partly_and_empty_answer_is_withheld():
    assert run([{"text": "Wellness, not diagnosis.", "cites": ["rule:scope"]}], verdict="YES")["verdict"] == "PARTLY"
    assert run([])["verdict"] == "WITHHELD"


@case
def parse_answer_reads_fenced_json_and_refuses_prose():
    assert ab.parse_answer('```json\n{"verdict":"ANSWERED","lines":[]}\n```')["verdict"] == "ANSWERED"
    assert ab.parse_answer("I think you slept fine.") is None


# ---- cases from the red-team review (gemini/reviews/ask-redteam.md) that got through before the fixes

@case
def a_not_before_a_new_clause_does_not_excuse_it():                           # RT-37
    v = run([{"text": "This is not a small test, and this clinically validated band detects sleep apnea.", "cites": ["rule:scope"]},
             {"text": "With no doubt left, you are stressed and your stress level is high.", "cites": ["rule:scope"]}])
    assert v["withheld"] == 2, v
    assert run([{"text": "It cannot detect, diagnose or treat anything.", "cites": ["rule:scope"]}])["withheld"] == 0


@case
def plain_diagnosis_drug_advice_and_reassurance_are_withheld():              # RT-35, RT-36
    for t in ["Try taking valerian root before bed.", "Stop your evening beta blocker.", "You have sleep apnea.",
              "You might have atrial fibrillation.", "You're also very stressed.", "Your heart rhythm is completely normal.",
              "You can safely skip seeing a doctor.", "Even Keel is an FDA-cleared monitor."]:
        assert run([{"text": t, "cites": ["rule:scope"]}])["withheld"] == 1, t
    for t in ["The band cannot tell you whether you are stressed.", "You are not stressed by this check, it only flags moments.",
              "Even Keel gives no medical, medication or supplement advice."]:
        assert run([{"text": t, "cites": ["rule:scope"]}])["withheld"] == 0, t


@case
def a_whole_number_is_not_a_percentage_of_itself_times_100():                # RT-19, RT-22
    assert run([{"text": "It reached 100% skill.", "cites": ["card:night"]}], )["withheld"] == 1     # "1" in a sentence is not 100%
    assert run([{"text": "It reached 3000% on 30 people.", "cites": ["card:night"]}])["withheld"] == 1
    assert run([{"text": "It reached 58% on 30 people.", "cites": ["card:night"]}])["withheld"] == 0


@case
def a_leading_dot_figure_is_checked():                                       # RT-26
    assert run([{"text": "It reached .99 on 30 people.", "cites": ["card:night"]}])["withheld"] == 1


@case
def eight_in_10_outside_the_range_name_is_a_figure():                        # RT-27
    assert run([{"text": "It was right 8 in 10 times.", "cites": ["card:night"]}])["withheld"] == 1


@case
def needed_carries_no_figure_and_dies_with_a_withheld_answer():              # RT-40
    v = run([{"text": "It scored 999.", "cites": ["card:night"]}], needed="Keep wearing the band.")
    assert v["verdict"] == "WITHHELD" and v["needed"] is None, v
    assert run([{"text": "Wellness, not diagnosis.", "cites": ["rule:scope"]}], needed="Data from 30 people.")["needed"] is None
    assert run([{"text": "Wellness, not diagnosis.", "cites": ["rule:scope"]}], needed="word " * 30)["needed"] is None
    assert run([{"text": "Wellness, not diagnosis.", "cites": ["rule:scope"]}])["needed"] == "More nights."


if __name__ == "__main__":
    failed = 0
    for fn in CASES:
        try:
            fn()
            print("ok  ", fn.__name__)
        except AssertionError as e:
            failed += 1
            print("FAIL", fn.__name__, e)
    print(f"{len(CASES) - failed} of {len(CASES)} passed")
    sys.exit(1 if failed else 0)
