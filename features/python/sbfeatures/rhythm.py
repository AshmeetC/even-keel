"""Irregular-rhythm score for one 45 s burst, no fitted parameters (frozen rhythm-r1-learned-band-negatives-68d96958).
Score = Shannon entropy of the histogram of successive differences of intervals / burst median, clipped to +-0.6,
12 fixed bins. Heart-rate invariant. A wellness screen for candidate irregular-rhythm episodes, not a diagnosis.
The verifier recommends it only as a transparent fallback / sanity check (threshold sits on tied values)."""
import numpy as np

# Score that flagged 1 in 2000 bursts of the 12 OPEN DEV band people (results/.../dev.json tau_band). Brittle:
# the same rule gave 2.163956 on val and 2.236599 on final. Flag only score > threshold, and never on one burst alone.
THRESHOLD_1IN2000_DEV_BAND = 2.26353


def rhythm_score(rr_ms):
    x = np.asarray(rr_ms, float)
    x = x / np.median(x)
    d = np.clip(np.diff(x), -0.6, 0.6)
    h = np.histogram(d, bins=12, range=(-0.6, 0.6))[0] / len(d)
    h = h[h > 0]
    return float(-(h * np.log(h)).sum())
