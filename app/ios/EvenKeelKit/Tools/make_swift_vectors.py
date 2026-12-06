"""Generate the EvenKeelKit test vectors from the Python reference (features/python/sbfeatures).

Inputs are SYNTHETIC interval series only, from random.Random(18): no dataset, no band data, and no file is read
other than the sbfeatures package itself. Writes Tests/EvenKeelKitTests/Vectors/<name>.json (CONTRACTS 5.1).

Run on the Windows machine from the repository root:
    E:\\sensorbio\\research\\venv\\Scripts\\python.exe app\\ios\\EvenKeelKit\\Tools\\make_swift_vectors.py
Then check the feature files against the JavaScript port:
    node app\\ios\\EvenKeelKit\\Tools\\check_vectors_js.mjs
"""
import sys

sys.dont_write_bytecode = True  # never leave __pycache__ inside features/

import json
import math
import random
from pathlib import Path

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[4] / "features" / "python"))

import numpy as np  # noqa: E402
import sbfeatures as sb  # noqa: E402

OUT = HERE.parents[1] / "Tests" / "EvenKeelKitTests" / "Vectors"
SEED = 18
rng = random.Random(SEED)

T0_MS = 1796580000000  # a fixed Unix ms start for the engine cases (6 Dec 2026)
RHYTHM_LINE = sb.THRESHOLD_1IN2000_DEV_BAND


# ----------------------------------------------------------------------------------------------------------------
# Synthetic interval series
# ----------------------------------------------------------------------------------------------------------------

def synth(dur_s, hr, swing=0.0, breath_bpm=None, noise=0.0, rounding="int", phase=None):
    """Beat by beat: rr = 60000/hr + swing*sin(2*pi*f*t + phase) + gauss(0, noise), t advancing by each interval.
    breath_bpm is the breathing rate in breaths a minute (f = breath_bpm / 60 Hz); None means no breathing swing.
    rounding: "int" (whole ms, like the band), ("quantum", q) (multiples of q ms, many ties), ("dec", d) (d decimals)
    or None (full float)."""
    f = 0.0 if breath_bpm is None else breath_bpm / 60.0
    ph = rng.uniform(0.0, 2.0 * math.pi) if phase is None else phase
    t, out = 0.0, []
    while t < dur_s:
        rr = 60000.0 / hr + swing * math.sin(2.0 * math.pi * f * t + ph)
        if noise > 0:
            rr += rng.gauss(0.0, noise)
        if rounding == "int":
            rr = float(round(rr))
        elif isinstance(rounding, tuple) and rounding[0] == "quantum":
            rr = float(round(rr / rounding[1]) * rounding[1])
        elif isinstance(rounding, tuple) and rounding[0] == "dec":
            rr = round(rr, rounding[1])
        out.append(float(rr))
        t += rr / 1000.0
    return out


def ectopic(rr, at):
    """A premature beat followed by a compensatory pause at each index in `at` (an ectopic pair)."""
    rr = list(rr)
    for i in at:
        rr[i] = float(round(rr[i] * 0.62))
        rr[i + 1] = float(round(rr[i + 1] * 1.38))
    return rr


def with_gap(rr, at, gap_ms=2500.0):
    """Insert one long interval (a missed stretch of beats)."""
    return list(rr[:at]) + [float(gap_ms)] + list(rr[at:])


def uniform_rr(n, lo=400.0, hi=1200.0):
    return [float(round(rng.uniform(lo, hi))) for _ in range(n)]


# ----------------------------------------------------------------------------------------------------------------
# Output
# ----------------------------------------------------------------------------------------------------------------

def clean(x):
    """numpy scalars to Python, tuples to lists; NaN or infinity is an error (allow_nan=False)."""
    if isinstance(x, dict):
        return {str(k): clean(v) for k, v in x.items()}
    if isinstance(x, (list, tuple, np.ndarray)):
        return [clean(v) for v in x]
    if isinstance(x, (bool, np.bool_)):
        return bool(x)
    if isinstance(x, (int, np.integer)):
        return int(x)
    if isinstance(x, (float, np.floating)):
        return float(x)
    return x


def dump(function, cases, minimum):
    names = [c["name"] for c in cases]
    assert len(names) == len(set(names)), f"{function}: duplicate case names"
    assert len(cases) >= minimum, f"{function}: {len(cases)} cases, need {minimum}"
    path = OUT / f"{function}.json"
    head = '{"function": %s, "generated_by": "make_swift_vectors.py", "seed": %d,\n "cases": [\n' % (
        json.dumps(function), SEED)
    body = ",\n".join("  " + json.dumps(clean(c), allow_nan=False) for c in cases)
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(head + body + "\n ]}\n")
    with open(path, encoding="utf-8") as fh:  # what we wrote must parse
        assert len(json.load(fh)["cases"]) == len(cases)
    print(f"{path.name}: {len(cases)} cases")
    return len(cases)


# ----------------------------------------------------------------------------------------------------------------
# U-F1 pacer_score
# ----------------------------------------------------------------------------------------------------------------

def pacer_score_cases():
    cases = []

    def add(name, rr, bpm):
        cases.append({"name": name, "args": [rr, float(bpm)], "expected": sb.pacer_score(rr, bpm)})

    # 30 s windows, heart rate 48 to 105, breathing at 6 (pacer 6), 5, 7, 10, 15 and none
    for hr in (48, 60, 72, 90, 105):
        for breath, swing in ((6, 50), (6, 20), (5, 40), (7, 40), (10, 30), (15, 25), (None, 0)):
            noise = rng.uniform(5.0, 30.0)
            tag = "none" if breath is None else f"b{breath}"
            add(f"w30_hr{hr}_{tag}_swing{swing}_noise{noise:.0f}", synth(30, hr, swing, breath, noise), 6.0)
    # swing 0 to 80 ms at the pacer rate
    for swing in (0, 10, 30, 60, 80):
        add(f"w30_hr66_b6_swing{swing}_noise8", synth(30, 66, swing, 6, 8.0), 6.0)
    # windows of 15, 20 and 45 s, paced and free
    for w in (15, 20, 45):
        add(f"w{w}_hr64_b6_swing50", synth(w, 64, 50, 6, 10.0), 6.0)
        add(f"w{w}_hr70_b13_swing25", synth(w, 70, 25, 13, 10.0), 6.0)
    # pacer at 5 and at 10 a minute
    add("pacer5_hr62_b5_swing50", synth(30, 62, 50, 5, 10.0), 5.0)
    add("pacer5_hr62_b12_swing30", synth(30, 62, 30, 12, 10.0), 5.0)
    add("pacer10_hr75_b10_swing35", synth(30, 75, 35, 10, 8.0), 10.0)
    add("pacer10_hr75_b6_swing50", synth(30, 75, 50, 6, 8.0), 10.0)
    # edge cases
    add("five_intervals", [1000.0, 980.0, 1010.0, 990.0, 1005.0], 6.0)
    add("empty", [], 6.0)
    add("six_intervals", [1000.0, 960.0, 1030.0, 990.0, 1012.0, 975.0], 6.0)
    add("all_equal", [900.0] * 33, 6.0)
    add("seven_two_outliers_left_five", [1000.0, 1004.0, 2500.0, 996.0, 300.0, 1002.0, 998.0], 6.0)
    rr = synth(30, 60, 50, 6, 10.0)
    rr[12] = rr[12] * 2.0  # one doubled interval (a missed beat): dropped by the filter, still counted in t
    add("one_doubled_interval", rr, 6.0)
    rr = synth(30, 60, 50, 6, 10.0)
    rr[9] = float(round(rr[9] / 2.0))  # one halved interval
    add("one_halved_interval", rr, 6.0)
    add("non_integer_3dp_b6", synth(30, 63, 45, 6, 12.0, rounding=("dec", 3)), 6.0)
    add("non_integer_1dp_b11", synth(30, 77, 25, 11, 12.0, rounding=("dec", 1)), 6.0)
    add("non_integer_float_b6", synth(30, 58, 55, 6, 6.0, rounding=None), 6.0)
    add("pacer_non_integer_rate", synth(30, 66, 45, 5.5, 8.0), 5.5)
    add("ties_quantum8_b6", synth(30, 60, 50, 6, 10.0, rounding=("quantum", 8)), 6.0)
    add("ectopic_pair_b6", ectopic(synth(30, 64, 50, 6, 8.0), [14]), 6.0)
    add("gap_2500_b6", with_gap(synth(30, 64, 50, 6, 8.0), 10), 6.0)
    add("hr48_b6_swing80_noise30", synth(30, 48, 80, 6, 30.0), 6.0)
    return cases


# ----------------------------------------------------------------------------------------------------------------
# U-F2 pacer_session
# ----------------------------------------------------------------------------------------------------------------

def paced_window():
    return synth(30, rng.uniform(58, 72), 70, 6, 8.0)


def free_window():
    return synth(30, rng.uniform(62, 80), 25, rng.choice((11, 13, 15, 17)), 10.0)


def pacer_session_cases():
    cases = []

    def add(name, windows, min_pass):
        cases.append({"name": name, "args": [windows, 6.0, 30, min_pass],
                      "expected": sb.pacer_session(windows, 6.0, 30, min_pass)})

    for n_pass in range(7):
        kinds = [True] * n_pass + [False] * (6 - n_pass)
        rng.shuffle(kinds)
        windows = [paced_window() if k else free_window() for k in kinds]
        add(f"six_windows_{n_pass}_paced_min4", windows, 4)
        if n_pass in (3, 4):
            add(f"six_windows_{n_pass}_paced_min3", windows, 3)
    windows = [paced_window() for _ in range(5)] + [[]]
    add("one_empty_window_min4", windows, 4)
    add("one_empty_window_min3", windows, 3)
    windows = [paced_window(), [], [], paced_window(), paced_window(), [1000.0, 990.0]]
    add("two_empty_one_short_min3", windows, 3)
    return cases


# ----------------------------------------------------------------------------------------------------------------
# U-F3 breath_rate
# ----------------------------------------------------------------------------------------------------------------

def breath_rate_cases():
    cases = []

    def add(name, rr):
        cases.append({"name": name, "args": [rr], "expected": sb.breath_rate(rr)})

    # 45 s bursts breathing 4 to 25 a minute
    for b in (4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 25):
        hr = rng.uniform(55, 85)
        add(f"b{b}_hr{hr:.0f}_swing40", synth(45, hr, 40, b, 6.0))
    for b in (4.5, 6, 8.5, 11, 13, 15, 19, 24):
        hr = rng.uniform(50, 100)
        swing = rng.uniform(10, 70)
        noise = rng.uniform(4, 20)
        add(f"b{b}_hr{hr:.0f}_swing{swing:.0f}_noise{noise:.0f}", synth(45, hr, swing, b, noise))
    # edge cases: null
    add("seven_usable_beats", [2500.0] * 12 + [1000.0, 990.0, 1010.0, 1005.0, 995.0, 1000.0, 1002.0])
    add("span_15s", synth(16, 60, 30, 6, 5.0))
    add("eight_beats_span_under_20s", [2100.0] * 8)
    add("empty", [])
    # ectopic pairs, a 2.5 s gap, very flat series, ties
    add("ectopic_one_pair_b6", ectopic(synth(45, 62, 40, 6, 6.0), [20]))
    add("ectopic_three_pairs_b12", ectopic(synth(45, 70, 30, 12, 6.0), [8, 22, 35]))
    add("ectopic_pair_at_start_b9", ectopic(synth(45, 66, 35, 9, 6.0), [0]))
    add("gap_2500_b6", with_gap(synth(45, 64, 40, 6, 6.0), 18))
    add("gap_2500_b15", with_gap(synth(45, 72, 25, 15, 6.0), 30))
    add("very_flat_swing2", synth(45, 60, 2, 6, 0.0))
    add("very_flat_noise1", synth(45, 70, 0, None, 1.0))
    add("ties_quantum8_b10", synth(45, 68, 30, 10, 8.0, rounding=("quantum", 8)))
    add("non_integer_3dp_b7", synth(45, 61, 45, 7, 8.0, rounding=("dec", 3)))
    add("slow_hr_45_b5", synth(45, 45, 60, 5, 8.0))
    add("fast_hr_110_b20", synth(45, 110, 15, 20, 4.0))
    add("random_uniform", uniform_rr(55))
    add("b3_very_slow_breathing", synth(45, 62, 60, 3, 6.0))
    add("b32_fast_breathing", synth(45, 90, 15, 32, 3.0))
    add("b6_float_intervals", synth(45, 59, 50, 6, 7.0, rounding=None))
    add("span_exactly_about_20s", synth(21.5, 60, 40, 9, 5.0))
    add("minimum_8_beats_over_20s", [1000.0, 1000.0] + [2150.0, 2190.0, 2170.0, 2180.0, 2160.0, 2175.0, 2185.0,
                                                          2165.0, 2178.0, 2172.0])
    return cases


# ----------------------------------------------------------------------------------------------------------------
# U-F4 rhythm_score
# ----------------------------------------------------------------------------------------------------------------

def rhythm_score_cases():
    cases = []

    def add(name, rr):
        cases.append({"name": name, "args": [rr], "expected": sb.rhythm_score(rr)})

    for hr in (50, 62, 75, 90, 110):
        add(f"steady_hr{hr}_noise5", synth(45, hr, 0, None, 5.0))
    for hr, b, swing in ((60, 6, 60), (70, 12, 35), (55, 5, 80), (85, 15, 20), (65, 9, 45)):
        add(f"breathing_hr{hr}_b{b}_swing{swing}", synth(45, hr, swing, b, 6.0))
    for i in range(8):
        add(f"uniform_400_1200_{i}", uniform_rr(rng.randint(30, 80)))
    for long_ms, short_ms in ((1100, 700), (900, 850), (1300, 500), (1000, 400)):
        add(f"alternating_{long_ms}_{short_ms}", [float(long_ms if i % 2 == 0 else short_ms) for i in range(50)])
    # differences exactly on bin edges: median 1000 ms, steps of +-100 ms (d = +-0.1) and +-600 ms (d = +-0.6)
    add("edges_pm01", [1000.0, 1100.0, 1000.0, 900.0, 1000.0, 1100.0, 1000.0, 900.0, 1000.0, 1000.0, 1000.0])
    add("edges_pm06", [1000.0, 1600.0, 1000.0, 400.0, 1000.0, 1600.0, 1000.0, 1000.0, 1000.0])
    add("edges_mixed", [1000.0, 1100.0, 1000.0, 1600.0, 1000.0, 400.0, 1000.0, 900.0, 1000.0, 1200.0, 1000.0,
                        800.0, 1000.0, 1300.0, 1000.0, 700.0, 1000.0])
    add("clipped_beyond_06", [1000.0, 1800.0, 1000.0, 300.0, 1000.0, 1000.0, 1000.0])
    add("edges_median_800", [800.0, 880.0, 800.0, 720.0, 800.0, 1280.0, 800.0, 320.0, 800.0, 800.0])
    add("two_intervals", [1000.0, 1100.0])
    add("one_interval", [1000.0])
    add("empty", [])
    for q in (8, 10, 40):
        add(f"ties_quantum{q}", synth(45, 72, 20, 10, 15.0, rounding=("quantum", q)))
    add("ties_integer_steady", synth(45, 60, 0, None, 1.0))
    add("ties_integer_constant", [857.0] * 50)
    add("non_integer_3dp", synth(45, 66, 30, 7, 20.0, rounding=("dec", 3)))
    add("ectopic_pairs", ectopic(synth(45, 70, 20, 10, 5.0), [5, 15, 30]))
    add("mixed_random_and_steady", synth(20, 65, 0, None, 4.0) + uniform_rr(25))
    add("uniform_300_2000", uniform_rr(60, 300.0, 2000.0))
    add("uniform_float", [rng.uniform(400.0, 1200.0) for _ in range(45)])
    add("gap_2500_steady", with_gap(synth(45, 62, 10, 8, 5.0), 20))
    add("even_count_median", [800.0, 1000.0, 900.0, 1100.0, 950.0, 1050.0])
    return cases


# ----------------------------------------------------------------------------------------------------------------
# U-F5 arousal_step_scores
# ----------------------------------------------------------------------------------------------------------------

def burst(hr, n=None, noise=12.0):
    rr = synth(45, hr, rng.uniform(10, 40), rng.uniform(5, 15), noise)
    return rr if n is None else rr[:n]


def arousal_cases():
    cases = []

    def add(name, times, bursts, moving, variant):
        cases.append({"name": f"{name}_{variant}", "args": [times, bursts, moving, variant],
                      "expected": sb.arousal_step_scores(times, bursts, moving, variant)})

    scenarios = []
    times = [0.0, 300.0, 600.0, 900.0, 1200.0, 1500.0]
    scenarios.append(("sorted_rising", times, [burst(h) for h in (58, 60, 66, 78, 95, 70)], None))
    times = [900.0, 0.0, 1500.0, 300.0, 1200.0, 600.0]
    scenarios.append(("unsorted", times, [burst(h) for h in (80, 60, 64, 61, 90, 70)], None))
    times = [0.0, 300.0, 300.0, 600.0, 600.0, 900.0]
    scenarios.append(("equal_times", times, [burst(h) for h in (60, 72, 65, 66, 85, 62)], None))
    times = [0.0, 400.0, 1700.0, 2000.0, 4000.0, 4300.0]
    scenarios.append(("gap_over_1200", times, [burst(h) for h in (60, 64, 85, 70, 92, 61)], None))
    times = [0.0, 300.0, 600.0, 900.0, 1200.0, 1500.0, 1800.0]
    scenarios.append(("moving_flags", times, [burst(h) for h in (60, 90, 95, 62, 88, 66, 70)],
                      [False, True, True, False, True, False, False]))
    times = [0.0, 300.0, 600.0, 900.0]
    scenarios.append(("burst_of_3_intervals", times, [burst(62), burst(80, n=3), burst(64), burst(90, n=3)], None))
    times = [0.0, 700.0, 1400.0, 2200.0, 2900.0, 3000.0]
    scenarios.append(("chain_over_720", times, [burst(h) for h in (60, 66, 72, 85, 63, 64)], None))
    for name, times, bursts, moving in scenarios:
        for variant in ("temporal", "freeform"):
            add(name, times, bursts, moving, variant)
    add("single_burst", [100.0], [burst(70)], None, "temporal")
    add("single_burst", [100.0], [burst(70)], None, "freeform")
    add("empty", [], [], None, "temporal")
    add("empty", [], [], None, "freeform")
    return cases


# ----------------------------------------------------------------------------------------------------------------
# U-F6 personal_baseline
# ----------------------------------------------------------------------------------------------------------------

def night(hr=True, hrv=True, score=True, hours=True, hours_value=None):
    return {
        "resting_hr": round(rng.uniform(46, 62), 2) if hr else None,
        "resting_hrv": round(rng.uniform(35, 95), 1) if hrv else None,
        "sleep_score": float(rng.randint(60, 98)) if score else None,
        "hours_asleep": (hours_value if hours_value is not None else round(rng.uniform(5.0, 8.5), 2)) if hours else None,
    }


def baseline_cases():
    cases = []

    def add(name, nights, tonight):
        cases.append({"name": name, "args": [nights, tonight], "expected": sb.personal_baseline(nights, tonight)})

    add("zero_nights_no_hours", [], None)
    add("zero_nights_hours_6_5", [], 6.5)
    one = [night()]
    add("one_night_no_hours", one, None)
    add("one_night_hours_6", one, 6.0)
    two = [night(), night()]
    add("two_nights_no_hours", two, None)
    add("two_nights_hours_7_5_capped", two, 7.5)
    ten = [night() for _ in range(10)]
    add("ten_nights_no_hours", ten, None)
    add("ten_nights_hours_5_25", ten, 5.25)
    add("ten_nights_hours_9_capped", ten, 9.0)
    missing = [night(), night(hr=False), night(hrv=False), night(score=False), night(hours=False),
               night(hr=False, hrv=False), night(), night(hours=False), night()]
    add("missing_values_no_hours", missing, None)
    add("missing_values_hours_6_75", missing, 6.75)
    above7 = [night(hours_value=h) for h in (7.0, 7.5, 8.25, 9.0, 6.0, 10.5)]
    add("hours_above_7_no_hours", above7, None)
    add("hours_above_7_hours_8", above7, 8.0)
    add("all_hours_missing_hours_7", [night(hours=False) for _ in range(4)], 7.0)
    add("absent_keys", [{"resting_hr": 55.0}, {"resting_hrv": 60.0, "hours_asleep": 7.0}, {}], 6.0)
    add("one_value_each_only", [night(hrv=False, score=False), night(hr=False, score=False)], None)
    return cases


# ----------------------------------------------------------------------------------------------------------------
# U-F7 cut_bursts
# ----------------------------------------------------------------------------------------------------------------

def cut_bursts_cases():
    cases = []

    def add(name, times, rr, gap=30.0):
        cases.append({"name": name, "args": [times, rr, gap], "expected": sb.cut_bursts(times, rr, gap)})

    add("gap_exactly_30_no_cut", [100.0, 101.0, 102.0, 132.0, 133.0], [1000.0, 1000.0, 990.0, 1010.0, 1005.0])
    add("gap_30_001_cut", [100.0, 101.0, 102.0, 132.001, 133.0], [1000.0, 1000.0, 990.0, 1010.0, 1005.0])
    add("duplicates", [10.0, 11.0, 11.0, 12.0, 12.0, 80.0, 80.0], [900.0, 910.0, 910.0, 905.0, 920.0, 880.0, 880.0])
    times = [500.5, 10.0, 12.25, 200.0, 11.0, 230.5, 199.0, 501.25, 260.0]
    rr = [870.0, 1000.0, 960.0, 1020.0, 1010.0, 990.0, 1005.0, 860.0, 975.0]
    add("unsorted", times, rr)
    add("empty", [], [])
    add("same_time_two_intervals", [5.0, 5.0, 6.0], [1000.0, 700.0, 950.0])
    add("gap_s_10", [0.0, 5.0, 15.0, 25.0, 25.5], [800.0, 810.0, 820.0, 830.0, 840.0], 10.0)
    return cases


# ----------------------------------------------------------------------------------------------------------------
# U-B1 breathe_session and U-H1 rhythm_session (CONTRACTS 6.3 and 6.4 written out; same rule as window() in
# webapp/build_state.py: start <= t < start + length and 300 <= rr <= 2000)
# ----------------------------------------------------------------------------------------------------------------

def window(beats, start_ms, length_ms):
    return [float(rr) for t, rr in beats if start_ms <= t < start_ms + length_ms and 300 <= rr <= 2000]


def beats_from(rr_list, first_ms):
    """Beat stamps: each interval ends at its beat, t_k = t_(k-1) + rr_k (integer ms)."""
    out, t = [], first_ms
    for rr in rr_list:
        t += int(rr)
        out.append([t, int(rr)])
    return out


def breathe_expected(t0, beats):
    wins = [window(beats, t0 + 30000 * k, 30000) for k in range(6)]
    res = sb.pacer_session(wins, 6.0, 30, 4)
    n_beats = [len(w) for w in wins]
    thin = sum(1 for n in n_beats if n < 15)
    verdict = "not_enough_signal" if thin >= 3 else ("following" if res["following"] else "not_following")
    return {"n_beats": n_beats, "scores": res["scores"], "passed": res["passed"], "n_pass": res["n_pass"],
            "following": res["following"], "verdict": verdict}


def breathe_cases():
    cases = []

    def add(name, beats, t0=T0_MS):
        cases.append({"name": name, "args": {"t0_ms": t0, "pacer_bpm": 6.0, "beats": beats},
                      "expected": breathe_expected(t0, beats)})

    add("paced6_big_swing", beats_from(synth(182, 62, 90, 6, 8.0), T0_MS))
    add("free14", beats_from(synth(182, 70, 30, 14, 8.0), T0_MS))
    add("paced5", beats_from(synth(182, 64, 70, 5, 8.0), T0_MS))
    b = beats_from(synth(182, 62, 90, 6, 8.0), T0_MS)
    add("three_empty_windows", [x for x in b if not (T0_MS + 30000 <= x[0] < T0_MS + 120000)])
    b = beats_from(synth(182, 62, 90, 6, 8.0), T0_MS)
    add("two_empty_windows", [x for x in b if not (T0_MS + 60000 <= x[0] < T0_MS + 120000)])
    add("beats_before_and_after", beats_from(synth(225, 60, 85, 6, 8.0), T0_MS - 20000))
    b = beats_from(synth(200, 61, 85, 6, 8.0), T0_MS - 5000)
    j = next(i for i, x in enumerate(b) if x[0] >= T0_MS + 30000)
    t0 = b[j][0] - 30000  # move t0 so that beat j lies exactly on the boundary of windows 0 and 1
    add("beat_on_boundary", b, t0)
    rr = synth(182, 63, 85, 6, 8.0)
    rr[20], rr[80], rr[140] = 250.0, 2100.0, 250.0
    add("outliers_250_2100", beats_from(rr, T0_MS))
    add("steady_no_swing", beats_from(synth(182, 66, 0, None, 6.0), T0_MS))
    add("empty", [])
    return cases


def rhythm_expected(t0, beats):
    wins = [window(beats, t0 + 45000 * k, 45000) for k in range(4)]
    n_beats = [len(w) for w in wins]
    scores = [sb.rhythm_score(w) if len(w) >= 20 else None for w in wins]
    breath = [sb.breath_rate(w) if len(w) >= 20 else None for w in wins]
    scored = [s for s in scores if s is not None]
    n_over = sum(1 for s in scored if s > RHYTHM_LINE)
    median = float(np.median(scored)) if scored else None
    if len(scored) < 3:
        verdict = "not_enough_signal"
    elif n_over >= 2:
        verdict = "candidate"
    elif n_over == 1:
        verdict = "single_reading"
    else:
        verdict = "no_candidate"
    return {"n_beats": n_beats, "scores": scores, "breath_per_45s": breath, "n_over": n_over, "median": median,
            "verdict": verdict}


def random_45s():
    out, t = [], 0.0
    while t < 45.0:
        v = float(round(rng.uniform(400, 1200)))
        out.append(v)
        t += v / 1000.0
    return out


def near_line_burst(below):
    """Search seeded random bursts for one scoring just under (below=True) or just over the 2.26353 line.
    A histogram entropy cannot be made to equal 2.26353 exactly, so this is the nearest testable stand-in."""
    best, best_rr = None, None
    for _ in range(4000):
        mix = rng.uniform(0.0, 1.0)
        rr, total = [], 0.0
        while True:
            v = float(round(rng.uniform(450, 1150))) if rng.random() < mix else float(round(rng.gauss(850, 30)))
            if total + v > 42900.0:
                break
            rr.append(v)
            total += v
        s = sb.rhythm_score(rr)
        d = (RHYTHM_LINE - s) if below else (s - RHYTHM_LINE)
        if d > 0 and (best is None or d < best):
            best, best_rr = d, rr
    # Pad to exactly 45 s with one interval over 2000 ms: its beat lands on the next window's start and is
    # excluded there by the 300...2000 filter, so each window scores exactly the searched intervals.
    return best_rr + [45000.0 - sum(best_rr)]


def rhythm_cases():
    cases = []

    def add(name, beats, t0=T0_MS):
        cases.append({"name": name, "args": {"t0_ms": t0, "beats": beats}, "expected": rhythm_expected(t0, beats)})

    def segs(parts, first_ms=T0_MS):
        rr = []
        for p in parts:
            rr += p
        return beats_from(rr, first_ms)

    steady = lambda: synth(45, 66, 15, 10, 6.0)  # noqa: E731
    add("steady", segs([steady() for _ in range(4)] + [synth(3, 66, 0, None, 3.0)]))
    add("random_all", segs([random_45s() for _ in range(4)] + [synth(3, 66, 0, None, 3.0)]))
    add("one_random_reading", segs([steady(), random_45s(), steady(), steady(), synth(3, 66, 0, None, 3.0)]))
    add("two_random_readings", segs([random_45s(), steady(), random_45s(), steady(), synth(3, 66, 0, None, 3.0)]))
    # two readings with 19 usable intervals only: keep the first 19 of bursts 1 and 2, pad with silence
    parts = [steady(), synth(45, 66, 15, 10, 6.0), synth(45, 66, 15, 10, 6.0), steady()]
    b = segs(parts + [synth(3, 66, 0, None, 3.0)])
    keep, counts = [], [0, 0, 0, 0]
    for x in b:
        k = (x[0] - T0_MS) // 45000
        if k in (1, 2):
            counts[k] += 1
            if counts[k] > 19:
                continue
        keep.append(x)
    add("two_readings_19_beats", keep)
    # exactly 20 usable intervals in every reading (the minimum that is scored)
    keep, counts = [], [0, 0, 0, 0]
    for x in segs([steady() for _ in range(4)] + [synth(3, 66, 0, None, 3.0)]):
        k = (x[0] - T0_MS) // 45000
        if 0 <= k < 4:
            counts[k] += 1
            if counts[k] > 20:
                continue
        keep.append(x)
    add("exactly_20_beats_each", keep)
    add("before_and_after_ignored", segs([synth(10, 60, 0, None, 4.0)] + [random_45s() for _ in range(4)] +
                                         [synth(20, 60, 0, None, 4.0)], T0_MS - 10000))
    rr = []
    for p in [steady() for _ in range(4)] + [synth(3, 66, 0, None, 3.0)]:
        rr += p
    rr[10], rr[60], rr[120] = 250.0, 2100.0, 250.0
    add("outliers_250_2100", beats_from(rr, T0_MS))
    # 2.26353 itself cannot be hit by a histogram entropy; these readings sit as close under and over it as a
    # seeded search finds (each reading aligned to its 45 s window).
    add("just_under_the_line", segs([near_line_burst(True) for _ in range(4)]))
    add("just_over_the_line_x2", segs([near_line_burst(False), near_line_burst(True), near_line_burst(False),
                                       near_line_burst(True)]))
    add("empty", [])
    return cases


def main():
    np.seterr(all="ignore")  # rhythm_score of 0 or 1 interval divides by zero in numpy; the result is still 0
    import warnings
    warnings.simplefilter("ignore", RuntimeWarning)
    OUT.mkdir(parents=True, exist_ok=True)
    dump("pacer_score", pacer_score_cases(), 60)
    dump("pacer_session", pacer_session_cases(), 10)
    dump("breath_rate", breath_rate_cases(), 40)
    dump("rhythm_score", rhythm_score_cases(), 40)
    dump("arousal_step_scores", arousal_cases(), 12)
    dump("personal_baseline", baseline_cases(), 12)
    dump("cut_bursts", cut_bursts_cases(), 3)
    dump("breathe_session", breathe_cases(), 8)
    dump("rhythm_session", rhythm_cases(), 8)


if __name__ == "__main__":
    main()
