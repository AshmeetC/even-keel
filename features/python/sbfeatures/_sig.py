"""numpy-only stand-ins for the five scipy.signal calls used by the no-fit breathing estimator.
Each one follows scipy 1.18 step by step; tests/parity_frozen.py checks them against scipy."""
import numpy as np


def medfilt(x, k):
    """scipy.signal.medfilt: running median of odd length k, zero padded at both ends."""
    x = np.asarray(x, float)
    h = k // 2
    xp = np.concatenate([np.zeros(h), x, np.zeros(h)])
    return np.array([np.median(xp[i:i + k]) for i in range(len(x))])


def _firwin_half_band(numtaps):
    """scipy.signal.firwin(numtaps, 0.5, window='hamming'), scaled to unit gain at 0 Hz."""
    m = np.arange(numtaps) - 0.5 * (numtaps - 1)
    h = 0.5 * np.sinc(0.5 * m)
    fac = np.linspace(-np.pi, np.pi, numtaps)
    h = h * (0.54 + 0.46 * np.cos(fac))
    return h / np.sum(h)


def decimate2_fir(x):
    """scipy.signal.decimate(x, 2, ftype='fir', zero_phase=True) (41-tap Hamming FIR, centred, zero padded)."""
    x = np.asarray(x, float)
    h = _firwin_half_band(41)
    full = np.convolve(h, x)            # full[i] = sum_j h[j] x[i - j]
    n_out = len(x) // 2 + len(x) % 2
    return full[20:20 + 2 * n_out:2]


def butter2_bandpass_sos(lo_hz, hi_hz, fs):
    """scipy.signal.butter(2, [lo, hi], btype='band', fs=fs, output='sos'), as two conjugate-pole sections."""
    p = -np.exp(1j * np.pi * np.arange(-1, 2, 2) / 4.0)            # buttap(2)
    wn = 2.0 * np.array([lo_hz, hi_hz]) / fs
    w = 4.0 * np.tan(np.pi * wn / 2.0)                                # pre-warp, internal fs = 2
    bw, wo = w[1] - w[0], np.sqrt(w[0] * w[1])
    p_lp = p * bw / 2.0
    s = np.sqrt(p_lp ** 2 - wo ** 2)
    p_bp = np.concatenate([p_lp + s, p_lp - s])
    k = bw ** 2
    z_bp = np.zeros(2)
    pz = (4.0 + p_bp) / (4.0 - p_bp)
    k = k * np.real(np.prod(4.0 - z_bp) / np.prod(4.0 - p_bp))
    up = pz[np.imag(pz) > 0]
    sos = []
    for i, q in enumerate(up):
        b = [1.0, -2.0, 1.0] if i == 0 else [1.0, 2.0, 1.0]          # zeros at +1 (x2) and -1 (x2)
        if i == 0:
            b = [k * v for v in b]
        sos.append(b + [1.0, -2.0 * q.real, abs(q) ** 2])
    return np.array(sos)


def _sosfilt(sos, x, zi):
    y = np.array(x, float)
    for s in range(len(sos)):
        b0, b1, b2, _, a1, a2 = sos[s]
        z0, z1 = zi[s]
        out = np.empty_like(y)
        for n in range(len(y)):
            xn = y[n]
            yn = b0 * xn + z0
            z0 = b1 * xn - a1 * yn + z1
            z1 = b2 * xn - a2 * yn
            out[n] = yn
        y = out
    return y


def _sosfilt_zi(sos):
    zi = np.zeros((len(sos), 2))
    scale = 1.0
    for s in range(len(sos)):
        b0, b1, b2, _, a1, a2 = sos[s]
        B0, B1 = b1 - a1 * b0, b2 - a2 * b0
        z0 = (B0 + B1) / (1.0 + a1 + a2)
        zi[s] = scale * np.array([z0, B1 - a2 * z0])
        scale *= (b0 + b1 + b2) / (1.0 + a1 + a2)
    return zi


def sosfiltfilt(sos, x):
    """scipy.signal.sosfiltfilt with the default odd padding of 3 * (2 * sections + 1) samples."""
    x = np.asarray(x, float)
    n = 3 * (2 * len(sos) + 1)
    ext = np.concatenate([2 * x[0] - x[n:0:-1], x, 2 * x[-1] - x[-2:-(n + 2):-1]])
    zi = _sosfilt_zi(sos)
    y = _sosfilt(sos, ext, zi * ext[0])
    y = _sosfilt(sos, y[::-1], zi * y[-1])[::-1]
    return y[n:-n]


def find_peaks(x):
    """scipy.signal.find_peaks(x) with no conditions: local maxima, flat tops reported at their middle."""
    x = np.asarray(x, float)
    out, i, i_max = [], 1, len(x) - 1
    while i < i_max:
        if x[i - 1] < x[i]:
            j = i + 1
            while j < i_max and x[j] == x[i]:
                j += 1
            if x[j] < x[i]:
                out.append((i + j - 1) // 2)
                i = j
        i += 1
    return np.array(out, dtype=int), {}
