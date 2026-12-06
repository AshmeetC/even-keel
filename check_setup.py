"""Verify credentials and show which users / device the key can see.

    python check_setup.py
"""
import json
import time

from sensorbio_client import SensorBio, SensorBioError


def show(title, value):
    print(f"\n== {title}")
    print(json.dumps(value, indent=2, default=str)[:2500])


def main():
    sb = SensorBio()
    print(f"Auth mode: {sb.mode}   API: {sb.base_url}")

    if sb.mode == "apikey":
        try:
            ids = sb.org_user_ids()
            show("Organization user ids (put yours in .env as SENSORBIO_USER_ID)", ids)
            show("Organization users", sb.org_users())
        except SensorBioError as e:
            print(f"\n!! Could not list organization users: {e}")
            return
        if not sb.user_id:
            print("\nNext: set SENSORBIO_USER_ID in .env, then run this again.")
            return

    for title, call in [("User", sb.user), ("Device info (check last upload time)", sb.device_info)]:
        try:
            show(title, call())
        except SensorBioError as e:
            print(f"\n!! {title}: {e}")

    week_ago = int((time.time() - 7 * 86400) * 1000)
    try:
        rows = list(sb.paged("/v1/biometrics", week_ago, limit=5, max_pages=1))
        show(f"Biometrics, first {len(rows)} readings of the last 7 days", rows)
        if not rows:
            print("No readings yet: wear the band and sync it in the Sensor Bio app.")
    except SensorBioError as e:
        print(f"\n!! Biometrics: {e}")


if __name__ == "__main__":
    main()
