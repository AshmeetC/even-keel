"""Honest night metrics for the app, built from the raw export and the REST pull the way webapp/build_state.py reads them.

    from nightly_for_state import night_metrics
    out = night_metrics(user_id, raw_files, computed_folder)      # {'nights': [...], 'summary': {...}}, JSON-ready

    E:\\sensorbio\\research\\venv\\Scripts\\python.exe nightly_for_state.py              # the wearer; prints counts only
    E:\\sensorbio\\research\\venv\\Scripts\\python.exe nightly_for_state.py --out FILE   # also writes the wearer's JSON
    E:\\sensorbio\\research\\venv\\Scripts\\python.exe nightly_for_state.py --evidence   # rewrites nightly_evidence.json

Every number comes from features/python/sbfeatures/nightly.py (nothing is fitted). Nights join the app's own
state.json on 'date' (the /v1/sleep date key, the same key build_state.py uses for state.nights[].date).
--evidence reads only people in the OPEN half (first byte of sha256(user id) even) and writes group numbers only.
Nothing here prints an id, a key or a row of anyone's data.
"""
import argparse
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
os.environ.setdefault("SENSORBIO_DATA_DIR", r"E:\sensorbio")
sys.path.insert(0, str(ROOT / "features" / "python"))
sys.path.insert(0, str(ROOT))
import engine                      # noqa: E402  loaders only
from sbfeatures import nightly     # noqa: E402

MIN_WAKING_READINGS = 20
EVIDENCE_FILE = HERE / "nightly_evidence.json"
SEED, NBOOT, NPERM = 20261206, 10000, 5000
MIN_PEOPLE, MIN_NIGHTS_PER_PERSON = 5, 5


def _num(x, nd=2):
    return round(float(x), nd) if x is not None and np.isfinite(x) else None


def _pos(x):
    """A band value that is present and above zero, else None (the API writes 0 for 'no value')."""
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return x if np.isfinite(x) and x > 0 else None


def _main_sessions(sleep):
    """One main sleep per /v1/sleep date key: the longest session, as the twin benchmark picks it."""
    out, seen = [], set()
    for k in sorted(sleep):
        sess = [s for s in (sleep[k] or []) if isinstance(s, dict) and s.get("start_timestamp") and s.get("end_timestamp")]
        if not sess:
            continue
        m = max(sess, key=lambda s: (s["end_timestamp"] - s["start_timestamp"], s["start_timestamp"]))
        key = (m["start_timestamp"], m["end_timestamp"])
        if key in seen:
            continue
        seen.add(key)
        out.append((k, m))
    return out


def night_metrics(user_id, raw_files, computed_folder):
    """Per-night honest metrics for one person.

    raw_files: that person's raw_bbi_temperature CSV files (engine.raw_files_by_user()[user_id]).
    computed_folder: their REST pull folder (engine.org_folders()[user_id]) with sleep.json.
    Returns {'nights': [one dict per main sleep, oldest first], 'summary': {...}}; user_id is not written
    into the result."""
    if not raw_files or not computed_folder:
        raise ValueError("no raw export or no computed data for that user id")
    folder = Path(computed_folder)
    df = pd.concat([pd.read_csv(f, usecols=["ts(ns)", "bbiVal", "temperature_degC"]) for f in raw_files]).drop_duplicates()
    beats, temp = df[df.bbiVal.notna()], df[df.temperature_degC.notna()].sort_values("ts(ns)")
    R = nightly.prepare_readings(beats["ts(ns)"].to_numpy() / 1e9, beats.bbiVal.to_numpy(dtype=float))
    rt, rhr, rrm = R["t_s"], R["hr_bpm"], R["rmssd_ms"]
    at_ms = (rt * 1000).astype(np.int64)
    tt_ms = (temp["ts(ns)"].to_numpy() // 1_000_000).astype(np.int64)
    tv = temp.temperature_degC.to_numpy(dtype=float)
    skin = engine.nearest(tt_ms, tv, at_ms, 3 * 60_000) if len(at_ms) else np.array([])
    worn = np.isnan(skin) | (skin >= engine.WORN_DEG_C)

    sleep = engine.load_json(folder, "sleep.json", {})
    every = [s for ss in sleep.values() for s in (ss or [])
             if isinstance(s, dict) and s.get("start_timestamp") and s.get("end_timestamp")]
    asleep = np.zeros(len(rt), dtype=bool)
    for s in every:
        asleep |= (at_ms >= s["start_timestamp"]) & (at_ms <= s["end_timestamp"])
    ends_s = sorted(s["end_timestamp"] / 1000.0 for s in every)

    def hours_asleep(s):
        mins = (s.get("light_sleep_mins") or 0) + (s.get("deep_sleep_mins") or 0) + (s.get("rem_sleep_mins") or 0)
        return mins / 60.0 if mins > 0 else None

    reg = nightly.sleep_regularity([{"start_s": s["start_timestamp"] / 1000.0, "end_s": s["end_timestamp"] / 1000.0,
                                     "tz_offset_min": s.get("tz_offset") or 0, "asleep_h": hours_asleep(s)} for s in every])
    reg_by_start = {round(n["start_s"], 3): n for n in reg["nights"]}

    nights, history, temp_history = [], [], []
    for key, m in _main_sessions(sleep):
        a, e = m["start_timestamp"] / 1000.0, m["end_timestamp"] / 1000.0
        b = m.get("biometrics") or {}
        matched = nightly.matched_window_from_readings(rt, rhr, rrm, a, e, keep=worn)
        whole = worn & (rt >= a) & (rt <= e)
        # the waking stretch before this sleep: from the previous sleep's end (within 24 h) to this onset
        prev = [x for x in ends_s if a - 86400.0 <= x < a]
        w0 = max(prev) if prev else a - 86400.0
        awake = worn & ~asleep & (rt >= w0) & (rt < a)
        waking = {"hr_median": None, "n_readings": int(awake.sum()), "reason": None}
        if waking["n_readings"] >= MIN_WAKING_READINGS:
            waking["hr_median"] = _num(np.median(rhr[awake]), 2)
        else:
            waking["reason"] = (f"too few waking readings before this night ({waking['n_readings']}; "
                                f"needs {MIN_WAKING_READINGS})")
        st = nightly.skin_temp_night(tv, tt_ms / 1000.0, a, e, temp_history)
        values = {"hr_bpm": matched["hr_bpm"],
                  "ln_rmssd": None if matched["rmssd_ms"] is None else float(np.log(max(matched["rmssd_ms"], 1.0))),
                  "breath_per_min": _pos(b.get("brpm")), "skin_temp_c": st["median_c"], "spo2_pct": _pos(b.get("spo2"))}
        off = nightly.off_usual(values, history)
        rn = reg_by_start.get(round(a, 3), {})
        # every None below gets a plain reason beside it
        band = {"resting_hr": _pos(b.get("resting_bpm")), "resting_hrv": _pos(b.get("resting_hrv")),
                "breath_per_min": _pos(b.get("brpm")), "spo2_pct": _pos(b.get("spo2"))}
        no_band = [k for k, v in band.items() if v is None]
        band["reason"] = ("the band reported no value for: " + ", ".join(no_band)) if no_band else None
        n_whole = int(whole.sum())
        dip = nightly.dip_percent(matched["hr_bpm"], waking["hr_median"])
        dip_reason = None
        if dip is None:
            dip_reason = "; ".join(x for x in (matched["reason"], waking["reason"]) if x) or "no heart rate to compare"
        reg_reason = None if rn else (f"not the main sleep of its day, or shorter than {nightly.MIN_MAIN_H:g} h, "
                                      "so it has no mid-sleep time and no sleep debt")
        nights.append({
            "date": key, "start_ms": int(m["start_timestamp"]), "end_ms": int(m["end_timestamp"]),
            "session_h": _num((e - a) / 3600.0, 2), "hours_asleep": _num(hours_asleep(m), 2),
            "hours_asleep_reason": None if hours_asleep(m) is not None else "the band reported no sleep-stage minutes for this session",
            "band": band,
            "matched": matched,
            "whole_session": {"hr_bpm": _num(np.median(rhr[whole]), 2) if n_whole >= nightly.MIN_READINGS else None,
                              "n_readings": n_whole,
                              "reason": None if n_whole >= nightly.MIN_READINGS else
                              f"too few readings in the session ({n_whole}; needs {nightly.MIN_READINGS})"},
            "waking": waking, "dip_percent": dip, "dip_reason": dip_reason,
            "skin_temp": st, "off_usual": off,
            "mid_sleep_clock": rn.get("mid_sleep_clock"), "mid_sleep_h": rn.get("mid_sleep_h"),
            "weekend": rn.get("weekend"), "regularity_reason": reg_reason,
            "debt_7d_h": rn.get("debt_7d_h"), "debt_nights": rn.get("debt_nights"),
            "debt_reason": rn.get("debt_reason") if rn else reg_reason,
        })
        history.append(values)
        temp_history.append(st["median_c"])

    def med(xs, nd=1):
        xs = [x for x in xs if x is not None]
        return {"value": _num(np.median(xs), nd) if xs else None, "nights": len(xs),
                "reason": None if xs else "no night has this number yet"}

    why = {}
    for n in nights:
        r = n["matched"]["reason"]
        if r:
            k = "night shorter than 4 h" if "shorter" in r else "too few readings in the window" if "too few" in r else r
            why[k] = why.get(k, 0) + 1
    summary = {
        "generated_local": time.strftime("%Y-%m-%d %H:%M"),
        "counts": {"readings": int(len(rt)), "sessions": len(every), "nights": len(nights),
                   "matched_hr": sum(n["matched"]["hr_bpm"] is not None for n in nights),
                   "matched_rmssd": sum(n["matched"]["rmssd_ms"] is not None for n in nights),
                   "dip": sum(n["dip_percent"] is not None for n in nights),
                   "skin_temp": sum(n["skin_temp"]["median_c"] is not None for n in nights),
                   "skin_temp_delta": sum(n["skin_temp"]["delta_c"] is not None for n in nights),
                   "off_usual_judged": sum(n["off_usual"]["flag"] is not None for n in nights),
                   "off_usual_flags": sum(n["off_usual"]["flag"] is True for n in nights)},
        "matched_not_scored": why,
        "usual": {"matched_hr_bpm": med([n["matched"]["hr_bpm"] for n in nights]),
                  "matched_rmssd_ms": med([n["matched"]["rmssd_ms"] for n in nights]),
                  "dip_percent": med([n["dip_percent"] for n in nights]),
                  "skin_temp_c": med([n["skin_temp"]["median_c"] for n in nights], 2),
                  "band_resting_hr": med([n["band"]["resting_hr"] for n in nights])},
        "regularity": {k: reg[k] for k in ("sri", "mid_sleep", "social_jet_lag", "sleep_debt")},
        "definitions": {
            "matched": (f"Median heart rate and median RMSSD of the band's 45-second readings that start "
                        f"{nightly.WINDOW_START_H:g} to {nightly.WINDOW_END_H:g} h after the sleep session begins, band worn. "
                        f"Needs a night of {nightly.WINDOW_END_H:g} h or more and {nightly.MIN_READINGS} readings "
                        f"({nightly.MIN_PER_HALF} in each half of the window). It is a different quantity from the band's "
                        "resting heart rate and resting HRV and is not on their scale: show it on its own line, never as a "
                        "corrected version of the band's figure. Each reading is at most 45 s, so the RMSSD is not the "
                        "5-minute or whole-night RMSSD of the literature."),
            "whole_session": "Median heart rate of the same readings over the whole session, for contrast: this one moves with night length.",
            "dip_percent": "100 x (waking median - matched night heart rate) / waking median. Waking median = worn, not-asleep readings from the previous sleep's end (at most 24 h back) to this sleep's start; it includes movement.",
            "skin_temp": "Median skin temperature from 30 minutes after the session begins to its end, readings at or above 30 C; delta = difference from the median of the latest 5 to 14 earlier nights.",
            "off_usual": "A measure is off when it sits 1.5 robust deviations or more from the person's own earlier nights (5 to 14 of them) in one fixed direction (heart rate up, beat-to-beat variation down, breathing up, skin temperature up, blood oxygen down); the flag needs two measures. It describes the night and never says why. Heart rate and variation are the matched-window values; breathing and blood oxygen are the band's own session figures.",
            "regularity": "Days run local noon to noon using the session's own time-zone offset. Sleep Regularity Index: share of minutes in the same state 24 h apart, scaled to -100..100, where the state is 'inside a recorded sleep session or not' (minutes awake inside a session count as asleep, unlike the published index, which uses minute-by-minute sleep and wake); days with no recorded sleep are left out. Social jet lag: mean mid-sleep on Friday and Saturday nights minus mean mid-sleep on the other nights (weekend stands in for free days). Sleep debt: last 7 days against a 7 h reference line, recorded nights only; 7 h is not a personal sleep need.",
        },
        "wording": {"flag": "off your usual range", "never": ["detects", "diagnoses", "illness", "fever", "infection", "sleep apnea"]},
        "not_checked": [
            "No number here has been compared with a reference device on the band.",
            "The off-your-usual-range flag has not been tested against any real illness or strain label.",
            "The breathing and blood-oxygen channels are the band's own session figures; whether they also depend on night length was not checked.",
            "Wrist skin temperature also follows the room and the bedding.",
            "Weekend stands in for free days; the wearer's real schedule is not known.",
        ],
    }
    return {"nights": nights, "summary": summary}


# ===================================================================== evidence (OPEN half only) =============
PLAN = {
    "provenance": "Written by the builder in the same session as the analysis. There is no timestamped record that it was fixed before the first slope was computed, so read it as a description of what was done, not as a pre-registration.",
    "people": "OPEN half only (first byte of sha256(user id) even), with a raw export and a REST pull, and at least 5 eligible nights.",
    "eligible_night": "Main sleep of a /v1/sleep date key with the band's resting_bpm above zero AND a matched-window heart rate (night of 4 h or more, 20 readings in the 0.5-4.0 h window with 5 in each half).",
    "night_length": "Session length in hours (end - start). Sensitivity: hours asleep (light + deep + REM).",
    "primary": "Pooled within-person slope of heart rate on night length (bpm per extra hour): both centred on each person's own mean, one slope over all people. Computed for the band's resting heart rate and for the matched-window heart rate on the SAME nights, and their difference (band - matched).",
    "interval": f"Person-level bootstrap: resample people with replacement {NBOOT} times (seed {SEED}), 2.5th to 97.5th percentile.",
    "chance": f"Night lengths shuffled within each person {NPERM} times (seed {SEED}); two-sided p = (1 + count of |shuffled slope| >= |observed|) / ({NPERM} + 1).",
    "secondary": ["mean of per-person slopes (people whose night lengths have a standard deviation of 0.5 h or more)",
                  "short nights (session more than 1 h under the person's own median) against the person's other nights, people with at least 1 short and 3 other nights",
                  "whole-session median heart rate from the same readings",
                  "beat-to-beat variation: band resting HRV and matched-window RMSSD",
                  "the band's slope over all of its nights of 3 h or more, including those the matched window cannot score"],
}


def _pooled(parts, idx=None):
    """parts: per-person (Sxy, Sxx) arrays. Pooled within-person slope, optionally over a resample of people."""
    sxy, sxx = parts
    if idx is None:
        return float(sxy.sum() / sxx.sum())
    return sxy[idx].sum(axis=1) / sxx[idx].sum(axis=1)


def _slope_block(people, ykey, xkey, rng_seed=SEED):
    """people: list of dicts of numpy arrays. Group result for y on x within person."""
    use = [(p[xkey], p[ykey]) for p in people]
    use = [(x[np.isfinite(x) & np.isfinite(y)], y[np.isfinite(x) & np.isfinite(y)]) for x, y in use]
    use = [(x, y) for x, y in use if len(x) >= MIN_NIGHTS_PER_PERSON and np.ptp(x) > 0]
    if len(use) < MIN_PEOPLE:
        return {"people": len(use), "suppressed": f"fewer than {MIN_PEOPLE} people"}, None
    sxy = np.array([float(((x - x.mean()) * (y - y.mean())).sum()) for x, y in use])
    sxx = np.array([float(((x - x.mean()) ** 2).sum()) for x, y in use])
    obs = _pooled((sxy, sxx))
    rng = np.random.default_rng(rng_seed)
    idx = rng.integers(0, len(use), (NBOOT, len(use)))
    boots = _pooled((sxy, sxx), idx)
    rng = np.random.default_rng(rng_seed)
    null = np.empty(NPERM)
    for b in range(NPERM):
        s = 0.0
        for x, y in use:
            xp = rng.permutation(x)
            s += float(((xp - xp.mean()) * (y - y.mean())).sum())
        null[b] = s / sxx.sum()
    per = sxy / sxx
    wide = np.array([np.std(x, ddof=1) >= 0.5 for x, _ in use])
    res = {"people": len(use), "nights": int(sum(len(x) for x, _ in use)),
           "slope_per_hour": round(obs, 3),
           "ci95": [round(float(np.percentile(boots, 2.5)), 3), round(float(np.percentile(boots, 97.5)), 3)],
           "p_shuffle": round(float((1 + np.sum(np.abs(null) >= abs(obs))) / (NPERM + 1)), 4),
           "people_with_negative_slope": int((per < 0).sum())}
    if wide.sum() >= MIN_PEOPLE:
        w = per[wide]
        rng = np.random.default_rng(rng_seed)
        bw = w[rng.integers(0, len(w), (NBOOT, len(w)))].mean(axis=1)
        res["mean_of_person_slopes"] = {"people": int(wide.sum()), "value": round(float(w.mean()), 3),
                                        "ci95": [round(float(np.percentile(bw, 2.5)), 3), round(float(np.percentile(bw, 97.5)), 3)]}
    else:
        res["mean_of_person_slopes"] = {"people": int(wide.sum()), "suppressed": f"fewer than {MIN_PEOPLE} people"}
    return res, (sxy, sxx, idx)


def _short_block(people, ykey, xkey):
    d = []
    n_short = 0
    for p in people:
        x, y = p[xkey], p[ykey]
        ok = np.isfinite(x) & np.isfinite(y)
        x, y = x[ok], y[ok]
        if len(x) < MIN_NIGHTS_PER_PERSON:
            continue
        short = x < np.median(x) - 1.0
        if short.sum() >= 1 and (~short).sum() >= 3:
            d.append(float(y[short].mean() - y[~short].mean()))
            n_short += int(short.sum())
    if len(d) < MIN_PEOPLE:
        return {"people": len(d), "suppressed": f"fewer than {MIN_PEOPLE} people"}
    d = np.array(d)
    rng = np.random.default_rng(SEED)
    b = d[rng.integers(0, len(d), (NBOOT, len(d)))].mean(axis=1)
    return {"people": len(d), "short_nights": n_short, "mean_difference": round(float(d.mean()), 3),
            "ci95": [round(float(np.percentile(b, 2.5)), 3), round(float(np.percentile(b, 97.5)), 3)],
            "people_higher_on_short_nights": int((d > 0).sum())}


def _reading(out):
    """Plain-language reading, written from the numbers above so the two cannot drift apart."""
    b, m = out["primary"]["band_resting_hr"], out["primary"]["matched_window_hr"]
    d = out["primary"].get("difference_band_minus_matched")
    s = out["secondary"]["short_nights_vs_other"]
    sm = out["sample"]
    iv = lambda x: f"{x['ci95'][0]:+.2f} to {x['ci95'][1]:+.2f}"
    zero_in = lambda x: x["ci95"][0] <= 0 <= x["ci95"][1]
    shows = [
        f"In {b['people']} open-half people over {b['nights']} nights, the band's own resting heart rate changed by "
        f"{b['slope_per_hour']:+.2f} bpm for each extra hour of night within the same person (95% interval {iv(b)}; "
        f"{b['people_with_negative_slope']} of {b['people']} people had a falling slope; shuffle p {b['p_shuffle']}).",
        f"On the same nights the matched-window heart rate (0.5 to 4.0 h after the session begins) changed by "
        f"{m['slope_per_hour']:+.2f} bpm per extra hour (95% interval {iv(m)}; {m['people_with_negative_slope']} of "
        f"{m['people']} people falling; shuffle p {m['p_shuffle']})"
        + (", an interval that includes zero." if zero_in(m) else ", an interval that excludes zero: it also depends on night length."),
    ]
    if d:
        shows.append(f"The two slopes differ: band minus matched {d['value']:+.2f} bpm per hour (95% interval "
                     f"{d['ci95'][0]:+.2f} to {d['ci95'][1]:+.2f}, same resampled people for both)."
                     + (" The band's figure moves with night length more than the matched-window figure does."
                        if d["ci95"][1] < 0 else " The interval includes zero, so a difference is not shown."))
    if "mean_difference" in s["band_resting_hr"] and "mean_difference" in s["matched_window_hr"]:
        sb_, sm_ = s["band_resting_hr"], s["matched_window_hr"]
        shows.append(f"Short nights (more than 1 h under the person's own median; {sb_['short_nights']} nights in "
                     f"{sb_['people']} people) against that person's other nights: band figure {sb_['mean_difference']:+.2f} bpm "
                     f"({iv(sb_)}), matched window {sm_['mean_difference']:+.2f} bpm ({iv(sm_)}).")
    not_shown = [
        "It does not show that the matched-window figure is free of any night-length effect: its interval is wide "
        f"({iv(m)} bpm per hour), so {m['people']} people cannot rule out an effect of that size in either direction.",
        "It does not show why the band's figure moves. How the band computes its resting heart rate is not documented "
        "to us; 'a by-product of how it is computed' is the reading of the earlier sealed study, which this is "
        "consistent with and does not prove.",
        "It is not a sealed or confirmatory test. It is descriptive, on the open half only, on people the research "
        "program had already looked at for a similar question. The sealed confirmation in features/RESULTS.md used a "
        "different window (the first 3 h of the night), not this one.",
        f"It says nothing about nights under 4 h: the matched window cannot score them ({sm['shorter_than_4h']} of "
        f"{sm['nights_seen']} nights here), and those are the nights where the band's figure is likely to be furthest off.",
        "It is not accuracy. Neither figure was compared with a reference device, and the two are different "
        "quantities: the matched-window median sits above the band's resting figure and should not be shown as a "
        "replacement for it on the same scale.",
        "It is not cause. Short nights differ in other ways (late bedtime, travel, alcohol, a hard day); the fixed "
        "window removes the session-length effect only.",
        f"{b['people']} wearers from one cohort, about {round(b['nights'] / b['people'])} nights each. A person-level "
        "bootstrap on so few people gives approximate intervals. Nobody outside the open half was read.",
    ]
    fr = out.get("off_usual_flag_rate", {})
    flag = None
    if "mean_rate_per_person" in fr:
        flag = (f"The off-your-usual-range rule fired on {fr['flags']} of {fr['nights_judged']} judged nights in "
                f"{fr['people']} people (mean per-person rate {fr['mean_rate_per_person']:.2f}, 95% interval "
                f"{fr['ci95'][0]:.2f} to {fr['ci95'][1]:.2f}). That is about one night in "
                f"{round(1 / fr['mean_rate_per_person']) if fr['mean_rate_per_person'] > 0 else 'many'}: describe the night, "
                "do not present it as an alert. No label exists to say which of those nights were truly unusual.")
    return {
        "shows": shows, "does_not_show": not_shown, "off_usual": flag,
        "safe_wording": (f"Among {b['people']} band wearers ({b['nights']} nights of 4 hours or more), the band's own "
                         f"resting heart rate read about {abs(b['slope_per_hour']):.1f} bpm "
                         f"{'lower' if b['slope_per_hour'] < 0 else 'higher'} for each extra hour of night"
                         + (", while a heart rate measured over the same fixed window every night did not fall the same way "
                            f"(difference {abs(d['value']):.2f} bpm per hour, 95% interval {abs(d['ci95'][1]):.2f} to "
                            f"{abs(d['ci95'][0]):.2f})" if d and d["ci95"][1] < 0 else
                            "; a difference from a heart rate measured over the same fixed window every night was not shown")
                         + ". Even Keel shows the fixed-window figure beside the band's, so nights of 4 hours or more are "
                           "read over the same stretch of the night. A descriptive check on part of the cohort, not a sealed test."),
        "do_not_claim": ["that the fixed-window figure is artifact-free or validated", "that the band's figure is wrong",
                         "any accuracy against a reference device", "that short sleep does or does not raise heart rate",
                         "anything about nights under 4 hours", "that this was a sealed test",
                         "that the plan was pre-registered",
                         "that the fixed-window figure is a resting heart rate or a corrected version of the band's",
                         "that a night off your usual range means illness, strain or any other cause"],
    }


def open_half_evidence(out_path=EVIDENCE_FILE):
    """Descriptive, OPEN half only: does a night's heart rate depend on how long the night was?"""
    sys.path.insert(0, r"E:\sensorbio\research\benchmarks\twin\tools")
    import twin_common
    files, folders = engine.raw_files_by_user(), engine.org_folders()
    users = sorted(u for u in set(files) & set(folders) if twin_common.is_open(u))
    assert all(twin_common.is_open(u) for u in users)
    people, all_band, counts = [], [], {"nights_seen": 0, "band_figure": 0, "shorter_than_4h": 0, "too_few_readings": 0,
                                        "eligible": 0, "people_under_5_nights": 0}
    flags, chan = [], {}
    for u in users:
        N = night_metrics(u, files[u], folders[u])["nights"]
        counts["nights_seen"] += len(N)
        rows = []
        for n in N:
            r = n["matched"]["reason"] or ""
            counts["shorter_than_4h"] += "shorter" in r
            counts["too_few_readings"] += "too few" in r
            if n["band"]["resting_hr"] is not None:
                counts["band_figure"] += 1
            rows.append((n["session_h"], n["hours_asleep"], n["band"]["resting_hr"], n["matched"]["hr_bpm"],
                         n["whole_session"]["hr_bpm"], n["band"]["resting_hrv"], n["matched"]["rmssd_ms"]))
        A = np.array(rows, dtype=float).reshape(-1, 7)
        band_ok = np.isfinite(A[:, 2]) & (A[:, 0] >= 3.0)
        if band_ok.sum() >= MIN_NIGHTS_PER_PERSON:
            all_band.append({"len": A[band_ok, 0], "band": A[band_ok, 2]})
        ok = np.isfinite(A[:, 2]) & np.isfinite(A[:, 3])
        if ok.sum() < MIN_NIGHTS_PER_PERSON:
            counts["people_under_5_nights"] += 1
            continue
        counts["eligible"] += int(ok.sum())
        E = A[ok]
        people.append({"len": E[:, 0], "asleep": E[:, 1], "band": E[:, 2], "matched": E[:, 3], "whole": E[:, 4],
                       "band_hrv": E[:, 5], "rmssd": E[:, 6]})
        judged = [n["off_usual"]["flag"] for n in N if n["off_usual"]["flag"] is not None]
        if judged:
            flags.append((sum(judged), len(judged)))
            for n in N:
                if n["off_usual"]["flag"] is None:
                    continue
                for name, c in n["off_usual"]["channels"].items():
                    if c["off"] is not None:
                        chan.setdefault(name, [0, 0])
                        chan[name][0] += 1
                        chan[name][1] += int(c["off"])
                if n["off_usual"]["flag"] and set(n["off_usual"]["off_channels"]) == {"hr_bpm", "ln_rmssd"}:
                    chan["_heart_pair_only"] = chan.get("_heart_pair_only", 0) + 1

    out = {"title": "Does night heart rate depend on night length? Band figure against a matched window",
           "kind": "descriptive, open half only, not a sealed test", "generated_local": time.strftime("%Y-%m-%d %H:%M"),
           "plan": PLAN,
           "sample": {"open_people_with_raw_and_computed": len(users), "people_used": len(people), **counts}}
    if len(people) < MIN_PEOPLE:
        out["suppressed"] = f"fewer than {MIN_PEOPLE} people with enough nights"
    else:
        L = np.concatenate([p["len"] for p in people])
        out["sample"]["night_length_h"] = {"p10": round(float(np.percentile(L, 10)), 2), "median": round(float(np.median(L)), 2),
                                           "p90": round(float(np.percentile(L, 90)), 2),
                                           "mean_within_person_sd": round(float(np.mean([np.std(p["len"], ddof=1) for p in people])), 2)}
        band, pb = _slope_block(people, "band", "len")
        matched, pm = _slope_block(people, "matched", "len")
        whole, _ = _slope_block(people, "whole", "len")
        out["primary"] = {"unit": "bpm per extra hour of night, within person", "band_resting_hr": band, "matched_window_hr": matched}
        if pb is not None and pm is not None:
            diff_obs = _pooled(pb[:2]) - _pooled(pm[:2])
            diff_b = _pooled(pb[:2], pb[2]) - _pooled(pm[:2], pb[2])        # same resampled people for both
            out["primary"]["difference_band_minus_matched"] = {
                "value": round(float(diff_obs), 3),
                "ci95": [round(float(np.percentile(diff_b, 2.5)), 3), round(float(np.percentile(diff_b, 97.5)), 3)],
                "share_of_resamples_below_zero": round(float((diff_b < 0).mean()), 4)}
        out["secondary"] = {
            "whole_session_median_hr": whole,
            "by_hours_asleep": {"band_resting_hr": _slope_block(people, "band", "asleep")[0],
                                "matched_window_hr": _slope_block(people, "matched", "asleep")[0]},
            "short_nights_vs_other": {"unit": "bpm, short minus other", "band_resting_hr": _short_block(people, "band", "len"),
                                      "matched_window_hr": _short_block(people, "matched", "len"),
                                      "whole_session_median_hr": _short_block(people, "whole", "len")},
            "variation": {"unit": "ms per extra hour of night, within person",
                          "band_resting_hrv": _slope_block(people, "band_hrv", "len")[0],
                          "matched_window_rmssd": _slope_block(people, "rmssd", "len")[0]},
            "band_all_nights_of_3h_or_more": _slope_block(all_band, "band", "len")[0],
        }
        if len(flags) >= MIN_PEOPLE:
            rate = np.array([a / b for a, b in flags])
            rng = np.random.default_rng(SEED)
            bb = rate[rng.integers(0, len(rate), (NBOOT, len(rate)))].mean(axis=1)
            out["off_usual_flag_rate"] = {"people": len(flags), "nights_judged": int(sum(b for _, b in flags)),
                                          "flags": int(sum(a for a, _ in flags)),
                                          "mean_rate_per_person": round(float(rate.mean()), 3),
                                          "ci95": [round(float(np.percentile(bb, 2.5)), 3), round(float(np.percentile(bb, 97.5)), 3)],
                                          "flags_where_only_heart_rate_and_variation_moved": int(chan.pop("_heart_pair_only", 0)),
                                          "measures": {k: {"nights_judged": v[0], "nights_off": v[1]} for k, v in sorted(chan.items())},
                                          "note": "How often the off-your-usual-range flag fired on the recorded nights. No label says which nights were truly unusual (the period includes a holiday and a hackathon), so this is a firing rate, not an accuracy."}
        else:
            out["off_usual_flag_rate"] = {"people": len(flags), "suppressed": f"fewer than {MIN_PEOPLE} people"}
        out["reading"] = _reading(out)
    Path(out_path).write_text(json.dumps(out, indent=1, allow_nan=False), encoding="utf-8")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--user", default=os.environ.get("SENSORBIO_USER_ID", "").strip())
    ap.add_argument("--computed", default=None, help="folder with a fresher REST pull for this user")
    ap.add_argument("--out", default=None, help="write the wearer's night metrics JSON here (not written by default)")
    ap.add_argument("--evidence", action="store_true", help="recompute nightly_evidence.json on the open half")
    args = ap.parse_args()
    if args.evidence:
        res = open_half_evidence()
        print(json.dumps({"file": str(EVIDENCE_FILE), **res["sample"]}))
        return
    files = engine.raw_files_by_user().get(args.user)
    folder = args.computed or engine.org_folders().get(args.user)
    if not files or not folder:
        raise SystemExit("no raw export or no computed data for that user id")
    res = night_metrics(args.user, files, folder)
    if args.out:
        Path(args.out).write_text(json.dumps(res, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    reg = res["summary"]["regularity"]
    print(json.dumps({**res["summary"]["counts"], "matched_not_scored": res["summary"]["matched_not_scored"],
                      "sri_available": reg["sri"]["value"] is not None, "sri_day_pairs": reg["sri"]["day_pairs"],
                      "mid_sleep_nights": reg["mid_sleep"]["nights"],
                      "social_jet_lag_available": reg["social_jet_lag"]["value_h"] is not None,
                      "sleep_debt_available": reg["sleep_debt"]["value_h"] is not None,
                      "file": args.out}))


if __name__ == "__main__":
    main()
