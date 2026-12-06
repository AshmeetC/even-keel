#!/bin/bash
# Third capture pass (the product screens): Trials, Sleep window, Twin, Ask, and Now with its Today band.
# Read only. Usage: bash capture3.sh [base_url]   (any Even Keel server; the film's own server on :8791 works)
B=${1:-http://127.0.0.1:8770/}
HERE=$(cd "$(dirname "$0")" && pwd)
PY=${PY:-E:/sensorbio/research/venv/Scripts/python.exe}
S=$HERE/../../../webapp/tools/shot.py
O=$HERE/raw
shot() { echo "== $2"; "$PY" "$S" "$B$1" "$O/$2.png" "${@:3}"; }
shot "#/" now_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/trials?demo=running&section=tonight" trials_run_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/trials?section=sample" trials_sample_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/trials?demo=running&section=tonight" trials_run_phone --w 390 --h 844 --scale 2 --live --wait 8000
shot "#/schedule?section=clock" sleep_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/schedule?section=clock" sleep_phone --w 390 --h 844 --scale 2 --live --wait 8000
shot "#/twin?section=whatif&habit=sleep_hours&to=8.5" twin_desk --w 1440 --h 1000 --scale 1 --live --wait 8000
shot "#/twin?section=whatif&habit=sleep_hours&to=8.5" twin_phone --w 390 --h 844 --scale 2 --live --wait 8000
shot "#/ask?cached=1&q=Do%20I%20have%20sleep%20apnea%3F" ask_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/ask?cached=1&q=Do%20I%20have%20sleep%20apnea%3F" ask_phone --w 390 --h 844 --scale 2 --live --wait 8000
