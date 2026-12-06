"""Honest night metrics (numpy only). Wellness features, not medical devices. Nothing here is fitted.

Why this exists: the band's own nightly resting heart rate reads higher on short nights. features/RESULTS.md
("Life events") reads that as a by-product of how the figure is computed over the session; how the band computes
it is not documented to us. The numbers here are measured over the SAME stretch after sleep onset on every night
of 4 h or more, so those nights are read like with like. Nights under 4 h are not scored at all.

    from sbfeatures import nightly
    nightly.matched_window_night(beat_times_s, rr_ms, sleep_start_s, sleep_end_s)
    nightly.dip_percent(night_hr_bpm, waking_median_bpm)
    nightly.sleep_regularity(sessions)
    nightly.skin_temp_night(temps_c, times_s, sleep_start_s, sleep_end_s, earlier_night_medians)
    nightly.off_usual(night_values, earlier_nights)

Conventions
  Times are seconds since the epoch (UTC). Intervals are milliseconds. Every function returns a JSON-ready
  dict (dip_percent returns a float or None). A number that cannot be computed is None and comes with a
  plain "reason" string; nothing is guessed or filled in.
  A "reading" is prepared exactly as webapp/build_state.py prepares one: the beat stream is cut into bursts
  wherever beats are more than 30 s apart, the first 45 s of each burst is kept, intervals outside
  300..2000 ms are dropped, and a burst needs at least 20 intervals left. Reading heart rate = 60000 / median.

Not checked: none of these numbers has been compared with a reference device on the band. The thresholds
(reading counts, 1.5 deviations, 7 h) are fixed choices written below, not tuned on anyone.
"""
from datetime import date, timedelta

import numpy as np

# ---- reading preparation (same constants as webapp/build_state.py: WIN_S, MIN_N; bursts.GAP_S) --------------
GAP_S = 30.0
READ_WIN_S = 45.0
READ_MIN_N = 20
RR_LO_MS, RR_HI_MS = 300.0, 2000.0
# ---- beat-to-beat variation inside one reading ---------------------------------------------------------------
ARTIFACT_FRAC = 0.20      # an interval more than 20% from the median of its 5 neighbours is left out (engine.py rule)
ADJ_TOL_MS = 300.0        # two beats count as neighbours only if no beat-sized hole lies between them
RMSSD_MIN_PAIRS = 10
# ---- matched window -------------------------------------------------------------------------------------------
WINDOW_START_H, WINDOW_END_H = 0.5, 4.0
MIN_READINGS = 20         # readings needed inside the window
MIN_PER_HALF = 5          # and in each half of it, so a night recorded only early does not pass as "matched"
# ---- sleep regularity -----------------------------------------------------------------------------------------
MIN_MAIN_H = 3.0          # a main sleep lasts at least this long (same as the twin benchmark)
MIN_DAY_PAIRS = 5         # Sleep Regularity Index needs this many pairs of consecutive recorded days
MIN_MID_NIGHTS = 3
MIN_WEEKEND_NIGHTS, MIN_WEEKDAY_NIGHTS = 2, 3
SLEEP_TARGET_H = 7.0      # a reference line, not a personal sleep need
DEBT_WINDOW_DAYS = 7
MIN_DEBT_NIGHTS = 5
# ---- skin temperature -----------------------------------------------------------------------------------------
TEMP_SKIP_S = 30 * 60     # the band warms up on the wrist: leave out the first 30 minutes of the night
TEMP_MIN_C = 30.0         # readings under 30 C are a loose or lifted band, not the skin
TEMP_MIN_READINGS = 30
MIN_EARLIER = 5           # earlier nights needed before "your usual" means anything
MAX_EARLIER = 14          # the usual range looks at up to this many most recent earlier nights
# ---- off your usual range -------------------------------------------------------------------------------------
OFF_DEVIATIONS = 1.5
OFF_MIN_AGREE = 2
# channel: (strained direction, floor for the robust spread). The first four floors are the ones the life-events
# study fixed before its first run (rhr 1.0 bpm, ln hrv 0.05, br 0.3 /min, temp 0.15 C); the SpO2 floor is an
# assumption of this module and was not studied.
CHANNELS = {
    "hr_bpm": (+1, 1.0),
    "ln_rmssd": (-1, 0.05),
    "breath_per_min": (+1, 0.3),
    "skin_temp_c": (+1, 0.15),
    "spo2_pct": (-1, 0.5),
}
CHANNEL_WORDS = {"hr_bpm": "heart rate", "ln_rmssd": "beat-to-beat variation", "breath_per_min": "breathing rate",
                 "skin_temp_c": "skin temperature", "spo2_pct": "blood oxygen"}
OFF_WORDING = "off your usual range"


def _f(x):
    """A finite float, or None."""
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return x if np.isfinite(x) else None


def _r(x, nd):
    x = _f(x)
    return None if x is None else round(x, nd)


# ============================================================ 1. matched-window night =========================
def _reading_rmssd(t_s, rr):
    """RMSSD (ms) of one reading from differences between neighbouring clean intervals, or NaN.
    Unlike engine.py this leaves suspect intervals out instead of replacing them with the local median
    (a replaced interval makes an artificially small difference)."""
    n = len(rr)
    if n < RMSSD_MIN_PAIRS + 1:
        return np.nan
    pad = np.concatenate([[np.nan, np.nan], rr, [np.nan, np.nan]])
    med = np.nanmedian(np.lib.stride_tricks.sliding_window_view(pad, 5), axis=1)
    clean = np.abs(rr - med) <= ARTIFACT_FRAC * med
    neighbours = (np.diff(t_s) * 1000.0 - rr[1:]) <= ADJ_TOL_MS
    good = clean[1:] & clean[:-1] & neighbours
    if int(good.sum()) < RMSSD_MIN_PAIRS:
        return np.nan
    d = np.diff(rr)[good]
    return float(np.sqrt(np.mean(d * d)))


def prepare_readings(beat_times_s, rr_ms):
    """Cut a (beat time s, interval ms) stream into readings the way webapp/build_state.py does.
    Returns {'t_s', 'hr_bpm', 'rmssd_ms', 'n_beats'} as numpy arrays, one entry per reading, in time order
    (rmssd_ms is NaN where a reading has too few clean neighbouring intervals)."""
    t = np.asarray(beat_times_s, dtype=float).ravel()
    v = np.asarray(rr_ms, dtype=float).ravel()
    if t.shape != v.shape:
        raise ValueError("beat_times_s and rr_ms must have the same length")
    ok = np.isfinite(t) & np.isfinite(v)
    t, v = t[ok], v[ok]
    out = {"t_s": [], "hr_bpm": [], "rmssd_ms": [], "n_beats": []}
    if len(t):
        order = np.lexsort((v, t))                       # by time, then value: same order as sorted(set(pairs))
        t, v = t[order], v[order]
        dup = np.concatenate([[False], (np.diff(t) == 0) & (np.diff(v) == 0)])
        t, v = t[~dup], v[~dup]
        cuts = np.flatnonzero(np.diff(t) > GAP_S) + 1
        for a, b in zip(np.concatenate([[0], cuts]), np.concatenate([cuts, [len(t)]])):
            tb, vb = t[a:b], v[a:b]
            onset = tb[0] - vb[0] / 1000.0
            keep = (tb >= onset) & (tb < onset + READ_WIN_S) & (vb >= RR_LO_MS) & (vb <= RR_HI_MS)
            rr = vb[keep]
            if len(rr) < READ_MIN_N:
                continue
            out["t_s"].append(float(tb[0]))
            out["hr_bpm"].append(60000.0 / float(np.median(rr)))
            out["rmssd_ms"].append(_reading_rmssd(tb[keep], rr))
            out["n_beats"].append(len(rr))
    return {"t_s": np.array(out["t_s"], dtype=float), "hr_bpm": np.array(out["hr_bpm"], dtype=float),
            "rmssd_ms": np.array(out["rmssd_ms"], dtype=float), "n_beats": np.array(out["n_beats"], dtype=int)}


def matched_window_from_readings(reading_t_s, hr_bpm, rmssd_ms, sleep_start_s, sleep_end_s, keep=None):
    """Median heart rate and median RMSSD of the readings that start between WINDOW_START_H and WINDOW_END_H
    hours after sleep onset. keep: optional boolean mask (e.g. band worn). See matched_window_night."""
    out = {"hr_bpm": None, "rmssd_ms": None, "n_readings": 0, "n_rmssd": 0,
           "window_h": [WINDOW_START_H, WINDOW_END_H], "reason": None, "rmssd_reason": None}
    a, e = _f(sleep_start_s), _f(sleep_end_s)
    if a is None or e is None or e <= a:
        out["reason"] = out["rmssd_reason"] = "no sleep window for this night"
        return out
    if e - a < WINDOW_END_H * 3600.0:
        out["reason"] = out["rmssd_reason"] = (f"night shorter than {WINDOW_END_H:g} h ({(e - a) / 3600.0:.1f} h), "
                                               "so the fixed window does not fit inside it")
        return out
    t = np.asarray(reading_t_s, dtype=float)
    hr = np.asarray(hr_bpm, dtype=float)
    rm = np.asarray(rmssd_ms, dtype=float)
    lo, hi = a + WINDOW_START_H * 3600.0, a + WINDOW_END_H * 3600.0
    m = (t >= lo) & (t < hi) & np.isfinite(hr)
    if keep is not None:
        m &= np.asarray(keep, dtype=bool)
    half = (lo + hi) / 2.0
    n, n1, n2 = int(m.sum()), int((m & (t < half)).sum()), int((m & (t >= half)).sum())
    out["n_readings"] = n
    if n < MIN_READINGS or min(n1, n2) < MIN_PER_HALF:
        out["reason"] = out["rmssd_reason"] = (
            f"too few readings in the window ({n} in all, {n1} and {n2} in its two halves; "
            f"needs {MIN_READINGS} and {MIN_PER_HALF} in each half)")
        return out
    out["hr_bpm"] = round(float(np.median(hr[m])), 2)
    r = rm[m]
    r = r[np.isfinite(r)]
    out["n_rmssd"] = int(len(r))
    if len(r) >= MIN_READINGS:
        out["rmssd_ms"] = round(float(np.median(r)), 2)
    else:
        out["rmssd_reason"] = (f"too few readings in the window with a usable beat-to-beat variation "
                               f"({len(r)}; needs {MIN_READINGS})")
    return out


def matched_window_night(beat_times_s, rr_ms, sleep_start_s, sleep_end_s):
    """Night heart rate and beat-to-beat variation over a fixed window, the same on every night.

    beat_times_s, rr_ms: the raw beat stream (any span that covers the night; pass the whole stream if unsure,
    because a slice that starts mid-burst would invent a reading). sleep_start_s / sleep_end_s: sleep onset and
    wake, seconds. Returns
      {'hr_bpm', 'rmssd_ms', 'n_readings', 'n_rmssd', 'window_h': [0.5, 4.0], 'reason', 'rmssd_reason'}
    hr_bpm = median over readings of (60000 / median interval); rmssd_ms = median over readings of the reading's
    RMSSD (each reading is at most 45 s, so this is not the 5-minute or whole-night RMSSD of the literature and
    is not on the same scale as the band's own resting HRV). Both are None, with 'reason', when the night is
    shorter than 4.0 h (the window would not fit, so the night would not be comparable) or has too few readings
    in the window. rmssd_ms alone is None, with 'rmssd_reason', when fewer than MIN_READINGS readings have a
    usable RMSSD ('reason' stays None then, because the heart rate was scored)."""
    R = prepare_readings(beat_times_s, rr_ms)
    return matched_window_from_readings(R["t_s"], R["hr_bpm"], R["rmssd_ms"], sleep_start_s, sleep_end_s)


# ============================================================ 2. dip ==========================================
def dip_percent(night_hr_bpm, waking_median_bpm):
    """How far the matched-window night heart rate sits below that day's waking median, in percent of the
    waking median: 100 * (waking - night) / waking. None if either number is missing or not positive.
    Descriptive only: the waking median includes movement, and no cut-off is applied or implied."""
    n, d = _f(night_hr_bpm), _f(waking_median_bpm)
    if n is None or d is None or n <= 0 or d <= 0:
        return None
    return round(100.0 * (d - n) / d, 1)


# ============================================================ 3. sleep regularity =============================
def _sessions(sessions):
    """-> sorted unique list of (local_start_s, local_end_s, asleep_h, utc_start_s)."""
    out = set()
    for s in sessions or []:
        if isinstance(s, dict):
            a, e, tz, h = s.get("start_s"), s.get("end_s"), s.get("tz_offset_min"), s.get("asleep_h")
        else:
            s = tuple(s)
            if len(s) < 2:
                continue
            a, e = s[0], s[1]
            tz = s[2] if len(s) > 2 else 0
            h = s[3] if len(s) > 3 else None
        a, e, tz, h = _f(a), _f(e), _f(tz) or 0.0, _f(h)
        if a is None or e is None or e <= a:
            continue
        out.add((a + tz * 60.0, e + tz * 60.0, h if h is not None and h >= 0 else (e - a) / 3600.0, a))
    return sorted(out)


def _block(local_s):
    """Index of the noon-to-noon local day a moment falls in (= days since 1970-01-01 of the evening date)."""
    return int(np.floor((local_s - 43200.0) / 86400.0))


def _iso(day_index):
    return (date(1970, 1, 1) + timedelta(days=int(day_index))).isoformat()


def _clock(h):
    h = h % 24.0
    m = int(round(h * 60)) % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def sleep_regularity(sessions, observed_until_s=None):
    """Sleep Regularity Index, mid-sleep time, social jet lag and a rolling sleep debt.

    sessions: every recorded sleep session (naps included), each {'start_s', 'end_s', 'tz_offset_min' (optional,
    minutes east of UTC), 'asleep_h' (optional hours actually asleep; default end - start)} or a tuple
    (start_s, end_s[, tz_offset_min[, asleep_h]]). observed_until_s: when the recording stops (default: the end
    of the last session); minutes after it are unknown, not "awake".

    Days run from local noon to local noon, so one night sits in one day.
      sri             -100 + 200 x share of minutes in the same state (inside a session or not) 24 h apart, over
                      pairs of consecutive days that both have recorded sleep. 100 = identical days. A day with
                      no recorded sleep is treated as "band not worn" and both pairs touching it are dropped.
      mid_sleep       median clock time of the midpoint of the main sleep (longest session of the day, >= 3 h).
      social_jet_lag  mean mid-sleep on nights starting Friday or Saturday minus mean mid-sleep on the other
                      nights, hours (positive = later at weekends). Weekend stands in for "free days": the
                      wearer's real work schedule is not known.
      sleep_debt      over the 7 days ending with the latest night: max(0, sum of (7 h - hours asleep)) over the
                      recorded nights. Missing nights are not filled in. 7 h is a reference line, not a need.
                      A session that overlaps a longer one is counted once. A day whose only recorded sleep is
                      a nap still counts as a recorded night with that many hours (the band cannot tell a
                      missed night from an unworn one), which can overstate the debt.
    The index here uses "inside a recorded sleep session or not" as the state: minutes awake inside a session
    count as asleep, unlike the published index (Phillips et al. 2017), which uses minute-by-minute sleep/wake.
    Each block is {'value' ..., 'reason'}; value is None with a reason when there are too few nights.
    'nights' lists the main sleeps with their own mid-sleep and rolling debt (join on 'start_s'); a night's
    debt_7d_h is None with 'debt_reason' when its 7 days hold too few recorded nights."""
    S = _sessions(sessions)
    res = {
        "sri": {"value": None, "day_pairs": 0, "minutes_compared": 0, "reason": None},
        "mid_sleep": {"value_h": None, "clock": None, "nights": 0, "reason": None},
        "social_jet_lag": {"value_h": None, "abs_h": None, "weekend_nights": 0, "weekday_nights": 0, "reason": None},
        "sleep_debt": {"value_h": None, "nights": 0, "mean_asleep_h": None, "window_days": DEBT_WINDOW_DAYS,
                       "target_h": SLEEP_TARGET_H, "reason": None},
        "nights": [], "sessions": len(S), "days_with_sleep": 0,
    }
    if not S:
        for k in ("sri", "mid_sleep", "social_jet_lag", "sleep_debt"):
            res[k]["reason"] = "no sleep sessions recorded"
        return res

    b0, b1 = _block(S[0][0]), _block(max(s[1] for s in S) - 1e-6)
    D = b1 - b0 + 1
    base = b0 * 86400.0 + 43200.0                     # local second where the first day starts
    asleep = np.zeros(D * 1440, dtype=bool)
    for a, e, _, _ in S:
        i, j = int(np.floor((a - base) / 60.0)), int(np.ceil((e - base) / 60.0))
        asleep[max(i, 0):min(j, D * 1440)] = True
    first = int(np.floor((S[0][0] - base) / 60.0))
    last_local = max(s[1] for s in S)
    if observed_until_s is not None and _f(observed_until_s) is not None:
        # recording end is given in UTC; shift it by the last session's offset
        tz_last = max(S, key=lambda s: s[1])
        last_local = max(last_local, float(observed_until_s) + (tz_last[0] - tz_last[3]))
    last = min(int(np.ceil((last_local - base) / 60.0)), D * 1440)
    known = np.zeros(D * 1440, dtype=bool)
    known[max(first, 0):last] = True
    A, K = asleep.reshape(D, 1440), known.reshape(D, 1440)
    has = A.any(axis=1)
    res["days_with_sleep"] = int(has.sum())

    # --- Sleep Regularity Index
    pairs = [d for d in range(D - 1) if has[d] and has[d + 1]]
    compared = agree = 0
    for d in pairs:
        both = K[d] & K[d + 1]
        compared += int(both.sum())
        agree += int(((A[d] == A[d + 1]) & both).sum())
    res["sri"]["day_pairs"], res["sri"]["minutes_compared"] = len(pairs), compared
    if len(pairs) < MIN_DAY_PAIRS or compared == 0:
        res["sri"]["reason"] = (f"needs {MIN_DAY_PAIRS} pairs of consecutive days with recorded sleep; "
                                f"has {len(pairs)}")
    else:
        res["sri"]["value"] = round(-100.0 + 200.0 * agree / compared, 1)

    # --- main sleep per day, total hours asleep per day
    by_day = {}
    for a, e, h, utc in S:
        by_day.setdefault(_block(a) - b0, []).append((a, e, h, utc))
    # hours asleep per day: a session that overlaps a longer one is the same sleep reported twice (an updated
    # copy under another date key), so it is counted once
    counted = []
    for s in sorted(S, key=lambda s: (s[0] - s[1], s[0])):            # longest first
        if all(s[1] <= c[0] or s[0] >= c[1] for c in counted):
            counted.append(s)
    hours = {}
    for a, e, h, utc in counted:
        hours[_block(a) - b0] = hours.get(_block(a) - b0, 0.0) + float(h)
    nights = []
    for d in sorted(by_day):
        a, e, h, utc = max(by_day[d], key=lambda s: (s[1] - s[0], s[0]))
        if (e - a) / 3600.0 < MIN_MAIN_H or d not in hours:   # not in hours: a second copy of a longer sleep
            continue
        mid = ((a + e) / 2.0 - (base + d * 86400.0 + 43200.0)) / 3600.0   # hours after the local midnight in that day
        weekday = (b0 + d + 3) % 7                                       # Monday = 0; of the evening date
        nights.append({"d": d, "start_s": utc, "wake_date": _iso(b0 + d + 1), "mid": mid,
                       "weekend": weekday in (4, 5), "asleep_h": hours[d]})

    # --- rolling sleep debt for every day that has a main sleep
    def debt(d):
        win = [hours[k] for k in range(d - DEBT_WINDOW_DAYS + 1, d + 1) if k in hours]
        if len(win) < MIN_DEBT_NIGHTS:
            return None, len(win), None
        return max(0.0, float(sum(SLEEP_TARGET_H - x for x in win))), len(win), float(np.mean(win))

    for n in nights:
        v, k, _ = debt(n["d"])
        res["nights"].append({"start_s": n["start_s"], "wake_date": n["wake_date"], "mid_sleep_h": round(n["mid"], 2),
                              "mid_sleep_clock": _clock(n["mid"]), "weekend": bool(n["weekend"]),
                              "asleep_h": round(n["asleep_h"], 2), "debt_7d_h": _r(v, 2), "debt_nights": k,
                              "debt_reason": None if v is not None else
                              f"needs {MIN_DEBT_NIGHTS} recorded nights in the last {DEBT_WINDOW_DAYS} days; has {k}"})
    if nights:
        v, k, mean_h = debt(nights[-1]["d"])
        res["sleep_debt"].update(nights=k, value_h=_r(v, 2), mean_asleep_h=_r(mean_h, 2))
        if v is None:
            res["sleep_debt"]["reason"] = (f"needs {MIN_DEBT_NIGHTS} recorded nights in the last "
                                           f"{DEBT_WINDOW_DAYS} days; has {k}")
    else:
        res["sleep_debt"]["reason"] = f"no main sleep of {MIN_MAIN_H:g} h or more recorded"

    # --- mid-sleep and social jet lag
    mids = np.array([n["mid"] for n in nights], dtype=float)
    res["mid_sleep"]["nights"] = len(nights)
    if len(nights) < MIN_MID_NIGHTS:
        res["mid_sleep"]["reason"] = f"needs {MIN_MID_NIGHTS} nights with a main sleep; has {len(nights)}"
    else:
        m = float(np.median(mids))
        res["mid_sleep"].update(value_h=round(m % 24.0, 2), clock=_clock(m))
    we = np.array([n["weekend"] for n in nights], dtype=bool)
    nwe, nwd = int(we.sum()), int((~we).sum())
    res["social_jet_lag"].update(weekend_nights=nwe, weekday_nights=nwd)
    if nwe < MIN_WEEKEND_NIGHTS or nwd < MIN_WEEKDAY_NIGHTS:
        res["social_jet_lag"]["reason"] = (f"needs {MIN_WEEKEND_NIGHTS} weekend nights and {MIN_WEEKDAY_NIGHTS} "
                                           f"weekday nights; has {nwe} and {nwd}")
    else:
        sjl = float(mids[we].mean() - mids[~we].mean())
        res["social_jet_lag"].update(value_h=round(sjl, 2), abs_h=round(abs(sjl), 2))
    return res


# ============================================================ 4. skin temperature =============================
def usual_of(earlier_values, max_earlier=MAX_EARLIER):
    """(median, robust spread, count) of the most recent `max_earlier` finite values (oldest first)."""
    x = np.array([v for v in (_f(u) for u in (earlier_values or [])) if v is not None], dtype=float)
    x = x[-max_earlier:]
    if not len(x):
        return None, None, 0
    med = float(np.median(x))
    return med, float(1.4826 * np.median(np.abs(x - med))), int(len(x))


def skin_temp_night(temps_c, times_s, sleep_start_s, sleep_end_s, earlier_night_medians=None):
    """The night's median skin temperature and how far it sits from the person's own earlier nights.

    Uses readings from 30 minutes after sleep onset to wake, at or above 30 C. earlier_night_medians: this
    function's 'median_c' for the person's earlier nights, oldest first (None entries are skipped).
    Returns {'median_c', 'n_readings', 'n_under_30c', 'delta_c', 'usual_c', 'n_earlier', 'reason',
    'delta_reason'}. median_c is None (with reason) under 30 usable readings; delta_c is None (with
    delta_reason) under 5 earlier nights. Wrist skin temperature also follows the room and the bedding."""
    out = {"median_c": None, "n_readings": 0, "n_under_30c": 0, "delta_c": None, "usual_c": None,
           "n_earlier": 0, "reason": None, "delta_reason": None}
    a, e = _f(sleep_start_s), _f(sleep_end_s)
    v = np.asarray(temps_c, dtype=float).ravel()
    t = np.asarray(times_s, dtype=float).ravel()
    if v.shape != t.shape:
        raise ValueError("temps_c and times_s must have the same length")
    if a is None or e is None or e <= a:
        out["reason"] = out["delta_reason"] = "no sleep window for this night"
        return out
    inside = (t >= a + TEMP_SKIP_S) & (t <= e) & np.isfinite(v)
    warm = inside & (v >= TEMP_MIN_C)
    out["n_readings"], out["n_under_30c"] = int(warm.sum()), int((inside & (v < TEMP_MIN_C)).sum())
    if out["n_readings"] < TEMP_MIN_READINGS:
        out["reason"] = (f"too few skin temperature readings at or above {TEMP_MIN_C:g} C after the first "
                         f"30 minutes ({out['n_readings']}; needs {TEMP_MIN_READINGS})")
        out["delta_reason"] = "no temperature for this night"
        return out
    med = float(np.median(v[warm]))
    out["median_c"] = round(med, 2)
    usual, _, k = usual_of(earlier_night_medians)
    out["n_earlier"] = k
    if k < MIN_EARLIER:
        out["delta_reason"] = f"needs {MIN_EARLIER} earlier nights with a temperature; has {k}"
    else:
        out["usual_c"], out["delta_c"] = round(usual, 2), round(med - usual, 2)
    return out


# ============================================================ 5. off your usual range =========================
def off_usual(night_values, earlier_nights, deviations=OFF_DEVIATIONS, min_agree=OFF_MIN_AGREE):
    """Which night measures sit at least 1.5 robust deviations from the person's own earlier nights in the
    "strained" direction (heart rate up, beat-to-beat variation down, breathing up, skin temperature up, blood
    oxygen down), and a flag only when at least two agree.

    night_values: {channel: value or None} for tonight, channels from CHANNELS ('hr_bpm', 'ln_rmssd',
    'breath_per_min', 'skin_temp_c', 'spo2_pct'). earlier_nights: list of such dicts for strictly earlier
    nights, oldest first. A channel needs 5 earlier values (the latest 14 are used); the robust deviation is
    (value - own median) / max(1.4826 x MAD, floor), signed so that positive = strained.
    Returns {'flag', 'text', 'n_available', 'n_off', 'off_channels', 'channels': {name: {...}}, 'reason'}.
    flag is None (with reason) when fewer than two channels can be judged. The wording is always
    "off your usual range": it says the night was unusual for this person, never why."""
    chans, off, avail = {}, [], 0
    for name, (sign, floor) in CHANNELS.items():
        x = _f((night_values or {}).get(name))
        usual, spread, k = usual_of([(n or {}).get(name) for n in (earlier_nights or [])])
        c = {"value": _r(x, 3), "usual": _r(usual, 3), "deviation": None, "off": None, "n_earlier": k,
             "direction": "up" if sign > 0 else "down", "reason": None}
        if x is None:
            c["reason"] = "no value for this night"
        elif k < MIN_EARLIER:
            c["reason"] = f"needs {MIN_EARLIER} earlier nights; has {k}"
        else:
            z = sign * (x - usual) / max(spread, floor)
            c["deviation"], c["off"] = round(float(z), 2), bool(z >= deviations)
            avail += 1
            if c["off"]:
                off.append(name)
        chans[name] = c
    out = {"flag": None, "text": None, "n_available": avail, "n_off": len(off), "off_channels": off,
           "channels": chans, "deviations": deviations, "min_agree": min_agree, "reason": None}
    if avail < min_agree:
        out["reason"] = (f"needs {min_agree} measures with {MIN_EARLIER} earlier nights each; has {avail}")
        out["text"] = f"Not enough earlier nights yet to say whether this night was {OFF_WORDING}."
        return out
    words = ", ".join(CHANNEL_WORDS[c] for c in off)
    if len(off) >= min_agree:
        out["flag"] = True
        out["text"] = f"{len(off)} of {avail} night measures were {OFF_WORDING} ({words})."
    else:
        out["flag"] = False
        only = f" Only {words} moved; the flag needs {min_agree} measures to agree." if off else ""
        out["text"] = f"Not {OFF_WORDING}: {len(off)} of {avail} night measures moved.{only}"
    return out
