"""Breathing rate from one 45 s burst of beat-to-beat intervals, no fitted parameters.
Copied from frozen candidate breath-r1-ar-counting-7b825e28 (predict.py + rrest.py). Only change: the scipy.signal
calls are replaced by the numpy stand-ins in _sig.py (checked equal to scipy in tests). Unused periodogram code dropped.
Answer = median of three estimates on the 4 Hz tachogram: breath counting, zero crossings, Burg AR pole."""
import numpy as np
from . import _sig

FS = 4.0          # resampling rate of the tachogram (Hz)
FS_AR = 2.0       # AR models are fitted on a 2 Hz decimation (Nyquist 1 Hz = 60/min)
F_LO, F_HI = 0.06, 0.70   # search band in Hz (3.6 to 42 per minute)


def clean_rr(rr):
    rr = np.asarray(rr, dtype=float)
    t = np.cumsum(rr) / 1000.0
    good = (rr > 280) & (rr < 2200)
    if good.sum() >= 5:
        med = _sig.medfilt(np.where(good, rr, np.median(rr[good])), 7)
        good &= np.abs(rr - med) < 0.22 * med
    return t, rr, good


def tachogram(rr):
    t, rr, good = clean_rr(rr)
    if good.sum() < 8:
        return None
    tg, vg = t[good], rr[good]
    span = tg[-1] - tg[0]
    if span < 20:
        return None
    grid = np.arange(tg[0], tg[-1], 1.0 / FS)
    x = np.interp(grid, tg, vg)
    tt = (grid - grid.mean()) / max(span, 1.0)
    A = np.vstack([np.ones_like(tt), tt, tt ** 2]).T
    return x - A @ np.linalg.lstsq(A, x, rcond=None)[0]


def burg(x, order):
    x = np.asarray(x, dtype=float)
    n = len(x)
    a = np.array([1.0])
    f = x[1:].copy()
    b = x[:-1].copy()
    E = x.dot(x) / n
    for m in range(order):
        num = -2.0 * np.dot(b, f)
        den = np.dot(f, f) + np.dot(b, b)
        k = num / den if den > 0 else 0.0
        a = np.concatenate([a, [0.0]])
        a = a + k * a[::-1]
        E *= (1 - k * k)
        fn = f[1:] + k * b[1:]
        bn = b[:-1] + k * f[:-1]
        f, b = fn, bn
        if len(f) == 0:
            break
    return a, E


def ar_mag(x, orders=range(4, 21)):
    """Median over AR orders 4-20 of the in-band pole with the largest modulus (per minute)."""
    xd = _sig.decimate2_fir(x)
    xd = xd - xd.mean()
    xd = xd / (xd.std() + 1e-9)
    fr_mag = []
    for p in orders:
        if p >= len(xd) // 3:
            break
        a, E = burg(xd, p)
        roots = np.roots(a)
        fr = np.angle(roots) / (2 * np.pi) * FS_AR
        mag = np.abs(roots)
        sel = (fr >= F_LO) & (fr <= F_HI)
        if sel.any():
            fr_mag.append(fr[sel][np.argmax(mag[sel])])
    return float(np.median(np.array(fr_mag) * 60)) if fr_mag else np.nan


def count_feats(x):
    """Breath counting (peak-trough cycles, 0.2 threshold) and positive zero crossings on the band-passed tachogram."""
    y = _sig.sosfiltfilt(_sig.butter2_bandpass_sos(F_LO, F_HI, FS), x)
    s = np.signbit(y)
    up = np.where(s[:-1] & ~s[1:])[0]
    zc = 60.0 * (len(up) - 1) / ((up[-1] - up[0]) / FS) if len(up) >= 2 else np.nan
    pk, _ = _sig.find_peaks(y)
    tr, _ = _sig.find_peaks(-y)
    cnt = np.nan
    if len(pk) >= 2 and len(tr) >= 1:
        P = pk[y[pk] > 0.2 * np.percentile(y[pk], 75)]
        T = tr[y[tr] < 0.2 * np.percentile(y[tr], 25)]
        durs = [(P[i + 1] - P[i]) / FS for i in range(len(P) - 1) if np.sum((T > P[i]) & (T < P[i + 1])) == 1]
        if durs:
            cnt = 60.0 / np.array(durs).mean()
    return cnt, zc


def breath_rate(rr_ms):
    """Breaths per minute (3-45) from one burst of intervals in ms, or None when too few clean beats."""
    x = tachogram(rr_ms)
    if x is None:
        return None
    cnt, zc = count_feats(x)
    v = [z for z in (cnt, zc, ar_mag(x)) if z is not None and np.isfinite(z)]
    return float(np.clip(np.median(v), 3.0, 45.0)) if v else None
