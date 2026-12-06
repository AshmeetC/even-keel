"""Run the packaged features on the wearer's own band data and write one JSON file an app can load.

    E:\\sensorbio\\research\\venv\\Scripts\\python.exe examples\\run_on_wearer.py [--user USER_ID] [--rates 6 10 15]

Reads the raw exports under E:\\sensorbio\\raw and the computed data under E:\\sensorbio\\data\\org, writes
E:\\sensorbio\\out\\features\\wearer.json. Prints only counts. Nothing here is fitted or tuned: every burst is
prepared the way the benchmarks prepared band bursts (one 45 s window from the first beat, intervals 300..2000 ms,
at least 20 of them) and scored with the frozen logic. What each number means, how well it was validated and what
may be said about it: ..\\RESULTS.md. Every flag is a candidate episode on a wellness device, never a finding.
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
ROOT = HERE.parent.parent                                   # the sensorbio project folder
os.environ.setdefault("SENSORBIO_DATA_DIR", r"E:\sensorbio")
sys.path.insert(0, str(HERE.parent / "python"))
sys.path.insert(0, str(ROOT))
sys.path.insert(0, r"E:\sensorbio\research\benchmarks\twin\tools")
import engine            # noqa: E402  loaders only (files, sleep sessions, steps, skin temperature)
import sbfeatures as sb  # noqa: E402
import twin_common       # noqa: E402  the twin benchmark's own definition of a night
from sbfeatures.rhythm_learned import rhythm_score_learned  # noqa: E402

WIN_S, MIN_N, SPOT_MIN_S = 45.0, 20, 150.0
RHYTHM_RESULTS = Path(r"E:\sensorbio\research\results\rhythm-r1-learned-band-negatives-6f545131")


def window(t, v, start, length):
    """Intervals whose beat falls in [start, start + length), limited to 300..2000 ms."""
    keep = (t >= start) & (t < start + length) & (v >= 300) & (v <= 2000)
    return [float(x) for x in v[keep]]


def med(xs):
    xs = [x for x in xs if x is not None]
    return round(float(np.median(xs)), 1) if xs else None


def num(x, nd):
    """A finite number rounded for JSON, else None."""
    return round(float(x), nd) if x is not None and np.isfinite(x) else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--user", default=os.environ.get("SENSORBIO_USER_ID", "").strip())
    ap.add_argument("--rates", nargs="*", type=float, default=[6.0, 10.0, 15.0],
                    help="pacer rates (breaths/min) to test on every continuous recording of 2.5 min or more")
    ap.add_argument("--out", default=str(engine.DATA_ROOT / "out" / "features" / "wearer.json"))
    args = ap.parse_args()
    files, folders = engine.raw_files_by_user().get(args.user), engine.org_folders().get(args.user)
    if not files or not folders:
        sys.exit("no raw export or no computed data for that user id (set SENSORBIO_USER_ID or pass --user)")

    df = pd.concat([pd.read_csv(f, usecols=["ts(ns)", "bbiVal", "temperature_degC"]) for f in files]).drop_duplicates()
    beats, temp = df[df.bbiVal.notna()], df[df.temperature_degC.notna()].sort_values("ts(ns)")
    pairs = sorted(set(zip(beats["ts(ns)"].to_numpy() / 1e9, beats.bbiVal.to_numpy(dtype=float))))
    T, V = np.array([p[0] for p in pairs]), np.array([p[1] for p in pairs])
    cut = sb.cut_bursts(T, V)

    # context, loaded the way the benchmarks loaded it
    sessions = [(s["start_timestamp"], s["end_timestamp"]) for ss in engine.load_json(folders, "sleep.json", {}).values()
                for s in ss if s.get("start_timestamp") and s.get("end_timestamp")]
    steps = sorted((r["timestamp"], r.get("steps") or 0) for r in engine.load_json(folders, "steps.json", []) if "timestamp" in r)
    st, sv = np.array([s[0] for s in steps], dtype=np.int64), np.array([s[1] for s in steps], dtype=float)
    tt = (temp["ts(ns)"].to_numpy() // 1_000_000).astype(np.int64)

    rows, spots = [], []
    for b in cut:
        a, e = np.searchsorted(T, b["t_start"], "left"), np.searchsorted(T, b["t_end"], "right")
        t, v = T[a:e], V[a:e]                               # the burst's beat times and intervals
        onset = t[0] - v[0] / 1000.0                        # the window starts at the onset of the first interval
        rr = window(t, v, onset, WIN_S)
        if len(rr) < MIN_N:
            continue
        rows.append({"t_ms": int(b["t_start"] * 1000), "dur_s": round(b["t_end"] - b["t_start"], 1), "rr": rr})
        if b["t_end"] - b["t_start"] >= SPOT_MIN_S:
            w30 = [window(t, v, onset + 30 * k, 30) for k in range(6)]
            w45 = [window(t, v, onset + 45 * k, 45) for k in range(int((b["t_end"] - onset) // 45))]
            spots.append({"t_ms": int(b["t_start"] * 1000), "dur_s": round(b["t_end"] - b["t_start"], 1),
                          "breath_rate_per_45s": [num(sb.breath_rate(w), 2) if len(w) >= MIN_N else None for w in w45],
                          "pacer": {f"{r:g}": sb.pacer_session(w30, r, 30, 3) for r in args.rates}})
    if not rows:
        sys.exit("no usable bursts")
    at = np.array([r["t_ms"] for r in rows], dtype=np.int64)
    skin = engine.nearest(tt, temp.temperature_degC.to_numpy(), at, 3 * 60_000)
    asleep = np.zeros(len(rows), dtype=bool)
    for a, e in sessions:
        asleep |= (at >= a) & (at <= e)
    steps10, _ = engine.prev_window_sum(st, sv, at, engine.TEN_MIN_MS)
    worn = np.isnan(skin) | (skin >= engine.WORN_DEG_C)

    # thresholds: arousal from open dev rest; learned rhythm from band wearers the model never saw (sealed val)
    tau_val = json.loads((RHYTHM_RESULTS / "val.json").read_text(encoding="utf-8"))["metrics"]["tau_band"]["value"]
    th_ar = sb.THRESHOLD_5PCT_REST_DEV["freeform"]

    aw = [i for i in range(len(rows)) if worn[i] and not asleep[i]]            # arousal: awake and worn only
    ar = dict(zip(aw, sb.arousal_step_scores([rows[i]["t_ms"] / 1000.0 for i in aw], [rows[i]["rr"] for i in aw],
                                             [bool(steps10[i] > 0) for i in aw], "freeform")))
    out_rows = []
    for i, r in enumerate(rows):
        rr = r["rr"]
        rl = float(rhythm_score_learned(rr)) if worn[i] else None
        out_rows.append({
            "t_ms": r["t_ms"], "asleep": bool(asleep[i]), "worn": bool(worn[i]), "moving": bool(steps10[i] > 0),
            "n": len(rr), "hr": round(60000.0 / float(np.median(rr)), 1),
            "breath": num(sb.breath_rate(rr), 2) if worn[i] else None,
            "rhythm": num(sb.rhythm_score(rr), 4) if worn[i] else None,
            "rhythm_learned": num(rl, 4),
            "rhythm_flag": bool(rl is not None and rl > tau_val),
            "arousal": num(ar.get(i), 2),
            "arousal_flag": bool(i in ar and steps10[i] <= 0 and ar[i] > th_ar),   # still bursts only, as judged
        })

    days = {}
    for r in out_rows:
        days.setdefault(time.strftime("%Y-%m-%d", time.localtime(r["t_ms"] / 1000)), []).append(r)
    day_rows = [{"local_date": d, "bursts": len(v),
                 "hr_awake_median": med([x["hr"] for x in v if x["worn"] and not x["asleep"]]),
                 "hr_asleep_median": med([x["hr"] for x in v if x["worn"] and x["asleep"]]),
                 "breath_asleep_median": med([x["breath"] for x in v if x["asleep"]]),
                 "arousal_flags": sum(x["arousal_flag"] for x in v),
                 "rhythm_flags": sum(x["rhythm_flag"] for x in v)} for d, v in sorted(days.items())]

    nights = [{"date": n["date"], "hours_asleep": n["decision"]["hours_asleep"],
               **{k: n["outcome"][k] for k in sb.baseline.TARGETS}} for n in twin_common.nights_of(twin_common.load_raw(folders))]
    night_rows = [{**n, "expected": sb.personal_baseline(nights[:i], n["hours_asleep"])} for i, n in enumerate(nights) if i >= 3]

    out = {
        "generated_local": time.strftime("%Y-%m-%d %H:%M"),
        "read_me": "Wellness features, not medical findings. Flags are candidate episodes. See features/RESULTS.md.",
        "thresholds": {"arousal_step_bpm": th_ar, "arousal_source": "flagged 5% of quiet rest on open dev (lab wrist device)",
                       "rhythm_learned": tau_val, "rhythm_source": "1 in 2000 bursts of 6 band wearers the model never saw (sealed validation)",
                       "pacer_window_30s": sb.THRESHOLD_5PCT_DEV[30], "pacer_rule": "six 30 s windows, following if at least 3 pass"},
        "counts": {"bursts": len(out_rows), "asleep": int(asleep.sum()), "not_worn": int((~worn).sum()),
                   "arousal_flags": sum(r["arousal_flag"] for r in out_rows), "rhythm_flags": sum(r["rhythm_flag"] for r in out_rows),
                   "continuous_recordings": len(spots), "nights": len(nights)},
        "days": day_rows, "nights": night_rows,
        "usual_range": sb.personal_baseline(nights) if nights else None,
        "sleep_score_points_per_hour_asleep": sb.baseline.SLEEP_SCORE_PER_HOUR, "sleep_hours_cap": sb.baseline.HOURS_CAP,
        "continuous_recordings": spots, "bursts": out_rows,
    }
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(out, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    print(json.dumps({**out["counts"], "days": len(day_rows), "file": args.out,
                      "kb": round(Path(args.out).stat().st_size / 1024)}))


if __name__ == "__main__":
    main()
