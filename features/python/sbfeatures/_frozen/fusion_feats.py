"""Per-burst respiratory modulation spectra from intervals and from the 50 Hz optical pulse signal."""
import numpy as np
from scipy import signal, interpolate

FS_R = 4.0            # resampling rate of modulation series (Hz)
NFFT = 2048           # zero-padded FFT length -> 0.00195 Hz grid
F = np.fft.rfftfreq(NFFT, 1 / FS_R)
BAND = (F >= 0.05) & (F <= 0.75)   # 3 to 45 breaths/min
FB = F[BAND]


def clean_rr(rr):
    """Replace intervals deviating >30% from a local median (missed/extra beats) by the local median."""
    rr = np.asarray(rr, float)
    if len(rr) < 5:
        return rr, 1.0
    med = signal.medfilt(rr, 7) if len(rr) >= 7 else np.full_like(rr, np.median(rr))
    bad = np.abs(rr - med) > 0.3 * med
    out = rr.copy()
    out[bad] = med[bad]
    return out, float(bad.mean())


def series_spectrum(t, x, t0=0.0, t1=45.0):
    """Interpolate an unevenly sampled series onto a 4 Hz grid, detrend, Hann window, normalised power in band."""
    t = np.asarray(t, float); x = np.asarray(x, float)
    ok = np.isfinite(x)
    t, x = t[ok], x[ok]
    if len(t) < 6:
        return None
    tg = np.arange(max(t0, t[0]), min(t1, t[-1]), 1 / FS_R)
    if len(tg) < 40:
        return None
    xg = interpolate.interp1d(t, x, kind="linear")(tg)
    return grid_spectrum(xg)


def grid_spectrum(xg):
    xg = signal.detrend(np.asarray(xg, float), type="linear")
    s = np.std(xg)
    if not np.isfinite(s) or s <= 0:
        return None
    xg = xg / s
    w = np.hanning(len(xg))
    P = np.abs(np.fft.rfft(xg * w, NFFT)) ** 2
    Pb = P[BAND]
    tot = Pb.sum()
    if tot <= 0:
        return None
    return Pb / tot


def ibi_spectrum(rr):
    rr, frac_bad = clean_rr(rr)
    t = np.cumsum(rr) / 1000.0
    return series_spectrum(t, rr), frac_bad, len(rr)


def ppg_modulations(ppg, fs=50.0):
    """Return dict name -> normalised spectrum for RIIV, RIAV, RIFV and low-passed baseline; plus quality info."""
    x = np.asarray(ppg, float)
    out = {}
    info = {}
    if x is None or len(x) < fs * 20 or not np.all(np.isfinite(x)):
        return out, info
    b, a = signal.butter(3, [0.5 / (fs / 2), 8.0 / (fs / 2)], btype="band")
    xb = signal.filtfilt(b, a, x)
    # beat detection on band-passed signal
    pk, _ = signal.find_peaks(xb, distance=int(0.33 * fs), prominence=0.3 * np.std(xb))
    info["n_peaks"] = len(pk)
    if len(pk) >= 8:
        tr = []
        for i in range(len(pk)):
            lo = pk[i - 1] if i > 0 else max(0, pk[i] - int(1.5 * fs))
            seg = xb[lo:pk[i] + 1]
            tr.append(lo + int(np.argmin(seg)))
        tr = np.array(tr)
        tp = pk / fs
        amp = xb[pk] - xb[tr]
        # intensity: peak value in the raw (only high-cut) signal -> carries baseline wander
        b2, a2 = signal.butter(3, 8.0 / (fs / 2), btype="low")
        xl = signal.filtfilt(b2, a2, x)
        riiv = 0.5 * (xl[pk] + xl[tr])
        ibi = np.diff(tp)
        # reject implausible amplitude/interval outliers
        med_amp = np.median(amp)
        good_amp = (amp > 0.3 * med_amp) & (amp < 3 * med_amp)
        info["frac_bad_amp"] = float(1 - good_amp.mean())
        a_ = np.where(good_amp, amp, np.nan)
        out["riav"] = series_spectrum(tp, a_)
        out["riiv"] = series_spectrum(tp, np.where(good_amp, riiv, np.nan))
        mi = np.median(ibi)
        gi = np.abs(ibi - mi) < 0.3 * mi
        info["frac_bad_ibi"] = float(1 - gi.mean())
        out["rifv"] = series_spectrum(0.5 * (tp[1:] + tp[:-1]), np.where(gi, ibi, np.nan))
        info["hr_ppg"] = 60.0 / mi
    # direct baseline: low-pass 0.8 Hz, decimate to 4 Hz
    b3, a3 = signal.butter(2, 0.8 / (fs / 2), btype="low")
    xs = signal.filtfilt(b3, a3, x)
    idx = np.arange(0, len(xs), int(fs / FS_R) if fs / FS_R == int(fs / FS_R) else 12)
    tg = np.arange(0, len(x) / fs, 1 / FS_R)
    xg = np.interp(tg, np.arange(len(x)) / fs, xs)
    out["bw"] = grid_spectrum(xg)
    return {k: v for k, v in out.items() if v is not None}, info


def peak_of(P):
    """Peak frequency (bpm) with parabolic interpolation, and peak power fraction within +-0.03 Hz."""
    i = int(np.argmax(P))
    f = FB[i]
    if 0 < i < len(P) - 1:
        y0, y1, y2 = np.log(P[i - 1] + 1e-12), np.log(P[i] + 1e-12), np.log(P[i + 1] + 1e-12)
        d = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2) if (y0 - 2 * y1 + y2) != 0 else 0
        f = f + d * (FB[1] - FB[0])
    q = P[np.abs(FB - FB[i]) <= 0.03].sum()
    return 60.0 * f, float(q)
