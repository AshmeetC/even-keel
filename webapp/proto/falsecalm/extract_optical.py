"""Extract the wearer's own raw optical (green PPG) signal and beat intervals for the six continuous
recordings in webapp/data/state.json, into webapp/data/optical_recordings.json.

Run: E:\\sensorbio\\research\\venv\\Scripts\\python.exe webapp\\proto\\falsecalm\\extract_optical.py
Rough hackathon code. Prints no ids and no raw values, only counts.
"""
import glob, json, os, sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve()
WEBAPP = HERE.parents[2]
ROOT = WEBAPP.parent
sys.path.insert(0, str(ROOT))
import engine  # noqa: E402,F401  (sets SENSORBIO_USER_ID)

UID = os.environ["SENSORBIO_USER_ID"]
OUT = WEBAPP / "data" / "optical_recordings.json"
HZ_OUT = 25          # downsample 50 Hz -> 25 Hz (pulse shape is well below 5 Hz)
PAD_MS = 2000

state = json.loads((WEBAPP / "data" / "state.json").read_text(encoding="utf-8"))
recs = state["recordings"]
wins = []
for r in recs:
    t0 = int(r["t_ms"])
    t1 = t0 + int(1000 * max(r["beat_s"][-1], min(r["dur_s"], 300))) + PAD_MS
    wins.append((t0 - PAD_MS, t1))

ppg_files = sorted(glob.glob(rf"E:\sensorbio\raw\export_*\**\raw_imu_ppg\{UID}.csv", recursive=True))
bbi_files = sorted(glob.glob(rf"E:\sensorbio\raw\export_*\**\raw_bbi_temperature\{UID}.csv", recursive=True))
print(f"optical files: {len(ppg_files)}, interval files: {len(bbi_files)}, recordings: {len(recs)}")

def collect(files, cols, rename):
    got = [[] for _ in wins]
    lo_all = min(w[0] for w in wins) * 1_000_000
    hi_all = max(w[1] for w in wins) * 1_000_000
    for f in files:
        for ch in pd.read_csv(f, usecols=cols, chunksize=2_000_000):
            ts = ch["ts(ns)"].to_numpy(dtype=np.int64)
            if ts.size == 0 or ts.max() < lo_all or ts.min() > hi_all:
                continue
            for i, (a, b) in enumerate(wins):
                m = (ts >= a * 1_000_000) & (ts <= b * 1_000_000)
                if m.any():
                    got[i].append(ch[m].rename(columns=rename))
    out = []
    for g in got:
        if not g:
            out.append(None); continue
        d = pd.concat(g).drop_duplicates(subset=["ts"]).sort_values("ts")
        out.append(d)
    return out

ppg = collect(ppg_files, ["ts(ns)", "ppg_green"], {"ts(ns)": "ts"})
bbi = collect(bbi_files, ["ts(ns)", "bbiVal"], {"ts(ns)": "ts"})

result = {
    "made_by": "webapp/proto/falsecalm/extract_optical.py",
    "what": "The wearer's own raw green optical signal and beat intervals for the continuous recordings in state.json, matched by time. Optical downsampled to 25 Hz (mean of sample pairs), as integers relative to the recording's first sample.",
    "hz": HZ_OUT,
    "recordings": [],
}
for i, r in enumerate(recs):
    t0 = int(r["t_ms"])
    entry = {"t_ms": t0, "dur_s": r["dur_s"], "optical": None, "optical_t0_ms": None, "optical_gaps": 0,
             "raw_rr_ms": None, "raw_beat_s": None, "n_optical_50hz": 0}
    d = ppg[i]
    if d is not None and len(d) > 200:
        ts_ms = d["ts"].to_numpy(dtype=np.int64) / 1e6
        g = d["ppg_green"].to_numpy(dtype=float)
        # resample on a regular 25 Hz grid from the first sample; mark gaps > 0.2 s as null
        start = ts_ms[0]
        grid = np.arange(start, ts_ms[-1], 1000 / HZ_OUT)
        vals = np.interp(grid, ts_ms, g)
        idx = np.searchsorted(ts_ms, grid)
        idx = np.clip(idx, 1, len(ts_ms) - 1)
        gap = (ts_ms[idx] - ts_ms[idx - 1]) > 200
        base = float(np.nanmedian(vals))
        arr = [None if gp else int(round(v - base)) for v, gp in zip(vals, gap)]
        entry.update(optical=arr, optical_t0_ms=int(round(start)), optical_base=int(round(base)),
                     optical_gaps=int(gap.sum()), n_optical_50hz=int(len(d)))
    b = bbi[i]
    if b is not None and len(b) > 5:
        bt = b["ts"].to_numpy(dtype=np.int64) / 1e6
        bv = b["bbiVal"].to_numpy(dtype=float)
        keep = (bt >= t0) & np.isfinite(bv) & (bv > 250) & (bv < 2500)
        entry["raw_rr_ms"] = [int(v) for v in bv[keep]]
        entry["raw_beat_s"] = [round((t - t0) / 1000, 3) for t in bt[keep]]
    result["recordings"].append(entry)
    print(f"rec {i}: optical samples {entry['n_optical_50hz']}, gaps {entry['optical_gaps']}, "
          f"raw intervals {len(entry['raw_rr_ms'] or [])}, state intervals {len(r['rr_ms'])}")

OUT.write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
print(f"wrote {OUT.name}: {OUT.stat().st_size/1e6:.2f} MB")
