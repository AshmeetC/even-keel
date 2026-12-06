"""Headless screenshot of a page, one browser process per call (safe to run several at once).

    python tools\\shot.py URL OUT.png [--w 390] [--h 844] [--wait 3500] [--scale 2]

--wait is how long the page may run (ms of page time) before the picture is taken, so entrances can finish.
Phone: --w 390 --h 844. Laptop: --w 1440 --h 900 --scale 1.

Two ways of taking the picture:
- default (width 520 and up): Chrome's own --screenshot with a virtual clock. Fast, but no frames are drawn while it waits,
  so animations never advance; the app notices that and shows its settled state.
- live (always below 520 wide, or with --live): Chrome is driven over its debugging port with the viewport set to exactly
  --w x --h and the wait is real time, so animations really run and "--live --wait 1200" shows an entrance mid-way.
  Needed for phones because a Chrome window on Windows cannot be narrower than about 504 px: without it a "390 px"
  picture is the left 390 px of a 504 px layout.
"""
import argparse
import asyncio
import base64
import subprocess
import sys
import tempfile
from pathlib import Path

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
ap.add_argument("--live", action="store_true", help="real time and an exact viewport, over the debugging port")
a = ap.parse_args()
exe = CHROME if Path(CHROME).exists() else EDGE
out = str(Path(a.out).resolve())
Path(out).parent.mkdir(parents=True, exist_ok=True)

async def live_shot(prof):
    import aiohttp
    proc = subprocess.Popen([exe, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
                             f"--user-data-dir={prof}", "--remote-debugging-port=0", f"--window-size={max(a.w, 520)},{min(a.h, 1200)}", "about:blank"],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        port_file = Path(prof) / "DevToolsActivePort"
        for _ in range(150):
            if port_file.exists() and port_file.read_text().strip():
                break
            await asyncio.sleep(0.1)
        port = port_file.read_text().splitlines()[0]
        async with aiohttp.ClientSession() as s:
            async with s.get(f"http://127.0.0.1:{port}/json") as r:
                targets = await r.json()
            ws_url = next(t["webSocketDebuggerUrl"] for t in targets if t["type"] == "page")
            async with s.ws_connect(ws_url, max_msg_size=0) as ws:
                n = 0

                async def call(method, **params):
                    nonlocal n
                    n += 1
                    await ws.send_json({"id": n, "method": method, "params": params})
                    while True:
                        msg = await ws.receive_json()
                        if msg.get("id") == n:
                            return msg.get("result", {})

                await call("Emulation.setDeviceMetricsOverride", width=a.w, height=a.h, deviceScaleFactor=a.scale, mobile=a.w < 520)
                await call("Page.enable")   # without this the error catcher below is not installed on some runs
                await call("Page.addScriptToEvaluateOnNewDocument", source="window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message||e)));addEventListener('unhandledrejection',e=>__errs.push('rejection: '+String(e.reason)));const ce=console.error;console.error=(...x)=>{__errs.push(x.map(String).join(' '));ce(...x)};")
                await call("Page.navigate", url=a.url)
                await asyncio.sleep(a.wait / 1000)
                res = await call("Page.captureScreenshot", format="png")
                Path(out).write_bytes(base64.b64decode(res["data"]))
                errs = (await call("Runtime.evaluate", expression="JSON.stringify(window.__errs||[])", returnByValue=True)).get("result", {}).get("value", "[]")
                print("script errors: " + ("none" if errs == "[]" else errs))
                if a.dom:
                    res = await call("Runtime.evaluate", expression="document.documentElement.outerHTML", returnByValue=True)
                    Path(a.dom).write_text(res.get("result", {}).get("value", ""), encoding="utf-8")
    finally:
        proc.terminate()


with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as prof:
    if a.live or a.w < 520:
        p = None
        try:
            asyncio.run(live_shot(prof))
        except Exception as err:      # say what failed and leave no half picture
            print("FAILED: " + repr(err))
    else:
        cmd = [exe, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
               f"--user-data-dir={prof}", f"--window-size={a.w},{a.h}", f"--force-device-scale-factor={a.scale}",
               f"--virtual-time-budget={a.wait}", "--enable-logging=stderr", "--v=0", f"--screenshot={out}", a.url]
        p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90)
        # Chrome writes the page's console to stderr: report uncaught errors and console.error lines
        errs = [ln.split("] ", 1)[-1].strip() for ln in (p.stderr or "").splitlines()
                if "CONSOLE" in ln and ("Uncaught" in ln or "ERROR:CONSOLE" in ln)]
        print("script errors: " + ("none" if not errs else "; ".join(errs)))
        if a.dom:   # also save the rendered page (after scripts ran) so its text can be checked
            d = subprocess.run([exe, "--headless=new", "--disable-gpu", "--no-first-run", f"--user-data-dir={prof}",
                                f"--window-size={a.w},{a.h}", f"--virtual-time-budget={a.wait}", "--dump-dom", a.url],
                               capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90)
            Path(a.dom).write_text(d.stdout or "", encoding="utf-8")
ok = Path(out).exists()
print(("saved " + out) if ok else ("FAILED: " + ((p.stderr if p else "") or "")[-400:]))
sys.exit(0 if ok else 1)
