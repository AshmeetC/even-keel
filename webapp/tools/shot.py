"""Headless screenshot of a page, one browser process per call (safe to run several at once).

    python tools\\shot.py URL OUT.png [--w 390] [--h 844] [--wait 3500] [--scale 2]

--wait is how long the page may run (ms of page time) before the picture is taken, so entrances can finish.
Phone: --w 390 --h 844. Laptop: --w 1440 --h 900 --scale 1.
Widths under 500 are shown through tools/frame.html (Chrome cannot make a narrower window); --dom always reads the page itself.
"""
import argparse
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import quote, urlsplit

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

ap = argparse.ArgumentParser()
ap.add_argument("url")
ap.add_argument("out")
ap.add_argument("--w", type=int, default=390)
ap.add_argument("--h", type=int, default=844)
ap.add_argument("--wait", type=int, default=3500)
ap.add_argument("--scale", type=float, default=2)
ap.add_argument("--dom", default=None, help="also write the rendered HTML to this file")
a = ap.parse_args()
exe = CHROME if Path(CHROME).exists() else EDGE
# Chrome will not lay a window out narrower than 500 px, so a 390 px shot used to show a 500 px layout cut off on the right.
# Below 500 the page is shown inside tools/frame.html, a frame of the true width (same server, same page).
target = a.url
if a.w < 500:
    u = urlsplit(a.url)
    target = f"{u.scheme}://{u.netloc}/tools/frame.html?w={a.w}&h={a.h}&u={quote(a.url, safe='')}"
out = str(Path(a.out).resolve())
Path(out).parent.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as prof:
    cmd = [exe, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
           f"--user-data-dir={prof}", f"--window-size={a.w},{a.h}", f"--force-device-scale-factor={a.scale}",
           f"--virtual-time-budget={a.wait}", f"--screenshot={out}", target]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
    if a.dom:   # also save the rendered page (after scripts ran) so its text can be checked
        d = subprocess.run([exe, "--headless=new", "--disable-gpu", "--no-first-run", f"--user-data-dir={prof}",
                            f"--window-size={a.w},{a.h}", f"--virtual-time-budget={a.wait}", "--dump-dom", a.url],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90)
        Path(a.dom).write_text(d.stdout or "", encoding="utf-8")
ok = Path(out).exists()
print(("saved " + out) if ok else ("FAILED: " + (p.stderr or "")[-400:]))
sys.exit(0 if ok else 1)
