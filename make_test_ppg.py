"""Write a SYNTHETIC raw-PPG file in the documented export shape, so the
analysis pipeline can be exercised before a real export exists.

    python make_test_ppg.py        # -> raw/synthetic_ppg.csv, raw/synthetic_accel.csv

This is fake data. Do not present its numbers as band readings.
"""
import numpy as np
import pandas as pd

from sensorbio_client import DATA_ROOT

rng = np.random.default_rng(7)
FS, BURST_S, PERIOD_S, BURSTS = 50, 45, 300, 6
start_ns = 1_795_000_000 * 1_000_000_000
ppg, acc = [], []
for k in range(BURSTS):
    hr = 62 + 4 * k                               # bpm, rising per burst
    t = np.arange(0, BURST_S, 1 / FS)
    phase = 2 * np.pi * (hr / 60) * t + 0.15 * np.sin(2 * np.pi * 0.25 * t)
    pulse = np.sin(phase) + 0.35 * np.sin(2 * phase + 0.8)
    moving = k == 3                               # one burst with motion artifact
    noise = rng.normal(0, 0.9 if moving else 0.08, t.size)
    green = 250_000 + 1_800 * pulse + 1_800 * noise + 400 * np.sin(2 * np.pi * 0.05 * t)
    ts = start_ns + ((k * PERIOD_S + t) * 1e9).astype("int64")
    ppg.append(pd.DataFrame({"ts": ts, "green": green.round().astype("int64")}))
    amp = 2.5 if moving else 0.03
    acc.append(pd.DataFrame({"ts": ts // 1_000_000,
                             "x": rng.normal(0, amp, t.size),
                             "y": rng.normal(0, amp, t.size),
                             "z": 9.81 + rng.normal(0, amp, t.size)}))

out = DATA_ROOT / "raw"
out.mkdir(parents=True, exist_ok=True)
pd.concat(ppg).to_csv(out / "synthetic_ppg.csv", index=False)
pd.concat(acc).to_csv(out / "synthetic_accel.csv", index=False)
print(f"Wrote {out / 'synthetic_ppg.csv'} and {out / 'synthetic_accel.csv'} (synthetic, not band data)")
