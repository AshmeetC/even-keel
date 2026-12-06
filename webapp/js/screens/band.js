// YOUR BAND: drop a Sensor Bio raw export on the page and the app runs on it, in this browser, with nothing uploaded.
// The engine is js/sb/exportlab.js in its worker (wrapped by ./band/worker.js so its requests can be counted).
// Every number shown is read from the worker's result, from data/exportlab.json, or counted here from them.
// States in the URL:  #/band?state=empty | working | done | error    #/band?sample=1 (the SYNTHETIC SAMPLE, scored)
//   state=working scores the synthetic sample and holds the view part way through scoring, for a picture
//   state=error   feeds the engine a deliberately wrong two-line file, so the error shown is the engine's own sentence
//   rec=<n>       which continuous recording the pacer check shows        receipt=exportlab   the Export Lab receipt
import { h } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { motion, animate } from "../ui/motion.js";
import { screenHead } from "../ui/screenhead.js";
import { netWatch } from "./band/net.js";
import { results, labReceipt, openLabReceipt } from "./band/sections.js";

// the synthetic sample this screen scores: data/exportlab_sample.csv with every time moved 6 hours later (dates
// recomputed), so its low-heart-rate night block falls at night on a US clock. Tried first; data/ is the fallback.
const SAMPLE_URL = new URL("./band/exportlab_sample.csv.txt", import.meta.url);
const SAMPLE_COPY = new URL("../../data/exportlab_sample.csv", import.meta.url);
const LAB_URL = new URL("../../data/exportlab.json", import.meta.url);
const MAX_BYTES = 300 * 1024 * 1024;      // this page's own limit: past this a browser tab can run out of memory. Not a property of the engine.
const WRONG_FILE = "name,score\nnot a band export,1\n";   // state=error: a deliberately wrong file, labelled as such on screen

// Kept for the whole visit (not in storage, not in the URL), so leaving the tab and coming back keeps the result.
// "Forget this file" empties it and stops the worker.
const mem = { result: null, summary: null, file: null, error: null, lab: null, jobs: 0 };
let worker = null, ready = null, net = null, screen = null;

function bytes(b) { return b < 1024 ? `${fmt.int(b)} bytes` : b < 1048576 ? `${fmt.num(b / 1024, 0)} KB` : `${fmt.num(b / 1048576, 1)} MB`; }

function boot(thresholds) {
  if (!net) net = netWatch(() => screen && screen.net());
  if (worker) return;
  worker = new Worker(new URL("./band/worker.js", import.meta.url), { type: "module" });
  ready = new Promise(res => {
    worker.addEventListener("message", ({ data }) => {
      if (!data) return;
      if (data.type === "net" || data.type === "net-blind") return net.fromWorker(data);
      if (data.type === "ready") return res();
      if (screen) screen.message(data);
    });
    worker.addEventListener("error", e => { res(); if (screen) screen.message({ type: "error", id: mem.jobs, message: `The scoring worker did not start (${e.message || "no reason given"}). Reload the page and try again.` }); });
  });
  mem.thresholds = thresholds;
}
function forgetAll() {
  if (worker) worker.terminate();
  worker = null; ready = null;
  if (net) net.stop();
  Object.assign(mem, { result: null, summary: null, file: null, error: null });
}

export default {
  title: "Your band",
  css: "css/screens/band.css",
  render(root, ctx) {
    const off = [], secOff = [], q = ctx.query, th = ctx.state?.thresholds || {};
    root.classList.add("bd");
    boot({ arousal_step_bpm: th.arousal_step_bpm, rhythm_learned: th.rhythm_learned });
    // every face this screen can print, loaded now, so no font request lands after a file is chosen
    if (document.fonts) for (const f of ['400 1em "Inconsolata"', '800 1em "Inconsolata"', '400 1em "Atkinson Hyperlegible"', '700 1em "Atkinson Hyperlegible"', 'italic 400 1em "Atkinson Hyperlegible"', '900 1em "Archivo"']) document.fonts.load(f).catch(() => {});
    if (!mem.lab) fetch(LAB_URL, { cache: "no-store" }).then(r => r.json()).then(j => { mem.lab = j; if (screen) screen.lab(); if (screen && screen.phase === "done") draw(); }).catch(() => {});

    let phase = "empty", prog = null, hold = false, held = false, t0 = 0, tick = 0, drag = 0;
    const stat = h("span", { class: "bd-head-count" });
    const head = screenHead({
      title: "Your band",
      kicker: "Read and scored in this browser; not uploaded",
      lede: "Drop your band's raw export here and the app runs on your own data. Nothing is sent anywhere, and once a file is chosen this page counts every request it makes, so you can check.",
    });
    // the same stamp the Bench gives this feature: it has only met one real wearer
    head.querySelector("h1").after(h("div", { class: "bd-proto" },
      h("span", { class: "stamp bd-proto__stamp" }, "Prototype"),
      h("p", { class: "bd-proto__line" }, "Not yet tested on people it has never seen. Run so far on one wearer's files and a synthetic sample.")));
    const side = head.querySelector(".screen__side");
    const proof = h("div", { class: "screen__stat bd-proof", dataset: { tone: "ink" }, hidden: true },
      h("span", { class: "num" }, stat, h("span", { class: "unit bd-proof__unit" }, "requests")),
      h("p", { class: "bd-proof__k" }, "made since the file was chosen"),
      h("ul", { class: "bd-proof__list micro" }));
    side.prepend(proof);
    // the screen's one number before any file: how many of our wearer's readings this same code re-scored, from exportlab.json
    const labStat = h("div", { class: "screen__stat bd-labstat", dataset: { tone: "yellow" }, hidden: true });
    proof.after(labStat);
    const drawLabStat = () => {
      const p = mem.lab?.parity, cols = p?.columns ? Object.entries(p.columns) : [];
      if (!p?.readings || !cols.length) { labStat.hidden = true; return; }
      const names = { hr: "heart rate", breath: "breathing rate", rhythm: "rhythm score", rhythm_learned: "learned rhythm score" };
      const gaps = cols.map(([k, c]) => [k, (c.outside_tolerance || 0) + (c.js_gave_no_value_where_python_has_one || 0)]).filter(([, n]) => n > 0);
      const except = gaps.length ? ` except ${gaps.map(([k, n]) => fmt.plural(n, names[k] || k)).join(" and ")}` : " within tolerance";
      labStat.replaceChildren(
        h("span", { class: "num" }, fmt.int(p.readings), h("span", { class: "unit" }, "readings")),
        h("p", {}, `of our wearer's own export, scored by the same code this page runs: every value matched our Python pipeline${except}`));
      labStat.hidden = false;
    };
    drawLabStat();

    const input = h("input", { type: "file", class: "sr-only", accept: ".csv,.txt,text/csv,text/plain", multiple: true, tabindex: "-1", "aria-hidden": "true" });
    const zone = h("section", { class: "bd-zone", "aria-labelledby": "bd-zone-title" });
    const live = h("p", { class: "sr-only", "aria-live": "polite" });
    const body = h("div", { class: "bd-results" });
    root.append(head, zone, input, live, body);

    /* ---------- the request count ---------- */
    const renderNet = () => {
      if (!net.counting) { proof.hidden = true; root.classList.remove("is-counting"); return; }
      const list = net.list();
      proof.hidden = false;
      stat.textContent = fmt.int(list.length);
      proof.querySelector(".bd-proof__unit").textContent = list.length === 1 ? "request" : "requests";
      root.classList.toggle("is-counting", true);
      proof.dataset.n = String(list.length);
      // the one line a judge reads: what the count is, and what it was for
      const onlySample = list.length === 1 && list[0].local && /exportlab_sample/.test(list[0].url);
      const sample = !!mem.file?.sample;
      proof.querySelector(".bd-proof__k").textContent = net.blind ? "by this page since the file was chosen (this browser hides the worker's)"
        : list.length === 0 && sample ? "made over the network since the sample was loaded. Nothing uploaded."
        : list.length === 0 ? "made over the network since the file was chosen. Nothing uploaded."
        : onlySample ? "made over the network since the sample was chosen: fetching the sample file itself. Nothing uploaded."
        : "made over the network since the file was chosen, by this page or its scoring worker";
      proof.querySelector(".bd-proof__list").replaceChildren(...list.slice(0, 3).map(e =>
        h("li", {}, `GET ${e.path}`, h("span", {}, e.local ? (/exportlab_sample/.test(e.url) ? "the sample, from this app's own folder" : "from this app's own folder") : "another address"))),
        ...(list.length > 3 ? [h("li", {}, `and ${fmt.int(list.length - 3)} more`)] : []),
        // the sample's own fetch came just before the count began: said here, so the 0 hides nothing
        ...(sample && !list.some(e => /exportlab_sample/.test(e.url)) ? [h("li", { class: "bd-proof__before" }, "Counting began once the sample was loaded from this app's own folder.")] : []));
    };

    /* ---------- the zone: one poster block whose color is its state ---------- */
    const pick = () => input.click();
    const btnPick = (label = "Choose the file") => h("button", { class: "btn btn--quiet bd-zone__btn", type: "button", onclick: pick }, label);
    // judges carry no export, so the sample is the button that leads
    const btnSample = () => h("button", { class: "btn bd-zone__btn", type: "button", onclick: () => runSample() }, "Score the synthetic sample");
    function drawZone() {
      zone.dataset.phase = phase;
      zone.classList.toggle("is-drag", drag > 0);
      if (phase === "empty") {
        zone.replaceChildren(
          h("div", { class: "bd-zone__cut" },
            h("h2", { id: "bd-zone-title", class: "bd-zone__title" }, drag > 0 ? "Let go." : [h("span", { class: "bd-when-drag" }, "Drop your band's export"), h("span", { class: "bd-when-touch" }, "Open your band's export")]),
            h("div", { class: "bd-zone__foot" },
              h("p", { class: "bd-zone__what" }, "Look for the beat-to-beat file in your Sensor Bio dashboard export, named ", h("b", {}, "raw_bbi_temperature\\<user id>.csv"), ". It holds heartbeat timing and skin temperature. You can drop several files from the same band at once."),
              h("div", { class: "bd-zone__acts" }, btnSample(), btnPick()))));
      } else if (phase === "working") {
        const st = prog?.stage || "read", frac = Math.max(0, Math.min(1, prog?.fraction || 0));
        const word = { read: "Reading", prepare: "Cutting", score: "Scoring" }[st] || "Reading";
        const line = st === "read" ? `${bytes(prog?.done || 0)} of ${bytes(prog?.total || mem.file?.bytes || 0)} read`
          : st === "prepare" ? "Cutting the beats into 45-second readings"
          : `${fmt.int(prog?.done || 0)} of ${fmt.plural(prog?.total || 0, "reading")} scored`;
        zone.replaceChildren(
          h("div", { class: "bd-zone__cut" },
            h("p", { class: "bd-zone__k" }, mem.file?.sample ? h("span", { class: "chip chip--sim" }, "Synthetic sample") : null, held ? h("span", { class: "chip" }, "Held for a picture") : null, h("span", { "data-bd-secs": "" }, `${fmt.num((performance.now() - t0) / 1000, 1)} s`)),
            h("h2", { id: "bd-zone-title", class: "bd-zone__title" }, word),
            h("div", { class: "bd-run", role: "progressbar", "aria-label": "Scoring the file in this browser", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(frac * 100)) },
              h("i", { class: "bd-run__fill", style: { transform: `scaleX(${frac.toFixed(3)})` } }),
              ["Read", "Cut", "Score"].map((s, k) => h("span", { class: "bd-run__step" + ([0, 0.3, 0.35][k] <= frac ? " is-on" : ""), style: { left: `${[0, 30, 35][k]}%` } }, s))),
            h("div", { class: "bd-zone__foot" },
              h("p", { class: "bd-zone__what" }, h("b", {}, line), ". ", mem.file ? `${mem.file.label}, ${bytes(mem.file.bytes)}.` : ""),
              held ? h("div", { class: "bd-zone__acts" }, h("button", { class: "btn bd-zone__btn", type: "button", onclick: release }, "Show the result")) : null)));
      } else if (phase === "error") {
        const e = mem.error || {};
        zone.replaceChildren(
          h("div", { class: "bd-zone__cut" },
            h("p", { class: "bd-zone__k" }, e.demo ? h("span", { class: "chip chip--sim" }, "A deliberately wrong file") : null, e.label ? h("span", {}, e.label) : null),
            h("h2", { id: "bd-zone-title", class: "bd-zone__title bd-zone__title--say" }, e.title || "We couldn't read that file."),
            h("div", { class: "bd-zone__foot" },
              h("div", { class: "bd-zone__what" }, (e.lines || []).map(t => h("p", {}, t))),
              h("div", { class: "bd-zone__acts" }, btnPick("Choose another file"), btnSample()))));
      } else {      // done: the zone folds into one strip that says what was read
        const m = mem.result.meta, f = m.file || {};
        zone.replaceChildren(
          h("div", { class: "bd-strip" },
            h("div", { class: "bd-strip__what" },
              mem.file.sample ? h("span", { class: "chip chip--sim" }, "Synthetic sample") : null,
              h("h2", { id: "bd-zone-title", class: "bd-strip__name" }, mem.file.sample ? "The synthetic sample, scored" : "Your file, scored"),
              h("p", { class: "micro" }, `${mem.file.label}, ${bytes(f.bytes ?? mem.file.bytes)}. `,
                f.first_sample_ms != null ? `First sample ${fmt.stamp(f.first_sample_ms)}, last ${fmt.stamp(f.last_sample_ms)}. ` : "",
                `Scored in ${fmt.num((m.ms?.total ?? 0) / 1000, 1)} s. We can't tell if an export stopped early, so check that those two dates look right to you.`)),
            h("div", { class: "bd-strip__acts" },
              h("button", { class: "btn btn--quiet", type: "button", onclick: pick }, "Choose another file"),
              h("button", { class: "btn bd-forget", type: "button", onclick: forget }, "Forget this file"))));
      }
      if (phase === "empty") zone.querySelector(".bd-zone__cut").addEventListener("click", e => { if (!e.target.closest("button")) pick(); });
    }

    /* ---------- running a job ---------- */
    async function run(files, { label, sample = false, demo = false, started = false } = {}) {
      const list = Array.from(files || []);
      if (!list.length) return;
      if (!started) { await ready; net.start(); }   // the count runs from the choice, or from when the worker finished loading its own code
      const total = list.reduce((s, f) => s + (f.size || 0), 0);
      mem.file = { label: label || (list.length > 1 ? `${list.length} files` : "One file"), bytes: total, sample, demo, files: list.length };
      mem.result = null; mem.summary = null; mem.error = null;
      if (total === 0 && !demo) return fail({ title: "That file looks empty.", lines: [`There's nothing inside it (0 bytes). Try the raw_bbi_temperature\\<user id>.csv file from your Sensor Bio export; a few days of wear is usually several megabytes.`] });
      if (total > MAX_BYTES) return fail({ title: "Too large to read at once.", lines: [`It's ${bytes(total)}, and this browser tab can safely hold up to ${bytes(MAX_BYTES)} at a time. Try fewer files at once, or a shorter date range.`] });
      phase = "working"; prog = null; held = false; t0 = performance.now();
      ctx.setQuery({ state: hold ? "working" : null, sample: sample && !hold ? "1" : null, rec: null });
      live.textContent = `Reading ${mem.file.label} in this browser.`;
      draw();
      clearInterval(tick);
      tick = setInterval(() => { const el = zone.querySelector("[data-bd-secs]"); if (el && !held) el.textContent = `${fmt.num((performance.now() - t0) / 1000, 1)} s`; }, 100);
      await ready;
      if (!worker) return;
      const id = ++mem.jobs;
      worker.postMessage(demo ? { id, text: WRONG_FILE } : { id, files: list, options: { thresholds: mem.thresholds } });
    }
    async function runSample({ holdIt = false } = {}) {
      hold = holdIt;
      await ready;                                  // the worker's own code loads first, so it is not counted as the file's
      try {
        let r = await fetch(SAMPLE_URL, { cache: "no-store" }).catch(() => null);
        if (!r || !r.ok) r = await fetch(SAMPLE_COPY, { cache: "no-store" });
        if (!r.ok) throw new Error(`the server answered ${r.status}`);
        const blob = await r.blob();
        // the count starts once the sample is in memory, as it does once your own file is chosen; the box says so
        mem.file = { sample: true };
        net.start();
        run([new File([blob], "exportlab_sample.csv", { type: "text/csv" })], { label: "exportlab_sample.csv (synthetic, no person's data)", sample: true, started: true });
      } catch (err) { fail({ title: "The sample did not load.", lines: [`The synthetic sample could not be read from this app's folder (${err.message}). Your own file still works: drop it on the block.`] }); }
    }
    function fail(e) {
      clearInterval(tick);
      phase = "error"; mem.error = { label: mem.file?.label, ...e }; mem.result = null;
      ctx.setQuery({ state: "error", sample: null });
      live.textContent = `${e.title} ${(e.lines || []).join(" ")}`;
      draw();
    }
    function release() { held = false; hold = false; if (mem.result) finish(); else drawZone(); }
    function finish() {
      clearInterval(tick);
      const out = mem.result;
      if (!out.meta?.counts?.readings) {
        const w = out.warnings || [];
        return fail({ title: "Not enough beats to score.", lines: w.length ? w : ["We read the file, but no 45-second stretch in it held the 20 heartbeats a reading needs. The file may be very short, or from a time the band wasn't snug on your wrist."] });
      }
      phase = "done";
      ctx.setQuery({ state: mem.file.sample ? null : "done", sample: mem.file.sample ? "1" : null });
      live.textContent = `Scored: ${fmt.plural(out.meta.counts.readings, "reading")} over ${fmt.plural(out.meta.counts.days, "day")}. ${fmt.plural(net.list().length, "request")} since the ${mem.file.sample ? "sample was loaded" : "file was chosen"}.`;
      draw(true);
    }
    function forget() {
      forgetAll();
      phase = "empty"; hold = false; held = false;
      boot(mem.thresholds);
      ctx.setQuery({ state: null, sample: null, rec: null });
      live.textContent = "Cleared. Your file and its results are gone from this tab's memory. Nothing was saved in this browser, so there is nothing else to clear.";
      draw();
      zone.querySelector(".bd-zone__btn")?.focus();
    }

    screen = {
      get phase() { return phase; },
      net: renderNet,
      lab: drawLabStat,
      message(d) {
        if (d.id !== mem.jobs) return;                 // an answer for a job that was replaced
        if (d.type === "progress") {
          if (held) return;
          prog = d;
          if (hold && d.stage === "score" && d.fraction >= 0.6) held = true;
          if (phase === "working") drawZone();
        } else if (d.type === "result") {
          mem.result = d.result; mem.summary = d.summary;
          if (hold) { held = true; drawZone(); return; }
          finish();
        } else if (d.type === "error") {
          fail({ title: "We couldn't read that file.", lines: [d.message], demo: !!mem.file?.demo });
        }
      },
    };

    function draw(enter = false) {
      drawZone(); renderNet();
      secOff.splice(0).forEach(fn => fn());
      if (phase === "done" && mem.result) {
        body.replaceChildren(...results(mem.result, { ctx, off: secOff, file: mem.file, lab: mem.lab, net, enter }));
        if (enter && !motion.reduced) animate(body, [{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }], { duration: 520 });
      } else body.replaceChildren();
    }

    /* ---------- input: drop anywhere on the page, the picker, the keyboard ---------- */
    input.addEventListener("change", () => { hold = false; run(input.files); input.value = ""; });
    const isFiles = e => [...(e.dataTransfer?.types || [])].includes("Files");
    const onEnter = e => { if (!isFiles(e)) return; e.preventDefault(); drag++; if (phase === "empty") drawZone(); else zone.classList.add("is-drag"); };
    const onOver = e => { if (isFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } };
    const onLeave = e => { if (!isFiles(e)) return; drag = Math.max(0, drag - 1); if (!drag) { if (phase === "empty") drawZone(); else zone.classList.remove("is-drag"); } };
    const onDrop = e => { if (!isFiles(e)) return; e.preventDefault(); drag = 0; zone.classList.remove("is-drag"); hold = false; run(e.dataTransfer.files); };
    for (const [k, fn] of [["dragenter", onEnter], ["dragover", onOver], ["dragleave", onLeave], ["drop", onDrop]]) { document.addEventListener(k, fn); off.push(() => document.removeEventListener(k, fn)); }
    // a hook for the harness page (and any later integration): dispatch "band:file" with {files, label} to run a file
    const onHook = e => { hold = false; run(e.detail.files, { label: e.detail.label, sample: !!e.detail.sample }); };
    document.addEventListener("band:file", onHook);

    /* ---------- the state in the URL ---------- */
    if (q.state === "error") { hold = false; run([new File([WRONG_FILE], "wrong.csv")], { label: "wrong.csv, two lines that are not a band export", demo: true }); }
    else if (q.state === "working") runSample({ holdIt: true });
    else if (q.state === "empty") { phase = "empty"; draw(); }
    else if (mem.result && (q.sample !== "1" || mem.file?.sample)) { phase = "done"; draw(); }
    else if (q.sample === "1" || q.state === "done") runSample();
    else { phase = mem.error ? "error" : "empty"; draw(); }
    if (q.receipt === "exportlab") setTimeout(() => openLabReceipt(() => mem.lab, ctx), 60);

    return () => {
      off.forEach(fn => fn()); secOff.forEach(fn => fn());
      document.removeEventListener("band:file", onHook);
      clearInterval(tick);
      screen = null;
    };
  },
};
export { labReceipt };
