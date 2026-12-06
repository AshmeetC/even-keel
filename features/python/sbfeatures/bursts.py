"""Cut a stream of (time, interval) pairs into bursts the way engine.py does: sort by time, drop exact duplicate
pairs, and start a new burst wherever the gap between consecutive beat times is more than gap_s (30 s)."""
import numpy as np

GAP_S = 30.0


def cut_bursts(times_s, rr_ms, gap_s=GAP_S):
    """times_s: beat time stamps (s); rr_ms: interval for each beat (ms). Returns a list of
    {'t_start', 't_end', 'rr_ms'} in time order (no interval filtering; engine.py drops <300 / >2000 ms later)."""
    pairs = sorted(set(zip((float(t) for t in times_s), (float(v) for v in rr_ms))))
    if not pairs:
        return []
    t = np.array([p[0] for p in pairs])
    v = [p[1] for p in pairs]
    cuts = np.flatnonzero(np.diff(t) > gap_s) + 1
    return [{"t_start": float(t[a]), "t_end": float(t[b - 1]), "rr_ms": v[a:b]}
            for a, b in zip(np.r_[0, cuts], np.r_[cuts, len(t)])]
