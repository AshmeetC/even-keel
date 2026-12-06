"""Unit tests for sbfeatures.nightly on synthetic inputs only (no band data is read).

    E:\\sensorbio\\research\\venv\\Scripts\\python.exe tests\\test_nightly.py        (or: pytest tests\\test_nightly.py)
"""
import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "python"))
from sbfeatures import nightly as N  # noqa: E402

H = 3600.0
T0 = 1_796_000_000.0          # an arbitrary evening, seconds


def burst(t0, rr_list):
    """One burst: beat times and intervals, first beat at t0."""
    rr = np.asarray(rr_list, dtype=float)
    t = t0 + np.concatenate([[0.0], np.cumsum(rr[1:]) / 1000.0])
    return t, rr


def stream(start, hours, hr_at, every_s=120.0, wobble_ms=0.0, burst_s=45.0):
    """Bursts every `every_s` for `hours`; heart rate hr_at(hours since start); intervals alternate +-wobble."""
    T, V = [], []
    for k in range(int(hours * H / every_s)):
        t0 = start + k * every_s
        rr0 = 60000.0 / hr_at((t0 - start) / H)
        n = int(burst_s * 1000.0 / rr0) + 3
        rr = rr0 + wobble_ms * np.where(np.arange(n) % 2 == 0, 1.0, -1.0)
        t, v = burst(t0, rr)
        T.append(t)
        V.append(v)
    return np.concatenate(T), np.concatenate(V)


# ------------------------------------------------------------------ readings
def test_reading_matches_build_state_rule():
    # 60 intervals of 1000 ms: only those inside the first 45 s (from onset = first beat - first interval) count
    t, v = burst(T0, [1000.0] * 60)
    R = N.prepare_readings(t, v)
    assert len(R["t_s"]) == 1 and R["t_s"][0] == T0
    assert R["n_beats"][0] == 44                      # beats at 0..43 s after t0 are < onset + 45 = t0 + 44
    assert abs(R["hr_bpm"][0] - 60.0) < 1e-9
    assert abs(R["rmssd_ms"][0]) < 1e-9
    # out-of-range intervals are dropped; a burst with fewer than 20 left gives no reading
    t, v = burst(T0, [1000.0] * 15 + [2500.0] * 3)
    assert len(N.prepare_readings(t, v)["t_s"]) == 0
    # a gap of more than 30 s starts a new burst; exact duplicate rows are ignored
    t1, v1 = burst(T0, [800.0] * 40)
    t2, v2 = burst(T0 + 100.0, [1200.0] * 40)
    R = N.prepare_readings(np.concatenate([t2, t1, t1]), np.concatenate([v2, v1, v1]))
    assert len(R["t_s"]) == 2 and list(np.round(R["hr_bpm"], 6)) == [75.0, 50.0]


def test_rmssd_known_value_and_artifacts():
    rr = [1000.0 + (20.0 if i % 2 == 0 else -20.0) for i in range(40)]        # differences of +-40 ms
    t, v = burst(T0, rr)
    assert abs(N.prepare_readings(t, v)["rmssd_ms"][0] - 40.0) < 1e-9
    # one missed beat (a doubled interval) must not change the answer: it is left out, not averaged in
    rr2 = list(rr)
    rr2[20] = 2000.0
    t, v = burst(T0, rr2)
    assert abs(N.prepare_readings(t, v)["rmssd_ms"][0] - 40.0) < 1e-9
    # a hole in the beat times (beats lost, intervals look fine) breaks the pair across the hole only
    t, v = burst(T0, rr)
    t[25:] += 3.0
    assert abs(N.prepare_readings(t, v)["rmssd_ms"][0] - 40.0) < 1e-9
    # every other beat lost throughout: the reading keeps its heart rate but has no RMSSD rather than a wrong one
    t, v = burst(T0, rr)
    t = T0 + (t - T0) * 2.0
    R = N.prepare_readings(t, v)
    assert len(R["t_s"]) == 1 and math.isnan(R["rmssd_ms"][0]) and abs(R["hr_bpm"][0] - 60.0) < 1.5


# ------------------------------------------------------------------ matched window
def falling(h):
    """Heart rate that keeps falling until 6 h into the night (the shape that makes a whole-night figure
    depend on how long the night was)."""
    return 64.0 - 2.0 * min(h, 6.0)


def test_matched_window_is_the_same_on_short_and_long_nights():
    long_t, long_v = stream(T0, 8.0, falling, wobble_ms=15.0)
    short_t, short_v = stream(T0, 4.5, falling, wobble_ms=15.0)
    a = N.matched_window_night(long_t, long_v, T0, T0 + 8.0 * H)
    b = N.matched_window_night(short_t, short_v, T0, T0 + 4.5 * H)
    assert a["reason"] is None and b["reason"] is None
    assert a["hr_bpm"] == b["hr_bpm"] and a["rmssd_ms"] == b["rmssd_ms"]
    assert a["n_readings"] == b["n_readings"] == 105            # 3.5 h of bursts every 2 minutes
    assert a["window_h"] == [0.5, 4.0]
    assert abs(a["hr_bpm"] - falling(2.25)) < 1.0               # the middle of the window (+-15 ms wobble)
    assert abs(a["rmssd_ms"] - 30.0) < 1e-6
    # whereas a whole-night figure moves with night length (this is the artefact being avoided)
    whole = lambda t, v: float(np.min(N.prepare_readings(t, v)["hr_bpm"]))
    assert whole(short_t, short_v) - whole(long_t, long_v) > 2.5
    # only readings inside the window are used: change the heart rate outside it and nothing moves
    odd_t, odd_v = stream(T0, 8.0, lambda h: falling(h) if 0.5 <= h < 4.0 else 120.0, wobble_ms=15.0)
    assert N.matched_window_night(odd_t, odd_v, T0, T0 + 8.0 * H)["hr_bpm"] == a["hr_bpm"]


def test_matched_window_refuses_short_or_sparse_nights():
    t, v = stream(T0, 3.9, falling)
    r = N.matched_window_night(t, v, T0, T0 + 3.9 * H)
    assert r["hr_bpm"] is None and r["rmssd_ms"] is None and "shorter than 4 h" in r["reason"]
    # long enough, but the band recorded only the first hour and a half
    t, v = stream(T0, 1.5, falling)
    r = N.matched_window_night(t, v, T0, T0 + 7.0 * H)
    assert r["hr_bpm"] is None and "too few readings" in r["reason"] and r["n_readings"] == 30
    # long enough, but only a handful of readings
    t, v = stream(T0, 7.0, falling, every_s=1800.0)
    r = N.matched_window_night(t, v, T0, T0 + 7.0 * H)
    assert r["hr_bpm"] is None and r["n_readings"] == 7
    assert N.matched_window_night([], [], T0, T0 + 7.0 * H)["hr_bpm"] is None
    assert N.matched_window_night(t, v, None, None)["reason"] == "no sleep window for this night"
    # the keep mask (band worn) removes readings
    R = N.prepare_readings(*stream(T0, 8.0, falling))
    r = N.matched_window_from_readings(R["t_s"], R["hr_bpm"], R["rmssd_ms"], T0, T0 + 8 * H, keep=np.zeros(len(R["t_s"]), bool))
    assert r["hr_bpm"] is None and r["n_readings"] == 0


def test_every_missing_number_has_a_reason_and_a_repeated_session_counts_once():
    # (added by the verifier) heart rate scored, but no reading has a usable RMSSD: rmssd gets its own reason
    t = [T0 + 1900.0 + 100.0 * i for i in range(120)]
    r = N.matched_window_from_readings(t, [60.0] * 120, [float("nan")] * 120, T0, T0 + 8 * H)
    assert r["hr_bpm"] == 60.0 and r["reason"] is None
    assert r["rmssd_ms"] is None and "needs 20" in r["rmssd_reason"]
    # when the whole night is refused, both reasons are filled; when everything is scored, both are None
    r = N.matched_window_night([], [], T0, T0 + 3.0 * H)
    assert r["reason"] and r["rmssd_reason"] == r["reason"]
    full = N.matched_window_night(*stream(T0, 8.0, falling, wobble_ms=15.0), T0, T0 + 8.0 * H)
    assert full["reason"] is None and full["rmssd_reason"] is None and full["rmssd_ms"] is not None
    # a night's rolling debt is None with a reason until its 7 days hold 5 recorded nights
    six = N.sleep_regularity([night(d, 23.0, 6.0) for d in range(10)])
    assert six["nights"][3]["debt_7d_h"] is None and "has 4" in six["nights"][3]["debt_reason"]
    assert six["nights"][4]["debt_7d_h"] == 5.0 and six["nights"][4]["debt_reason"] is None
    # the same sleep reported twice with a slightly different start is counted once in the hours asleep
    twice = [night(d, 23.0, 8.0) for d in range(8)] + [night(d, 23.0 + 1 / 60.0, 8.0 - 1 / 60.0) for d in range(8)]
    r = N.sleep_regularity(twice)
    assert r["sleep_debt"]["mean_asleep_h"] == 8.0 and r["sleep_debt"]["nights"] == 7 and r["mid_sleep"]["nights"] == 8
    # a malformed session is skipped, not a crash
    assert N.sleep_regularity([(T0,), {"start_s": None, "end_s": 5.0}])["sri"]["reason"] == "no sleep sessions recorded"


def test_dip_percent():
    assert N.dip_percent(60.0, 80.0) == 25.0
    assert N.dip_percent(80.0, 80.0) == 0.0
    assert N.dip_percent(88.0, 80.0) == -10.0
    for bad in [(None, 80), (60, None), (60, 0), (0, 80), (float("nan"), 80), ("x", 80)]:
        assert N.dip_percent(*bad) is None


# ------------------------------------------------------------------ sleep regularity
MON = 1_796_601_600.0         # 2026-12-07 00:00:00 UTC, a Monday
assert (int(MON) // 86400 + 3) % 7 == 0


def night(day, bed_h, hours, tz_min=0, asleep_h=None):
    """A session starting bed_h hours after midnight (UTC + tz) of day `day` (0 = Monday 2026-12-07)."""
    a = MON + day * 86400.0 + bed_h * H - tz_min * 60.0
    d = {"start_s": a, "end_s": a + hours * H, "tz_offset_min": tz_min}
    if asleep_h is not None:
        d["asleep_h"] = asleep_h
    return d


def test_sri_perfectly_regular_and_opposite():
    reg = [night(d, 23.0, 8.0) for d in range(10)]
    r = N.sleep_regularity(reg)
    assert r["sri"]["value"] == 100.0 and r["sri"]["day_pairs"] == 9 and r["sri"]["reason"] is None
    assert r["mid_sleep"]["value_h"] == 3.0 and r["mid_sleep"]["clock"] == "03:00" and r["mid_sleep"]["nights"] == 10
    assert r["sleep_debt"]["value_h"] == 0.0 and r["sleep_debt"]["nights"] == 7
    # sleeping in opposite halves of the day on alternate days: never in the same state 24 h apart
    opp = [night(d, 12.0 if d % 2 == 0 else 24.0, 12.0) for d in range(10)]
    assert N.sleep_regularity(opp)["sri"]["value"] == -100.0
    # an irregular schedule scores below a regular one, and a known shift gives a known value
    shifted = [night(d, 23.0 + (2.0 if d % 2 else 0.0), 8.0) for d in range(10)]
    v = N.sleep_regularity(shifted)["sri"]["value"]
    # 2 h of mismatch at each end of the night in every pair -> 240 of 1440 minutes disagree -> about 66.7
    # (the first and last half-days are only partly recorded, which moves the share a little)
    assert 64.0 < v < 69.0
    # the local clock comes from the session's own offset, not from this machine's time zone
    reg_tz = [night(d, 23.0, 8.0, tz_min=-360) for d in range(10)]
    assert N.sleep_regularity(reg_tz)["mid_sleep"]["clock"] == "03:00"
    # tuples work as well as dicts
    tup = [(s["start_s"], s["end_s"]) for s in reg]
    assert N.sleep_regularity(tup)["sri"]["value"] == 100.0


def test_sri_needs_consecutive_days_and_skips_unworn_days():
    r = N.sleep_regularity([night(d, 23.0, 8.0) for d in range(4)])
    assert r["sri"]["value"] is None and "has 3" in r["sri"]["reason"]
    # nights on days 0-3 and 6-9: the band was off on days 4 and 5, so 6 pairs remain and none of them is penalised
    gap = [night(d, 23.0, 8.0) for d in (0, 1, 2, 3, 6, 7, 8, 9)]
    r = N.sleep_regularity(gap)
    assert r["sri"]["day_pairs"] == 6 and r["sri"]["value"] == 100.0 and r["days_with_sleep"] == 8
    e = N.sleep_regularity([])
    assert e["sri"]["value"] is None and e["sleep_debt"]["value_h"] is None and e["mid_sleep"]["reason"]
    # a nap does not become the main sleep, but its minutes count for the index and its hours for the debt
    nap = [night(d, 23.0, 6.0) for d in range(8)] + [night(3, 14.0, 1.0)]
    r = N.sleep_regularity(nap)
    assert r["mid_sleep"]["nights"] == 8 and r["sessions"] == 9 and r["sri"]["value"] < 100.0
    assert [n["asleep_h"] for n in r["nights"]].count(7.0) == 1


def test_social_jet_lag_and_debt():
    # two weeks; Friday and Saturday nights (days 4, 5, 11, 12) start 2 h later
    two = [night(d, 23.0 + (2.0 if d % 7 in (4, 5) else 0.0), 8.0) for d in range(14)]
    r = N.sleep_regularity(two)
    assert r["social_jet_lag"]["value_h"] == 2.0 and r["social_jet_lag"]["abs_h"] == 2.0
    assert r["social_jet_lag"]["weekend_nights"] == 4 and r["social_jet_lag"]["weekday_nights"] == 10
    assert [n["weekend"] for n in r["nights"]][:7] == [False, False, False, False, True, True, False]
    assert r["nights"][0]["wake_date"] == "2026-12-08" and r["nights"][0]["start_s"] == two[0]["start_s"]
    # earlier at weekends is negative
    early = [night(d, 23.0 - (1.5 if d % 7 in (4, 5) else 0.0), 8.0) for d in range(14)]
    assert N.sleep_regularity(early)["social_jet_lag"]["value_h"] == -1.5
    # no weekend nights yet -> None with a reason
    r = N.sleep_regularity([night(d, 23.0, 8.0) for d in range(4)])
    assert r["social_jet_lag"]["value_h"] is None and "has 0 and 4" in r["social_jet_lag"]["reason"]
    # debt: seven 6-hour nights are 7 h short of the 7 h line; long nights pay it back; never below zero
    six = N.sleep_regularity([night(d, 23.0, 6.0) for d in range(10)])
    assert six["sleep_debt"]["value_h"] == 7.0 and six["sleep_debt"]["mean_asleep_h"] == 6.0
    assert six["nights"][3]["debt_7d_h"] is None and six["nights"][4]["debt_7d_h"] == 5.0   # 5 nights so far
    mixed = N.sleep_regularity([night(d, 23.0, 6.0 if d < 5 else 9.0) for d in range(7)])
    assert mixed["sleep_debt"]["value_h"] == 1.0
    assert N.sleep_regularity([night(d, 22.0, 9.5) for d in range(7)])["sleep_debt"]["value_h"] == 0.0
    # hours asleep, when given, are used instead of time in bed
    r = N.sleep_regularity([night(d, 23.0, 8.0, asleep_h=6.5) for d in range(7)])
    assert r["sleep_debt"]["value_h"] == 3.5
    # under 5 recorded nights in the last 7 days -> None with a reason
    r = N.sleep_regularity([night(d, 23.0, 6.0) for d in (0, 1, 2, 8)])       # days 2 and 8 are in the last 7
    assert r["sleep_debt"]["value_h"] is None and "has 2" in r["sleep_debt"]["reason"]


# ------------------------------------------------------------------ skin temperature
def temps(start, hours, value, every_s=60.0):
    t = start + np.arange(0.0, hours * H, every_s)
    return np.full(len(t), value), t


def test_skin_temp_night():
    v, t = temps(T0, 8.0, 34.0)
    v[t < T0 + 1800.0] = 31.0            # warming up: must be ignored
    v[200:230] = 25.0                    # band lifted for half an hour: must be ignored
    r = N.skin_temp_night(v, t, T0, T0 + 8.0 * H, [33.4, 33.6, 33.5, 33.5, 33.7])
    assert r["median_c"] == 34.0 and r["n_under_30c"] == 30 and r["n_readings"] == 480 - 30 - 30
    assert r["usual_c"] == 33.5 and r["delta_c"] == 0.5 and r["n_earlier"] == 5 and r["reason"] is None
    # the first 30 minutes really are excluded: make them the only warm part
    v2, t2 = temps(T0, 8.0, 25.0)
    v2[t2 < T0 + 1800.0] = 36.0
    r2 = N.skin_temp_night(v2, t2, T0, T0 + 8.0 * H, [33.5] * 6)
    assert r2["median_c"] is None and r2["delta_c"] is None and "too few" in r2["reason"]
    # readings outside the sleep window are not used
    v3, t3 = temps(T0 - 2 * H, 12.0, 36.0)
    v3[(t3 >= T0) & (t3 <= T0 + 8 * H)] = 33.0
    assert N.skin_temp_night(v3, t3, T0, T0 + 8.0 * H)["median_c"] == 33.0
    # too few earlier nights -> a temperature but no difference, with the reason
    r4 = N.skin_temp_night(v, t, T0, T0 + 8.0 * H, [33.5, None, 33.6])
    assert r4["median_c"] == 34.0 and r4["delta_c"] is None and "has 2" in r4["delta_reason"]
    # only the latest 14 earlier nights count
    r5 = N.skin_temp_night(v, t, T0, T0 + 8.0 * H, [30.0] * 20 + [33.0] * 14)
    assert r5["usual_c"] == 33.0 and r5["n_earlier"] == 14


# ------------------------------------------------------------------ off your usual range
def history(n=10, seed=1):
    rng = np.random.default_rng(seed)
    return [{"hr_bpm": 55 + rng.normal(0, 1.2), "ln_rmssd": math.log(60) + rng.normal(0, 0.08),
             "breath_per_min": 14 + rng.normal(0, 0.3), "skin_temp_c": 34 + rng.normal(0, 0.2)} for _ in range(n)]


def test_off_usual_needs_two_channels_in_the_strained_direction():
    Hn = history()
    calm = {"hr_bpm": 55.0, "ln_rmssd": math.log(60), "breath_per_min": 14.0, "skin_temp_c": 34.0}
    r = N.off_usual(calm, Hn)
    assert r["flag"] is False and r["n_off"] == 0 and r["n_available"] == 4 and "off your usual range" in r["text"]
    one = dict(calm, hr_bpm=63.0)
    r = N.off_usual(one, Hn)
    assert r["flag"] is False and r["off_channels"] == ["hr_bpm"] and "needs 2 measures to agree" in r["text"]
    two = dict(calm, hr_bpm=63.0, skin_temp_c=35.2)
    r = N.off_usual(two, Hn)
    assert r["flag"] is True and r["off_channels"] == ["hr_bpm", "skin_temp_c"]
    assert r["text"] == "2 of 4 night measures were off your usual range (heart rate, skin temperature)."
    assert r["channels"]["hr_bpm"]["deviation"] >= 1.5 and r["channels"]["hr_bpm"]["direction"] == "up"
    # the relaxed direction never counts: lower heart rate, higher variation, cooler skin, slower breathing
    relaxed = {"hr_bpm": 45.0, "ln_rmssd": math.log(120), "breath_per_min": 11.0, "skin_temp_c": 32.5}
    r = N.off_usual(relaxed, Hn)
    assert r["flag"] is False and r["n_off"] == 0 and all(c["deviation"] < 0 for c in r["channels"].values() if c["off"] is not None)
    # variation counts when it drops
    r = N.off_usual(dict(calm, ln_rmssd=math.log(35), breath_per_min=16.5), Hn)
    assert r["flag"] is True and r["off_channels"] == ["ln_rmssd", "breath_per_min"]
    json.dumps(r)                                       # JSON-ready
    for bad in ("ill", "sick", "fever", "infect", "diagnos", "detect"):
        assert bad not in json.dumps(r).lower()


def test_off_usual_missing_channels_and_short_history():
    Hn = history()
    r = N.off_usual({"hr_bpm": 63.0, "skin_temp_c": None}, Hn)
    assert r["flag"] is None and r["n_available"] == 1 and "has 1" in r["reason"]
    assert r["channels"]["skin_temp_c"]["reason"] == "no value for this night"
    assert r["channels"]["spo2_pct"]["reason"] == "no value for this night"
    r = N.off_usual({"hr_bpm": 63.0, "skin_temp_c": 35.2}, Hn[:4])
    assert r["flag"] is None and r["channels"]["hr_bpm"]["reason"] == "needs 5 earlier nights; has 4"
    assert "off your usual range" in r["text"]
    assert N.off_usual({}, [])["flag"] is None and N.off_usual(None, None)["flag"] is None
    # a flat history (zero spread) uses the floor instead of dividing by zero
    flat = [{"hr_bpm": 55.0, "skin_temp_c": 34.0}] * 6
    r = N.off_usual({"hr_bpm": 56.0, "skin_temp_c": 34.1}, flat)
    assert r["flag"] is False and r["channels"]["hr_bpm"]["deviation"] == 1.0
    r = N.off_usual({"hr_bpm": 57.0, "skin_temp_c": 34.3}, flat)
    assert r["flag"] is True
    # blood oxygen counts when it falls
    ox = [{"hr_bpm": 55.0, "spo2_pct": 96.0}] * 6
    r = N.off_usual({"hr_bpm": 58.0, "spo2_pct": 94.0}, ox)
    assert r["flag"] is True and r["channels"]["spo2_pct"]["direction"] == "down"


def _simulated_shift_rates():
    """Synthetic people with independent, normally distributed nights (NOT band data): how often the rule
    fires on an ordinary night, and on a night with a simulated shift added to every channel. On real nights
    the rule fires more often than here (see appdata/nightly_evidence.json): real nights drift and move together."""
    rng = np.random.default_rng(7)
    sd = {"hr_bpm": 2.5, "ln_rmssd": 0.2, "breath_per_min": 0.45, "skin_temp_c": 0.35}
    shift = {"hr_bpm": 5.0, "ln_rmssd": math.log(0.8), "breath_per_min": 1.0, "skin_temp_c": 0.5}
    plain = hit = total = 0
    for _ in range(300):
        nights = [{k: rng.normal(0, s) for k, s in sd.items()} for _ in range(15)]
        base = N.off_usual(nights[-1], nights[:-1])
        moved = N.off_usual({k: nights[-1][k] + shift[k] for k in sd}, nights[:-1])
        plain += base["flag"] is True
        hit += moved["flag"] is True
        total += 1
    return plain / total, hit / total


def test_off_usual_simulated_shift_on_synthetic_nights():
    plain, hit = _simulated_shift_rates()
    assert plain < 0.15, plain            # ordinary synthetic nights rarely flag
    assert hit > 0.75, hit                # a shift in all four channels usually does


if __name__ == "__main__":
    tests = [(k, v) for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    for name, fn in tests:
        fn()
        print("ok  ", name)
    print(f"{len(tests)} tests passed")
    print("synthetic nights: flag rate without a shift %.3f, with a simulated shift in four channels %.3f" % _simulated_shift_rates())
