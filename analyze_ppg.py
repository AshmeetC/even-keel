"""Analyze a raw PPG export from the Sensor Bio web platform.

    python analyze_ppg.py raw/ppg.csv
    python analyze_ppg.py raw/ppg.csv --accel raw/accel.csv --channel green

Expects the documented raw columns: ts (nanoseconds), green, ir, red
(amplitudes in arbitrary units, unfiltered). Accelerometer files have
ts (milliseconds), x, y, z in m/s^2.

The band records in bursts by default (50 Hz for 45 s every 5 min), so the
file is split into segments at gaps and each segment is analyzed on its own.
Outputs land in ./out: segments.csv, beats.csv and a plot of the best segment.
"""
import argparse
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy.signal import butter, filtfilt, find_peaks, welch

from sensorbio_client import DATA_ROOT

OUT = DATA_ROOT / "out"


def read_table(path: Path) -> pd.DataFrame:
    if path.suffix.lower() == ".parquet":
        df = pd.read_parquet(path)
    elif path.suffix.lower() == ".json":
        try:
            df = pd.read_json(path)
        except ValueError:
            df = pd.read_json(path, lines=True)
    else:
        df = pd.read_csv(path)
    df.columns = [str(c).strip().lower() for c in df.columns]
    # Column names used by the dashboard's raw export (raw_imu_ppg/<user_id>.csv).
    df = df.rename(columns={"ts(ns)": "ts", "ppg_green": "green", "ppg_red": "red", "ppg_ir": "ir",
                            "accx": "x", "accy": "y", "accz": "z"})
    if "ts" not in df.columns:
        raise SystemExit(f"{path}: no 'ts' column. Columns found: {list(df.columns)}")
    return df.sort_values("ts").reset_index(drop=True)


def ts_to_seconds(ts: pd.Series) -> np.ndarray:
    """Convert epoch timestamps to seconds, inferring ns / us / ms from magnitude."""
    v = ts.to_numpy(dtype="float64")
    med = np.nanmedian(np.abs(v))
    scale = 1e9 if med > 1e17 else 1e6 if med > 1e14 else 1e3 if med > 1e11 else 1.0
    return v / scale


def split_segments(t: np.ndarray, fs: float, min_seconds: float):
    breaks = np.where(np.diff(t) > max(1.0, 5.0 / fs))[0] + 1
    for idx in np.split(np.arange(len(t)), breaks):
        if len(idx) and t[idx[-1]] - t[idx[0]] >= min_seconds:
            yield idx


def bandpass(x: np.ndarray, fs: float, lo: float = 0.5, hi: float = 4.0) -> np.ndarray:
    hi = min(hi, 0.45 * fs)
    b, a = butter(3, [lo, hi], btype="band", fs=fs)
    return filtfilt(b, a, x)


def analyze_segment(t: np.ndarray, x: np.ndarray, fs: float) -> dict:
    """Uniformly resample, band-pass 0.5-4 Hz (30-240 bpm), then detect beats."""
    tu = np.arange(t[0], t[-1], 1.0 / fs)
    xu = np.interp(tu, t, x)
    y = bandpass(xu - np.mean(xu), fs)

    # Signal quality: share of 0.5-4 Hz power sitting near the dominant pulse peak.
    f, p = welch(y, fs=fs, nperseg=min(len(y), int(fs * 16)))
    band = (f >= 0.5) & (f <= 4.0)
    f0 = f[band][np.argmax(p[band])]
    near = band & (np.abs(f - f0) <= 0.25)
    sqi = float(p[near].sum() / p[band].sum())

    # PPG troughs are sharper than peaks on most wrists; detect on the inverted
    # signal's peaks, which is polarity-agnostic for interval timing.
    peaks, _ = find_peaks(y, distance=max(1, int(fs * 0.3)), prominence=0.5 * np.std(y))
    ibi = np.diff(tu[peaks]) * 1000.0
    good = ibi[(ibi > 300) & (ibi < 2000)]
    if len(good) >= 3:
        good = good[np.abs(good - np.median(good)) < 0.3 * np.median(good)]
    hr = 60000.0 / np.median(good) if len(good) else np.nan
    rmssd = float(np.sqrt(np.mean(np.diff(good) ** 2))) if len(good) >= 3 else np.nan
    perfusion = float(np.ptp(y) / abs(np.mean(xu))) if np.mean(xu) else np.nan
    return {"t": tu, "y": y, "raw": xu, "peaks": peaks, "ibi_ms": ibi, "hr_bpm": hr,
            "hr_spectral_bpm": float(f0 * 60), "rmssd_ms": rmssd, "sqi": sqi,
            "ac_dc_ratio": perfusion, "n_beats": int(len(peaks))}


def motion_for(t0: float, t1: float, accel: pd.DataFrame | None) -> float:
    """Std-dev of acceleration magnitude (m/s^2) during the window; ~0 means still."""
    if accel is None:
        return np.nan
    m = accel[(accel["t"] >= t0) & (accel["t"] <= t1)]
    if len(m) < 5:
        return np.nan
    return float(np.std(np.sqrt(m["x"] ** 2 + m["y"] ** 2 + m["z"] ** 2)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ppg", type=Path)
    ap.add_argument("--accel", type=Path)
    ap.add_argument("--channel", default="green", choices=["green", "ir", "red"])
    ap.add_argument("--min-seconds", type=float, default=15.0)
    args = ap.parse_args()

    df = read_table(args.ppg)
    if args.channel not in df.columns or df[args.channel].dropna().empty:
        have = [c for c in ("green", "ir", "red") if c in df.columns and df[c].notna().any()]
        raise SystemExit(f"Channel '{args.channel}' is empty or missing. Populated: {have}. "
                         "IR and red only appear if enabled in the org capture profile.")
    df = df.dropna(subset=[args.channel])
    t = ts_to_seconds(df["ts"])
    x = df[args.channel].to_numpy(dtype="float64")
    fs = float(round(1.0 / np.median(np.diff(t))))
    print(f"{len(df):,} samples, ~{fs:.0f} Hz, "
          f"{pd.to_datetime(t[0], unit='s', utc=True)} -> {pd.to_datetime(t[-1], unit='s', utc=True)}")

    accel = None
    if args.accel:
        accel = read_table(args.accel)
        accel["t"] = ts_to_seconds(accel["ts"])

    OUT.mkdir(parents=True, exist_ok=True)
    rows, beats, best = [], [], None
    for i, idx in enumerate(split_segments(t, fs, args.min_seconds)):
        r = analyze_segment(t[idx], x[idx], fs)
        rows.append({"segment": i, "start_utc": pd.to_datetime(r["t"][0], unit="s", utc=True),
                     "seconds": round(r["t"][-1] - r["t"][0], 1),
                     "hr_bpm": round(r["hr_bpm"], 1), "hr_spectral_bpm": round(r["hr_spectral_bpm"], 1),
                     "rmssd_ms": round(r["rmssd_ms"], 1), "sqi": round(r["sqi"], 3),
                     "ac_dc_ratio": r["ac_dc_ratio"], "n_beats": r["n_beats"],
                     "motion_std": motion_for(r["t"][0], r["t"][-1], accel)})
        for bt, iv in zip(r["t"][r["peaks"]][1:], r["ibi_ms"]):
            beats.append({"segment": i, "beat_time_s": bt, "ibi_ms": round(float(iv), 1)})
        if best is None or r["sqi"] > best[1]["sqi"]:
            best = (i, r)

    if not rows:
        raise SystemExit(f"No continuous segment of at least {args.min_seconds}s found.")
    seg = pd.DataFrame(rows)
    seg.to_csv(OUT / "segments.csv", index=False)
    pd.DataFrame(beats).to_csv(OUT / "beats.csv", index=False)
    print(seg.to_string(index=False, max_rows=30))
    usable = seg[seg["sqi"] >= 0.5]
    print(f"\n{len(seg)} segments, {len(usable)} with sqi >= 0.5. "
          f"Median HR of usable segments: {usable['hr_bpm'].median():.1f} bpm")

    i, r = best
    rel = r["t"] - r["t"][0]
    fig, (a, b) = plt.subplots(2, 1, figsize=(12, 6), sharex=True)
    a.plot(rel, r["raw"], lw=0.8)
    a.set_title(f"Segment {i}: raw {args.channel} PPG (arbitrary units)")
    b.plot(rel, r["y"], lw=0.8)
    b.plot(rel[r["peaks"]], r["y"][r["peaks"]], "o", ms=4)
    b.set_title(f"Band-passed 0.5-4 Hz with detected beats: {r['hr_bpm']:.1f} bpm, "
                f"RMSSD {r['rmssd_ms']:.0f} ms, SQI {r['sqi']:.2f}")
    b.set_xlabel("seconds")
    fig.tight_layout()
    fig.savefig(OUT / "best_segment.png", dpi=130)
    print(f"Wrote {OUT / 'segments.csv'}, {OUT / 'beats.csv'}, {OUT / 'best_segment.png'}")


if __name__ == "__main__":
    main()
