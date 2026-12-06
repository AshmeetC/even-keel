"""Long view: where one person's habits sit on published, verified population curves.

    from longview_you import habit_position
    out = habit_position(r"E:\\sensorbio\\data\\org\\<nn>_<user id>")     # folder of one REST pull

    python longview_you.py                 # the wearer in .env (through engine.py); prints counts only
    python longview_you.py --out FILE      # also writes the full result as JSON for the app
    python longview_you.py --selftest      # the checks at the bottom of this file

What it does
  1. Reads the wearer's own REST pull (sleep.json, steps.json, biometrics.json) and works out four habits, each
     with the number of days it rests on:
       steps_per_day           median of the daily step totals over worn days
       sleep_hours             mean hours asleep of the main sleep per night (median alongside)
       sleep_onset_clock       median clock time of falling asleep (mid-sleep alongside)
       sleep_regularity_index  Sleep Regularity Index, 0 to 100 (Phillips et al. 2017 definition)
  2. For each verified curve in longview.json that the band can be compared with, names the nearest published
     points on either side of the wearer's value, exactly as published.

What it never does
  - It never reads a ratio off a curve between or beyond published points (no interpolation, no extrapolation).
  - It never turns a ratio into a personal risk. Every ratio returned is a published comparison between groups
    of people in a study; none is "your" ratio.
  - It places nobody on resting heart rate or heart rate variability curves: a sleeping wrist reading is not a
    clinic reading.

This is a wellness feature. Nothing here detects, diagnoses or predicts anything about a person.

Rules fixed before the first run on the wearer (2026-12-06), not tuned afterwards:
  worn day      a local calendar day with band heart readings in at least 10 different clock hours; the last
                calendar day of the pull is left out because it may be incomplete. This is a stand-in for the
                ">= 10 hours of wear" rule common in the step studies, not a validated wear detector.
  night         under each date key, the longest sleep session, if it lasts at least 3 hours.
  hours asleep  (light + deep + REM minutes) / 60 of that session, as the band reports them.
  sleep onset   the session's sleep_onset time (start_timestamp if missing), local clock.
  regularity    minute by minute, the share of minutes in which the person is in the same state (asleep or not)
                as 24 hours earlier, over pairs of consecutive days that both have a night;
                index = 200 * share - 100. "Asleep" is any minute between a session's onset and wake time
                (naps included). The band export has no minute-level sleep/wake record, so awakenings inside a
                night count as asleep and unworn time counts as awake: an approximation of the published index.
  enough data   steps need 4 worn days, sleep and onset need 5 nights, regularity needs 5 day pairs. Below that
                the value is still returned, marked enough=False, and it is placed on no curve.
"""
import argparse
import json
import os
import statistics
import sys
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
EVIDENCE = HERE / "longview.json"

MIN_WORN_HOURS = 10
MIN_STEP_DAYS = 4
MIN_NIGHTS = 5
MIN_SRI_PAIRS = 5
MIN_MAIN_SLEEP_MS = 3 * 3_600_000
DAY_MS = 86_400_000
HOUR_MS = 3_600_000

RULES = [
    "Each ratio compares groups of people inside one study. It is not a personal risk, a forecast or advice.",
    "All of this evidence is observational: an association is not the effect of changing the habit.",
    "Nothing is read off a curve between or beyond its published points.",
    "A sleeping wrist reading is not a clinic reading: nobody is placed on resting heart rate or heart rate variability curves.",
    "Ratios from different studies must not be combined.",
]


# ----------------------------------------------------------------------------------------------- loading
def _load(folder, name, default):
    p = Path(folder) / name
    if not p.exists():
        return default
    return json.loads(p.read_text(encoding="utf-8"))


def _tz_minutes(sleep, bio):
    """Most common UTC offset in minutes recorded by the band (sleep sessions first, then readings)."""
    c = Counter()
    for sessions in (sleep or {}).values():
        for s in sessions or []:
            if isinstance(s.get("tz_offset"), (int, float)):
                c[int(s["tz_offset"])] += 1
    if not c:
        for r in bio or []:
            if isinstance(r.get("tz_offset_mins"), (int, float)):
                c[int(r["tz_offset_mins"])] += 1
    return c.most_common(1)[0][0] if c else 0


def _iso(day_ordinal):
    import datetime as dt
    return (dt.date(1970, 1, 1) + dt.timedelta(days=int(day_ordinal))).isoformat()


def _clock(h):
    """Hours counted from the evening's midnight (22.5 = 22:30, 24.5 = 00:30) -> 'HH:MM'."""
    m = int(round((h % 24) * 60)) % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def _evening_hours(local_ms):
    """Local clock time as hours on a noon-to-noon scale: 12.0 (noon) .. 36.0, so 23:30 = 23.5 and 00:30 = 24.5."""
    h = (local_ms % DAY_MS) / HOUR_MS
    return h + 24 if h < 12 else h


# ----------------------------------------------------------------------------------------------- habits
def daily_steps(steps, bio, tz_min):
    """Median daily steps over worn days. Returns the habit dict."""
    off = tz_min * 60_000
    hours = defaultdict(set)
    for r in bio or []:
        if "timestamp" in r and r.get("bpm"):
            lt = r["timestamp"] + off
            hours[lt // DAY_MS].add((lt % DAY_MS) // HOUR_MS)
    totals = defaultdict(float)
    for r in steps or []:
        if "timestamp" in r:
            totals[(r["timestamp"] + off) // DAY_MS] += float(r.get("steps") or 0)
    seen = sorted(set(hours) | set(totals))
    last = seen[-1] if seen else None
    worn = [d for d in seen if d != last and len(hours.get(d, ())) >= MIN_WORN_HOURS]
    vals = [totals.get(d, 0.0) for d in worn]
    return {
        "value": round(statistics.median(vals)) if vals else None,
        "unit": "steps a day",
        "statistic": "median of daily totals over worn days",
        "n_days": len(vals),
        "n_days_seen": len(seen),
        "enough": len(vals) >= MIN_STEP_DAYS,
        "min_days_required": MIN_STEP_DAYS,
        "span": {"from": _iso(worn[0]), "to": _iso(worn[-1])} if worn else None,
        "rule": f"worn day = band heart readings in at least {MIN_WORN_HOURS} different clock hours; "
                "the last calendar day of the pull is left out",
    }


def nights_of(sleep, tz_min):
    """Usable nights (one main sleep per date key) and every session's (onset, wake) interval, in local ms."""
    off = tz_min * 60_000
    nights, intervals, seen = [], [], set()
    for key in sorted(sleep or {}):
        sessions = [s for s in (sleep[key] or []) if s.get("start_timestamp") and s.get("end_timestamp")]
        for s in sessions:
            a = (s.get("sleep_onset") or s["start_timestamp"]) + off
            b = (s.get("wakeup_time") or s["end_timestamp"]) + off
            if b > a and (a, b) not in seen:
                seen.add((a, b))
                intervals.append((a, b))
        if not sessions:
            continue
        m = max(sessions, key=lambda s: s["end_timestamp"] - s["start_timestamp"])
        if m["end_timestamp"] - m["start_timestamp"] < MIN_MAIN_SLEEP_MS:
            continue
        asleep_h = ((m.get("light_sleep_mins") or 0) + (m.get("deep_sleep_mins") or 0)
                    + (m.get("rem_sleep_mins") or 0)) / 60.0
        if asleep_h <= 0:
            continue
        onset = (m.get("sleep_onset") or m["start_timestamp"]) + off
        wake = (m.get("wakeup_time") or m["end_timestamp"]) + off
        nights.append({"wake_day": wake // DAY_MS, "onset": onset, "wake": wake, "hours": asleep_h,
                       "onset_h": _evening_hours(onset), "mid_h": _evening_hours((onset + wake) // 2)})
    # one night per wake day (keep the longer if two date keys point at the same morning)
    by_day = {}
    for n in nights:
        if n["wake_day"] not in by_day or n["hours"] > by_day[n["wake_day"]]["hours"]:
            by_day[n["wake_day"]] = n
    return [by_day[d] for d in sorted(by_day)], sorted(intervals)


def _asleep_minutes(intervals, start, n_min):
    """Boolean list: is minute k (start + k minutes, local ms) inside any sleep interval?"""
    out = [False] * n_min
    for a, b in intervals:
        i0 = max(0, -(-(a - start) // 60_000))            # first whole minute at or after onset
        i1 = min(n_min, -(-(b - start) // 60_000))        # first whole minute at or after wake
        for i in range(int(i0), int(i1)):
            out[i] = True
    return out


def sleep_regularity_index(nights, intervals):
    """(index or None, number of day pairs). Day d's window runs from noon of d-1 to noon of d, local time."""
    days = sorted({n["wake_day"] for n in nights})
    have = set(days)
    agree = total = pairs = 0
    for d in days:
        if d + 1 not in have:
            continue
        w0 = (d - 1) * DAY_MS + 12 * HOUR_MS
        a = _asleep_minutes(intervals, w0, 1440)
        b = _asleep_minutes(intervals, w0 + DAY_MS, 1440)
        agree += sum(1 for x, y in zip(a, b) if x == y)
        total += 1440
        pairs += 1
    if not total:
        return None, 0
    return 200.0 * agree / total - 100.0, pairs


def _sd_minutes(hours):
    return round(statistics.stdev(hours) * 60, 1) if len(hours) >= 3 else None


def habits_of(folder):
    sleep = _load(folder, "sleep.json", {})
    steps = _load(folder, "steps.json", [])
    bio = _load(folder, "biometrics.json", [])
    tz = _tz_minutes(sleep, bio)
    nights, intervals = nights_of(sleep, tz)
    n = len(nights)
    span = {"from": _iso(nights[0]["wake_day"]), "to": _iso(nights[-1]["wake_day"])} if nights else None
    hrs = [x["hours"] for x in nights]
    on = [x["onset_h"] for x in nights]
    mid = [x["mid_h"] for x in nights]
    sri, pairs = sleep_regularity_index(nights, intervals)
    onset_med = statistics.median(on) if on else None
    mid_med = statistics.median(mid) if mid else None
    return {
        "steps_per_day": daily_steps(steps, bio, tz),
        "sleep_hours": {
            "value": round(statistics.fmean(hrs), 2) if hrs else None, "unit": "hours asleep a night",
            "statistic": "mean of the main sleep's hours asleep (light + deep + REM) per night",
            "median": round(statistics.median(hrs), 2) if hrs else None,
            "n_nights": n, "enough": n >= MIN_NIGHTS, "min_nights_required": MIN_NIGHTS, "span": span,
        },
        "sleep_onset_clock": {
            "value": round(onset_med, 2) if onset_med is not None else None,
            "unit": "hours counted from the evening's midnight (24.0 = midnight)",
            "clock": _clock(onset_med) if onset_med is not None else None,
            "statistic": "median clock time of falling asleep",
            "sd_minutes": _sd_minutes(on),
            "mid_sleep_clock": _clock(mid_med) if mid_med is not None else None,
            "mid_sleep_sd_minutes": _sd_minutes(mid),
            "n_nights": n, "enough": n >= MIN_NIGHTS, "min_nights_required": MIN_NIGHTS, "span": span,
        },
        "sleep_regularity_index": {
            "value": round(sri, 1) if sri is not None else None, "unit": "Sleep Regularity Index, 0 to 100",
            "statistic": "200 x share of minutes in the same sleep/wake state 24 hours apart - 100",
            "n_day_pairs": pairs, "n_nights": n, "enough": pairs >= MIN_SRI_PAIRS,
            "min_day_pairs_required": MIN_SRI_PAIRS, "span": span,
            "approximation": "From session onset and wake times only: awakenings inside a night count as asleep, "
                             "unworn time counts as awake. Not the study's algorithm.",
        },
    }


# ----------------------------------------------------------------------------------------------- placing
def _pub(p):
    """A published point, copied as published (never altered, never interpolated)."""
    keep = ("exposure", "ratio", "lower", "upper", "label", "category", "group_range", "note", "upper_as_printed")
    return {k: p[k] for k in keep if k in p}


def bracket(x, points):
    """Nearest published points on either side of x among points with a numeric exposure.
    Returns (status, lower_point, upper_point). Outside the published range both are None."""
    pts = sorted((p for p in points if p.get("exposure") is not None), key=lambda p: p["exposure"])
    if not pts:
        return "no_numeric_points", None, None
    if x < pts[0]["exposure"]:
        return "below_lowest_published_point", None, None
    if x > pts[-1]["exposure"]:
        return "above_highest_published_point", None, None
    lo = max((p for p in pts if p["exposure"] <= x), key=lambda p: p["exposure"])
    hi = min((p for p in pts if p["exposure"] >= x), key=lambda p: p["exposure"])
    if lo["exposure"] == hi["exposure"]:
        return "at_published_point", _pub(lo), _pub(hi)
    return "between_published_points", _pub(lo), _pub(hi)


def _in_range(x, low, high, low_inc=True, high_inc=False):
    if low is not None and (x < low or (x == low and not low_inc)):
        return False
    if high is not None and (x > high or (x == high and not high_inc)):
        return False
    return True


def containing_category(x, points):
    for p in points:
        c = p.get("category")
        if c and _in_range(x, c.get("low"), c.get("high"), c.get("low_inclusive", True), c.get("high_inclusive", False)):
            return _pub(p)
    return None


def containing_group(x, points):
    """The published quantile group whose printed range contains x. Neighbouring ranges are printed with a
    shared boundary value; a value exactly on one is given to the upper group (the paper does not say)."""
    gs = sorted((p for p in points if p.get("group_range")), key=lambda p: p["exposure"])
    for i, p in enumerate(gs):
        g = p["group_range"]
        if _in_range(x, g["low"], g["high"], True, i == len(gs) - 1):
            return _pub(p)
    return None


def _fmt(v):
    return f"{v:,.0f}" if abs(v) >= 1000 else f"{v:g}"


def _ratio_text(p):
    if p["lower"] is None and p["upper"] is None:
        return "the reference group, ratio 1" if p["ratio"] == 1.0 else f"ratio {p['ratio']:g}"
    if p["upper"] is None:
        return f"ratio {p['ratio']:g} (lower bound {p['lower']:g}; upper bound withheld, misprinted in the source)"
    return f"ratio {p['ratio']:g} ({p['lower']:g} to {p['upper']:g})"


def place(x, shown, study):
    """Position of value x on one curve. Only published points are returned; nothing is computed from them."""
    pts = study["points"]
    status, lo, hi = bracket(x, pts)
    xs = sorted(p["exposure"] for p in pts if p.get("exposure") is not None)
    group = containing_group(x, pts)
    cat = containing_category(x, pts)
    tail = " These ratios compare groups of people in the study; they are not about you."
    if cat is not None:
        status = "in_published_category"
        sentence = (f"{shown} falls in the study's category '{cat.get('label', '')}': {_ratio_text(cat)}, "
                    f"compared with: {study['reference_level']}." + tail)
    elif status == "no_numeric_points":
        status = "no_published_ratio_for_this_value"
        sentence = f"{shown} falls in a range for which this study's readable text gives no ratio."
    elif status == "at_published_point":
        sentence = f"{shown} matches a published point: {_fmt(lo['exposure'])} ({_ratio_text(lo)})." + tail
    elif status == "between_published_points":
        sentence = (f"{shown} sits between two published points: {_fmt(lo['exposure'])} ({_ratio_text(lo)}) and "
                    f"{_fmt(hi['exposure'])} ({_ratio_text(hi)}). Reference: {study['reference_level']}. "
                    "Nothing is read off the curve between them." + tail)
    else:
        side = "below the lowest" if status.startswith("below") else "above the highest"
        edge = xs[0] if status.startswith("below") else xs[-1]
        sentence = (f"{shown} is {side} published point of this curve ({_fmt(edge)}). "
                    "Nothing is read off the curve out there.")
        if group is not None:
            g = group["group_range"]
            sentence += (f" It does fall inside the published range of the study's '{group.get('label', '')}' group "
                         f"({_fmt(g['low'])} to {_fmt(g['high'])}; {_ratio_text(group)})." + tail)
    return {
        "curve_id": study["id"], "study": study["study"], "outcome": study["outcome"], "habit": study["wearer_metric"],
        "your_value": x, "status": status,
        "lower_point": lo, "upper_point": hi,
        "published_range": [xs[0], xs[-1]] if xs else None,
        "group_containing_value": group, "category_containing_value": cat,
        "reference_level": study["reference_level"], "ratio_type": study["ratio_type"],
        "n": study["n"], "follow_up": study["follow_up"],
        "sentence": sentence, "comparability": study["comparability"],
        "strength_of_evidence": study["strength_of_evidence"],
        "citation": study["citation"], "doi": study["doi"], "url": study["url"],
    }


def _shown(metric, h):
    if metric == "steps_per_day":
        return f"Your median of {h['value']:,} steps a day (over {h['n_days']} worn days)"
    if metric == "sleep_hours":
        return f"Your average of {h['value']:g} hours asleep (over {h['n_nights']} nights)"
    if metric == "sleep_onset_clock":
        return f"Your median time of falling asleep, {h['clock']} (over {h['n_nights']} nights)"
    return f"Your sleep regularity index of {h['value']:g} (over {h['n_day_pairs']} pairs of days)"


def habit_position(computed_folder, evidence_path=None):
    """The wearer's four habits and, for each verified curve the band can be compared with, the nearest
    published points on either side of the wearer's value. See the module docstring for the rules."""
    habits = habits_of(computed_folder)
    ev = json.loads(Path(evidence_path or EVIDENCE).read_text(encoding="utf-8"))
    positions, not_placed = [], []
    for s in ev["studies"]:
        m = s.get("wearer_metric")
        if not s.get("place_wearer"):
            not_placed.append({"curve_id": s["id"], "study": s["study"], "reason": s["comparability"]})
            continue
        h = habits.get(m)
        if not h or h["value"] is None or not h["enough"]:
            not_placed.append({"curve_id": s["id"], "study": s["study"],
                               "reason": "Not enough days of the wearer's own data for this habit yet."})
            continue
        positions.append(place(h["value"], _shown(m, h), s))
    return {
        "schema": "evenkeel.longview_you.v1",
        "evidence_generated": ev.get("generated"),
        "habits": habits,
        "positions": positions,
        "not_placed": not_placed,
        "how_to_read": RULES,
    }


# ----------------------------------------------------------------------------------------------- self-test
def _selftest():
    ev = json.loads(EVIDENCE.read_text(encoding="utf-8"))
    S = ev["studies"]
    n = 0

    def ok(cond, what):
        nonlocal n
        assert cond, what
        n += 1

    # 1. the evidence file is well formed and internally consistent
    ok(len({s["id"] for s in S}) == len(S), "curve ids are unique")
    need = ("id", "study", "exposure", "outcome", "population", "n", "follow_up", "reference_level", "points",
            "ratio_type", "citation", "doi", "url", "strength_of_evidence", "caveats", "verification", "status")
    for s in S:
        ok(all(k in s for k in need), f"{s['id']}: every required field is present")
        ok({"name", "unit"} <= set(s["exposure"]), f"{s['id']}: exposure has a name and a unit")
        ok(s["verification"]["source_url"].startswith("https://") and len(s["verification"]["evidence"]) > 40,
           f"{s['id']}: a source URL and the text used are recorded")
        ok(s["status"] in ("kept", "corrected"), f"{s['id']}: status")
        ok(any("bservational" in c for c in s["caveats"]), f"{s['id']}: says it is observational")
        ok(s["points"] or s["per_increment"], f"{s['id']}: has points or per-increment estimates")
        refs = [p for p in s["points"] if p["ratio"] == 1.0 and p["lower"] is None and p["upper"] is None]
        ok(not s["points"] or len(refs) == 1, f"{s['id']}: exactly one reference point")
        for p in s["points"]:
            ok(p["ratio"] > 0, f"{s['id']}: ratio is positive")
            if p["lower"] is not None:
                ok(p["lower"] <= p["ratio"], f"{s['id']}: lower bound is not above the ratio")
            if p["upper"] is not None:
                ok(p["ratio"] <= p["upper"], f"{s['id']}: upper bound is not below the ratio")
            if p is not refs[0]:
                ok(p["lower"] is not None, f"{s['id']}: a non-reference point carries an interval")
        if s["place_wearer"]:
            ok(s["wearer_metric"] in ("steps_per_day", "sleep_hours", "sleep_onset_clock", "sleep_regularity_index"),
               f"{s['id']}: placeable curves use one of the four habits")
            ok(any(p.get("exposure") is not None or p.get("category") for p in s["points"]),
               f"{s['id']}: a placeable curve has something to place against")
    for s in S:   # heart curves are context only
        if s["id"].startswith(("rhr_", "hrv_")):
            ok(not s["place_wearer"] and "clinic reading" in s["comparability"], f"{s['id']}: nobody is placed on it")
    text = json.dumps(ev).lower()
    for bad in ("detects", "diagnos", "you will", "your risk"):
        ok(bad not in text, f"evidence file avoids '{bad}'")

    # 2. bracketing: never outside the published range, never an invented number
    pts = [{"exposure": 2000, "ratio": 1.0, "lower": None, "upper": None},
           {"exposure": 4000, "ratio": 0.8, "lower": 0.7, "upper": 0.9},
           {"exposure": 8000, "ratio": 0.6, "lower": 0.5, "upper": 0.7}]
    st, lo, hi = bracket(5000, pts)
    ok(st == "between_published_points" and lo["exposure"] == 4000 and hi["exposure"] == 8000, "between two points")
    st, lo, hi = bracket(4000, pts)
    ok(st == "at_published_point" and lo == hi and lo["ratio"] == 0.8, "exactly on a point")
    st, lo, hi = bracket(1999, pts)
    ok(st == "below_lowest_published_point" and lo is None and hi is None, "below the range gives no point")
    st, lo, hi = bracket(8001, pts)
    ok(st == "above_highest_published_point" and lo is None and hi is None, "above the range gives no point")
    ok(bracket(5, [{"exposure": None, "ratio": 1.0, "lower": None, "upper": None}])[0] == "no_numeric_points", "no axis")
    published = {(p["ratio"], p["lower"], p["upper"]) for s in S for p in s["points"]}
    study = next(s for s in S if s["id"] == "steps_cvd_paluch2023")
    for x in (0, 500, 1985, 3000, 4178, 5000, 9999, 10090, 10091, 40000):
        r = place(x, "A value", study)
        for k in ("lower_point", "upper_point", "group_containing_value", "category_containing_value"):
            if r[k] is not None:
                ok((r[k]["ratio"], r[k]["lower"], r[k]["upper"]) in published, f"{x}: only published ratios come back")
        if x < 1985 or x > 10090:
            ok(r["lower_point"] is None and r["upper_point"] is None and "Nothing is read off" in r["sentence"],
               f"{x}: outside the range nothing is read off")
        ok(not any(k in r for k in ("your_ratio", "risk", "personal_risk", "interpolated")), "no personal ratio field")

    # 3. categories and quantile groups, including their boundaries
    nik = next(s for s in S if s["id"] == "sleeponset_cvd_nikbakhtian2021")
    ok(containing_category(21.99, nik["points"])["ratio"] == 1.24, "21:59 is before 10 p.m.")
    ok(containing_category(22.0, nik["points"])["ratio"] == 1.0, "22:00 is the reference hour")
    ok(containing_category(22.98, nik["points"])["ratio"] == 1.0, "22:59 is the reference hour")
    ok(containing_category(23.0, nik["points"])["ratio"] == 1.12, "23:00")
    ok(containing_category(24.0, nik["points"])["ratio"] == 1.25, "midnight")
    ok(containing_category(25.5, nik["points"])["ratio"] == 1.25, "01:30")
    zh = next(s for s in S if s["id"] == "sleepdur_cvd_zhou2024")
    ok(containing_category(6.99, zh["points"])["ratio"] == 1.06, "under 7 hours")
    ok(containing_category(7.0, zh["points"])["ratio"] == 1.0 and containing_category(9.0, zh["points"])["ratio"] == 1.0,
       "7 and 9 hours are in the reference category")
    ok(containing_category(9.01, zh["points"]) is None, "over 9 hours has no published ratio")
    ok(place(9.5, "A value", zh)["status"] == "no_published_ratio_for_this_value", "over 9 hours: said so")
    ch = next(s for s in S if s["id"] == "sleepreg_mace_chaput2025")
    ok(containing_category(71.59, ch["points"])["ratio"] == 1.26, "index under 71.6")
    ok(containing_category(87.3, ch["points"])["ratio"] == 1.08, "index 87.3 is still moderately irregular")
    ok(containing_category(87.31, ch["points"])["ratio"] == 1.0, "index above 87.3 is the reference")
    mid = containing_category(80, ch["points"])
    ok(mid["upper"] is None and mid["upper_as_printed"] == 1.70, "the misprinted upper bound is withheld, not charted")
    ok("withheld" in place(80, "A value", ch)["sentence"], "and the sentence says so")
    wr = next(s for s in S if s["id"] == "sleepreg_allcause_windred2024")
    r = place(50.0, "A value", wr)
    ok(r["status"] == "below_lowest_published_point" and r["group_containing_value"]["ratio"] == 1.0,
       "an index of 50 is below the lowest median but inside the reference fifth's printed range")
    ok(place(1.0, "A value", wr)["group_containing_value"] is None, "below every printed range: no group")
    ok(containing_group(71.65, wr["points"])["exposure"] == 75.62, "a shared boundary value goes to the upper group")
    ok(containing_group(71.64, wr["points"])["exposure"] == 65.10, "just under the boundary stays in the lower group")
    ok(containing_group(98.53, wr["points"])["exposure"] == 89.80, "the top of the top group is included")

    # 4. the habit calculations, on a made-up pull with known answers (no real data)
    def session(day, onset_h, wake_h, tz=0, light=300, deep=60, rem=60):
        on = int(((day - 1) * 24 + onset_h) * HOUR_MS) - tz * 60_000
        wk = int((day * 24 + wake_h) * HOUR_MS) - tz * 60_000
        return {"start_timestamp": on - 10 * 60_000, "end_timestamp": wk + 5 * 60_000, "sleep_onset": on,
                "wakeup_time": wk, "tz_offset": tz, "light_sleep_mins": light, "deep_sleep_mins": deep,
                "rem_sleep_mins": rem}

    def write(folder, sleep, steps, bio):
        for name, obj in (("sleep.json", sleep), ("steps.json", steps), ("biometrics.json", bio)):
            (Path(folder) / name).write_text(json.dumps(obj), encoding="utf-8")

    base = 20000                                                   # a day number; nothing depends on the date
    with tempfile.TemporaryDirectory() as tmp:
        # (a) eight identical nights 23:00 -> 07:00, 7 h asleep: perfectly regular
        sleep = {_iso(base + i): [session(base + i, 23.0, 7.0)] for i in range(8)}
        # steps: days base..base+6; day base+2 is not worn (no heart readings); the last day is dropped
        steps, bio = [], []
        per_day = {0: 4000, 1: 6000, 2: 99999, 3: 8000, 4: 10000, 5: 2000, 6: 12345}
        for d, total in per_day.items():
            for k in range(10):
                steps.append({"timestamp": int(((base + d) * 24 + 8 + k) * HOUR_MS), "steps": total / 10})
            if d != 2:
                for h in range(6, 20):
                    bio.append({"timestamp": int(((base + d) * 24 + h) * HOUR_MS) + 60_000, "bpm": 60.0})
        write(tmp, sleep, steps, bio)
        H = habits_of(tmp)
        ok(H["steps_per_day"]["n_days"] == 5 and H["steps_per_day"]["n_days_seen"] == 7, "5 worn days of 7 seen")
        ok(H["steps_per_day"]["value"] == 6000, "median of 4000, 6000, 8000, 10000, 2000 is 6000")
        ok(H["sleep_hours"]["value"] == 7.0 and H["sleep_hours"]["n_nights"] == 8, "7 hours over 8 nights")
        ok(H["sleep_onset_clock"]["clock"] == "23:00" and H["sleep_onset_clock"]["mid_sleep_clock"] == "03:00", "clock times")
        ok(H["sleep_regularity_index"]["value"] == 100.0 and H["sleep_regularity_index"]["n_day_pairs"] == 7,
           "identical nights give an index of 100 over 7 pairs")
        out = habit_position(tmp)
        placed = {p["curve_id"]: p for p in out["positions"]}
        ok(len(placed) == sum(1 for s in S if s["place_wearer"]), "every placeable curve is placed")
        ok(placed["steps_allcause_paluch2022"]["lower_point"]["exposure"] == 5801
           and placed["steps_allcause_paluch2022"]["upper_point"]["exposure"] == 7842, "6000 steps sits between 5801 and 7842")
        ok(placed["sleeponset_cvd_nikbakhtian2021"]["category_containing_value"]["ratio"] == 1.12, "23:00 onset category")
        ok(placed["sleepdur_allcause_windred2024"]["lower_point"]["exposure"] == 6.82
           and placed["sleepdur_allcause_windred2024"]["upper_point"]["exposure"] == 7.28, "7 h sits between 6.82 and 7.28")
        ok(placed["sleepreg_allcause_windred2024"]["status"] == "above_highest_published_point", "index 100 is above 89.8")
        ok(all(q["curve_id"].startswith(("rhr_", "hrv_", "mvpa_", "activity_", "sleepdur_allcause_yin", "sleepdur_cvd_yin",
                                         "steps_mortality_banach", "steps_wrist_delpozo")) for q in out["not_placed"]),
           "only the expected curves are left unplaced")
        ok(len(out["positions"]) + len(out["not_placed"]) == len(S), "every curve is accounted for")
        flat = json.dumps(out)
        ok("your_ratio" not in flat and "personal_risk" not in flat, "no personal ratio anywhere in the output")

        # (b) alternating nights 12 hours apart share no sleeping minute: index -100 + 200 * (share both awake)
        sleep = {_iso(base + i): [session(base + i, 22.0, 6.0) if i % 2 == 0 else
                                  {**session(base + i, 22.0, 6.0), "sleep_onset": int(((base + i) * 24 - 2 + 12) * HOUR_MS),
                                   "wakeup_time": int(((base + i) * 24 + 6 + 12) * HOUR_MS),
                                   "start_timestamp": int(((base + i) * 24 - 2 + 12) * HOUR_MS),
                                   "end_timestamp": int(((base + i) * 24 + 6 + 12) * HOUR_MS)}] for i in range(4)}
        write(tmp, sleep, [], [])
        nts, ivs = nights_of(sleep, 0)
        ok(all(b - a == 8 * HOUR_MS for a, b in ivs), "eight-hour sessions")
        # (c) onset across midnight: 23:30 and 00:30 have a median of midnight, not noon
        sleep = {_iso(base + i): [session(base + i, 23.5 if i % 2 == 0 else 24.5, 7.5)] for i in range(6)}
        write(tmp, sleep, [], [])
        H = habits_of(tmp)
        ok(H["sleep_onset_clock"]["clock"] == "00:00" and H["sleep_onset_clock"]["value"] == 24.0, "median across midnight")
        ok(H["sleep_onset_clock"]["sd_minutes"] is not None and 30 < H["sleep_onset_clock"]["sd_minutes"] < 35, "spread about 33 minutes")
        ok(0 < H["sleep_regularity_index"]["value"] < 100, "an hour's wobble lowers the index below 100")
        expected = 200 * (1440 - 60) / 1440 - 100                  # 60 of 1440 minutes differ between neighbours
        ok(abs(H["sleep_regularity_index"]["value"] - round(expected, 1)) < 0.11, "index matches the hand calculation")
        # (d) time zone: the same nights recorded with a UTC+60 min offset give the same clock time
        sleep = {_iso(base + i): [session(base + i, 23.0, 7.0, tz=60)] for i in range(6)}
        write(tmp, sleep, [], [])
        ok(habits_of(tmp)["sleep_onset_clock"]["clock"] == "23:00", "local clock time honours the offset")
        # (e) too little data: values come back marked, and nothing is placed
        sleep = {_iso(base + i): [session(base + i, 23.0, 7.0)] for i in range(3)}
        write(tmp, sleep, [], [])
        out = habit_position(tmp)
        ok(out["habits"]["sleep_hours"]["enough"] is False and out["habits"]["steps_per_day"]["value"] is None, "marked as not enough")
        ok(out["positions"] == [] and len(out["not_placed"]) == len(S), "nothing is placed on three nights")
        # (f) a short nap is not a night, but it does count as sleep for regularity
        sleep = {_iso(base + i): [session(base + i, 23.0, 7.0),
                                  {"start_timestamp": int(((base + i) * 24 + 14) * HOUR_MS),
                                   "end_timestamp": int(((base + i) * 24 + 15) * HOUR_MS), "tz_offset": 0,
                                   "light_sleep_mins": 50, "deep_sleep_mins": 0}] for i in range(6)}
        write(tmp, sleep, [], [])
        nts, ivs = nights_of(sleep, 0)
        ok(len(nts) == 6 and len(ivs) == 12, "six nights, twelve sleep intervals")
        # (g) an empty folder does not crash
        with tempfile.TemporaryDirectory() as empty:
            out = habit_position(empty)
            ok(out["positions"] == [] and out["habits"]["sleep_hours"]["n_nights"] == 0, "empty folder")
    return n


# ----------------------------------------------------------------------------------------------- command line
def _wearer_folder():
    """The wearer's REST pull, found the way the rest of the project does (engine.py loads the user id)."""
    os.environ.setdefault("SENSORBIO_DATA_DIR", r"E:\sensorbio")
    sys.path.insert(0, str(HERE.parent))
    import engine  # noqa: E402  loaders only
    uid = os.environ.get("SENSORBIO_USER_ID", "").strip()
    folder = engine.org_folders().get(uid) if uid else None
    if not folder:
        raise SystemExit("no computed data found for the wearer")
    return folder


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--folder", default=None, help="folder of one REST pull (default: the wearer's)")
    ap.add_argument("--out", default=None, help="write the full result as JSON here (for the app)")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        print(json.dumps({"selftest": "passed", "checks": _selftest()}))
        return
    out = habit_position(a.folder or _wearer_folder())
    if a.out:
        p = Path(a.out)
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps(out, indent=1, allow_nan=False), encoding="utf-8")
        tmp.replace(p)
    h = out["habits"]
    print(json.dumps({                                              # counts only, never values
        "step_days_used": h["steps_per_day"]["n_days"], "step_days_seen": h["steps_per_day"]["n_days_seen"],
        "nights_used": h["sleep_hours"]["n_nights"], "regularity_day_pairs": h["sleep_regularity_index"]["n_day_pairs"],
        "habits_with_enough_data": sum(1 for v in h.values() if v["enough"]), "habits": len(h),
        "curves_placed": len(out["positions"]), "curves_not_placed": len(out["not_placed"]),
        "placed_by_status": dict(Counter(p["status"] for p in out["positions"])),
        "placed_by_habit": dict(Counter(p["habit"] for p in out["positions"])),
        "wrote": a.out,
    }))


if __name__ == "__main__":
    main()
