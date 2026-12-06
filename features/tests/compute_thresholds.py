"""Recompute the pacer per-window thresholds (5% of open dev negatives, subjects weighted equally) with the
pacecheck track's own _tau function. Reads only pacecheck/v1/dev (open split). Prints a dict to paste into pacer.py."""
import json, sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "python"))
sys.dont_write_bytecode = True
sys.path.insert(0, r"C:\Users\DarkerCyan\sensorbio\research")
from sbr.tracks.pacecheck import _Block, _tau   # read-only use of the track's scorer
from sbfeatures.pacer import pacer_score

DEV = Path(r"E:\sensorbio\research\benchmarks\pacecheck\v1\dev")


def main():
    inp = {r["trial_id"]: r for r in map(json.loads, open(DEV / "inputs" / "trials.jsonl", encoding="utf-8"))}
    rows = [json.loads(l) for l in open(DEV / "labels" / "trials.jsonl", encoding="utf-8") if l.strip()]
    for r in rows:
        x = inp[r["trial_id"]]
        r["score"] = pacer_score(x["rr_ms"], x["pacer_bpm"])
    subs = sorted({r["subject"] for r in rows})
    idx = {s: i for i, s in enumerate(subs)}
    out = {}
    for W in (15, 20, 30, 45):
        b = _Block([r for r in rows if r["window_s"] == W], idx)
        tau, theta = _tau(b, np.ones(len(subs)), len(subs), 0.05)
        out[W] = tau
        print(f"W={W}s tau={tau!r} tie_weight={theta:.4f} negatives={int((b.y == 0).sum())}")
    print("THRESHOLD_5PCT_DEV =", out)


if __name__ == "__main__":
    main()
