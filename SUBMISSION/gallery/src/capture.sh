#!/bin/bash
# Re-capture the raw screenshots used by the gallery posters (read-only against the running app).
# Usage: bash capture.sh [base_url]
B=${1:-http://127.0.0.1:8770/}
HERE=$(cd "$(dirname "$0")" && pwd)
PY=${PY:-E:/sensorbio/research/venv/Scripts/python.exe}
S=$HERE/../../../webapp/tools/shot.py
O=$HERE/raw
shot() { echo "== $2"; "$PY" "$S" "$B$1" "$O/$2.png" "${@:3}"; }
shot "#/nights?section=last" nights_phone --w 390 --h 844 --scale 2 --live --wait 8000
shot "#/nights?section=last" nights_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/breathe?source=replay&rate=6&speed=10" breathe_desk --w 1440 --h 900 --scale 1 --live --wait 16000
shot "#/breathe?source=replay&rate=6&speed=10" breathe_phone --w 390 --h 844 --scale 2 --live --wait 16000
shot "#/?receipt=pacer" receipt_phone --w 390 --h 844 --scale 2 --live --wait 8000
shot "#/lab?section=cards" cards_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/lab?section=cards&tamper=1" tamper_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/lab?section=failed" failed_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/lab?section=privacy" privacy_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/bench" bench_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/bench" bench_phone --w 390 --h 844 --scale 2 --live --wait 8000
shot "#/lab?section=method" method_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/" now_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/" now_phone --w 390 --h 844 --scale 2 --live --wait 8000
