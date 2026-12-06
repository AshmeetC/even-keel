"""Export the small JSON files the web app reads.

    E:\\sensorbio\\research\\venv\\Scripts\\python.exe app\\export_data.py

Reads   <data dir>/data/org/<nn>_<user_id>/*.json          (pull_org.py)
        <data dir>/out/engine/{people,episodes,injection}.csv, bursts.parquet   (engine.py)
        <data dir>/research/work/longview/evidence.json    (optional, published curves)
Writes  app/web/data/*.json and app/web/data/sessions/index.json
        Shapes are documented in app/web/data/CONTRACT.md.

Privacy rules this script enforces:
  - Individual-level rows are written for the wearer only (SENSORBIO_USER_ID), with no id.
  - Everyone else contributes only to aggregates over at least MIN_GROUP people; no ids, no
    per-person values. If fewer than MIN_GROUP people qualify, the number is written as null
    with a reason.
  - Nothing is printed except counts.

The "personal response model" here is PROVISIONAL (see research/protocol/twin.json): the
person's own running average as the forecast, shifted by pooled within-person slopes for
hours asleep and bedtime estimated only on the open half of people (sha256(user_id) first
byte even), with 80% intervals from resampling people. A tournament winner replaces
twin.json and forecast entries later without front-end changes.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

APP = Path(__file__).resolve().parent
sys.path.insert(0, str(APP.parent))
import sensorbio_client  # noqa: E402,F401  (loads SENSORBIO_USER_ID into the environment)
from sensorbio_client import DATA_ROOT  # noqa: E402

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ORG = DATA_ROOT / "data" / "org"
ENGINE = DATA_ROOT / "out" / "engine"
EVIDENCE = DATA_ROOT / "research" / "work" / "longview" / "evidence.json"
OUT = APP / "web" / "data"
MIN_GROUP = 5
MIN_NIGHTS = 4            # people need this many usable nights to count in any group number
MIN_ASLEEP_MIN = 180      # a usable night: main sleep with at least 3 h asleep and a resting HR
SEED = 20261205
N_BOOT = 2000
MODEL_LABEL = "provisional: own running average + pooled open-half slopes"


# ---------------------------------------------------------------- helpers
def jdump(name, obj):
    p = OUT / name
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj, indent=1, allow_nan=False, default=_default), encoding="utf-8")


def _default(o):
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (np.floating,)):
        return None if not np.isfinite(o) else float(o)
    if isinstance(o, (np.bool_,)):
        return bool(o)
    raise TypeError(type(o))


def r(x, nd=1):
    if x is None:
        return None
    x = float(x)
    return None if not np.isfinite(x) else round(x, nd)


def load(folder, name, default):
    p = folder / f"{name}.json"
    if not p.exists():
        return default
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return default


def open_half(uid: str) -> bool:
    return hashlib.sha256(uid.encode()).digest()[0] % 2 == 0


def pivot_hours(ts_ms, tz_min):
    """Clock time as hours after noon of the previous day: 23:00 -> 23.0, 01:30 -> 25.5, 11:00 -> 35.0."""
    local = (ts_ms / 1000 + tz_min * 60) % 86400 / 3600
    return local + 24 if local < 12 else local


def local_date(ts_ms, tz_min):
    return (dt.datetime(1970, 1, 1) + dt.timedelta(seconds=ts_ms / 1000 + tz_min * 60)).date()


def clock(p):
    if p is None:
        return None
    h = p % 24
    return f"{int(h):02d}:{int(round((h % 1) * 60)) % 60:02d}"


def quartiles(vals):
    vals = np.asarray([v for v in vals if v is not None and np.isfinite(v)], float)
    if len(vals) < MIN_GROUP:
        return {"n_people": int(len(vals)), "p25": None, "median": None, "p75": None,
                "suppressed": f"fewer than {MIN_GROUP} people"}
    q = np.percentile(vals, [25, 50, 75])
    return {"n_people": int(len(vals)), "p25": r(q[0], 2), "median": r(q[1], 2), "p75": r(q[2], 2)}


def position(you, vals):
    """Share of the group below the wearer (ties count half). Null if the group is too small."""
    vals = np.asarray([v for v in vals if v is not None and np.isfinite(v)], float)
    if you is None or len(vals) < MIN_GROUP:
        return None
    return r(100 * ((vals < you).sum() + 0.5 * (vals == you).sum()) / len(vals), 0)


# ---------------------------------------------------------------- per-person nights
def person_tables(folder):
    uid = (folder / "user_id.txt").read_text(encoding="utf-8").strip()
    sleep = load(folder, "sleep", {})
    steps = load(folder, "steps", [])
    bio = load(folder, "biometrics", [])
    tzc = Counter(b.get("tz_offset_mins") for b in bio if b.get("tz_offset_mins") is not None)
    sessions = {}
    for _, v in (sleep or {}).items():
        for x in v or []:
            sessions[x["start_timestamp"]] = x
    if tzc:
        tz_default = tzc.most_common(1)[0][0]
    else:
        tz_default = Counter(x.get("tz_offset", 0) for x in sessions.values()).most_common(1)[0][0] if sessions else 0

    st = np.array([s["timestamp"] for s in steps], float) if steps else np.zeros(0)
    sv = np.array([s.get("steps") or 0 for s in steps], float) if steps else np.zeros(0)
    order = np.argsort(st)
    st, sv = st[order], sv[order]
    cs = np.concatenate([[0], np.cumsum(sv)])

    rows = []
    for s in sessions.values():
        tz = s.get("tz_offset", tz_default)
        asleep = (s.get("light_sleep_mins") or 0) + (s.get("deep_sleep_mins") or 0) + (s.get("rem_sleep_mins") or 0)
        b = s.get("biometrics") or {}
        start, end = s["start_timestamp"], s["end_timestamp"]
        prev = None
        if len(st) and st[0] <= start - 86_400_000:
            i0, i1 = np.searchsorted(st, start - 86_400_000), np.searchsorted(st, start)
            prev = float(cs[i1] - cs[i0])
        rows.append({
            "start_ms": start, "end_ms": end, "tz": tz,
            "wake_date": local_date(end, tz).isoformat(),
            "bed": pivot_hours(start, tz),
            "mid": pivot_hours(start, tz) + (end - start) / 7.2e6,
            "hours": asleep / 60, "asleep_min": asleep,
            "rhr": b.get("resting_bpm"), "hrv": b.get("resting_hrv"),
            "score": (s.get("score") or {}).get("value"),
            "steps_prev24": prev,
        })
    S = pd.DataFrame(rows)
    nights = pd.DataFrame()
    if len(S):
        main = S.sort_values("asleep_min").groupby("wake_date").tail(1)
        nights = main[(main.asleep_min >= MIN_ASLEEP_MIN) & main.rhr.notna()].sort_values("start_ms").reset_index(drop=True)

    # daily steps on full local days between the first and last step day
    daily = pd.Series(dtype=float)
    if len(st):
        days = [local_date(t, tz_default) for t in st]
        daily = pd.Series(sv).groupby(pd.Series(days)).sum()
        if len(daily) > 2:
            daily = daily.iloc[1:-1]
    return uid, S, nights, daily, tz_default


def sleep_regularity_index(S, nights):
    """Sleep Regularity Index (Phillips et al. 2017): 200 * P(same sleep/wake state 24 h apart) - 100,
    from all recorded sleep sessions, minute by minute, on consecutive days that both have a usable night."""
    if len(nights) < MIN_NIGHTS or not len(S):
        return None
    tz = int(nights.tz.mode().iloc[0])
    days = sorted({dt.date.fromisoformat(d) for d in nights.wake_date})
    # window k runs 18:00 local the evening before wake date days[0]+k to 18:00 on that date
    t0 = dt.datetime.combine(days[0] - dt.timedelta(days=1), dt.time(18)) - dt.timedelta(minutes=tz)
    n_win = (days[-1] - days[0]).days + 1
    n_min = n_win * 1440
    epoch0 = (t0 - dt.datetime(1970, 1, 1)).total_seconds() * 1000
    asleep = np.zeros(n_min, bool)
    for s in S.itertuples():
        a = int((s.start_ms - epoch0) // 60000)
        b = int((s.end_ms - epoch0) // 60000)
        asleep[max(a, 0):max(min(b, n_min), 0)] = True
    have = set(days)
    agree = total = 0
    for d in days:
        if d + dt.timedelta(days=1) in have:
            k = (d - days[0]).days
            a = asleep[k * 1440:(k + 1) * 1440]
            b = asleep[(k + 1) * 1440:(k + 2) * 1440]
            if len(a) == len(b) == 1440:
                agree += int((a == b).sum())
                total += 1440
    if total < 3 * 1440:
        return None
    return 200 * agree / total - 100


def summarise(uid, S, nights, daily):
    n = len(nights)
    if n == 0:
        return None
    med_bed = float(np.median(nights.bed))
    return {
        "uid": uid, "n_nights": n,
        "from": nights.wake_date.min(), "to": nights.wake_date.max(),
        "rhr": float(nights.rhr.mean()),
        "hrv": float(nights.hrv.mean()) if nights.hrv.notna().any() else None,
        "hours": float(nights.hours.mean()),
        "bed_median": med_bed,
        "score": float(nights.score.mean()) if nights.score.notna().any() else None,
        "mid_sd_h": float(nights.mid.std(ddof=1)) if n >= 3 else None,
        "bed_kept_pct": float(100 * (np.abs(nights.bed - med_bed) <= 0.5).mean()),
        "sri": sleep_regularity_index(S, nights),
        "steps_day": float(daily.mean()) if len(daily) >= 3 else None,
        "n_step_days": int(len(daily)),
        "steps_from": str(daily.index.min()) if len(daily) else None,
        "steps_to": str(daily.index.max()) if len(daily) else None,
    }


# ---------------------------------------------------------------- provisional twin
TARGETS = [("rhr", "Resting heart rate", "bpm"), ("hrv", "Resting heart-rate variability", "ms"),
           ("score", "Sleep score", "points")]


_DEMEANED = {}


def _demeaned(nights_by_uid, u, t):
    key = (u, t)
    if key not in _DEMEANED:
        d = nights_by_uid[u][["hours", "bed", t]].dropna().to_numpy(float)
        _DEMEANED[key] = None if len(d) < MIN_NIGHTS else (d[:, :2] - d[:, :2].mean(0), d[:, 2] - d[:, 2].mean())
    return _DEMEANED[key]


def fit_slopes(nights_by_uid, uids):
    """Pooled within-person OLS of each target on hours asleep and bedtime (both demeaned within person)."""
    out = {}
    for t, _, _ in TARGETS:
        parts = [p for p in (_demeaned(nights_by_uid, u, t) for u in uids) if p is not None]
        if not parts:
            out[t] = (np.full(2, np.nan), np.nan, 0)
            continue
        X = np.vstack([p[0] for p in parts])
        Y = np.concatenate([p[1] for p in parts])
        beta, *_ = np.linalg.lstsq(X, Y, rcond=None)
        resid = Y - X @ beta
        dof = max(len(Y) - len(parts) - 2, 1)   # one mean per person plus two slopes
        out[t] = (beta, float(np.sqrt((resid ** 2).sum() / dof)), len(Y))
    return out


def twin_model(nights_by_uid, wearer):
    open_uids = [u for u in nights_by_uid if open_half(u) and len(nights_by_uid[u]) >= MIN_NIGHTS]
    fit = fit_slopes(nights_by_uid, open_uids)
    rng = np.random.default_rng(SEED)
    boot = {t: [] for t, _, _ in TARGETS}
    for _ in range(N_BOOT):
        pick = rng.choice(open_uids, size=len(open_uids), replace=True)
        # duplicate people are fine for pooled OLS: their rows simply count twice
        f = fit_slopes_multi(nights_by_uid, pick)
        for t, _, _ in TARGETS:
            boot[t].append(f[t])
    boot = {t: np.array(v) for t, v in boot.items()}
    slopes = {}
    for t, label, unit in TARGETS:
        b = boot[t]
        b = b[np.isfinite(b).all(1)]
        slopes[t] = {
            "label": label, "unit": unit,
            "per_hour_more_asleep": {"estimate": r(fit[t][0][0], 2), "lo80": r(np.percentile(b[:, 0], 10), 2),
                                     "hi80": r(np.percentile(b[:, 0], 90), 2), "lo95": r(np.percentile(b[:, 0], 2.5), 2),
                                     "hi95": r(np.percentile(b[:, 0], 97.5), 2)},
            "per_hour_later_bedtime": {"estimate": r(fit[t][0][1], 2), "lo80": r(np.percentile(b[:, 1], 10), 2),
                                       "hi80": r(np.percentile(b[:, 1], 90), 2), "lo95": r(np.percentile(b[:, 1], 2.5), 2),
                                       "hi95": r(np.percentile(b[:, 1], 97.5), 2)},
            "pooled_residual_sd": r(fit[t][1], 2), "n_nights": fit[t][2],
        }
    return open_uids, fit, boot, slopes


def fit_slopes_multi(nights_by_uid, uids):
    return {t: v[0] for t, v in fit_slopes(nights_by_uid, list(uids)).items()}


def person_sd(own_resid, pooled_sd, k=4):
    """Shrink the person's own residual spread toward the pooled spread (k pseudo-nights)."""
    n = len(own_resid)
    own_var = float(np.var(own_resid, ddof=1)) if n >= 2 else pooled_sd ** 2
    return float(np.sqrt((k * pooled_sd ** 2 + (n - 1) * own_var) / (k + n - 1))) if n >= 2 else pooled_sd


def forecast(hist, hours, bed, t, fit, boot_t, rng, n_draw=N_BOOT):
    """Forecast target t for a night with the given hours/bedtime, from history `hist` (earlier nights only).
    hours, bed may be arrays (a grid). Returns (estimate, lo80, hi80) arrays."""
    d = hist[["hours", "bed", t]].dropna()
    mean_t, mean_h, mean_b = d[t].mean(), d.hours.mean(), d.bed.mean()
    beta, pooled_sd, _ = fit[t]
    resid = (d[t] - mean_t) - ((d[["hours", "bed"]] - [mean_h, mean_b]).to_numpy() @ beta)
    sd = person_sd(resid.to_numpy(), pooled_sd)
    hours, bed = np.atleast_1d(hours), np.atleast_1d(bed)
    dh, db = hours - mean_h, bed - mean_b
    est = mean_t + beta[0] * dh + beta[1] * db
    B = boot_t[np.isfinite(boot_t).all(1)]
    B = B[rng.integers(0, len(B), n_draw)]
    noise = rng.normal(0, sd * np.sqrt(1 + 1 / len(d)), n_draw)
    sims = mean_t + np.outer(B[:, 0], dh) + np.outer(B[:, 1], db) + noise[:, None]
    lo, hi = np.percentile(sims, [10, 90], axis=0)
    if t == "score":   # the vendor score lives on 0-100
        est, lo, hi = np.clip(est, 0, 100), np.clip(lo, 0, 100), np.clip(hi, 0, 100)
    return est, lo, hi


def write_bundle():
    """data/bundle.js: the same JSON files in one script, for opening index.html straight from the folder
    (browsers block fetch() on file:// pages). When served over http the page reads the JSON files instead.
    Run `python app/export_data.py --bundle-only` after replacing any JSON file by hand."""
    b = {}
    for name in ["meta", "you", "twin", "forecast_log", "moments", "friends", "longview"]:
        p = OUT / f"{name}.json"
        b[name] = json.loads(p.read_text(encoding="utf-8")) if p.exists() else None
    sess = []
    for p in sorted((OUT / "sessions").glob("*.json")):
        if p.name == "index.json":
            continue
        try:
            sess.append({"file": p.name, "data": json.loads(p.read_text(encoding="utf-8"))})
        except Exception as ex:  # noqa: BLE001
            sess.append({"file": p.name, "error": f"{type(ex).__name__}"})
    b["sessions"] = sess
    (OUT / "bundle.js").write_text("window.SB_DATA = " + json.dumps(b, separators=(",", ":")) + ";\n", encoding="utf-8")


# ---------------------------------------------------------------- main
def main():
    if "--bundle-only" in sys.argv:
        write_bundle()
        print(f"wrote {OUT / 'bundle.js'}")
        return
    me = os.environ.get("SENSORBIO_USER_ID", "").strip()
    if not me:
        sys.exit("SENSORBIO_USER_ID is not set")
    OUT.mkdir(parents=True, exist_ok=True)
    generated = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    people, nights_by_uid, sessions_by_uid, daily_by_uid = {}, {}, {}, {}
    wearer_tz = 0
    for f in sorted(ORG.iterdir()):
        if not (f / "user_id.txt").exists():
            continue
        uid, S, nights, daily, tz = person_tables(f)
        sm = summarise(uid, S, nights, daily)
        nights_by_uid[uid], sessions_by_uid[uid], daily_by_uid[uid] = nights, S, daily
        if uid == me:
            wearer_tz = tz
        if sm:
            people[uid] = sm
    if me not in people:
        sys.exit("the wearer has no usable nights")
    W = people[me]
    wn = nights_by_uid[me]
    others = {u: p for u, p in people.items() if u != me and p["n_nights"] >= MIN_NIGHTS}
    print(f"people with folders: {len(nights_by_uid)}; with >= {MIN_NIGHTS} usable nights (excluding wearer): {len(others)}")
    print(f"wearer usable nights: {W['n_nights']}")
    group_from = min(p["from"] for p in others.values()) if others else None
    group_to = max(p["to"] for p in others.values()) if others else None
    group_span = {"from": group_from, "to": group_to}
    group_nights = int(sum(p["n_nights"] for p in others.values()))

    def gvals(k):
        return [p[k] for p in others.values() if p.get(k) is not None]

    # ---------------- you.json
    metrics = [
        ("rhr", "Resting heart rate", "bpm", "Average of the band's nightly resting heart rate."),
        ("hrv", "Heart-rate variability", "ms", "Average of the band's nightly resting variability (RMSSD)."),
        ("hours", "Sleep length", "hours asleep", "Light, deep and REM minutes of the main sleep, averaged."),
        ("bed_median", "Bedtime", "clock time", "Median start of the main sleep. Plotted as hours after noon."),
    ]
    you = {
        "generated_at": generated,
        "span": {"from": W["from"], "to": W["to"]}, "n_nights": W["n_nights"],
        "night_rule": f"A night counts when its longest sleep has at least {MIN_ASLEEP_MIN // 60} hours asleep and a resting heart rate.",
        "group": {"span": group_span, "n_people": len(others), "n_nights": group_nights,
                  "rule": f"Other people in the organization with at least {MIN_NIGHTS} usable nights; quartiles only, shown only for {MIN_GROUP}+ people."},
        "baseline": [],
        "nights": [],
    }
    for k, label, unit, note in metrics:
        you["baseline"].append({
            "key": k, "label": label, "unit": unit, "note": note,
            "you": r(W[k], 2), "you_clock": clock(W[k]) if k == "bed_median" else None,
            "group": quartiles(gvals(k)),
            "group_clock": ({q: clock(v) for q, v in quartiles(gvals(k)).items() if q in ("p25", "median", "p75")}
                            if k == "bed_median" else None),
            "n_nights": W["n_nights"], "span": {"from": W["from"], "to": W["to"]},
        })
    for n in wn.itertuples():
        you["nights"].append({"wake_date": n.wake_date, "bedtime": clock(n.bed), "bed_h": r(n.bed, 2),
                              "hours": r(n.hours, 2), "rhr": r(n.rhr), "hrv": r(n.hrv), "score": r(n.score, 0),
                              "steps_prev24h": r(n.steps_prev24, 0)})
    jdump("you.json", you)

    # ---------------- twin.json (provisional) + forecast_log.json
    open_uids, fit, boot, slopes = twin_model(nights_by_uid, me)
    open_nights = int(sum(len(nights_by_uid[u]) for u in open_uids))
    rng = np.random.default_rng(SEED + 1)
    h_lo = max(3.0, np.floor(wn.hours.min() * 2) / 2 - 1.0)
    h_hi = min(11.0, np.ceil(wn.hours.max() * 2) / 2 + 1.0)
    b_lo = np.floor(wn.bed.min() * 2) / 2 - 1.5
    b_hi = np.ceil(wn.bed.max() * 2) / 2 + 1.5
    hours_axis = np.round(np.arange(h_lo, h_hi + 1e-9, 0.25), 2)
    bed_axis = np.round(np.arange(b_lo, b_hi + 1e-9, 0.25), 2)
    HH, BB = np.meshgrid(hours_axis, bed_axis, indexing="ij")
    grid = {}
    for t, label, unit in TARGETS:
        est, lo, hi = forecast(wn, HH.ravel(), BB.ravel(), t, fit, boot[t], rng)
        sh = HH.shape
        grid[t] = {"label": label, "unit": unit,
                   "estimate": np.round(est.reshape(sh), 1).tolist(),
                   "lo80": np.round(lo.reshape(sh), 1).tolist(),
                   "hi80": np.round(hi.reshape(sh), 1).tolist()}
    # backtest on the wearer's own past nights: earlier nights + the bedtime/hours that actually happened
    back = []
    for i in range(3, len(wn)):
        hist, row = wn.iloc[:i], wn.iloc[i]
        e = {"wake_date": row.wake_date, "bedtime": clock(row.bed), "hours": r(row.hours, 2)}
        for t, _, _ in TARGETS:
            if pd.isna(row[t]) or hist[t].notna().sum() < 2:
                continue
            est, lo, hi = forecast(hist, row.hours, row.bed, t, fit, boot[t], rng, 1000)
            e[t] = {"forecast": r(est[0]), "lo80": r(lo[0]), "hi80": r(hi[0]), "own_average": r(hist[t].mean()),
                    "actual": r(row[t])}
        back.append(e)
    bt_summary = {}
    for t, label, unit in TARGETS:
        rows_ = [b[t] for b in back if t in b]
        if rows_:
            mae = np.mean([abs(x["forecast"] - x["actual"]) for x in rows_])
            mae0 = np.mean([abs(x["own_average"] - x["actual"]) for x in rows_])
            cov = np.mean([x["lo80"] <= x["actual"] <= x["hi80"] for x in rows_])
            bt_summary[t] = {"n_nights": len(rows_), "mae": r(mae, 2), "mae_own_average": r(mae0, 2),
                             "skill_vs_own_average": r(1 - mae / mae0, 2) if mae0 > 0 else None,
                             "interval_coverage_80": r(cov, 2), "unit": unit}
    usual = {"hours": r(wn.hours.mean(), 2), "bed_h": r(wn.bed.mean(), 2), "bedtime": clock(wn.bed.mean())}
    twin = {
        "generated_at": generated,
        "status": "provisional",
        "model": MODEL_LABEL,
        "model_note": ("Forecast = your own average of earlier nights, moved by group-wide within-person slopes for "
                       "hours asleep and bedtime. Slopes come only from the open half of people; 80% intervals combine "
                       "your night-to-night spread with slope uncertainty from resampling people. It describes what "
                       "nights like that have gone with, not what changing your bedtime would cause."),
        "wearer_in_open_half": open_half(me),
        "slopes": {"n_people": len(open_uids), "n_nights": open_nights, "n_resamples": N_BOOT,
                   "span": {"from": min(nights_by_uid[u].wake_date.min() for u in open_uids),
                            "to": max(nights_by_uid[u].wake_date.max() for u in open_uids)},
                   "targets": slopes},
        "personal": {"n_nights": W["n_nights"], "span": {"from": W["from"], "to": W["to"]}, "usual": usual,
                     "observed_range": {"hours": [r(wn.hours.min(), 2), r(wn.hours.max(), 2)],
                                        "bed_h": [r(wn.bed.min(), 2), r(wn.bed.max(), 2)]}},
        "grid": {"hours": hours_axis.tolist(), "bed_h": bed_axis.tolist(),
                 "bed_h_note": "Bedtime in hours after noon: 23.0 = 23:00, 25.5 = 01:30, 30.0 = 06:00.",
                 "targets": grid},
        "backtest": {"note": ("Each past night from your 4th onward, forecast from earlier nights only plus the bedtime "
                              "and hours that actually happened. " + (
                                  "Your nights are in the open half, so the slopes saw them: this flatters the model."
                                  if open_half(me) else "Your nights were not used to fit the slopes.")),
                     "summary": bt_summary, "nights": back},
    }
    jdump("twin.json", twin)

    # forecast log: freeze a forecast for the coming night once; fill in what happened when it is known
    log_path = OUT / "forecast_log.json"
    log = json.loads(log_path.read_text(encoding="utf-8")) if log_path.exists() else {"entries": []}
    today = dt.date.today()
    target = (today + dt.timedelta(days=1)).isoformat()
    if not any(e["wake_date"] == target for e in log["entries"]) and target not in set(wn.wake_date):
        fc = {}
        for t, label, unit in TARGETS:
            est, lo, hi = forecast(wn, usual["hours"], usual["bed_h"], t, fit, boot[t], rng)
            fc[t] = {"label": label, "unit": unit, "estimate": r(est[0]), "lo80": r(lo[0]), "hi80": r(hi[0])}
        log["entries"].append({"wake_date": target, "frozen_at": generated, "model": MODEL_LABEL,
                               "assumed": usual, "based_on_nights": W["n_nights"],
                               "forecast": fc, "actual": None})
    by_date = {n.wake_date: n for n in wn.itertuples()}
    for e in log["entries"]:
        n = by_date.get(e["wake_date"])
        if n is not None and e.get("actual") is None:
            e["actual"] = {"rhr": r(n.rhr), "hrv": r(n.hrv), "score": r(n.score, 0),
                           "bedtime": clock(n.bed), "hours": r(n.hours, 2), "filled_at": generated}
    log["note"] = ("Entries are frozen when first written and never edited; 'actual' is filled in on a later export "
                   "once that night has been pulled.")
    log["latest_data_night"] = W["to"]
    jdump("forecast_log.json", log)

    # ---------------- moments.json
    P = pd.read_csv(ENGINE / "people.csv")
    EP = pd.read_csv(ENGINE / "episodes.csv")
    INJ = pd.read_csv(ENGINE / "injection.csv")
    Bu = pd.read_parquet(ENGINE / "bursts.parquet", columns=["user_id", "t_ms", "hr", "aroused", "eligible", "dur_s", "asleep"])
    mine_p = P[P.user_id == me]
    oth_p = P[P.user_id != me]
    mb = Bu[Bu.user_id == me].sort_values("t_ms")
    tz_ms = wearer_tz * 60_000
    def iso(ms):
        return (dt.datetime(1970, 1, 1) + dt.timedelta(milliseconds=int(ms) + tz_ms)).strftime("%Y-%m-%dT%H:%M")
    eps = []
    if len(mine_p):
        base = float(mine_p.hr_base.iloc[0]); rb = float(mine_p.rmssd_base.iloc[0])
        for e in EP[EP.user_id == me].sort_values("start_ms").itertuples():
            ctx = mb[(mb.t_ms >= e.start_ms - 45 * 60_000) & (mb.t_ms <= e.end_ms + 45 * 60_000)]
            eps.append({
                "start_local": iso(e.start_ms), "end_local": iso(e.end_ms),
                "minutes": r((e.end_ms - e.start_ms) / 60000 + 1, 0), "flagged_bursts": int(e.bursts),
                "peak_hr": r(e.peak_hr), "baseline_hr": r(base), "above_baseline_bpm": r(e.peak_hr - base),
                "min_rmssd": r(e.min_rmssd), "baseline_rmssd": r(rb), "median_breaths_per_min": r(e.median_br),
                "context": [{"min": r((t - e.start_ms) / 60000, 1), "hr": r(h), "flagged": bool(a)}
                            for t, h, a in zip(ctx.t_ms, ctx.hr, ctx.aroused)],
            })
    watched_from = iso(mb.t_ms.min()) if len(mb) else None
    watched_to = iso(mb.t_ms.max()) if len(mb) else None
    inj_rows = []
    for bpm, g in INJ[INJ.user_id != me].groupby("added_bpm"):
        q = quartiles(g.rate.to_numpy() * 100)
        inj_rows.append({"added_bpm": int(bpm), "median_caught_pct": q["median"], "p25": q["p25"], "p75": q["p75"],
                         "n_people": q["n_people"]})
    # hour-of-day of the wearer's flagged bursts vs eligible bursts
    hours_flag = Counter(); hours_elig = Counter()
    for t, a, el in zip(mb.t_ms, mb.aroused, mb.eligible):
        h = int(((t + tz_ms) / 3.6e6) % 24)
        if el:
            hours_elig[h] += 1
        if a:
            hours_flag[h] += 1
    moments = {
        "generated_at": generated,
        "rule": ("A burst is flagged when you are awake, wearing the band, took no steps in the previous 10 minutes, "
                 "your heart rate is at least 2 robust standard deviations above your own still-and-awake baseline and "
                 "beat-to-beat variability (log RMSSD) is at least 1 robust standard deviation below its baseline. A candidate episode is two or more flagged bursts "
                 "no more than 12 minutes apart. The rule was fixed before the first run and has not been tuned."),
        "you": {
            "span": {"from": watched_from, "to": watched_to},
            "watch_hours": r(mine_p.watch_hours.iloc[0]) if len(mine_p) else None,
            "eligible_bursts": int(mine_p.eligible.iloc[0]) if len(mine_p) else 0,
            "flagged_bursts": int(mine_p.aroused_bursts.iloc[0]) if len(mine_p) else 0,
            "episodes": len(eps),
            "episodes_per_week": r(mine_p.episodes_per_week.iloc[0], 2) if len(mine_p) else None,
            "baseline_hr": r(mine_p.hr_base.iloc[0]) if len(mine_p) else None,
            "baseline_rmssd": r(mine_p.rmssd_base.iloc[0]) if len(mine_p) else None,
            "per_week_note": "Per 112 hours of awake, still, worn time (16 h a day for 7 days).",
            "hour_of_day": {"flagged": [hours_flag[h] for h in range(24)], "eligible": [hours_elig[h] for h in range(24)]},
        },
        "episodes": eps,
        "group": {
            "n_people": int(len(oth_p)), "rule": f"Other people with an engine baseline; shown only for {MIN_GROUP}+ people.",
            "episodes_per_week": quartiles(oth_p.episodes_per_week.dropna().to_numpy()),
            "people_with_no_episode": (int((oth_p.episodes == 0).sum()) if len(oth_p) >= MIN_GROUP else None),
            "total_watch_hours": r(oth_p.watch_hours.sum(), 0) if len(oth_p) >= MIN_GROUP else None,
            "total_episodes": int(oth_p.episodes.sum()) if len(oth_p) >= MIN_GROUP else None,
            "simulated_shift_caught": inj_rows,
            "simulated_note": ("On ordinary still bursts, the engine sped the heart up by the added beats per minute and "
                               "shrank beat-to-beat variation to 60%, then checked whether the rule flags it."),
        },
    }
    jdump("moments.json", moments)

    # sessions index (session logs exported from the iPhone app, dropped into data/sessions/)
    sdir = OUT / "sessions"
    sdir.mkdir(exist_ok=True)
    files = sorted(p.name for p in sdir.glob("*.json") if p.name != "index.json")
    jdump("sessions/index.json", {"generated_at": generated, "files": files})

    # ---------------- friends.json
    fmetrics = [
        ("sri", "Sleep regularity", "index, 0 to 100", True,
         "Sleep Regularity Index: how often you are in the same state (asleep or awake) at the same clock minute 24 hours apart."),
        ("hours", "Sleep length", "hours asleep", True, "Average hours asleep in the main sleep."),
        ("rhr", "Resting heart rate", "bpm", False, "Average nightly resting heart rate. Lower is not a score; it varies with age and fitness."),
        ("steps_day", "Steps", "steps a day", True, "Average steps on full days the band recorded."),
        ("bed_kept_pct", "Keeping a bedtime", "% of nights within 30 min of your usual", True,
         "Share of nights that started within 30 minutes of your own median bedtime."),
    ]
    friends = {"generated_at": generated, "min_group": MIN_GROUP,
               "group": {"n_people": len(others), "span": group_span, "n_nights": group_nights,
                         "rule": f"Other people in the organization with at least {MIN_NIGHTS} usable nights. Only quartiles and your position are shown, never another person's value."},
               "metrics": [], "weeks": []}
    for k, label, unit, higher, note in fmetrics:
        vals = gvals(k)
        friends["metrics"].append({"key": k, "label": label, "unit": unit, "note": note, "higher_is_more": higher,
                                   "you": r(W.get(k), 2), "group": quartiles(vals),
                                   "share_of_group_below_you_pct": position(W.get(k), vals),
                                   "you_n": (W["n_step_days"] if k == "steps_day" else W["n_nights"]),
                                   "you_n_unit": ("days" if k == "steps_day" else "nights"),
                                   "you_span": ({"from": W["steps_from"], "to": W["steps_to"]} if k == "steps_day"
                                                else {"from": W["from"], "to": W["to"]})})
    # weekly streaks: nights with 7 h+ asleep, and days with 7,000+ steps, per ISO week (Mon-Sun)
    def week_of(d):
        d = dt.date.fromisoformat(str(d))
        return (d - dt.timedelta(days=d.weekday())).isoformat()
    weeks = sorted({week_of(d) for d in wn.wake_date} | {week_of(d) for d in daily_by_uid[me].index})
    for wk in weeks:
        def counts(u):
            n = nights_by_uid[u]
            nw = n[[week_of(d) == wk for d in n.wake_date]] if len(n) else n
            dd = daily_by_uid[u]
            dw = dd[[week_of(d) == wk for d in dd.index]] if len(dd) else dd
            return (len(nw), int((nw.hours >= 7).sum()) if len(nw) else 0, len(dw), int((dw >= 7000).sum()) if len(dw) else 0)
        yn, ys, yd, yst = counts(me)
        g_sleep = [c[1] for c in (counts(u) for u in others) if c[0] >= 3]
        g_steps = [c[3] for c in (counts(u) for u in others) if c[2] >= 3]
        friends["weeks"].append({
            "week_start": wk,
            "you": {"nights_recorded": yn, "nights_7h_plus": ys, "days_recorded": yd, "days_7000_steps": yst},
            "group_nights_7h_plus": quartiles(g_sleep), "group_days_7000_steps": quartiles(g_steps),
            "group_rule": "People with at least 3 recorded nights (or days) that week.",
        })
    jdump("friends.json", friends)

    # ---------------- longview.json
    ev = None
    ev_status = "not_loaded"
    if EVIDENCE.exists():
        try:
            ev = json.loads(EVIDENCE.read_text(encoding="utf-8"))
            ev_status = "loaded"
        except Exception as ex:  # noqa: BLE001
            ev_status = f"unreadable: {type(ex).__name__}"
    longview = {
        "generated_at": generated, "evidence_status": ev_status,
        "evidence_source": "research/work/longview/evidence.json",
        "you": {
            "steps_per_day": {"value": r(W["steps_day"], 0), "unit": "steps a day", "n_days": W["n_step_days"],
                              "span": {"from": W["steps_from"], "to": W["steps_to"]}},
            "sleep_hours": {"value": r(W["hours"], 2), "unit": "hours asleep", "n_nights": W["n_nights"],
                            "span": {"from": W["from"], "to": W["to"]}},
            "sleep_regularity_index": {"value": r(W["sri"], 1), "unit": "SRI, 0 to 100", "n_nights": W["n_nights"],
                                       "span": {"from": W["from"], "to": W["to"]}},
            "resting_hr": {"value": r(W["rhr"], 1), "unit": "bpm (band's sleeping resting rate)", "n_nights": W["n_nights"],
                           "span": {"from": W["from"], "to": W["to"]}},
        },
        "evidence": ev,
    }
    jdump("longview.json", longview)

    jdump("meta.json", {"generated_at": generated, "model": MODEL_LABEL, "min_group": MIN_GROUP,
                        "files": ["you.json", "twin.json", "forecast_log.json", "moments.json", "friends.json",
                                  "longview.json", "sessions/index.json"],
                        "wearer_tz_offset_mins": wearer_tz})
    write_bundle()
    print(f"group size (others): {len(others)}; open-half people for slopes: {len(open_uids)} ({open_nights} nights)")
    print(f"wearer episodes exported: {len(eps)}; session files: {len(files)}; evidence: {ev_status}")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
