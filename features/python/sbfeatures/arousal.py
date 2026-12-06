"""Arousal step score: did heart rate step up since the previous still reading? Units: bpm.
variant 'temporal' = frozen arousal-r1-temporal-4a4f2a70: HR minus HR of the previous burst (moving or still) if it
  started at most 20 min earlier, else 0. HR = 60000 / median interval.
variant 'freeform' = frozen arousal-r1-freeform-d6b6cfa9 (better behaved going forward): HR minus the mean HR of up
  to 2 earlier STILL bursts, chained back in steps of at most 12 min, else 0. HR = 60000 / median of intervals
  within 20% of the burst median. The first burst of a day, a stream or after a wear gap always scores 0.
Thresholds: the score that flagged 5% of quiet rest on the OPEN DEV split (results/<id>/dev.json, tau_rest)."""
import statistics
import numpy as np

THRESHOLD_5PCT_REST_DEV = {"temporal": 15.212474, "freeform": 15.300573}
MAX_GAP_S = 1200.0   # temporal
CHAIN_S = 720.0      # freeform
REF_N = 2            # freeform


def _hr_temporal(rr):
    return 60000.0 / statistics.median(rr)


def _hr_freeform(rr):
    rr = np.asarray(rr, float)
    med = np.median(rr)
    good = rr[np.abs(rr - med) < 0.2 * med]
    if len(good) < 5:
        good = rr
    return 60000.0 / float(np.median(good))


def arousal_step_scores(times_s, bursts_rr_ms, moving=None, variant="temporal"):
    """times_s: start time (s) of each burst; bursts_rr_ms: list of interval lists; moving: list of bools (freeform
    only; default all still). Returns one score per burst, in input order. Bursts are processed in time order."""
    n = len(times_s)
    mv = [False] * n if moving is None else [bool(m) for m in moving]
    order = sorted(range(n), key=lambda i: (float(times_s[i]), i))
    out = [0.0] * n
    if variant == "temporal":
        prev_t, prev_hr = None, None
        for i in order:
            t = float(times_s[i])
            hr = _hr_temporal(bursts_rr_ms[i])
            out[i] = hr - prev_hr if (prev_t is not None and 0.0 <= t - prev_t <= MAX_GAP_S) else 0.0
            prev_t, prev_hr = t, hr
        return out
    if variant != "freeform":
        raise ValueError("variant must be 'temporal' or 'freeform'")
    t = np.array([float(times_s[i]) for i in order])
    hr = np.array([_hr_freeform(bursts_rr_ms[i]) for i in order])
    still = []
    for k, i in enumerate(order):
        chain, tcur = [], t[k]
        for j in reversed(still):
            if tcur - t[j] > CHAIN_S or len(chain) >= REF_N:
                break
            chain.append(j)
            tcur = t[j]
        s = hr[k] - float(np.mean(hr[chain])) if chain else 0.0
        out[i] = float(s) if np.isfinite(s) else 0.0
        if not mv[i]:
            still.append(k)
    return out


def arousal_flags(times_s, bursts_rr_ms, moving=None, variant="temporal"):
    """True where the step score is above the dev 5%-of-rest threshold: a candidate moment, not a stress reading."""
    th = THRESHOLD_5PCT_REST_DEV[variant]
    return [s > th for s in arousal_step_scores(times_s, bursts_rr_ms, moving, variant)]
