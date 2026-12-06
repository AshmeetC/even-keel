"""Build the web app's data file from the wearer's own band data.

    E:\\sensorbio\\research\\venv\\Scripts\\python.exe build_state.py [--user ID] [--computed DIR] [--out FILE]

Raw beat intervals come from the dashboard exports under E:\\sensorbio\\raw; nights, 5-minute readings and steps come
from the Sensor Bio REST API pull (default: the wearer's folder under E:\\sensorbio\\data\\org; --computed points at a
fresher pull). Every reading is prepared the way the research benchmarks prepared band readings and scored with the
frozen feature code in ..\\features. Nothing is fitted here. Only the wearer's own data is read. Prints only counts.
"""
import argparse
import hashlib
import importlib.util
import json
import math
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
APPDATA = ROOT / "appdata"
# the signing key id the app pins when it verifies the evidence cards (features/js/cards.js, verify_all)
CARDS_KEY_ID = "00435a6f8c8f74bb"
# research outputs the screens read; copied next to state.json on every command-line build (see SCHEMA.md)
APPDATA_COPIES = ("cards.json", "cards_public_key.json", "privacy.json", "privacy_open.json", "longview.json",
                  "nightly_evidence.json", "rhythm_learned_parity.json", "exportlab.json", "exportlab_sample.csv", "beats_stopped.json")

# breathing rate from the learned optical estimator (frozen breath-r1-ppg-fusion-bb9fb86f, via sbfeatures)
PPG_MODEL, PPG_FS = "ppg_fusion", 50.0
PPG_CACHE = Path(r"E:\sensorbio\out\features\ppg_breath_cache.json")
PPG_CACHE_VERSION = 2
PPG_PREP = ("green optical signal from the raw_imu_ppg export, interpolated onto an exact 50 Hz grid of 2250 samples "
            "from the reading's onset (the same 45 s window as its intervals); needs 95% of the samples present; "
            "sign flipped and scaled to median 0, robust spread 1, as in research work/breath-r2-band-reality/build.py")


def _load_appdata_module(name):
    spec = importlib.util.spec_from_file_location(f"_appdata_{name}", APPDATA / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_MODULES = {}


def appdata_module(name):
    """nightly_for_state / longview_you from ..\\appdata, imported by path once."""
    if name not in _MODULES:
        _MODULES[name] = _load_appdata_module(name)
    return _MODULES[name]


def finite(x):
    """The same structure with every NaN or infinity replaced by None (numpy scalars become plain numbers)."""
    if isinstance(x, dict):
        return {str(k): finite(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [finite(v) for v in x]
    if isinstance(x, (bool, np.bool_)):
        return bool(x)
    if isinstance(x, (int, np.integer)):
        return int(x)
    if isinstance(x, (float, np.floating)):
        return float(x) if math.isfinite(float(x)) else None
    return x


_SECRET = []   # the wearer's id, never written into a reason


def _why(e):
    text = str(e)
    for x in _SECRET:
        text = text.replace(x, "<id>")
    return f"{type(e).__name__}: {text[:160]}"


# ---------- breathing rate from the optical signal -------------------------------------------------------------
def ppg_files_for(files):
    """The optical export beside each interval export: <export>/raw_imu_ppg/<same name>.csv (as engine finds the
    interval files under raw_bbi_temperature)."""
    out = []
    for f in files:
        p = Path(f).parent.parent / "raw_imu_ppg" / Path(f).name
        if p.exists():
            out.append(p)
    return out


def _fingerprint(paths):
    # sizes and change times only: file names carry the user id and are never written
    return sorted([int(p.stat().st_size), int(p.stat().st_mtime)] for p in paths)


def load_ppg(paths):
    """(times in s, green values), de-duplicated across overlapping exports and sorted."""
    import pyarrow.csv as pacsv
    parts = []
    for p in paths:
        t = pacsv.read_csv(p, convert_options=pacsv.ConvertOptions(include_columns=["ts(ns)", "ppg_green"]))
        parts.append(pd.DataFrame({"t": t.column("ts(ns)").to_numpy().astype(np.int64),
                                   "g": t.column("ppg_green").to_numpy(zero_copy_only=False).astype(float)}))
        del t
    d = pd.concat(parts).dropna().drop_duplicates("t").sort_values("t")
    return d.t.to_numpy() / 1e9, d.g.to_numpy()


def ppg_window(pt, pg, ws):
    """(the reading's 45 s of optical signal at 50 Hz prepared as the band-reality study did, None) or
    (None, 'no_samples' | 'partial_signal')."""
    lo, hi = np.searchsorted(pt, ws - 1), np.searchsorted(pt, ws + WIN_S + 1)
    if hi == lo:
        return None, "no_samples"
    if hi - lo < 0.95 * (WIN_S + 2) * PPG_FS:
        return None, "partial_signal"
    inside = int(((pt[lo:hi] >= ws) & (pt[lo:hi] < ws + WIN_S)).sum())
    x = np.interp(ws + np.arange(int(WIN_S * PPG_FS)) / PPG_FS, pt[lo:hi], pg[lo:hi])
    if inside < 0.95 * WIN_S * PPG_FS or not np.std(x) > 0:
        return None, "partial_signal"
    xf = -x
    med = np.median(xf)
    mad = 1.4826 * np.median(np.abs(xf - med))
    if not mad > 0:
        return None, "partial_signal"
    return [round(float(z), 4) for z in (xf - med) / mad], None


def _user_tag(user):
    return hashlib.sha256(("evenkeel-ppg-cache:" + user).encode()).hexdigest()[:16]


def _read_cache(user):
    try:
        c = json.loads(PPG_CACHE.read_text(encoding="utf-8"))
        if c.get("version") == PPG_CACHE_VERSION and c.get("model") == PPG_MODEL and c.get("user") == _user_tag(user):
            return c
    except (OSError, ValueError):
        pass
    return {"version": PPG_CACHE_VERSION, "model": PPG_MODEL, "user": _user_tag(user), "prep": PPG_PREP,
            "ppg_files": None, "entries": {}}


def _write_cache(cache):
    PPG_CACHE.parent.mkdir(parents=True, exist_ok=True)
    tmp = PPG_CACHE.with_name(f"{PPG_CACHE.stem}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(cache, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    os.replace(tmp, PPG_CACHE)


def breath_from_optical(user, files, rows, onsets, worn):
    """One value per reading (breaths/min, or None) and a plain status block. Never raises.
    Cached on disk by reading time; only readings not in the cache are computed, so the optical files are read only
    when there is something new to compute."""
    t0 = time.monotonic()
    n = len(rows)
    out = [None] * n
    info = {"status": "ok", "reason": None, "model": "sbfeatures.breath_rate_learned(rr, ppg_50hz, 'ppg_fusion')",
            "frozen_candidate": "breath-r1-ppg-fusion-bb9fb86f", "prep": PPG_PREP, "optical_files": 0,
            "worn_readings": int(sum(bool(w) for w in worn)), "with_rate": 0, "no_samples": 0, "partial_signal": 0,
            "estimator_none": 0,
            "from_cache": 0, "computed_now": 0, "seconds": None}
    try:
        paths = ppg_files_for(files)
        info["optical_files"] = len(paths)
        if not paths:
            info.update(status="failed", reason="no raw_imu_ppg export files beside the interval exports")
            return out, info
        fp = _fingerprint(paths)
        cache = _read_cache(user)
        entries = cache["entries"]
        files_changed = cache.get("ppg_files") != fp
        todo = []
        for i in range(n):
            if not worn[i]:
                continue
            e = entries.get(str(rows[i]["t_ms"]))
            # an entry is reused when it was made from the same number of intervals; a reading that had no optical
            # signal is tried again when the optical files change
            if e and e[2] == len(rows[i]["rr"]) and not (files_changed and e[1] in ("no_samples", "partial_signal")):
                out[i] = e[0]
                info["from_cache"] += 1
            else:
                todo.append(i)
        if todo:
            pt, pg = load_ppg(paths)
            for i in todo:
                x, why = ppg_window(pt, pg, onsets[i])
                if x is None:
                    v = None
                else:
                    r = sb.breath_rate_learned(rows[i]["rr"], x, PPG_MODEL)
                    v = num(r, 2) if r is not None else None
                    why = None if v is not None else "estimator_none"
                entries[str(rows[i]["t_ms"])] = [v, why, len(rows[i]["rr"])]
                out[i] = v
            info["computed_now"] = len(todo)
            del pt, pg
        if todo or files_changed:
            cache["ppg_files"] = fp
            try:
                _write_cache(cache)
            except OSError as e:
                info["reason"] = f"cache not saved ({type(e).__name__}); values are still in this build"
        for i in range(n):
            if worn[i]:
                e = entries.get(str(rows[i]["t_ms"]))
                if e and e[1] in ("no_samples", "partial_signal", "estimator_none"):
                    info[e[1]] += 1
        info["with_rate"] = sum(v is not None for v in out)
    except Exception as e:   # the optical rate is an extra: the build carries on without it
        out = [None] * n
        info.update(status="failed", reason=_why(e), with_rate=0)
    info["seconds"] = round(time.monotonic() - t0, 2)
    return out, info


# ---------- nights: the honest per-night metrics joined onto state.nights -------------------------------------
NIGHT_JOIN_MISSING = "no main sleep with this date in the night metrics"


def night_join(nm):
    """The fields a night screen needs most, from one night_metrics() night (or None), each with its reason."""
    if nm is None:
        r = NIGHT_JOIN_MISSING
        return {"matched_hr_bpm": None, "matched_n_readings": 0, "matched_window_h": None, "matched_reason": r,
                "matched_rmssd_ms": None, "matched_rmssd_reason": r, "whole_session_hr_bpm": None,
                "whole_session_reason": r, "dip_percent": None, "dip_reason": r, "skin_temp_c": None,
                "skin_temp_delta_c": None, "skin_temp_reason": r, "off_usual_flag": None, "off_usual_text": None,
                "off_usual_reason": r, "mid_sleep_clock": None, "weekend": None, "regularity_reason": r,
                "debt_7d_h": None, "debt_nights": None, "debt_reason": r}
    m, st, off, ws = nm.get("matched") or {}, nm.get("skin_temp") or {}, nm.get("off_usual") or {}, nm.get("whole_session") or {}
    return {
        "matched_hr_bpm": m.get("hr_bpm"), "matched_n_readings": m.get("n_readings"), "matched_window_h": m.get("window_h"),
        "matched_reason": m.get("reason") if m.get("hr_bpm") is None else None,
        "matched_rmssd_ms": m.get("rmssd_ms"),
        "matched_rmssd_reason": (m.get("rmssd_reason") or m.get("reason")) if m.get("rmssd_ms") is None else None,
        "whole_session_hr_bpm": ws.get("hr_bpm"), "whole_session_reason": ws.get("reason"),
        "dip_percent": nm.get("dip_percent"), "dip_reason": nm.get("dip_reason"),
        "skin_temp_c": st.get("median_c"), "skin_temp_delta_c": st.get("delta_c"),
        "skin_temp_reason": (st.get("delta_reason") or st.get("reason")) if st.get("delta_c") is None else None,
        "off_usual_flag": off.get("flag"), "off_usual_text": off.get("text"),
        "off_usual_reason": off.get("reason") if off.get("flag") is None else None,
        "mid_sleep_clock": nm.get("mid_sleep_clock"), "weekend": nm.get("weekend"),
        "regularity_reason": nm.get("regularity_reason"),
        "debt_7d_h": nm.get("debt_7d_h"), "debt_nights": nm.get("debt_nights"),
        "debt_reason": nm.get("debt_reason") if nm.get("debt_7d_h") is None else None,
    }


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
    if user and user not in _SECRET:
        _SECRET.append(user)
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
        rows.append({"t_ms": int(b["t_start"] * 1000), "rr": rr, "onset": float(onset)})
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
    # the newest reading that carries more than a bare heart rate (a row with no variability and no breathing rate
    # is usually a partial reading); fall back to the newest row of any kind
    full = [b for b in bio if b[2] or b[3]]
    last = (full or bio or [None])[-1]
    latest = None if last is None else {"t_ms": last[0], "bpm": last[1], "hrv": last[2], "brpm": last[3],
                                        "partial": not (last[2] or last[3])}

    # ---- added for the feature layer (every key below is new; nothing above changed) ----
    problems = []
    # breathing rate from the optical signal, one per reading (None where not worn or no usable signal)
    R["breath_ppg"], optical = breath_from_optical(user, files, rows, [r["onset"] for r in rows], worn)
    if optical["status"] != "ok":
        problems.append("optical breathing rate: " + str(optical["reason"]))

    # honest per-night metrics (appdata/nightly_for_state.py), joined onto state.nights by date
    try:
        nightly_out = finite(appdata_module("nightly_for_state").night_metrics(user, files, folder))
    except Exception as e:
        nightly_out = {"nights": [], "summary": None, "error": _why(e)}
        problems.append("night metrics: " + _why(e))
    nightly_out.setdefault("error", None)
    by_date = {n.get("date"): n for n in nightly_out.get("nights") or []}
    for n in nights:
        n["nightly"] = night_join(by_date.get(n["date"]))
        if nightly_out["error"]:
            for k, v in n["nightly"].items():
                if k.endswith("_reason"):
                    n["nightly"][k] = "night metrics failed in this build"

    # where the wearer's habits sit on published curves (appdata/longview_you.py)
    try:
        habits = finite(appdata_module("longview_you").habit_position(str(folder)))
        habits["error"] = None
    except Exception as e:
        habits = {"schema": "evenkeel.longview_you.v1", "evidence_generated": None, "habits": {}, "positions": [],
                  "not_placed": [], "how_to_read": [], "error": _why(e)}
        problems.append("habit positions: " + _why(e))

    return {
        "meta": {"generated_local": time.strftime("%Y-%m-%d %H:%M"), "generated_ms": int(time.time() * 1000),
                 "sources": {"raw_intervals": "Sensor Bio dashboard raw export (beat-to-beat intervals, skin temperature)",
                             "computed": "Sensor Bio REST API (/v1/biometrics, /v1/sleep, /v1/steps, /v1/scores)",
                             "raw_exports": len(files), "rest_readings": len(bio),
                             "raw_optical": "Sensor Bio dashboard raw export, raw_imu_ppg files (green optical signal, "
                                            "50 Hz, the same 45 s per reading as the intervals); used only for "
                                            "readings.breath_ppg",
                             "raw_optical_files": optical["optical_files"]},
                 "first_reading_ms": R["t_ms"][0], "last_reading_ms": R["t_ms"][-1],
                 "last_rest_reading_ms": latest["t_ms"] if latest else None,
                 "counts": {"readings": len(rows), "asleep": int(asleep.sum()), "not_worn": int((~worn).sum()),
                            "days": len(day_rows), "nights": len(nights), "recordings": len(recs),
                            "rhythm_flags": int(sum(R["rhythm_flag"])), "arousal_flags": int(sum(R["arousal_flag"])),
                            "breath_ppg": optical["with_rate"],
                            "nightly_nights": len(nightly_out.get("nights") or []),
                            "nights_joined": sum(n["date"] in by_date for n in nights),
                            "habit_positions": len(habits.get("positions") or [])},
                 "optical_breath": optical,
                 "problems": problems},
        "thresholds": {"arousal_step_bpm": th_ar, "rhythm_learned": tau_val, "rhythm_budget": "1 reading in 2000",
                       "pacer_window_s": 30, "pacer_window_score": sb.THRESHOLD_5PCT_DEV[30], "pacer_windows": 6,
                       "pacer_min_pass": 4, "cards_key_id": CARDS_KEY_ID},
        "usual_range": sb.personal_baseline(nights) if nights else None,
        "sleep_score_points_per_hour": sb.baseline.SLEEP_SCORE_PER_HOUR, "sleep_hours_cap": sb.baseline.HOURS_CAP,
        "nights": nights, "days": day_rows, "hr_grid": hr_grid, "latest": latest,
        "readings": R, "recordings": recs, "exemplars": exemplars,
        "nightly": nightly_out, "habits": habits,
    }


def copy_appdata(dest):
    """Copy the research outputs the screens read next to state.json, each replaced in one step.
    Returns (copied, [plain notes for anything missing or not copied])."""
    copied, notes = 0, []
    for name in APPDATA_COPIES:
        src = APPDATA / name
        if not src.exists():
            notes.append(f"{name}: not found in appdata")
            continue
        tmp = dest / (name + ".tmp")
        try:
            shutil.copyfile(src, tmp)
            os.replace(tmp, dest / name)
            copied += 1
        except OSError as e:
            notes.append(f"{name}: not copied ({type(e).__name__})")
            try:
                tmp.unlink()
            except OSError:
                pass
    return copied, notes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--user", default=os.environ.get("SENSORBIO_USER_ID", "").strip())
    ap.add_argument("--computed", default=None, help="folder with a fresher REST pull for this user (same file names)")
    ap.add_argument("--out", default=str(HERE / "data" / "state.json"))
    args = ap.parse_args()
    t0 = time.monotonic()
    state = build(args.user, args.computed)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    tmp.replace(out)
    ev = ROOT / "features" / "results.json"
    if ev.exists():
        shutil.copyfile(ev, out.parent / "evidence.json")
    copied, notes = copy_appdata(out.parent)
    print(json.dumps({**state["meta"]["counts"], "grid_days": len(state["hr_grid"]["days"]),
                      "optical_breath": {k: state["meta"]["optical_breath"][k] for k in
                                         ("status", "from_cache", "computed_now", "no_samples", "partial_signal", "estimator_none", "seconds")},
                      "problems": len(state["meta"]["problems"]), "appdata_copied": copied, "copy_notes": notes,
                      "file": str(out), "kb": round(out.stat().st_size / 1024),
                      "seconds": round(time.monotonic() - t0, 1)}))


if __name__ == "__main__":
    main()
