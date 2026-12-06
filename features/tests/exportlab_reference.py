"""Python reference for tests/test_exportlab.mjs: prepare the wearer's readings from their own raw exports with the
Python features, the way webapp/build_state.py does, and save one compact comparison file.

    E:\\sensorbio\\research\\venv\\Scripts\\python.exe tests\\exportlab_reference.py [--user ID] [--out FILE]

Writes E:\\sensorbio\\out\\features\\exportlab_reference.json (the wearer's own values, kept on E:, not a deliverable).
The raw files are named there by size and SHA-256 only, never by user id. Prints counts and timings only.
Two views are saved:
  export   what a raw export alone supports: no sleep sessions, no steps; arousal treats every worn reading as awake
           and still (this is what features/js/exportlab.js computes from a dropped file);
  app      the same readings with the wearer's sleep sessions and step counts, taken from build_state.build() itself.
Nothing is fitted here and nothing under research/ is written.
"""
import argparse
import hashlib
import json
import os
import random
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
os.environ.setdefault("SENSORBIO_DATA_DIR", r"E:\sensorbio")
sys.path.insert(0, str(HERE.parent / "python"))
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "webapp"))
import engine            # noqa: E402  loaders only; importing it loads the wearer's id into the environment
import sbfeatures as sb  # noqa: E402
import build_state as bs  # noqa: E402  the app's builder (read, never edited)
from sbfeatures.rhythm_learned import rhythm_score_learned  # noqa: E402

RATES = (6.0, 10.0, 15.0)


def fl(x):
    """A float for JSON, None if missing or not finite."""
    return float(x) if x is not None and np.isfinite(x) else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--user", default=os.environ.get("SENSORBIO_USER_ID", "").strip())
    ap.add_argument("--out", default=str(engine.DATA_ROOT / "out" / "features" / "exportlab_reference.json"))
    args = ap.parse_args()
    files = engine.raw_files_by_user().get(args.user)
    folder = engine.org_folders().get(args.user)
    if not files:
        sys.exit("no raw export for that user id")
    files = sorted(files, key=lambda f: (f.stat().st_size, f.parent.parent.name))

    # ---- the same preparation as build_state.build(), keeping unrounded scores
    t0 = time.perf_counter()
    df = pd.concat([pd.read_csv(f, usecols=["ts(ns)", "bbiVal", "temperature_degC"]) for f in files]).drop_duplicates()
    beats, temp = df[df.bbiVal.notna()], df[df.temperature_degC.notna()].sort_values("ts(ns)")
    pairs = sorted(set(zip(beats["ts(ns)"].to_numpy() / 1e9, beats.bbiVal.to_numpy(dtype=float))))
    T, V = np.array([p[0] for p in pairs]), np.array([p[1] for p in pairs])
    tt = (temp["ts(ns)"].to_numpy() // 1_000_000).astype(np.int64)
    t1 = time.perf_counter()

    rows, recs = [], []
    for b in sb.cut_bursts(T, V):
        a, e = np.searchsorted(T, b["t_start"], "left"), np.searchsorted(T, b["t_end"], "right")
        t, v = T[a:e], V[a:e]
        onset = t[0] - v[0] / 1000.0
        rr = bs.window(t, v, onset, bs.WIN_S)
        if len(rr) < bs.MIN_N:
            continue
        rows.append({"t_ms": int(b["t_start"] * 1000), "rr": rr})
        dur = b["t_end"] - b["t_start"]
        if dur >= bs.REC_MIN_S:
            ok = (v >= 300) & (v <= 2000) & (t - onset < bs.REC_KEEP_S)
            w30 = [bs.window(t, v, onset + 30 * k, 30) for k in range(6)]
            w45 = [bs.window(t, v, onset + 45 * k, 45) for k in range(int(min(dur, bs.REC_KEEP_S) // 45))]
            recs.append({"t_ms": int(b["t_start"] * 1000), "dur_s": round(dur, 1),
                         "beat_s": [round(float(x - onset), 3) for x in t[ok]], "rr_ms": [int(x) for x in v[ok]],
                         "breath_per_45s_raw": [fl(sb.breath_rate(w)) if len(w) >= bs.MIN_N else None for w in w45],
                         "breath_per_45s": [bs.num(sb.breath_rate(w), 2) if len(w) >= bs.MIN_N else None for w in w45],
                         "pacer": {f"{r:g}": sb.pacer_session(w30, r, 30, 3) for r in RATES}})
    t2 = time.perf_counter()
    at = np.array([r["t_ms"] for r in rows], dtype=np.int64)
    skin = engine.nearest(tt, temp.temperature_degC.to_numpy(), at, 3 * 60_000)
    worn = np.isnan(skin) | (skin >= engine.WORN_DEG_C)
    tau_val = json.loads((bs.RHYTHM_RESULTS / "val.json").read_text(encoding="utf-8"))["metrics"]["tau_band"]["value"]
    th_ar = sb.THRESHOLD_5PCT_REST_DEV["freeform"]

    hr = [60000.0 / float(np.median(r["rr"])) for r in rows]
    breath = [fl(sb.breath_rate(r["rr"])) if worn[i] else None for i, r in enumerate(rows)]
    rhythm = [fl(sb.rhythm_score(r["rr"])) if worn[i] else None for i, r in enumerate(rows)]
    t3 = time.perf_counter()
    learned = [float(rhythm_score_learned(r["rr"])) if worn[i] else None for i, r in enumerate(rows)]
    t4 = time.perf_counter()

    # ---- export view: no sleep, no steps -> every worn reading awake and still
    aw = [i for i in range(len(rows)) if worn[i]]
    ar = dict(zip(aw, sb.arousal_step_scores([rows[i]["t_ms"] / 1000.0 for i in aw], [rows[i]["rr"] for i in aw],
                                             [False for _ in aw], "freeform")))
    ex_arousal = [fl(ar.get(i)) for i in range(len(rows))]
    ex_flag = [int(i in ar and ar[i] > th_ar) for i in range(len(rows))]
    rflag = [int(x is not None and x > tau_val) for x in learned]
    pub = {"hr": [round(x, 1) for x in hr], "breath": [bs.num(x, 2) for x in breath], "rhythm": [bs.num(x, 4) for x in rhythm],
           "rhythm_learned": [bs.num(x, 4) for x in learned], "arousal": [bs.num(ar.get(i), 2) for i in range(len(rows))]}
    days = {}
    for i, r in enumerate(rows):
        days.setdefault(bs.local_day(r["t_ms"]), []).append(i)
    ex_days = [{"local_date": d, "readings": len(ix), "worn_readings": int(sum(bool(worn[i]) for i in ix)),
                "hr_median": bs.med([pub["hr"][i] for i in ix if worn[i]]),
                "breath_median": bs.med([pub["breath"][i] for i in ix if worn[i]]),
                "arousal_flags": sum(ex_flag[i] for i in ix), "rhythm_flags": sum(rflag[i] for i in ix)}
               for d, ix in sorted(days.items())]

    # ---- app view: build_state.build() itself, plus the sleep sessions and steps it used
    app = None
    if folder:
        tb = time.perf_counter()
        state = bs.build(args.user, None, RATES)
        build_s = time.perf_counter() - tb
        R = state["readings"]
        same = (R["t_ms"] == [r["t_ms"] for r in rows] and R["n"] == [len(r["rr"]) for r in rows] and R["hr"] == pub["hr"]
                and R["breath"] == pub["breath"] and R["rhythm"] == pub["rhythm"] and R["rhythm_learned"] == pub["rhythm_learned"]
                and R["worn"] == [int(w) for w in worn])
        sleep = engine.load_json(folder, "sleep.json", {})
        sessions = [[s["start_timestamp"], s["end_timestamp"]] for ss in sleep.values() for s in ss
                    if s.get("start_timestamp") and s.get("end_timestamp")]
        steps = sorted([r["timestamp"], r.get("steps") or 0] for r in engine.load_json(folder, "steps.json", []) if "timestamp" in r)
        app = {"replication_equals_build_state": bool(same), "build_seconds": round(build_s, 2), "sleep": sessions, "steps": steps,
               "readings": {k: R[k] for k in ("asleep", "worn", "moving", "arousal", "arousal_flag", "rhythm_flag")},
               "days": state["days"], "counts": state["meta"]["counts"],
               "recordings": [{k: r[k] for k in ("t_ms", "dur_s", "beat_s", "rr_ms", "breath_per_45s", "pacer")} for r in state["recordings"]]}

    rng = random.Random(18)                                # rounding vectors (synthetic numbers): Python's round() is the reference
    xs = [rng.uniform(0, 200) for _ in range(300)] + [k / 8 for k in range(1, 400, 3)] + [k / 16 + 30 for k in range(1, 200, 2)] + [31.25, 93.75, 2.675, 1.005, 0.125, 72.35, -31.25, -0.0001]
    out = {
        "made_local": time.strftime("%Y-%m-%d %H:%M"), "read_me": "Wearer's own values for a parity test. Local only.",
        "files": [{"bytes": f.stat().st_size, "sha256": hashlib.sha256(f.read_bytes()).hexdigest()} for f in files],
        "tau_val": tau_val, "th_arousal": th_ar, "rates": list(RATES),
        "seconds": {"read_and_sort": round(t1 - t0, 3), "prepare": round(t2 - t1, 3), "score_no_fit": round(t3 - t2, 3), "score_learned": round(t4 - t3, 3)},
        "counts": {"rows": int(len(df)), "beats": int(len(T)), "temperature_samples": int(len(tt)), "readings": len(rows), "worn": int(worn.sum()),
                   "recordings": len(recs), "days": len(ex_days)},
        "readings": {"t_ms": [r["t_ms"] for r in rows], "n": [len(r["rr"]) for r in rows], "worn": [int(w) for w in worn],
                     "hr": hr, "breath": breath, "rhythm": rhythm, "rhythm_learned": learned},
        "published": pub,
        "export": {"arousal": ex_arousal, "arousal_flag": ex_flag, "rhythm_flag": rflag, "days": ex_days, "recordings": recs},
        "app": app,
        "round_cases": [[x, nd, round(x, nd)] for x in xs for nd in (1, 2, 3, 4)],
    }
    p = Path(args.out)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(out, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    print(json.dumps({"files": len(files), **out["counts"], "seconds": out["seconds"],
                      "app_view": None if app is None else {"replication_equals_build_state": app["replication_equals_build_state"],
                                                            "build_seconds": app["build_seconds"], "sleep_sessions": len(app["sleep"]), "step_rows": len(app["steps"])},
                      "kb": round(p.stat().st_size / 1024)}))


if __name__ == "__main__":
    main()
