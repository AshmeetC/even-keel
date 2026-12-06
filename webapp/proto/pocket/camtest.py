"""Run index.html's REAL camera path in headless Chrome on a fake camera that plays the SIMULATED fingertip video.

    node camtest_make.mjs FINGER.y4m 100 1
    python camtest.py http://127.0.0.1:PORT/proto/pocket/ FINGER.y4m OUT.png [--wait 80] [--len short]

Chrome's --use-file-for-fake-video-capture feeds the Y4M to getUserMedia, so this exercises getUserMedia, the <video>,
requestVideoFrameCallback, the 32x24 canvas read and dsp.js exactly as a phone would (but not a phone's camera, light or
finger). Afterwards the found beats are lined up with the known ones in FINGER.y4m.beats.json and the interval errors printed.
"""
import argparse, asyncio, base64, json, subprocess, tempfile
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument("url"); ap.add_argument("y4m"); ap.add_argument("out")
ap.add_argument("--wait", type=float, default=80); ap.add_argument("--len", default="short")
a = ap.parse_args()
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


async def main(prof):
    import aiohttp
    proc = subprocess.Popen([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
                             "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", f"--use-file-for-fake-video-capture={a.y4m}",
                             "--autoplay-policy=no-user-gesture-required",
                             f"--user-data-dir={prof}", "--remote-debugging-port=0", "--window-size=520,900", "about:blank"],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        pf = Path(prof) / "DevToolsActivePort"
        for _ in range(150):
            if pf.exists() and pf.read_text().strip(): break
            await asyncio.sleep(0.1)
        port = pf.read_text().splitlines()[0]
        async with aiohttp.ClientSession() as s:
            async with s.get(f"http://127.0.0.1:{port}/json") as r:
                ws_url = next(t["webSocketDebuggerUrl"] for t in await r.json() if t["type"] == "page")
            async with s.ws_connect(ws_url, max_msg_size=0) as ws:
                n = 0
                async def call(method, **params):
                    nonlocal n; n += 1
                    await ws.send_json({"id": n, "method": method, "params": params})
                    while True:
                        m = await ws.receive_json()
                        if m.get("id") == n: return m.get("result", {})
                async def ev(expr):
                    return (await call("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=True)).get("result", {}).get("value")
                # Page must be enabled or the error hook below is never installed (window.__errs stays undefined)
                await call("Page.enable")
                await call("Emulation.setDeviceMetricsOverride", width=390, height=844, deviceScaleFactor=2, mobile=True)
                await call("Page.addScriptToEvaluateOnNewDocument", source="window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message||e)));addEventListener('unhandledrejection',e=>__errs.push('rejection: '+String(e.reason)));")
                await call("Page.navigate", url=a.url)
                await asyncio.sleep(2)
                await ev(f"window.__pk.begin('{a.len}'), 1")
                t = 0
                shots = {}
                while t < a.wait:
                    await asyncio.sleep(1); t += 1
                    st = await ev("window.__pk.stage + ' ' + window.__pk.quality")
                    if int(t) % 5 == 0: print(f"{t:4.0f} s  {st}", flush=True)
                    stage = (st or "").split(" ")[0]
                    if stage in ("found", "breathe") and stage not in shots:
                        shots[stage] = 1
                        if stage == "breathe": await asyncio.sleep(6); t += 6
                        res = await call("Page.captureScreenshot", format="png")
                        Path(a.out.replace(".png", f"_{stage}.png")).write_bytes(base64.b64decode(res["data"]))
                    if stage == "receipt": await asyncio.sleep(2); break
                res = await call("Page.captureScreenshot", format="png")
                Path(a.out).write_bytes(base64.b64decode(res["data"]))
                data = json.loads(await ev("JSON.stringify({stage: __pk.stage, torch: __pk.torch, channel: __pk.channel, beats: __pk.beats(), ivals: __pk.ivals(), t0: __pk.t0, errs: window.__errs, text: document.querySelector('.pk-r') ? document.querySelector('.pk-r').innerText : ''})"))
                return data
    finally:
        proc.terminate()


with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as prof:
    d = asyncio.run(main(prof))
known = json.loads(Path(a.y4m + ".beats.json").read_text())["beats"]
found = d["beats"]
print("stage", d["stage"], "torch", d["torch"], "channel", d["channel"], "errors", d.get("errs"))
print("found beats", len(found), "intervals kept", sum(1 for i in d["ivals"] if i["ok"]), "set aside", sum(1 for i in d["ivals"] if not i["ok"]))
# the fake camera loops the file; line the found beats up with the known ones by the offset that matches most beats
best = (0, 0)
period = json.loads(Path(a.y4m + ".beats.json").read_text())["seconds"]
for f0 in found[:12]:
    for k0 in known:
        o = f0 - k0; m = 0
        for f in found:
            kk = (f - o) % period
            if min(abs(kk - k) for k in known) < 0.08: m += 1
        if m > best[0]: best = (m, o)
o = best[1]
pairs = []
for f in found:
    kk = (f - o) % period
    j = min(range(len(known)), key=lambda j: abs(known[j] - kk))
    if abs(known[j] - kk) < 0.08: pairs.append((f, j))
errs = []
for (f1, j1), (f2, j2) in zip(pairs, pairs[1:]):
    if j2 == j1 + 1: errs.append(abs((f2 - f1) - (known[j2] - known[j1])) * 1000)
errs.sort()
summary = {"found": len(found), "matched": best[0], "interval_pairs": len(errs),
           "mean_abs_ms": round(sum(errs) / len(errs), 1) if errs else None,
           "p95_abs_ms": round(errs[int(0.95 * (len(errs) - 1))], 1) if errs else None,
           "max_abs_ms": round(errs[-1], 1) if errs else None, "stage": d["stage"], "script_errors": d.get("errs")}
print(json.dumps(summary))
print(d["text"])
Path(a.out.replace(".png", ".json")).write_text(json.dumps(summary, indent=1))
