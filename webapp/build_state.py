"""Build the web app's data file from the wearer's own band data.

    E:\\sensorbio\\research\\venv\\Scripts\\python.exe build_state.py [--user ID] [--computed DIR] [--out FILE]

Raw beat intervals come from the dashboard exports under E:\\sensorbio\\raw; nights, 5-minute readings and steps come
from the Sensor Bio REST API pull (default: the wearer's folder under E:\\sensorbio\\data\\org; --computed points at a
fresher pull). Every reading is prepared the way the research benchmarks prepared band readings and scored with the
frozen feature code in ..\\features. Nothing is fitted here. Only the wearer's own data is read. Prints only counts.
"""
import argparse
import json
import os
import shutil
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
sys.path.insert(0, r"E:\sensorbio\research\benchmarks\twin\tools")
import engine            # noqa: E402  loaders only
import sbfeatures as sb  # noqa: E402
import twin_common       # noqa: E402
from sbfeatures.rhythm_learned import rhythm_score_learned  # noqa: E402

WIN_S, MIN_N, REC_MIN_S, REC_KEEP_S = 45.0, 20, 150.0, 300.0
RHYTHM_RESULTS = Path(r"E:\sensorbio\research\results\rhythm-r1-learned-band-negatives-6f545131")


def window(t, v, start, length):
    keep = (t >= start) & (t < start + length) & (v >= 300) & (v <= 2000)
    return [float(x) for x in v[keep]]


def num(x, nd):
    return round(float(x), nd) if x is not None and np.isfinite(x) else None


def med(xs, nd=1):
    xs = [x for x in xs if x is not None]
    return round(float(np.median(xs)), nd) if xs else None


def local_day(t_ms):
    return time.strftime("%Y-%m-%d", time.localtime(t_ms / 1000))


def build(user, computed, rates=(6.0, 10.0, 15.0)):
    files = engine.raw_files_by_user().get(user)
    folder = Path(computed) if computed else engine.org_folders().get(user)
    if not files or not folder:
        raise SystemExit("no raw export or no computed data for that user id")
    df = pd.concat([pd.read_csv(f, usecols=["ts(ns)", "bbiVal", "temperature_degC"]) for f in files]).drop_duplicates()
    beats, temp = df[df.bbiVal.notna()], df[df.temperature_degC.notna()].sort_values("ts(ns)")
    pairs = sorted(set(zip(beats["ts(ns)"].to_numpy() / 1e9, beats.bbiVal.to_numpy(dtype=float))))
    T, V = np.array([p[0] for p in pairs]), np.array([p[1] for p in pairs])

    sleep = engine.load_json(folder, "sleep.json", {})
    sessions = [(s["start_timestamp"], s["end_timestamp"]) for ss in sleep.values() for s in ss
                if s.get("start_timestamp") and s.get("end_timestamp")]
    steps = sorted((r["timestamp"], r.get("steps") or 0) for r in engine.load_json(folder, "steps.json", []) if "timestamp" in r)
    st, sv = np.array([s[0] for s in steps], dtype=np.int64), np.array([s[1] for s in steps], dtype=float)
    tt = (temp["ts(ns)"].to_numpy() // 1_000_000).astype(np.int64)

    rows, recs = [], []
    for b in sb.cut_bursts(T, V):
        a, e = np.searchsorted(T, b["t_start"], "left"), np.searchsorted(T, b["t_end"], "right")
        t, v = T[a:e], V[a:e]
        onset = t[0] - v[0] / 1000.0
        rr = window(t, v, onset, WIN_S)
        if len(rr) < MIN_N:
            continue
        rows.append({"t_ms": int(b["t_start"] * 1000), "rr": rr})
        dur = b["t_end"] - b["t_start"]
        if dur >= REC_MIN_S:
            ok = (v >= 300) & (v <= 2000) & (t - onset < REC_KEEP_S)
            w30 = [window(t, v, onset + 30 * k, 30) for k in range(6)]
            w45 = [window(t, v, onset + 45 * k, 45) for k in range(int(min(dur, REC_KEEP_S) // 45))]
            recs.append({"t_ms": int(b["t_start"] * 1000), "dur_s": round(dur, 1), "paced_bpm": None,
                         "beat_s": [round(float(x - onset), 3) for x in t[ok]], "rr_ms": [int(x) for x in v[ok]],
                         "breath_per_45s": [num(sb.breath_rate(w), 2) if len(w) >= MIN_N else None for w in w45],
                         "pacer": {f"{r:g}": sb.pacer_session(w30, r, 30, 3) for r in rates}})
    at = np.array([r["t_ms"] for r in rows], dtype=np.int64)
    skin = engine.nearest(tt, temp.temperature_degC.to_numpy(), at, 3 * 60_000)
    asleep = np.zeros(len(rows), dtype=bool)
    for a, e in sessions:
        asleep |= (at >= a) & (at <= e)
    steps10, _ = engine.prev_window_sum(st, sv, at, engine.TEN_MIN_MS)
    worn = np.isnan(skin) | (skin >= engine.WORN_DEG_C)

    tau_val = json.loads((RHYTHM_RESULTS / "val.json").read_text(encoding="utf-8"))["metrics"]["tau_band"]["value"]
    th_ar = sb.THRESHOLD_5PCT_REST_DEV["freeform"]
    aw = [i for i in range(len(rows)) if worn[i] and not asleep[i]]
    ar = dict(zip(aw, sb.arousal_step_scores([rows[i]["t_ms"] / 1000.0 for i in aw], [rows[i]["rr"] for i in aw],
                                             [bool(steps10[i] > 0) for i in aw], "freeform")))
    R = {k: [] for k in ("t_ms", "asleep", "worn", "moving", "n", "hr", "breath", "rhythm", "rhythm_learned",
                         "rhythm_flag", "arousal", "arousal_flag")}
    for i, r in enumerate(rows):
        rr = r["rr"]
        rl = float(rhythm_score_learned(rr)) if worn[i] else None
        vals = {"t_ms": r["t_ms"], "asleep": int(asleep[i]), "worn": int(worn[i]), "moving": int(steps10[i] > 0),
                "n": len(rr), "hr": round(60000.0 / float(np.median(rr)), 1),
                "breath": num(sb.breath_rate(rr), 2) if worn[i] else None,
                "rhythm": num(sb.rhythm_score(rr), 4) if worn[i] else None, "rhythm_learned": num(rl, 4),
                "rhythm_flag": int(rl is not None and rl > tau_val), "arousal": num(ar.get(i), 2),
                "arousal_flag": int(i in ar and steps10[i] <= 0 and ar[i] > th_ar)}
        for k, v in vals.items():
            R[k].append(v)

    # a few readings with their intervals, for beat-to-beat pictures (the wearer's own, chosen by score rank)
    scored = sorted((x, i) for i, x in enumerate(R["rhythm_learned"]) if x is not None)
    pick = {"typical": [scored[len(scored) // 2][1]], "highest": [i for _, i in scored[-3:]][::-1]}
    exemplars = {k: [{"t_ms": R["t_ms"][i], "asleep": R["asleep"][i], "hr": R["hr"][i], "rhythm_learned": R["rhythm_learned"][i],
                      "rhythm_flag": R["rhythm_flag"][i], "rr_ms": [int(x) for x in rows[i]["rr"]]} for i in idx]
                 for k, idx in pick.items()}

    days = {}
    for i, t in enumerate(R["t_ms"]):
        days.setdefault(local_day(t), []).append(i)
    day_rows = [{"local_date": d, "readings": len(ix),
                 "hr_awake_median": med([R["hr"][i] for i in ix if R["worn"][i] and not R["asleep"][i]]),
                 "hr_asleep_median": med([R["hr"][i] for i in ix if R["worn"][i] and R["asleep"][i]]),
                 "breath_asleep_median": med([R["breath"][i] for i in ix if R["asleep"][i]]),
                 "arousal_flags": sum(R["arousal_flag"][i] for i in ix), "rhythm_flags": sum(R["rhythm_flag"][i] for i in ix)}
                for d, ix in sorted(days.items())]

    nights = [{"date": n["date"], "hours_asleep": n["decision"]["hours_asleep"], "bedtime_h": n["decision"]["bedtime_h"],
               **{k: n["outcome"][k] for k in sb.baseline.TARGETS}, "night_breath_band": n["outcome"].get("brpm")}
              for n in twin_common.nights_of(twin_common.load_raw(folder))]
    for i, n in enumerate(nights):
        n["expected"] = sb.personal_baseline(nights[:i], n["hours_asleep"]) if i >= 3 else None

    # the band's own 5-minute readings from the REST API: heart rate by local day and hour, and the latest reading
    bio = sorted((r["timestamp"], r.get("bpm"), r.get("hrv"), r.get("brpm")) for r in engine.load_json(folder, "biometrics.json", [])
                 if "timestamp" in r and r.get("bpm"))
    grid = {}
    for t, bpm, _, _ in bio:
        lt = time.localtime(t / 1000)
        grid.setdefault(time.strftime("%Y-%m-%d", lt), {}).setdefault(lt.tm_hour, []).append(bpm)
    gdays = sorted(grid)
    hr_grid = {"days": gdays, "hours": list(range(24)),
               "bpm": [[med(grid[d].get(h, []), 1) for h in range(24)] for d in gdays]}
    latest = None if not bio else {"t_ms": bio[-1][0], "bpm": bio[-1][1], "hrv": bio[-1][2], "brpm": bio[-1][3]}

    return {
        "meta": {"generated_local": time.strftime("%Y-%m-%d %H:%M"), "generated_ms": int(time.time() * 1000),
                 "sources": {"raw_intervals": "Sensor Bio dashboard raw export (beat-to-beat intervals, skin temperature)",
                             "computed": "Sensor Bio REST API (/v1/biometrics, /v1/sleep, /v1/steps, /v1/scores)",
                             "raw_exports": len(files), "rest_readings": len(bio)},
                 "first_reading_ms": R["t_ms"][0], "last_reading_ms": R["t_ms"][-1],
                 "last_rest_reading_ms": latest["t_ms"] if latest else None,
                 "counts": {"readings": len(rows), "asleep": int(asleep.sum()), "not_worn": int((~worn).sum()),
                            "days": len(day_rows), "nights": len(nights), "recordings": len(recs),
                            "rhythm_flags": int(sum(R["rhythm_flag"])), "arousal_flags": int(sum(R["arousal_flag"]))}},
        "thresholds": {"arousal_step_bpm": th_ar, "rhythm_learned": tau_val, "rhythm_budget": "1 reading in 2000",
                       "pacer_window_s": 30, "pacer_window_score": sb.THRESHOLD_5PCT_DEV[30], "pacer_windows": 6,
                       "pacer_min_pass": 4},
        "usual_range": sb.personal_baseline(nights) if nights else None,
        "sleep_score_points_per_hour": sb.baseline.SLEEP_SCORE_PER_HOUR, "sleep_hours_cap": sb.baseline.HOURS_CAP,
        "nights": nights, "days": day_rows, "hr_grid": hr_grid, "latest": latest,
        "readings": R, "recordings": recs, "exemplars": exemplars,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--user", default=os.environ.get("SENSORBIO_USER_ID", "").strip())
    ap.add_argument("--computed", default=None, help="folder with a fresher REST pull for this user (same file names)")
    ap.add_argument("--out", default=str(HERE / "data" / "state.json"))
    args = ap.parse_args()
    state = build(args.user, args.computed)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    tmp.replace(out)
    ev = ROOT / "features" / "results.json"
    if ev.exists():
        shutil.copyfile(ev, out.parent / "evidence.json")
    print(json.dumps({**state["meta"]["counts"], "grid_days": len(state["hr_grid"]["days"]),
                      "file": str(out), "kb": round(out.stat().st_size / 1024)}))


if __name__ == "__main__":
    main()
