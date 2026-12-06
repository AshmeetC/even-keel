"""Render gallery posters and element crops with headless Chrome over its debugging port.

    python render.py page  URL OUT.png --w 1500 --h 1000 [--scale 1] [--wait 1500]
    python render.py el    URL OUT.png --sel "article.receipt" [--w 390 --h 844 --scale 2 --wait 5000]
    python render.py batch            (renders every poster listed in POSTERS below, from file:// URLs)

"""
import argparse
import asyncio
import base64
import subprocess
import tempfile
from pathlib import Path

import aiohttp

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
HERE = Path(__file__).resolve().parent
GAL = HERE.parent
ROOT = GAL.parent.parent
POSTERS = [  # (page, out, w, h)
    ("cover.html", GAL / "cover.png", 1500, 1000),
    # upload order: the product first (Trials, Breathe, Sleep window, Twin, Ask), then the receipts behind it
    ("g0_trials.html", GAL / "01_trials.png", 1500, 1000),
    ("g2_breathe.html", GAL / "02_breathing_check.png", 1500, 1000),
    ("g2s_sleep.html", GAL / "03_sleep_window.png", 1500, 1000),
    ("g2t_twin.html", GAL / "04_twin.png", 1500, 1000),
    ("g2a_ask.html", GAL / "05_ask.png", 1500, 1000),
    ("g1_night.html", GAL / "06_night_card.png", 1500, 1000),
    ("g3_receipt.html", GAL / "07_receipt.png", 1500, 1000),
    ("g4_cards.html", GAL / "08_signed_cards.png", 1500, 1000),
    ("g5_stopped.html", GAL / "09_stopped.png", 1500, 1000),
    ("g8_research.html", GAL / "10_research_path.png", 1500, 1000),
    ("hero.html", ROOT / "docs" / "img" / "hero.png", 1600, 800),
    ("screens.html", ROOT / "docs" / "img" / "screens.png", 1600, 720),
]


async def capture(url, out, w, h, scale, wait, sel=None, full=False, settle=200):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as prof:
        proc = subprocess.Popen([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
                                 "--no-default-browser-check", "--allow-file-access-from-files", f"--user-data-dir={prof}", "--remote-debugging-port=0",
                                 f"--window-size={max(w, 520)},{min(h, 1200)}", "about:blank"],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            pf = Path(prof) / "DevToolsActivePort"
            for _ in range(150):
                if pf.exists() and pf.read_text().strip():
                    break
                await asyncio.sleep(0.1)
            port = pf.read_text().splitlines()[0]
            async with aiohttp.ClientSession() as s:
                async with s.get(f"http://127.0.0.1:{port}/json") as r:
                    ws_url = next(t["webSocketDebuggerUrl"] for t in await r.json() if t["type"] == "page")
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

                    await call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=scale, mobile=w < 520)
                    await call("Page.addScriptToEvaluateOnNewDocument", source="window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message||e)));")
                    await call("Page.navigate", url=url)
                    await asyncio.sleep(wait / 1000)
                    params = {"format": "png"}
                    if sel:
                        js = f"(()=>{{const e=document.querySelector({sel!r});if(!e)return null;e.scrollIntoView({{block:'start'}});const r=e.getBoundingClientRect();return JSON.stringify({{x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height}})}})()"
                        await call("Runtime.evaluate", expression=js, returnByValue=True)  # first scroll: lets reveal-on-scroll parts run
                        await asyncio.sleep(settle / 1000)
                        v = (await call("Runtime.evaluate", expression=js, returnByValue=True)).get("result", {}).get("value")
                        if not v:
                            print("FAILED: no element " + sel)
                            return
                        import json
                        b = json.loads(v)
                        pad = 24
                        params.update(captureBeyondViewport=True, clip={"x": max(0, b["x"] - pad), "y": max(0, b["y"] - pad),
                                                                         "width": b["w"] + 2 * pad, "height": b["h"] + 2 * pad, "scale": 1})
                    res = await call("Page.captureScreenshot", **params)
                    Path(out).parent.mkdir(parents=True, exist_ok=True)
                    Path(out).write_bytes(base64.b64decode(res["data"]))
                    errs = (await call("Runtime.evaluate", expression="JSON.stringify(window.__errs||[])", returnByValue=True)).get("result", {}).get("value", "[]")
                    print(f"saved {Path(out).name}  script errors: " + ("none" if errs == "[]" else errs))
        finally:
            proc.terminate()


ap = argparse.ArgumentParser()
ap.add_argument("mode", choices=["page", "el", "batch"])
ap.add_argument("url", nargs="?")
ap.add_argument("out", nargs="?")
ap.add_argument("--w", type=int, default=1500)
ap.add_argument("--h", type=int, default=1000)
ap.add_argument("--scale", type=float, default=1)
ap.add_argument("--wait", type=int, default=1500)
ap.add_argument("--sel", default=None)
ap.add_argument("--settle", type=int, default=200, help="el: ms to wait after scrolling the element into view")
ap.add_argument("--only", default=None, help="batch: only pages whose name contains this")
a = ap.parse_args()

if a.mode == "batch":
    for page, out, w, h in POSTERS:
        if a.only and a.only not in page:
            continue
        asyncio.run(capture((HERE / page).as_uri(), out, w, h, a.scale, a.wait))
else:
    asyncio.run(capture(a.url, a.out, a.w, a.h, a.scale, a.wait, sel=a.sel if a.mode == "el" else None, settle=a.settle))
