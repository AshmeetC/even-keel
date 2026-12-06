"""Personal baseline (frozen twin-r1-simplest-2b9e4c3b, forecast.py + params.json copied).
Resting HR and HRV: the person's own average of earlier nights, with an 80% range. Sleep score: own average of
(score - 15.3 x min(hours asleep, 7)) plus 15.3 x min(tonight's hours, 7). Association in observational data,
not a causal effect. The 80% range is a calibrated multiple of the own SD shrunk toward a pooled SD (fitted on dev)."""
import math

TARGETS = ["resting_hr", "resting_hrv", "sleep_score"]
PARAMS = {
    "cap": 7.0,
    "resting_hr": {"group_mean": 51.75057962962962, "k0": 3.0, "pooled": 3.135127885916399,
                   "q": 1.2948534797879259, "slope": 0.0},
    "resting_hrv": {"group_mean": 66.10997592592591, "k0": 3.0, "pooled": 18.063062186851987,
                    "q": 1.2242535372448744, "slope": 0.0},
    "sleep_score": {"group_mean": 82.79629629629629, "k0": 1000000000.0, "pooled": 7.1250566805510624,
                    "q": 1.0457656416314391, "slope": 15.304816918952325},
}
SLEEP_SCORE_PER_HOUR = PARAMS["sleep_score"]["slope"]   # points per hour asleep, up to HOURS_CAP
HOURS_CAP = PARAMS["cap"]


def fc(H, n, t, P):
    """Point, lo80, hi80 for target t of night n, from the earlier nights H only (copied unchanged)."""
    p, b = P[t], P[t]["slope"]
    hc = lambda m: None if (m.get("decision") or {}).get("hours_asleep") is None else min(float(m["decision"]["hours_asleep"]), P["cap"])
    use = b != 0 and hc(n) is not None
    ys = [(m.get("outcome") or {}).get(t) for m in H]
    ys = [y - (b * hc(m) if use else 0.0) for m, y in zip(H, ys) if y is not None and (not use or hc(m) is not None)]
    k = len(ys)
    mean = sum(ys) / k if k else 0.0
    pt = mean + (b * hc(n) if use else 0.0) if k else p["group_mean"]  # no history at all: dev group mean
    v = sum((y - mean) ** 2 for y in ys) / (k - 1) if k >= 2 else p["pooled"] ** 2
    s = math.sqrt((p["k0"] * p["pooled"] ** 2 + max(k - 1, 0) * v) / (p["k0"] + max(k - 1, 0)))
    return [pt, pt - p["q"] * s, pt + p["q"] * s]


def personal_baseline(nights, hours_asleep_tonight=None):
    """nights: earlier nights, oldest first, each a dict with any of resting_hr, resting_hrv, sleep_score,
    hours_asleep (missing = None). Returns {target: {'value', 'lo80', 'hi80'}}. With hours_asleep_tonight the
    sleep score is adjusted for tonight's hours; without it, it is the plain own average."""
    H = [{"decision": {"hours_asleep": m.get("hours_asleep")},
          "outcome": {t: m.get(t) for t in TARGETS}} for m in nights]
    n = {"decision": {"hours_asleep": hours_asleep_tonight}}
    out = {}
    for t in TARGETS:
        v, lo, hi = fc(H, n, t, PARAMS)
        out[t] = {"value": v, "lo80": lo, "hi80": hi}
    return out
