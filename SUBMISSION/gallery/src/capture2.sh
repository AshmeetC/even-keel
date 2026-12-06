#!/bin/bash
# Second pass: finished states, taller views and the receipt element for the cover.
B=${1:-http://127.0.0.1:8770/}
HERE=$(cd "$(dirname "$0")" && pwd)
PY=${PY:-E:/sensorbio/research/venv/Scripts/python.exe}
S=$HERE/../../../webapp/tools/shot.py
R=$HERE/render.py
O=$HERE/raw
shot() { echo "== $2"; "$PY" "$S" "$B$1" "$O/$2.png" "${@:3}"; }
shot "#/breathe?source=replay&rate=6&speed=10&state=done" breathe_done_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/breathe?source=replay&rate=6&speed=10&state=done" breathe_done_phone --w 390 --h 844 --scale 2 --live --wait 8000
shot "#/lab?section=cards" cards_tall --w 1440 --h 1160 --scale 1 --live --wait 8000
shot "#/lab?section=cards&tamper=1" tamper_tall --w 1440 --h 1160 --scale 1 --live --wait 8000
shot "#/lab?section=privacy" privacy_tall --w 1440 --h 1400 --scale 1 --live --wait 8000
shot "#/breathe?source=sim&rate=6&speed=10&follow=1&state=done" breathe_sim_desk --w 1440 --h 900 --scale 1 --live --wait 8000
shot "#/lab?section=method" method_tall --w 1440 --h 1100 --scale 1 --live --wait 8000
echo "== receipt_el"; "$PY" "$R" el "$B#/?receipt=pacer" "$O/receipt_el.png" --sel "article.receipt" --w 390 --h 844 --scale 2 --wait 8000
# Third pass: the stopped idea's receipt and the method grid, as elements at 2x
echo "== stopped_lead"; "$PY" "$R" el "$B#/lab?section=failed" "$O/stopped_lead.png" --sel "article.lab-lead" --w 1440 --h 900 --scale 2 --wait 10000 --settle 3500
echo "== method_grid"; "$PY" "$R" el "$B#/lab?section=method" "$O/method_grid.png" --sel ".lab-method__grid" --w 1440 --h 900 --scale 2 --wait 10000 --settle 3500
