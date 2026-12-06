// Even Keel demo film: one command, from storyboard to MP4 and GIFs.
//
//   node film.mjs                 capture every shot, assemble, mix, write the MP4, GIFs and check frames
//   node film.mjs --reuse         skip capture for shots already captured (re-cut and re-mix only)
//   node film.mjs --only cards    re-capture one shot (others reused), then assemble
//
// Needs: an Even Keel server (start your own: python webapp/server.py --port 8791 --no-sync), Chrome installed
// (playwright-core drives it with channel "chrome"), ffmpeg on PATH. The storyboard is shots.json (see README.txt).
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { synth } from "./sound.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../..");
const argv = process.argv.slice(2);
const flag = n => argv.includes(n);
const opt = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };

const board = JSON.parse(fs.readFileSync(path.join(HERE, opt("--board") || "shots.json"), "utf8"));
const BASE = opt("--base") || board.base;
const FPS = board.fps || 30;
const [VW, VH] = board.viewport;          // CSS px
const SCALE = board.scale;                // device px per CSS px: 1600x900 at 1.2 = 1920x1080
const OUTDIR = path.resolve(REPO, board.out || "SUBMISSION/media");
const WORK = path.join(HERE, "work");
fs.mkdirSync(WORK, { recursive: true });
fs.mkdirSync(OUTDIR, { recursive: true });

const ff = (args, quiet = true) => execFileSync("ffmpeg", ["-hide_banner", "-y", "-loglevel", quiet ? "error" : "info", ...args], { stdio: ["ignore", "inherit", "inherit"] });
const log = (...a) => console.log(`[film ${new Date().toTimeString().slice(0, 8)}]`, ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let stopServer = () => {};   // set by ensureServer() when this script started its own server

/* ---------------- captions: drawn inside the page, in the app's own type, so they are captured with it ---------------- */
// The caption is a manual popover, re-shown on every change, so it sits in the top layer above an open receipt
// (a modal <dialog> and its dimmed backdrop), not under it. The first rule undoes the browser's popover styles.
const CAPTION_CSS = `
#film-cap { position: fixed; inset: auto; margin: 0; border: 0; padding: 0; background: transparent; color: inherit; overflow: visible;
  width: auto; height: auto; z-index: 2147483647; pointer-events: none; left: 44px; bottom: 44px; max-width: 1180px; }
#film-cap.pos-tl { top: 112px; bottom: auto; } #film-cap.pos-tr { top: 112px; bottom: auto; left: auto; right: 44px; }
#film-cap.pos-br { left: auto; right: 44px; }
#film-cap span { display: inline-block; font-family: "Archivo", "Bahnschrift", sans-serif; font-weight: 900; font-stretch: 62%;
  text-transform: uppercase; word-spacing: 0.12em; letter-spacing: 0; font-size: 66px; line-height: .98; padding: 14px 24px 10px;
  background: #0C0A08; color: #FBF5E6; box-shadow: 9px 9px 0 #FFD21F; transform-origin: 0 100%; }
#film-cap.tone-yellow span { background: #FFD21F; color: #0C0A08; box-shadow: 9px 9px 0 #0C0A08, inset 0 0 0 4px #0C0A08; }
#film-cap.tone-red span { background: #FF3D2E; color: #0C0A08; box-shadow: 9px 9px 0 #0C0A08, inset 0 0 0 4px #0C0A08; }
#film-cap.tone-paper span { background: #FBF5E6; color: #0C0A08; box-shadow: 9px 9px 0 #FF3D2E, inset 0 0 0 4px #0C0A08; }
#film-cap.in span { animation: film-cap-in 300ms cubic-bezier(0.34, 1.56, 0.64, 1) both; }
@keyframes film-cap-in { from { transform: scale(1.22) rotate(-1.5deg); opacity: 0; } to { transform: none; opacity: 1; } }
html { scrollbar-width: none; } ::-webkit-scrollbar { display: none; }
* { caret-color: transparent !important; }
`;

async function showCaption(page, c) {
  await page.evaluate(([css, c]) => {
    if (!document.getElementById("film-cap-css")) {
      const st = document.createElement("style"); st.id = "film-cap-css"; st.textContent = css; document.documentElement.appendChild(st);
    }
    let el = document.getElementById("film-cap");
    if (!el) { el = document.createElement("div"); el.id = "film-cap"; el.setAttribute("popover", "manual"); document.documentElement.appendChild(el); }
    try { if (el.matches(":popover-open")) el.hidePopover(); } catch {}
    el.className = "";
    el.innerHTML = "";
    if (!c) return;
    const s = document.createElement("span"); s.textContent = c.text; if (c.size) s.style.fontSize = c.size + "px"; if (c.fill) s.style.display = "block"; el.appendChild(s);
    el.className = `in tone-${c.tone || "ink"} pos-${c.pos || "bl"}`;
    el.style.cssText = c.style || "";
    try { el.showPopover(); } catch { el.style.display = "block"; }
  }, [CAPTION_CSS, c || null]).catch(e => log("caption failed:", e.message));
}

async function act(page, a) {
  try {
    switch (a.do) {
      case "click": {
        const loc = page.locator(a.sel);
        const n = await loc.count();
        const el = a.nth === "last" ? loc.nth(n - 1) : loc.nth(a.nth || 0);
        await el.click({ timeout: 3000, noWaitAfter: true });
        break;
      }
      case "key": await page.keyboard.press(a.key); break;
      case "type": await page.locator(a.sel).first().pressSequentially(a.text, { delay: a.delay || 70, timeout: 5000 }); break;
      case "jsclick": await page.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error("no " + sel); e.click(); }, a.sel); break;
      case "scroll": await page.evaluate(([y, smooth]) => window.scrollBy({ top: y, behavior: smooth ? "smooth" : "instant" }), [a.y, a.smooth !== false]); break;
      case "scrollTo": await page.evaluate(([sel, off, smooth]) => { const e = document.querySelector(sel); if (e) window.scrollTo({ top: e.getBoundingClientRect().top + scrollY - (off || 0), behavior: smooth ? "smooth" : "instant" }); }, [a.sel, a.offset || 0, a.smooth !== false]); break;
      case "eval": await page.evaluate(a.js); break;
      case "goto": await page.goto(BASE + a.url); break;
      default: log("unknown action", a.do);
    }
  } catch (e) { log(`action ${a.do} ${a.sel || a.key || ""} failed: ${e.message.split("\n")[0]}`); }
}

/* ---------------- capture one shot with the DevTools screencast (full-quality JPEG frames, timed) ---------------- */
async function capture(browser, shot) {
  const dir = path.join(WORK, shot.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: SCALE, reducedMotion: "no-preference" });
  // "routes": answer a request in this shot's browser only (e.g. api/me signed out, as on the public site)
  for (const r of shot.routes || []) await ctx.route(r.url, route => route.fulfill({ status: r.status || 200, contentType: "application/json", body: JSON.stringify(r.json) }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  // Load once first (warm caches, fonts), then load the real URL so its entrance plays on camera.
  if (shot.warm !== false) { await page.goto(BASE + shot.url, { waitUntil: "load" }); await sleep(1200); await page.goto("about:blank"); }
  for (const a of shot.pre || []) await act(page, a);
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  let n = 0, t0 = null;
  cdp.on("Page.screencastFrame", async f => {
    const now = Date.now() / 1000;
    if (t0 !== null) {
      const file = `f${String(n++).padStart(5, "0")}.jpg`;
      fs.writeFileSync(path.join(dir, file), Buffer.from(f.data, "base64"));
      frames.push({ file, t: now - t0 });
    }
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: Math.round(VW * SCALE), maxHeight: Math.round(VH * SCALE), everyNthFrame: 1 });
  const nav = page.goto(BASE + shot.url, { waitUntil: "commit" });
  t0 = Date.now() / 1000;
  await nav;
  // A timeline of actions and captions, relative to t0.
  const events = [];
  for (const a of shot.actions || []) events.push({ at: a.at, run: () => act(page, a) });
  for (const c of shot.captions || []) {
    events.push({ at: c.at, run: () => showCaption(page, c) });
    if (c.to) events.push({ at: c.to, run: () => showCaption(page, null) });
  }
  events.sort((a, b) => a.at - b.at);
  for (const e of events) {
    const wait = e.at * 1000 - (Date.now() - t0 * 1000);
    if (wait > 0) await sleep(wait);
    await e.run();
  }
  const left = shot.record * 1000 - (Date.now() - t0 * 1000);
  if (left > 0) await sleep(left);
  await cdp.send("Page.stopScreencast");
  await sleep(150);
  fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify({ frames, errors, url: shot.url }, null, 1));
  const gaps = frames.slice(1).map((f, i) => f.t - frames[i].t);
  log(`${shot.id}: ${frames.length} frames over ${shot.record}s (longest gap ${Math.max(0, ...gaps).toFixed(2)}s)${errors.length ? "; page errors: " + errors.join(" | ") : ""}`);
  await ctx.close();
}

/* ---------------- cut: keep ranges of one shot -> a constant 30 fps clip ---------------- */
function keepOf(shot) { return shot.keep || [[shot.trim ?? 0.3, shot.record]]; }

function cut(shot) {
  const dir = path.join(WORK, shot.id);
  const { frames } = JSON.parse(fs.readFileSync(path.join(dir, "frames.json"), "utf8"));
  if (!frames.length) throw new Error(`${shot.id}: no frames captured`);
  const lines = [];
  let total = 0;
  for (const [a, b] of keepOf(shot)) {
    // the frame on screen at time a, then every frame up to b
    let i = 0;
    while (i + 1 < frames.length && frames[i + 1].t <= a) i++;
    let t = a;
    for (; i < frames.length && t < b; i++) {
      const end = Math.min(b, i + 1 < frames.length ? frames[i + 1].t : b);
      const d = end - t;
      if (d > 0.0005) { lines.push(`file '${path.join(dir, frames[i].file).replace(/\\/g, "/")}'`, `duration ${d.toFixed(4)}`); total += d; }
      t = end;
    }
    if (t < b) { lines.push(`file '${path.join(dir, frames[frames.length - 1].file).replace(/\\/g, "/")}'`, `duration ${(b - t).toFixed(4)}`); total += b - t; }
  }
  lines.push(lines[lines.length - 2]); // concat demuxer: repeat the last file so its duration counts
  const list = path.join(dir, "list.txt");
  fs.writeFileSync(list, "ffconcat version 1.0\n" + lines.join("\n") + "\n");
  const clip = path.join(WORK, `clip_${shot.id}.mp4`);
  const frames30 = Math.round(total * FPS);
  ff(["-f", "concat", "-safe", "0", "-i", list, "-vf", `fps=${FPS},scale=1920:1080:flags=lanczos,setsar=1,format=yuv420p`,
    "-frames:v", String(frames30), "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-r", String(FPS), clip]);
  return { clip, dur: frames30 / FPS };
}

// shot-time -> film-time, through the keep ranges (null if that moment was cut)
function mapTime(shot, offset, t) {
  let acc = 0;
  for (const [a, b] of keepOf(shot)) {
    if (t >= a && t <= b) return offset + acc + (t - a);
    acc += b - a;
  }
  return null;
}

/* ---------------- main ---------------- */
const only = opt("--only");
const reuse = flag("--reuse") || !!only;
const shots = board.shots.filter(s => !s.off);

const need = shots.filter(s => !(reuse && fs.existsSync(path.join(WORK, s.id, "frames.json"))) || s.id === only);
if (need.length) {
  await ensureServer();
  const browser = await chromium.launch({ channel: "chrome", headless: true,
    args: ["--hide-scrollbars", "--force-color-profile=srgb", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--autoplay-policy=no-user-gesture-required"] });
  for (const s of need) { log(`capturing ${s.id}  ${s.url}`); await capture(browser, s); }
  await browser.close();
}

log("cutting");
let offset = 0;
const placed = [];
const hits = [];
for (const s of shots) {
  const { clip, dur } = cut(s);
  placed.push({ id: s.id, clip, start: offset, dur });
  // every cut (a new shot, or a jump inside one) gets a short till tick, unless the shot opts out
  if (s.cutTick !== false) { let acc = 0; keepOf(s).forEach(([ka, kb], k) => { if (offset + acc > 0) hits.push({ sound: "tick", at: offset + acc, gain: 0.8 }); acc += kb - ka; }); }
  for (const h of s.hits || []) { const t = mapTime(s, offset, h.at); if (t !== null) hits.push({ ...h, at: t }); }
  for (const c of s.captions || []) if (!c.silent) { const t = mapTime(s, offset, c.at); if (t !== null) hits.push({ sound: "tick", at: t + 0.02, gain: 0.6 }); }
  offset += dur;
}
const total = offset;
log(`film is ${total.toFixed(2)} s, ${shots.length} shots`);

// picture
const listV = path.join(WORK, "clips.txt");
fs.writeFileSync(listV, placed.map(p => `file '${p.clip.replace(/\\/g, "/")}'`).join("\n") + "\n");
const picture = path.join(WORK, "picture.mp4");
ff(["-f", "concat", "-safe", "0", "-i", listV, "-c", "copy", picture]);

// sound: a bed plus hits, synthesised (sound.mjs), then loudness-normalised to about -16 LUFS
const wavRaw = path.join(WORK, "sound_raw.wav");
synth({ duration: total, hits, bed: board.sound || {}, out: wavRaw, cuts: placed.map(p => p.start) });
const wav = path.join(WORK, "sound.wav");
// EQ before loudness: cut the sub rumble laptop speakers cannot play (it only ate headroom), lift the clicks a little
const EQ = "highpass=f=80:poles=2,equalizer=f=110:t=q:w=1:g=-3,equalizer=f=2600:t=q:w=1:g=3";
let ln = null;
{
  const r = stderrOf(["-hide_banner", "-i", wavRaw, "-af", `${EQ},loudnorm=I=-16:TP=-2:LRA=11:print_format=json`, "-f", "null", "-"]);
  const m = r.match(/\{[\s\S]*?\}/g); ln = m ? JSON.parse(m[m.length - 1]) : null;
  if (ln) log(`sound before normalising: ${ln.input_i} LUFS, true peak ${ln.input_tp} dBTP`);
}
const lnf = ln ? `loudnorm=I=-16:TP=-2:LRA=11:measured_I=${ln.input_i}:measured_TP=${ln.input_tp}:measured_LRA=${ln.input_lra}:measured_thresh=${ln.input_thresh}:offset=${ln.target_offset}:linear=true` : "loudnorm=I=-16:TP=-2:LRA=11";
ff(["-i", wavRaw, "-af", `${EQ},${lnf},aresample=48000`, "-ar", "48000", "-ac", "2", wav]);

// final MP4
const mp4 = path.join(OUTDIR, board.film || "evenkeel_demo.mp4");
ff(["-i", picture, "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "slow", "-crf", String(board.crf || 18), "-pix_fmt", "yuv420p",
  "-r", String(FPS), "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", mp4]);
log("wrote", mp4);

// GIFs
for (const g of board.gifs || []) {
  const p = placed.find(x => x.id === g.shot);
  const s = shots.find(x => x.id === g.shot);
  if (!p) { log(`gif ${g.name}: shot ${g.shot} not in film`); continue; }
  const from = mapTime(s, p.start, g.from) ?? p.start, to = mapTime(s, p.start, g.to) ?? p.start + p.dur;
  const out = path.join(OUTDIR, g.name);
  const fps = g.fps || 12, w = g.width || 800;
  ff(["-ss", from.toFixed(3), "-t", (to - from).toFixed(3), "-i", picture, "-vf",
    `fps=${fps},scale=${w}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${g.colors || 128}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
    "-loop", "0", out]);
  log(`wrote ${out} (${(fs.statSync(out).size / 1e6).toFixed(2)} MB)`);
}

// check frames: one every 5 s
const fdir = path.join(OUTDIR, "frames");
fs.rmSync(fdir, { recursive: true, force: true });
fs.mkdirSync(fdir, { recursive: true });
ff(["-i", mp4, "-vf", "fps=1/5,scale=960:-1", path.join(fdir, "t%03d.jpg")]);
fs.writeFileSync(path.join(WORK, "timeline.json"), JSON.stringify({ total, placed: placed.map(({ id, start, dur }) => ({ id, start, dur })), hits }, null, 1));
log(`done: ${total.toFixed(1)} s, ${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB; check frames in ${fdir}`);
stopServer();
process.exit(0);

function stderrOf(args) {
  return String(spawnSync("ffmpeg", args, { encoding: "utf8" }).stderr || "");
}

// Use the server at BASE if one answers; otherwise start our own copy (no sync, its own port) and stop it on exit.
async function ensureServer() {
  const up = () => fetch(BASE + "/").then(r => r.ok).catch(() => false);
  if (await up()) return;
  const port = new URL(BASE).port || "8791";
  const py = process.env.PYTHON || ["E:/sensorbio/research/venv/Scripts/python.exe"].find(p => fs.existsSync(p)) || "python";
  log(`starting our own server: ${py} webapp/server.py --port ${port} --no-sync`);
  const srv = spawn(py, [path.join(REPO, "webapp/server.py"), "--port", port, "--no-sync"], { cwd: REPO, stdio: "ignore" });
  const stop = () => { try { srv.kill(); } catch {} };
  srv.unref();
  stopServer = stop;
  process.on("exit", stop); process.on("SIGINT", () => { stop(); process.exit(130); });
  for (let i = 0; i < 50; i++) { if (await up()) return; await sleep(200); }
  console.error(`No Even Keel server at ${BASE}, and starting one failed.`); process.exit(1);
}
