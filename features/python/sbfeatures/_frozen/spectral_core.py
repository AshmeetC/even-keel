import numpy as np

FS = 4.0

def clean_rr(rr):
    """Remove implausible intervals and fix missed/extra beats relative to a running median. Returns beat times (s) and cleaned intervals (s)."""
    rr = np.asarray(rr, float) / 1000.0
    t = np.cumsum(rr)
    ok = (rr > 0.27) & (rr < 2.0)
    if ok.sum() < 8:
        return None
    med = np.median(rr[ok])
    # local median
    n = len(rr)
    good = ok.copy()
    for i in range(n):
        lo, hi = max(0, i - 5), min(n, i + 6)
        w = rr[lo:hi][ok[lo:hi]]
        m = np.median(w) if len(w) else med
        if abs(rr[i] - m) > 0.2 * m:
            good[i] = False
    if good.sum() < 8:
        return None
    return t[good], rr[good], good.mean()


def tachogram(rr):
    c = clean_rr(rr)
    if c is None:
        return None
    tb, rb, q = c
    tt = np.arange(tb[0], tb[-1], 1.0 / FS)
    if len(tt) < 40:
        return None
    x = np.interp(tt, tb, rb)
    return tt, x, q


def spectrum(x, fmax=0.7, nfft=4096, detrend_order=1, window='hann'):
    n = len(x)
    tt = np.arange(n)
    p = np.polyfit(tt, x, detrend_order)
    y = x - np.polyval(p, tt)
    if window == 'hann':
        w = np.hanning(n)
    elif window == 'tukey':
        from scipy.signal.windows import tukey
        w = tukey(n, 0.25)
    else:
        w = np.ones(n)
    Y = np.fft.rfft(y * w, nfft)
    f = np.fft.rfftfreq(nfft, 1.0 / FS)
    P = np.abs(Y) ** 2
    m = f <= fmax
    return f[m], P[m]


def peaks(f, P, fmin, fmax):
    m = (f >= fmin) & (f <= fmax)
    idx = np.where(m)[0]
    out = []
    for i in idx:
        if 0 < i < len(P) - 1 and P[i] >= P[i - 1] and P[i] > P[i + 1]:
            # parabolic interpolation on log power
            a, b, c = np.log(P[i - 1] + 1e-30), np.log(P[i] + 1e-30), np.log(P[i + 1] + 1e-30)
            d = 0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) != 0 else 0.0
            df = f[1] - f[0]
            out.append((f[i] + d * df, P[i]))
    out.sort(key=lambda z: -z[1])
    return out
