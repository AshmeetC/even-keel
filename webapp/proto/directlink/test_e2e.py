"""End to end without hardware: a mock Web Bluetooth device (hand-made 0x2A37 bytes) in headless Chrome drives the
direct link page, and the relay switch pushes to a server this test starts itself on a spare port, with a token and a
throwaway live folder, so the made-up beats never reach the pitch server or the real live folder.

    python webapp\\proto\\directlink\\test_e2e.py --out <folder for screenshots> [--port 8793]     exit code 0 = passed

Checks: RR seen; the relay asks for the token, then pushes once it is typed; the session is bt-direct- and not
simulated; the breathe screen does not call it the band; a dropped sensor sends a stop and turns the switch off;
no script errors.
"""
import argparse
import asyncio
import base64
import json
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
TOKEN = "k9k9k9"
MOCK = r"""(() => {
  let timer = null, k = 0;
  const ch = { value: null, _l: [], addEventListener(t, f) { this._l.push(f); }, removeEventListener() {},
    async startNotifications() {
      timer = setInterval(() => {
        const rrs = k % 3 === 0 ? [820, 860] : [800 + (k % 5) * 40];
        const b = [0x16, 70]; for (const rr of rrs) { const u = Math.round(rr * 1.024); b.push(u & 255, u >> 8); }
        ch.value = new DataView(new Uint8Array(b).buffer); ch._l.forEach(f => f({ target: ch })); k++;
      }, 900);
      return ch; } };
  const dev = { name: "Mock strap", _l: [], addEventListener(t, f) { this._l.push(f); },
    gatt: { connected: false, async connect() { this.connected = true; return { getPrimaryService: async () => ({ getCharacteristic: async () => ch }) }; },
      disconnect() { this.connected = false; } } };
  window.__mockDrop = () => { clearInterval(timer); dev.gatt.connected = false; dev._l.forEach(f => f({})); };
  Object.defineProperty(navigator, "bluetooth", { configurable: true, value: { requestDevice: async () => dev, getAvailability: async () => true } });
})();"""


_DEV = """const opts = []; window.__opts = opts;
  Object.defineProperty(navigator, "bluetooth", { configurable: true, value: { getAvailability: async () => true,
    requestDevice: async o => { opts.push(o); %s } } });"""
GO = "document.getElementById('go').click()"
EVERY = "[...document.querySelectorAll('#more button')].find(b => /every/i.test(b.textContent)).click()"
EDGES = [
    ("no_web_bluetooth", 'Object.defineProperty(navigator, "bluetooth", { configurable: true, value: undefined });', None, 1,
     "no Web Bluetooth"),
    ("nothing_chosen", "(() => {" + _DEV % 'throw new DOMException("User cancelled the requestDevice() chooser.", "NotFoundError");' + "})();",
     GO, 1.5, "Nothing was chosen"),
    ("no_hr_service", "(() => {" + _DEV % """return { name: "Some lamp", addEventListener() {}, removeEventListener() {},
       gatt: { connected: false, async connect() { this.connected = true; return { getPrimaryService: async () => {
         throw new DOMException("No Services matching UUID 0000180d found in Device.", "NotFoundError"); } }; },
       disconnect() { this.connected = false; } } };""" + "})();", EVERY, 1.5, "has no standard Heart Rate service"),
    ("heart_rate_only", "(() => {" + _DEV % """const ch = { _l: [], addEventListener(t, f) { this._l.push(f); }, removeEventListener() {},
         async startNotifications() { setInterval(() => { ch.value = new DataView(new Uint8Array([0x06, 66]).buffer);
           ch._l.forEach(f => f({ target: ch })); }, 500); return ch; } };
       return { name: "HR-only strap", addEventListener() {}, removeEventListener() {},
         gatt: { connected: false, async connect() { this.connected = true; return { getPrimaryService: async () => ({ getCharacteristic: async () => ch }) }; },
         disconnect() {} } };""" + "})();", GO, 12, "sends heart rate but no beat intervals"),
]


def get(base, path):
    with urllib.request.urlopen(base + path, timeout=5) as r:
        return json.loads(r.read())


async def main(a):
    import aiohttp
    base = f"http://127.0.0.1:{a.port}"
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    fails = []
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as prof:
        proc = subprocess.Popen([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
                                 f"--user-data-dir={prof}", "--remote-debugging-port=0", "--window-size=1280,1400", "about:blank"],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            pf = Path(prof) / "DevToolsActivePort"
            for _ in range(150):
                if pf.exists() and pf.read_text().strip():
                    break
                await asyncio.sleep(0.1)
            port = pf.read_text().splitlines()[0]
            async with aiohttp.ClientSession() as s:
                async def page(url, mock):
                    async with s.put(f"http://127.0.0.1:{port}/json/new?about:blank") as r:
                        t = await r.json()
                    ws = await s.ws_connect(t["webSocketDebuggerUrl"], max_msg_size=0)
                    n = [0]

                    async def call(method, **params):
                        n[0] += 1
                        await ws.send_json({"id": n[0], "method": method, "params": params})
                        while True:
                            msg = await ws.receive_json()
                            if msg.get("id") == n[0]:
                                return msg.get("result", {})
                    await call("Page.enable")
                    await call("Emulation.setDeviceMetricsOverride", width=1280, height=1400, deviceScaleFactor=1, mobile=False)
                    if mock:
                        await call("Page.addScriptToEvaluateOnNewDocument", source=MOCK if mock is True else mock)
                    await call("Page.addScriptToEvaluateOnNewDocument", source="window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message||e)));addEventListener('unhandledrejection',e=>__errs.push('rejection: '+String(e.reason)));")
                    await call("Page.navigate", url=url)
                    await asyncio.sleep(1.5)

                    async def ev(expr):
                        return (await call("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=True)).get("result", {}).get("value")

                    async def shot(name):
                        res = await call("Page.captureScreenshot", format="png")
                        (out / name).write_bytes(base64.b64decode(res["data"]))
                    return ev, shot

                ev, shot = await page(base + "/proto/directlink/", True)
                await ev("sessionStorage.clear()")
                await ev("document.getElementById('go').click()")
                await asyncio.sleep(3)
                if await ev("document.getElementById('rr').textContent") != "yes, flags bit 4":
                    fails.append("page did not see RR intervals")
                await ev("(() => { const r = document.getElementById('relay'); r.click(); return r.checked; })()")
                await asyncio.sleep(2.5)
                if await ev("document.getElementById('tokenBox').hidden") is not False:
                    fails.append("no token prompt after a 401")
                await shot("e2e_directlink_token.png")
                await ev(f"(() => {{ const t = document.getElementById('token'); t.value = '{TOKEN}'; t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('change')); }})()")
                await asyncio.sleep(5)
                await shot("e2e_directlink.png")
                st = get(base, "/api/live/status")
                print("status while relaying:", json.dumps(st))
                if not str(st.get("session") or "").startswith("bt-direct-"):
                    fails.append("relay session is not bt-direct-")
                if st.get("simulated"):
                    fails.append("server marked it simulated")
                if not st.get("beats_buffered"):
                    fails.append("no beats reached the relay")

                ev2, shot2 = await page(base + "/#/breathe?source=live", False)
                await asyncio.sleep(2.5)
                await shot2("e2e_breathe_live.png")
                chip = await ev2("(document.body.innerText.match(/Live, unknown sender|Bluetooth direct|Band, live|Simulated|Test sender/i) || [''])[0].toLowerCase()")
                print("breathe chip:", chip)
                if chip in ("band, live", "simulated", ""):
                    fails.append(f"breathe screen labels it {chip!r}")
                errs = await ev2("JSON.stringify(window.__errs||[])")

                await ev("window.__mockDrop()")
                await asyncio.sleep(2)
                await shot("e2e_directlink_lost.png")
                st2 = get(base, "/api/live/status")
                print("status after disconnect:", json.dumps(st2))
                if not st2.get("stopped"):
                    fails.append("no stop push after the disconnect")
                if await ev("document.getElementById('relay').checked") is not False:
                    fails.append("relay switch still on after the sensor dropped")
                b = get(base, f"/api/live/beats?session={st['session']}")
                print("beats held:", len(b.get("beats", [])), "first:", b.get("beats", [None])[0])
                perrs = await ev("JSON.stringify(window.__errs||[])")
                if perrs != "[]" or errs != "[]":
                    fails.append(f"script errors: page {perrs}, breathe {errs}")

                # the ways it can go wrong, each with its own mock
                for name, mock, click, wait, want in EDGES:
                    evx, shotx = await page(base + "/proto/directlink/", mock)
                    if click:
                        await evx(click)
                    await asyncio.sleep(wait)
                    text = await evx("document.getElementById('status').textContent")
                    relay_off = await evx("document.getElementById('relay').disabled")
                    xerrs = await evx("JSON.stringify(window.__errs||[])")
                    await shotx(f"e2e_edge_{name}.png")
                    print(f"{name}: {text}")
                    if want not in text:
                        fails.append(f"{name}: status reads {text!r}")
                    if not relay_off:
                        fails.append(f"{name}: relay switch is not disabled")
                    if xerrs != "[]":
                        fails.append(f"{name}: script errors {xerrs}")
                    if name == "no_hr_service" and not await evx("!!(window.__opts[0] && window.__opts[0].acceptAllDevices)"):
                        fails.append("List every device did not ask Chrome for every device")
        finally:
            proc.terminate()
    print("PASSED" if not fails else "FAILED: " + "; ".join(fails))
    return 1 if fails else 0


def with_server(a):
    """Start a throwaway server (token, temp live folder, no sync), run the test against it, stop it."""
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        proc = subprocess.Popen([sys.executable, str(Path(__file__).resolve().parents[2] / "server.py"), "--port", str(a.port),
                                 "--no-sync", "--live-token", TOKEN, "--live-dir", str(Path(tmp) / "live")],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                try:
                    get(f"http://127.0.0.1:{a.port}", "/api/health")
                    break
                except OSError:
                    time.sleep(0.1)
            else:
                return f"The test server did not start on {a.port} (is the port taken?)."
            return asyncio.run(main(a))
        finally:
            proc.terminate()
            proc.wait(timeout=5)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8793)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    if a.port == 8770:
        sys.exit("Refusing to push made-up beats into the pitch server on 8770.")
    sys.exit(with_server(a))
