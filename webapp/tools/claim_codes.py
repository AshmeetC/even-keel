"""Claim codes for Even Keel accounts (door a: a band already in our Sensor Bio organisation).

The code for a user id is the first 12 characters of base32(HMAC-SHA256(claim secret, user_id)), the same rule as
webapp/vercel/lib/crypto.js. Hand each wearer their own code in person; anyone holding a user id and its code can link
that band to an account, once.

    python webapp/tools/claim_codes.py --secret-file C:/Users/DarkerCyan/.evenkeel_keys/claim_secret.txt ID [ID ...]
    python webapp/tools/claim_codes.py --secret-file <file> --folder E:/sensorbio/data/org      (sub-folder names are the ids)

Prints "user_id  code" lines and nothing else. The secret itself is never printed.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import re
import sys
from pathlib import Path

ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,80}$")


def claim_code(secret: str, user_id: str) -> str:
    mac = hmac.new(secret.encode("utf-8"), user_id.encode("utf-8"), hashlib.sha256).digest()
    return base64.b32encode(mac).decode("ascii").rstrip("=")[:12]


def main() -> int:
    ap = argparse.ArgumentParser(description="Print claim codes for Sensor Bio user ids.")
    ap.add_argument("--secret-file", required=True, help="file holding EK_CLAIM_SECRET (first line)")
    ap.add_argument("--folder", help="a folder whose sub-folder names are user ids")
    ap.add_argument("ids", nargs="*", help="user ids")
    a = ap.parse_args()
    secret = Path(a.secret_file).read_text(encoding="utf-8").splitlines()[0].strip() if Path(a.secret_file).exists() else ""
    if len(secret) < 16:
        print("The secret file is missing or too short.", file=sys.stderr)
        return 2
    ids = list(a.ids)
    if a.folder:
        ids += sorted(p.name for p in Path(a.folder).iterdir() if p.is_dir())
    bad = [i for i in ids if not ID_RE.match(i)]
    ids = [i for i in ids if ID_RE.match(i)]
    if not ids:
        print("No user ids given.", file=sys.stderr)
        return 2
    for i in ids:
        print(f"{i}  {claim_code(secret, i)}")
    if bad:
        print(f"Skipped {len(bad)} name(s) that are not user ids.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
