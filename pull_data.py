"""Pull the computed data for one user into ./data as JSON + CSV.

    python pull_data.py              # last 7 days
    python pull_data.py --days 14
    python pull_data.py --no-timeseries
"""
import argparse
import datetime as dt
import json
import time
from pathlib import Path

import pandas as pd

from sensorbio_client import DATA_ROOT, SensorBio, SensorBioError

OUT = DATA_ROOT / "data"


def save(name: str, value) -> None:
    if value in (None, [], {}):
        print(f"  {name}: no data")
        return
    (OUT / f"{name}.json").write_text(json.dumps(value, indent=2), encoding="utf-8")
    rows = value if isinstance(value, list) else None
    if rows and all(isinstance(r, dict) for r in rows):
        df = pd.json_normalize(rows)
        for col in ("timestamp", "timestamp_ms"):
            if col in df.columns:
                df.insert(0, "time_utc", pd.to_datetime(df[col], unit="ms", utc=True))
                break
        df.to_csv(OUT / f"{name}.csv", index=False)
        print(f"  {name}: {len(df)} rows -> data/{name}.csv")
    else:
        print(f"  {name}: saved -> data/{name}.json")


def attempt(name: str, fn):
    try:
        save(name, fn())
    except SensorBioError as e:
        print(f"  {name}: FAILED {e}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=7)
    ap.add_argument("--no-timeseries", action="store_true",
                    help="skip the high-frequency HR/HRV/IBI stream")
    args = ap.parse_args()

    sb = SensorBio()
    OUT.mkdir(parents=True, exist_ok=True)
    now_ms = int(time.time() * 1000)
    since_ms = now_ms - args.days * 86_400_000
    today = dt.date.today()
    dates = [(today - dt.timedelta(days=i)).isoformat() for i in range(args.days)]

    print("Profile")
    attempt("user", sb.user)
    attempt("device_info", sb.device_info)

    print("Streams (paginated)")
    attempt("biometrics", lambda: sb.biometrics(since_ms))
    attempt("steps", lambda: sb.steps(since_ms))
    attempt("activities", lambda: sb.activities(since_ms))

    print("Daily")
    for name, fn in [("sleep", sb.sleep), ("sleep_details", sb.sleep_day),
                     ("scores", sb.scores), ("recovery", sb.recovery),
                     ("step_details", sb.step_details), ("calorie_details", sb.calorie_details)]:
        by_date = {}
        for d in dates:
            try:
                value = fn(d)
                if value:
                    by_date[d] = value
            except SensorBioError as e:
                if e.status not in (400, 404):
                    print(f"  {name} {d}: FAILED {e}")
        save(name, by_date)

    if not args.no_timeseries:
        print("High-frequency timeseries (HR, HRV, SpO2, resp rate, IBI)")
        attempt("timeseries", lambda: sb.timeseries(since_ms, now_ms - 60_000))

    print(f"\nDone. Files are in {OUT}")


if __name__ == "__main__":
    main()
