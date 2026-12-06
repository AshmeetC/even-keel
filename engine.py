"""Heart features per recording burst, a personal baseline for each person, and
"aroused while still" episodes, for everyone in the organization.

    python engine.py                     # everyone with raw beat intervals
    python engine.py --users <id> <id>   # only these user ids

Reads   <data dir>/raw/export_*/**/raw_bbi_temperature/<user_id>.csv   (dashboard raw export)
        <data dir>/data/org/<nn>_<user_id>/*.json                       (pull_org.py)
Writes  <data dir>/out/engine/bursts.parquet   one row per burst per person
        <data dir>/out/engine/people.csv       baseline and counts per person
        <data dir>/out/engine/episodes.csv     one row per episode
        <data dir>/out/engine/injection.csv    how large a simulated shift the flag catches
People are identified by user id only.

The flag rule was fixed on 2026-12-05 before the first run and has not been tuned:
  a burst is "aroused" when the person is awake, wearing the band, took no steps
  in the 10 minutes before it, and its heart rate is at least 2.0 robust standard
  deviations above their own still-and-awake baseline while its beat-to-beat
  variability (ln RMSSD) is at least 1.0 below it.
  An episode is two or more aroused bursts no more than 12 minutes apart.
If thresholds are ever tuned, tune on half the people and report on the other half.
"""
import argparse
import json
import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.signal import detrend, medfilt, periodogram

from sensorbio_client import DATA_ROOT

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

RAW = DATA_ROOT / "raw"
ORG = DATA_ROOT / "data" / "org"
OUT = DATA_ROOT / "out" / "engine"

GAP_S = 30            # a gap this long between beats starts a new burst
MIN_BEATS = 20
WORN_DEG_C = 28.0     # skin temperature at or above this counts as worn
Z_HR, Z_LNRMSSD = 2.0, -1.0
PAIR_MIN = 12         # aroused bursts this close together form an episode
TEN_MIN_MS = 10 * 60_000
INJECT_BPM = [5, 10, 15, 20, 25, 30, 40]
INJECT_VAR_SCALE = 0.6   # simulated shift also shrinks beat-to-beat variation to 60%


# ---------- per-burst features ----------------------------------------------
def burst_features(rr: np.ndarray):
    """rr: beat-to-beat intervals in ms for one burst. Returns a dict or None."""
    rr = rr[(rr >= 300) & (rr <= 2000)]
    if len(rr) < MIN_BEATS:
        return None
    med = medfilt(rr, 5)
    art = np.abs(rr - med) > 0.2 * med
    fixed = np.where(art, med, rr)
    mean = fixed.mean()
    d = np.diff(fixed)
    rmssd = float(np.sqrt(np.mean(d ** 2)))
    d_raw = np.diff(rr)
    mid = rr[1:-1]
    out = {
        "n_beats": int(len(rr)),
        "artifact_ratio": float(art.mean()),
        "hr": float(60000 / mean),
        "rmssd": rmssd,
        "lnrmssd": float(np.log(max(rmssd, 1.0))),
        "sdnn": float(fixed.std(ddof=1)),
        "pnn50": float((np.abs(d) > 50).mean()),
        # irregularity measures on the unrepaired intervals (for rhythm screening)
        "nrmssd_raw": float(np.sqrt(np.mean(d_raw ** 2)) / rr.mean()),
        "turning_ratio": float((((mid - rr[:-2]) * (mid - rr[2:])) > 0).mean()),
        "br": np.nan, "br_conf": np.nan,
    }
    # breathing rate from the rise and fall of the intervals with each breath
    t = np.cumsum(fixed) / 1000.0
    t -= t[0]
    if t[-1] >= 25:
        grid = np.arange(0, t[-1], 0.25)
        x = detrend(np.interp(grid, t, fixed)) * np.hanning(len(grid))
        f, p = periodogram(x, fs=4.0, nfft=2048)
        band = (f >= 0.1) & (f <= 0.5)
        if p[band].sum() > 0:
            k = int(np.argmax(p[band]))
            fpk = f[band][k]
            near = band & (np.abs(f - fpk) <= 0.03)
            out["br"] = float(fpk * 60)
            out["br_conf"] = float(p[near].sum() / p[band].sum())
    return out


def recompute_hr_lnrmssd(rr: np.ndarray):
    med = medfilt(rr, 5)
    fixed = np.where(np.abs(rr - med) > 0.2 * med, med, rr)
    rmssd = np.sqrt(np.mean(np.diff(fixed) ** 2))
    return 60000 / fixed.mean(), np.log(max(rmssd, 1.0))


# ---------- loading ----------------------------------------------------------
def raw_files_by_user():
    files = {}
    for f in RAW.glob("export_*/**/raw_bbi_temperature/*.csv"):
        files.setdefault(f.stem, []).append(f)
    return files


def org_folders():
    out = {}
    if ORG.exists():
        for d in ORG.iterdir():
            idf = d / "user_id.txt"
            if d.is_dir() and idf.exists():
                out[idf.read_text(encoding="utf-8").strip()] = d
    return out


def load_json(folder, name, default):
    p = folder / name if folder else None
    return json.loads(p.read_text(encoding="utf-8")) if p and p.exists() else default


def prev_window_sum(event_t, event_v, at_t, window_ms):
    """Sum of event_v over (at_t - window, at_t] for each at_t (all ms, event_t sorted)."""
    if len(event_t) == 0:
        return np.zeros(len(at_t)), np.zeros(len(at_t))
    csum = np.concatenate([[0.0], np.cumsum(event_v)])
    lo = np.searchsorted(event_t, at_t - window_ms, side="right")
    hi = np.searchsorted(event_t, at_t, side="right")
    return csum[hi] - csum[lo], (hi - lo).astype(float)


def nearest(event_t, event_v, at_t, tol_ms):
    if len(event_t) == 0:
        return np.full(len(at_t), np.nan)
    i = np.clip(np.searchsorted(event_t, at_t), 1, len(event_t) - 1)
    left = np.abs(event_t[i - 1] - at_t) <= np.abs(event_t[i] - at_t)
    j = np.where(left, i - 1, i)
    out = event_v[j].astype(float)
    out[np.abs(event_t[j] - at_t) > tol_ms] = np.nan
    return out


def person_bursts(uid, files, folder):
    df = pd.concat([pd.read_csv(f, usecols=["ts(ns)", "bbiVal", "temperature_degC"]) for f in files])
    df = df.drop_duplicates().sort_values("ts(ns)")
    beats = df[df.bbiVal.notna()]
    temp = df[df.temperature_degC.notna()]
    if len(beats) < 200:
        return None, None
    t = beats["ts(ns)"].to_numpy() / 1e9
    v = beats.bbiVal.to_numpy(dtype=float)
    cuts = np.flatnonzero(np.diff(t) > GAP_S) + 1
    rows, rrs = [], []
    for a, b in zip(np.r_[0, cuts], np.r_[cuts, len(t)]):
        feat = burst_features(v[a:b])
        if feat:
            feat["t_ms"] = int(t[a] * 1000)
            feat["dur_s"] = float(t[b - 1] - t[a])
            rows.append(feat)
            rr = v[a:b]
            rrs.append(rr[(rr >= 300) & (rr <= 2000)])
    if not rows:
        return None, None
    B = pd.DataFrame(rows)
    at = B.t_ms.to_numpy()

    tt = (temp["ts(ns)"].to_numpy() // 1_000_000).astype(np.int64)
    B["skin_temp"] = nearest(tt, temp.temperature_degC.to_numpy(), at, 3 * 60_000)

    sleep = load_json(folder, "sleep.json", {})
    asleep = np.zeros(len(B), dtype=bool)
    for sessions in sleep.values():
        for s in sessions:
            asleep |= (at >= s.get("start_timestamp", 0)) & (at <= s.get("end_timestamp", 0))
    B["asleep"] = asleep

    steps = sorted((r["timestamp"], r.get("steps") or 0) for r in load_json(folder, "steps.json", []) if "timestamp" in r)
    st = np.array([s[0] for s in steps], dtype=np.int64)
    sv = np.array([s[1] for s in steps], dtype=float)
    B["steps_prev10"], _ = prev_window_sum(st, sv, at, TEN_MIN_MS)

    act = sorted((r["timestamp_ms"], r.get("value") or 0) for r in load_json(folder, "activity_ts.json", []) if "timestamp_ms" in r)
    a_t = np.array([a[0] for a in act], dtype=np.int64)
    a_v = np.array([a[1] for a in act], dtype=float)
    s, n = prev_window_sum(a_t, a_v, at, TEN_MIN_MS)
    B["move_prev10"] = np.where(n > 0, s / np.maximum(n, 1), np.nan)

    bio = sorted((r["timestamp"], r.get("bpm") or np.nan, r.get("brpm") or np.nan, r.get("hrv") or np.nan)
                 for r in load_json(folder, "biometrics.json", []) if "timestamp" in r)
    if bio:
        bt = np.array([b[0] for b in bio], dtype=np.int64)
        for col, k in (("band_bpm", 1), ("band_brpm", 2), ("band_hrv", 3)):
            B[col] = nearest(bt, np.array([b[k] for b in bio], dtype=float), at, 3 * 60_000)
    B.insert(0, "user_id", uid)
    return B, rrs


# ---------- baseline, flags, episodes ---------------------------------------
def robust(x):
    med = float(np.median(x))
    mad = float(np.median(np.abs(x - med))) * 1.4826
    return med, max(mad, 1e-6)


def analyse_person(B, rrs, rng):
    worn = B.skin_temp.isna() | (B.skin_temp >= WORN_DEG_C)
    good = (B.artifact_ratio <= 0.2) & worn
    still = good & ~B.asleep & (B.steps_prev10 == 0)
    B["eligible"] = still
    if still.sum() < 100:
        return None, None, None
    hr0, hr_s = robust(B.hr[still].to_numpy())
    ln0, ln_s = robust(B.lnrmssd[still].to_numpy())
    B["z_hr"] = (B.hr - hr0) / hr_s
    B["z_lnrmssd"] = (B.lnrmssd - ln0) / ln_s
    B["aroused"] = still & (B.z_hr >= Z_HR) & (B.z_lnrmssd <= Z_LNRMSSD)

    ft = np.sort(B.t_ms[B.aroused].to_numpy())
    episodes = []
    if len(ft):
        groups = np.split(ft, np.flatnonzero(np.diff(ft) > PAIR_MIN * 60_000) + 1)
        for g in groups:
            if len(g) >= 2:
                sel = B.aroused & (B.t_ms >= g[0]) & (B.t_ms <= g[-1])
                episodes.append({"user_id": B.user_id.iloc[0], "start_ms": int(g[0]), "end_ms": int(g[-1]),
                                 "bursts": int(len(g)), "peak_hr": float(B.hr[sel].max()),
                                 "min_rmssd": float(B.rmssd[sel].min()),
                                 "median_br": float(B.br[sel].median())})

    # observed awake-and-still time: each eligible burst stands for the gap to the next, capped at 10 min
    et = np.sort(B.t_ms[still].to_numpy())
    watch_h = float(np.minimum(np.diff(et), TEN_MIN_MS).sum() / 3.6e6) if len(et) > 1 else 0.0

    # simulated shift: speed the heart up by X bpm and shrink variation, on bursts that were not flagged
    idx = np.flatnonzero((still & ~B.aroused).to_numpy())
    idx = rng.choice(idx, size=min(400, len(idx)), replace=False)
    inj = []
    for bpm in INJECT_BPM:
        hit = 0
        for i in idx:
            rr = rrs[i]
            m = rr.mean()
            new_m = 60000 / (60000 / m + bpm)
            hr, ln = recompute_hr_lnrmssd((rr - m) * INJECT_VAR_SCALE + new_m)
            hit += ((hr - hr0) / hr_s >= Z_HR) and ((ln - ln0) / ln_s <= Z_LNRMSSD)
        inj.append({"user_id": B.user_id.iloc[0], "added_bpm": bpm, "bursts": int(len(idx)),
                    "caught": int(hit), "rate": hit / max(len(idx), 1)})

    c = B[still & B.band_bpm.notna()] if "band_bpm" in B else B.iloc[0:0]
    person = {
        "user_id": B.user_id.iloc[0], "bursts": int(len(B)), "eligible": int(still.sum()),
        "asleep_bursts": int((good & B.asleep).sum()), "watch_hours": round(watch_h, 1),
        "hr_base": round(hr0, 1), "hr_spread": round(hr_s, 1),
        "rmssd_base": round(float(np.exp(ln0)), 1),
        "aroused_bursts": int(B.aroused.sum()), "episodes": len(episodes),
        "flag_rate_per_burst": round(float(B.aroused.sum() / still.sum()), 4),
        "episodes_per_week": round(len(episodes) / (watch_h / 112), 2) if watch_h else np.nan,
        "hr_vs_band_r": round(float(np.corrcoef(c.hr, c.band_bpm)[0, 1]), 3) if len(c) > 30 else np.nan,
        "hr_vs_band_mae": round(float((c.hr - c.band_bpm).abs().median()), 1) if len(c) > 30 else np.nan,
    }
    return person, episodes, inj


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--users", nargs="*")
    args = ap.parse_args()
    files, folders = raw_files_by_user(), org_folders()
    users = args.users or sorted(files)
    OUT.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(0)
    all_b, people, episodes, inj = [], [], [], []
    for uid in users:
        if uid not in files:
            print(f"{uid[:6]}: no raw beat-interval file")
            continue
        B, rrs = person_bursts(uid, files[uid], folders.get(uid))
        if B is None:
            print(f"{uid[:6]}: too few beats")
            continue
        p, e, i = analyse_person(B, rrs, rng)
        all_b.append(B)
        if p is None:
            print(f"{uid[:6]}: {len(B)} bursts, too few awake-and-still ones for a baseline")
            continue
        people.append(p); episodes += e; inj += i
        print(f"{uid[:6]}: {p['bursts']} bursts, {p['eligible']} awake+still over {p['watch_hours']} h, "
              f"base {p['hr_base']} bpm, {p['aroused_bursts']} aroused bursts, {p['episodes']} episodes "
              f"({p['episodes_per_week']}/week)")
    if not all_b:
        raise SystemExit("No raw beat-interval files found under " + str(RAW))
    pd.concat(all_b, ignore_index=True).to_parquet(OUT / "bursts.parquet", index=False)
    P = pd.DataFrame(people); P.to_csv(OUT / "people.csv", index=False)
    pd.DataFrame(episodes).to_csv(OUT / "episodes.csv", index=False)
    I = pd.DataFrame(inj); I.to_csv(OUT / "injection.csv", index=False)

    if len(P):
        print(f"\n{len(P)} people with a baseline, {P.watch_hours.sum():.0f} awake-and-still hours watched")
        print(f"flagged bursts: {P.aroused_bursts.sum()} of {P.eligible.sum()} "
              f"({100 * P.aroused_bursts.sum() / P.eligible.sum():.2f}%)")
        q = P.episodes_per_week.quantile([.25, .5, .75]).round(1).tolist()
        print(f"episodes per person-week of awake wear: median {q[1]} (quartiles {q[0]} to {q[2]}), "
              f"people with none: {(P.episodes == 0).sum()}")
        print("our burst heart rate against the band's own 5-minute value: median r "
              f"{P.hr_vs_band_r.median():.2f}, median absolute difference {P.hr_vs_band_mae.median():.1f} bpm")
        g = I.groupby("added_bpm").apply(lambda d: d.caught.sum() / d.bursts.sum(), include_groups=False)
        print("simulated shift caught per burst (variation shrunk to "
              f"{int(INJECT_VAR_SCALE * 100)}%): " + ", ".join(f"+{k} bpm {100 * v:.0f}%" for k, v in g.items()))
    print(f"\nWrote {OUT}")


if __name__ == "__main__":
    main()
