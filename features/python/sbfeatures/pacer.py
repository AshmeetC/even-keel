"""Pacer check: is this person breathing at the pacer rate? Copied from frozen candidate pacecheck-r1-sinusoid-15070ff1.
score = share of interval variance explained by a sinusoid at the pacer rate f, minus half of the larger share at
f - 1/min and f + 1/min. No fitted parameters. Session rule from the verifier (logs/verify_rhythm_pacecheck.json)."""
import numpy as np

LOW = -1.0          # score for windows too short to fit
LAMBDA = 0.5        # weight of the neighbouring-frequency contrast
DELTA_BPM = 1.0     # neighbour offset

# Per-window thresholds: the score above which 5% of the pacecheck/v1 OPEN DEV negatives of that window length are
# flagged (every subject weighted equally; computed by tests/compute_thresholds.py with the track's own scorer).
# "score > threshold" flags just under 5% (the threshold is itself one negative's score).
THRESHOLD_5PCT_DEV = {15: 0.32715010578445225, 20: 0.2678233254987359, 30: 0.18677590798103294, 45: 0.11108151527914456}


def r2_at(rr, t, ss, g_bpm):
    w = 2.0 * np.pi * g_bpm / 60.0
    X = np.column_stack([np.ones(len(rr)), np.cos(w * t), np.sin(w * t)])
    beta = np.linalg.lstsq(X, rr, rcond=None)[0]
    r = rr - X @ beta
    return 1.0 - float(r @ r) / ss


def pacer_score(rr_ms, pacer_bpm):
    """Score one window of intervals (ms) against the pacer rate (breaths/min). Higher = more pacer-like; -1 if too short."""
    rr = np.asarray(rr_ms, dtype=float)
    f = float(pacer_bpm)
    if len(rr) < 6:
        return LOW
    t = np.cumsum(rr) / 1000.0
    med = float(np.median(rr))
    ok = (rr > 0.6 * med) & (rr < 1.6 * med)
    rr, t = rr[ok], t[ok]
    if len(rr) < 6:
        return LOW
    y = rr - rr.mean()
    ss = float(y @ y)
    if not ss > 0:
        return LOW
    r_f = r2_at(rr, t, ss, f)
    r_nb = max(r2_at(rr, t, ss, f - DELTA_BPM), r2_at(rr, t, ss, f + DELTA_BPM))
    s = r_f - LAMBDA * r_nb
    return float(s) if np.isfinite(s) else LOW


def pacer_window_passes(rr_ms, pacer_bpm, window_s=30):
    """True if the window's score is above the 5%-false-positive dev threshold for its length (15, 20, 30 or 45 s)."""
    return pacer_score(rr_ms, pacer_bpm) > THRESHOLD_5PCT_DEV[int(window_s)]


def pacer_session(windows_rr_ms, pacer_bpm, window_s=30, min_pass=3):
    """Verifier's session rule: six consecutive, non-overlapping 30 s windows; 'following' if at least 3 pass
    (min_pass=4 for a stricter call). Returns {'scores', 'passed', 'n_pass', 'following'}."""
    sc = [pacer_score(w, pacer_bpm) for w in windows_rr_ms]
    ps = [s > THRESHOLD_5PCT_DEV[int(window_s)] for s in sc]
    return {"scores": sc, "passed": ps, "n_pass": sum(ps), "following": sum(ps) >= min_pass}
