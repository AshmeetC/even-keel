import numpy as np
from .spectral_core import tachogram, spectrum, peaks

NCAND = 5
BURST_F = ['hr', 'q', 'nbeats', 'logtot', 'frac_slow', 'frac_fast', 'sdnn_log', 'n_peaks']
CAND_F = ['f', 'rank', 'lp_rel', 'lp_abs', 'pfrac', 'h2', 'sub2', 'width', 'is_slow', 'lp_rel_slowbest', 'lp_rel_fastbest', 'h3', 'acorr']

def _band(f, P, lo, hi):
    m = (f >= lo) & (f < hi)
    return P[m].sum()

def _at(f, P, fr, tol=0.015):
    m = (f >= fr - tol) & (f <= fr + tol)
    return P[m].max() if m.any() else 0.0

def burst_features(rr):
    T = tachogram(rr)
    if T is None:
        return None
    tt, x, q = T
    f, P = spectrum(x, fmax=1.0)
    tot = _band(f, P, 0.04, 0.7) + 1e-30
    pk = peaks(f, P, 0.05, 0.6)
    if not pk:
        return None
    xd = x - np.polyval(np.polyfit(np.arange(len(x)), x, 1), np.arange(len(x)))
    xd = xd - xd.mean()
    ac = np.correlate(xd, xd, 'full')[len(xd) - 1:]
    ac = ac / (ac[0] + 1e-30)
    b = dict(hr=60.0 / np.median(np.diff(tt[[0, -1]]) / 1 if False else np.median(x)), q=q, nbeats=len(rr),
             logtot=np.log(tot), frac_slow=_band(f, P, 0.04, 0.13) / tot, frac_fast=_band(f, P, 0.13, 0.6) / tot,
             sdnn_log=np.log(np.std(xd) * 1000 + 1e-6), n_peaks=len(pk))
    pmax = pk[0][1]
    slows = [p for p in pk if p[0] < 0.13]; fasts = [p for p in pk if p[0] >= 0.13]
    sb = slows[0][1] if slows else 1e-30; fb = fasts[0][1] if fasts else 1e-30
    cands = []
    for i, (fr, pw) in enumerate(pk[:NCAND]):
        # half-power width
        j = np.argmin(abs(f - fr)); lo = j; hi = j
        while lo > 0 and P[lo] > pw / 2: lo -= 1
        while hi < len(P) - 1 and P[hi] > pw / 2: hi += 1
        lag = int(round(4.0 / fr))
        acv = ac[lag] if lag < len(ac) else 0.0
        cands.append(dict(f=fr, rank=i, lp_rel=np.log(pw / pmax), lp_abs=np.log(pw), pfrac=pw / tot,
                          h2=np.log((_at(f, P, 2 * fr) + 1e-30) / pw), h3=np.log((_at(f, P, 3 * fr) + 1e-30) / pw),
                          sub2=np.log((_at(f, P, fr / 2) + 1e-30) / pw), width=(hi - lo) * (f[1] - f[0]),
                          is_slow=float(fr < 0.13), lp_rel_slowbest=np.log(sb / pw), lp_rel_fastbest=np.log(fb / pw), acorr=acv))
    return b, cands
