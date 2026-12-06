"""Heart-rate-invariant rhythm features of one burst of beat-to-beat intervals.
Every feature is computed on x = rr / median(rr), so a pure change of heart rate leaves it unchanged. Neither the
number of intervals nor their sum (beat coverage) is used as a feature."""
import numpy as np

NAMES = []


def _ac(x, k):
    if len(x) <= k + 2:
        return 0.0
    a, b = x[:-k] - x[:-k].mean(), x[k:] - x[k:].mean()
    d = np.sqrt((a * a).sum() * (b * b).sum())
    return float((a * b).sum() / d) if d > 0 else 0.0


def _sampen(x, m=2, r=0.2):
    n = len(x)
    if n < m + 3:
        return 2.5
    def cnt(mm):
        e = np.lib.stride_tricks.sliding_window_view(x, mm)[: n - m]
        d = np.abs(e[:, None, :] - e[None, :, :]).max(-1)
        return (d <= r).sum() - len(e)
    b, a = cnt(m), cnt(m + 1)
    if a <= 0 or b <= 0:
        return 2.5
    return float(min(2.5, -np.log(a / b)))


def features(rr):
    rr = np.asarray(rr, float)
    med = np.median(rr)
    x = rr / med
    d = np.diff(x)
    ad = np.abs(d)
    f = []
    # global irregularity (robust and non-robust)
    f.append(np.sqrt(np.mean(d * d)))                       # nRMSSD-like (on median)
    f.append(np.median(ad))                                 # median abs successive diff
    f.append(np.percentile(ad, 25))
    f.append(np.percentile(ad, 75))
    f.append(np.percentile(ad, 90))
    for t in (0.02, 0.04, 0.08, 0.15, 0.3):                 # share of successive diffs above t
        f.append(np.mean(ad > t))
    f.append(np.std(x))
    q = np.percentile(x, [5, 10, 25, 75, 90, 95])
    f += [q[0], q[1], q[2], q[3], q[4], q[5], q[3] - q[2]]
    # harmonic / artefact structure
    f.append(np.mean(x > 1.6))                              # ~2x intervals (missed beats)
    f.append(np.mean(x < 0.65))                             # very short intervals (extra beats)
    f.append(np.mean(np.abs(x - 2.0) < 0.15))
    f.append(np.mean(np.abs(x - 0.5) < 0.08))
    # core: drop intervals outside 0.7..1.4 and measure irregularity of the contiguous core pairs
    core = (x > 0.7) & (x < 1.4)
    cp = core[1:] & core[:-1]
    f.append(np.mean(core))
    f.append(np.median(ad[cp]) if cp.sum() >= 5 else 0.0)
    f.append(np.mean(ad[cp] > 0.04) if cp.sum() >= 5 else 0.0)
    f.append(np.sqrt(np.mean(d[cp] ** 2)) if cp.sum() >= 5 else 0.0)
    # alternation and memory
    f.append(_ac(x, 1)); f.append(_ac(x, 2)); f.append(_ac(x, 3))
    f.append(_ac(d, 1))
    sgn = np.sign(d[d != 0])
    f.append(np.mean(sgn[1:] != sgn[:-1]) if len(sgn) > 2 else 0.5)   # turning-point share
    # second-difference: rr[i+2] vs rr[i] (constant short intervals in split-beat artefacts)
    d2 = np.abs(x[2:] - x[:-2])
    f.append(np.median(d2))
    f.append(np.median(d2) / (np.median(ad) + 1e-3))
    # pair-merge regularity: sum adjacent pairs, irregularity of the merged series vs original
    for off in (0, 1):
        y = x[off:len(x) - ((len(x) - off) % 2)]
        y = y[0::2] + y[1::2]
        f.append(np.median(np.abs(np.diff(y))) / (np.median(y) + 1e-6) if len(y) > 3 else 0.0)
    # local regularity: share of 5-beat windows with low spread, and the most regular one
    w = np.lib.stride_tricks.sliding_window_view(x, 5)
    cv = w.std(1) / w.mean(1)
    f.append(np.mean(cv < 0.03)); f.append(np.mean(cv < 0.06)); f.append(np.min(cv)); f.append(np.median(cv))
    # longest run of near-equal successive intervals, as a share
    small = ad < 0.04
    best = run = 0
    for s in small:
        run = run + 1 if s else 0
        best = max(best, run)
    f.append(best / len(ad))
    # Poincare geometry
    sd1 = np.std(d) / np.sqrt(2)
    sd2 = np.sqrt(max(2 * np.var(x) - sd1 ** 2, 1e-9))
    f.append(sd1 / sd2)
    # entropy
    f.append(_sampen(x, 2, 0.2 * max(np.std(x), 0.02)))
    f.append(_sampen(x, 1, 0.06))
    # successive-diff distribution shape: kurtosis and share of diffs that are roughly symmetric
    sd_ = np.std(d) + 1e-9
    f.append(float(np.mean(((d - d.mean()) / sd_) ** 4)))
    hist = np.histogram(np.clip(d, -0.6, 0.6), bins=12, range=(-0.6, 0.6))[0] / len(d)
    hh = hist[hist > 0]
    f.append(float(-(hh * np.log(hh)).sum()))
    return np.array(f, float)


NAMES = [f"f{i}" for i in range(len(features(np.linspace(700, 900, 30))))]


def features_many(rrs):
    return np.vstack([features(r) for r in rrs])


def _hent(v, lo, hi, nb):
    h = np.histogram(np.clip(v, lo, hi), bins=nb, range=(lo, hi))[0] / len(v)
    h = h[h > 0]
    return float(-(h * np.log(h)).sum()), float(len(h))


def features_extra(rr):
    rr = np.asarray(rr, float)
    x = rr / np.median(rr)
    d = np.diff(x)
    f = []
    for lo, hi, nb in ((-0.4, 0.4, 8), (-0.6, 0.6, 24), (-0.9, 0.9, 18), (-0.3, 0.3, 12)):
        e, k = _hent(d, lo, hi, nb); f += [e, k]
    e, k = _hent(x, 0.4, 2.0, 16); f += [e, k]                       # interval histogram entropy
    # 2-D Poincare occupancy: (x_i, x_i+1) on a 0.1 grid within 0.5..1.7
    a = np.clip(((x[:-1] - 0.5) / 0.1).astype(int), 0, 11); b = np.clip(((x[1:] - 0.5) / 0.1).astype(int), 0, 11)
    cell = a * 12 + b
    c = np.bincount(cell, minlength=144) / len(cell); c = c[c > 0]
    f += [float(-(c * np.log(c)).sum()), float(len(c)) / len(cell)]
    # entropy of successive diffs restricted to moderate diffs (|d| < 0.4) and share of moderate diffs
    mod = np.abs(d) < 0.4
    f.append(np.mean(mod & (np.abs(d) > 0.05)))
    e, k = _hent(d[mod], -0.4, 0.4, 8) if mod.sum() > 3 else (0.0, 0.0); f += [e]
    return np.array(f, float)


def features_all(rr):
    return np.concatenate([features(rr), features_extra(rr)])
