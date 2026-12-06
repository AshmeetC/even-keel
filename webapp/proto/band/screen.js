// YOUR BAND (Export Lab): drop your own Sensor Bio raw export and see your readings, read and scored in this browser.
// Structured as an Even Keel screen module ({ title, css, render(root, ctx) }) so it can be grafted straight into
// webapp/js/screens/band.js. Nothing is uploaded; the Performance API count is measured live and printed in the receipt.

import { h, s } from "../../js/ui/dom.js";
import { fmt } from "../../js/ui/format.js";
import { heat, inkOn, HEAT_DOMAIN } from "../../js/ui/heat.js";
import { thermalMap } from "../../js/ui/thermal.js";
import { scaleLinear, niceTicks, linePath, median, quantile, histogram, autosize } from "../../js/ui/chart.js";
import { reveal } from "../../js/ui/reveal.js";
import { motion, wipe } from "../../js/ui/motion.js";
import { tip } from "../../js/ui/tooltip.js";
import { pacer_for, parse_export, run_export, summarize, EXPECTED_COLUMNS } from "./lib/exportlab.js";

const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const HOUR = 3600000;
const WINDOW_H = 3;         // app rule of thumb for rhythm persistence (two above threshold within 3 h)
const GAP_H = 6;            // silent stretches of 6 h+ are cut, never bridged
const MAX_TAB_BYTES = 250 * 1024 * 1024;   // 250 MB safety limit for a single browser tab
const TEST_RATES = [5, 6, 10, 15];
const WINDOW_DAYS = 16;

const dayTime = ms => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const mmss = sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
const spanHours = hours => (hours < 1 ? `${fmt.num(hours * 60)} min` : hours < 100 ? `${fmt.num(hours, hours < 10 ? 1 : 0)} h` : `${fmt.num(hours / 24, 1)} days`);
const fmtBytes = b => (b < 1024 ? `${fmt.int(b)} B` : b < 1048576 ? `${fmt.num(b / 1024, 1)} KB` : `${fmt.num(b / 1048576, 2)} MB`);

/** Avoid echoing raw opaque user-id stems from <user id>.csv filenames. */
function safeFileLabel(files, isSynthetic) {
  if (isSynthetic) return "exportlab_sample.csv";
  if (!files || !files.length) return "export.csv";
  if (files.length > 1) return `${fmt.int(files.length)} CSV files`;
  const name = String(files[0].name || "export.csv").split(/[\\/]/).pop();
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  if (/^[0-9a-f_-]{12,}$/i.test(stem) || /^\d{6,}$/.test(stem)) return `band-export${ext || ".csv"}`;
  return name.length > 42 ? name.slice(0, 39) + "..." : name;
}

/* =====================================================================================
   PERFORMANCE API NETWORK TRACKER: honest, live, directly from window.performance
   ===================================================================================== */
function createNetTracker(onChange) {
  let bootIndex = null;
  let bootUrls = [];
  let sampleFetchCount = 0;
  let lastScoreDelta = 0;
  const obsEntries = [];

  const getAll = () => {
    try { return performance.getEntriesByType("resource"); }
    catch { return obsEntries.slice(); }
  };

  let po = null;
  if (typeof PerformanceObserver !== "undefined") {
    try {
      po = new PerformanceObserver(list => {
        for (const e of list.getEntries()) obsEntries.push(e);
        emit();
      });
      po.observe({ type: "resource", buffered: true });
    } catch { po = null; }
  }

  function snapshot() {
    const all = getAll();
    const ready = bootIndex !== null;
    const after = ready ? all.slice(bootIndex) : [];
    const external = all.filter(e => {
      try { return new URL(e.name, location.href).origin !== location.origin; }
      catch { return false; }
    });
    const isSampleUrl = e => /exportlab_sample\.csv/i.test(e.name);
    const allSampleFetches = all.filter(isSampleUrl).length;
    const afterNonSample = after.filter(e => !isSampleUrl(e));
    return {
      ready,
      total: all.length,
      bootCount: ready ? all.slice(0, bootIndex).filter(e => !isSampleUrl(e)).length : all.filter(e => !isSampleUrl(e)).length,
      afterLoad: after.length,
      afterNonSample: afterNonSample.length,
      sampleFetches: Math.max(after.length - afterNonSample.length, allSampleFetches),
      sampleFetchCount,
      duringScore: lastScoreDelta,
      externalCount: external.length,
      afterEntries: after.map(e => ({
        name: shortUrl(e.name),
        initiator: e.initiatorType || "other",
        status: typeof e.responseStatus === "number" ? e.responseStatus : null,
        ms: Math.round(e.duration || 0),
      })),
      bootUrls,
    };
  }

  function shortUrl(u) {
    try {
      const p = new URL(u, location.href);
      return p.origin === location.origin ? p.pathname + p.search : p.href;
    } catch { return String(u); }
  }

  function emit() { if (onChange) onChange(snapshot()); }

  return {
    markReady() {
      const all = getAll();
      bootIndex = all.length;
      bootUrls = all.map(e => shortUrl(e.name));
      emit();
    },
    markSampleFetch() { sampleFetchCount++; emit(); },
    refresh() { emit(); },
    beginScore() { return getAll().length; },
    endScore(beforeCount) {
      lastScoreDelta = Math.max(0, getAll().length - beforeCount);
      emit();
      setTimeout(emit, 80);
      return lastScoreDelta;
    },
    snapshot,
    destroy() { if (po) try { po.disconnect(); } catch {} },
  };
}

/* =====================================================================================
   HOSTILE-FILE PREFLIGHT: catches empty, huge, zip, and binary files before OOM
   ===================================================================================== */
async function preflightFiles(files) {
  const list = Array.from(files || []);
  if (!list.length) return { ok: false, emptyList: true };
  const totalBytes = list.reduce((s, f) => s + (f.size || 0), 0);
  const label = safeFileLabel(list, false);

  if (totalBytes === 0) {
    return {
      ok: false,
      title: "This file is empty",
      message: "The file contains 0 bytes and no heartbeat intervals. Choose a Sensor Bio raw_bbi_temperature\\<user id>.csv file that has data.",
      facts: [`File: ${label}`, "Size: 0 B"],
    };
  }
  if (totalBytes > MAX_TAB_BYTES) {
    return {
      ok: false,
      title: "Too large for one browser tab",
      message: `This selection is ${fmtBytes(totalBytes)}, above the ${fmtBytes(MAX_TAB_BYTES)} safety cap for scoring inside one browser tab. Drop one export CSV at a time, or split by date.`,
      facts: [`Selection: ${label}`, `Total size: ${fmtBytes(totalBytes)}`, `Limit: ${fmtBytes(MAX_TAB_BYTES)}`],
    };
  }

  for (const f of list) {
    if (f.size === 0) continue;
    const headLen = Math.min(f.size, 65536);
    const buf = await f.slice(0, headLen).arrayBuffer();
    const u = new Uint8Array(buf);

    // ZIP header (PK\x03\x04 or empty archive PK\x05\x06)
    if (u.length >= 4 && u[0] === 0x50 && u[1] === 0x4b && (u[2] === 0x03 || u[2] === 0x05)) {
      return {
        ok: false,
        title: "Unzip the export first",
        message: "This is a zip file. Unzip the Sensor Bio export archive first, then drop raw_bbi_temperature\\<user id>.csv from inside it.",
        facts: [`File: ${safeFileLabel([f], false)}`, `Size: ${fmtBytes(f.size)}`, "Detected: ZIP archive header (PK)"],
      };
    }

    // Known non-text binary magic signatures
    const magic = detectBinaryMagic(u);
    if (magic) {
      return {
        ok: false,
        title: "Wrong file format",
        message: `This looks like a ${magic} file, not a Sensor Bio CSV export. Expected raw_bbi_temperature\\<user id>.csv with columns ${EXPECTED_COLUMNS.join(", ")}.`,
        facts: [`File: ${safeFileLabel([f], false)}`, `Size: ${fmtBytes(f.size)}`, `Detected: ${magic}`],
      };
    }

    // NUL bytes without UTF-16 BOM -> binary blob
    const isUtf16Bom = u.length >= 2 && ((u[0] === 0xff && u[1] === 0xfe) || (u[0] === 0xfe && u[1] === 0xff));
    if (!isUtf16Bom) {
      let nuls = 0, nl = 0;
      for (let i = 0; i < u.length; i++) {
        if (u[i] === 0) nuls++;
        if (u[i] === 10 || u[i] === 13) nl++;
      }
      if (nuls > 4) {
        return {
          ok: false,
          title: "Binary file, not a CSV export",
          message: `This file contains binary data (NUL bytes) rather than UTF-8 CSV text. Drop raw_bbi_temperature\\<user id>.csv with columns ${EXPECTED_COLUMNS.join(", ")}.`,
          facts: [`File: ${safeFileLabel([f], false)}`, `Size: ${fmtBytes(f.size)}`],
        };
      }
      if (f.size > 2 * 1024 * 1024 && nl === 0) {
        return {
          ok: false,
          title: "No line breaks found",
          message: `No line breaks appeared in the first 64 KB of this ${fmtBytes(f.size)} file. Expected line-by-line CSV rows with columns ${EXPECTED_COLUMNS.join(", ")}.`,
          facts: [`File: ${safeFileLabel([f], false)}`, `Size: ${fmtBytes(f.size)}`],
        };
      }
    }
  }
  return { ok: true, files: list, totalBytes, label };
}

function detectBinaryMagic(u) {
  if (u.length < 4) return null;
  if (u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) return "PNG image";
  if (u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return "JPEG image";
  if (u[0] === 0x47 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x38) return "GIF image";
  if (u[0] === 0x25 && u[1] === 0x50 && u[2] === 0x44 && u[3] === 0x46) return "PDF document";
  if (u[0] === 0x1f && u[1] === 0x8b) return "gzip archive";
  if (u[0] === 0x4d && u[1] === 0x5a) return "Windows executable";
  if (u[0] === 0x7f && u[1] === 0x45 && u[2] === 0x4c && u[3] === 0x46) return "binary executable";
  if (u.length >= 12 && u[4] === 0x66 && u[5] === 0x74 && u[6] === 0x79 && u[7] === 0x70) return "MP4/media file";
  return null;
}

/* =====================================================================================
   SCREEN FACTORY (matches Even Keel screen contract: { title, css, render(root, ctx) })
   ===================================================================================== */
export function createBandScreen(opts = {}) {
  const workerUrl = opts.workerUrl || new URL("./lib/exportlab_worker.js", import.meta.url);
  const sampleUrls = opts.sampleUrls || [
    "/data/exportlab_sample.csv",
    new URL("./exportlab_sample.csv.txt", import.meta.url).href,
    new URL("./exportlab_sample.csv", import.meta.url).href,
  ];
  const onNetUpdate = opts.onNetUpdate || null;

  return {
    title: "Your band",
    css: opts.css ?? "css/screens/band.css",
    render(root, ctx = {}) {
      const off = [];
      let destroyed = false;
      root.classList.add("bd");

      // Persistent hidden file input so any button (landing, sourcebar, error) can trigger it
      const fileInput = h("input", {
        class: "bd-drop__input",
        type: "file",
        multiple: true,
        accept: ".csv,.txt,text/csv,text/plain",
        "aria-label": "Choose one or more Sensor Bio raw export CSV files",
      });
      fileInput.addEventListener("change", () => {
        if (fileInput.files && fileInput.files.length) startFiles(fileInput.files);
        fileInput.value = "";
      });

      const body = h("div", { class: "bd-body" });
      const dragVeil = h("div", { class: "bd-dragveil", hidden: true, "aria-hidden": "true" },
        h("div", { class: "bd-dragveil__box" },
          h("p", {}, "Release to read locally"),
          h("h2", {}, "Drop your band's export"),
          h("p", {}, "Read and scored in this browser; not uploaded.")));
      root.append(fileInput, body, dragVeil);

      // View state
      let viewOff = [];
      const clearView = () => { viewOff.forEach(fn => fn()); viewOff = []; tip.hide(); };

      let mode = "landing";    // "landing" | "busy" | "result" | "error"
      let activeJobId = 0;
      let nextJobId = 1;
      let scoreBeforeNet = 0;
      let runMeta = null;      // { label, bytes, filesCount, isSynthetic, startedAt }
      let lastResult = null;   // { out, summary, meta }
      let lastError = null;    // { title, message, facts, warnings, rawMeta }
      let workerReady = false;
      let learnedReady = null;
      let pendingSample = false;

      // Live nodes that update in place when Performance API changes
      const netListeners = new Set();
      const net = createNetTracker(snap => {
        if (onNetUpdate) onNetUpdate(snap);
        for (const fn of netListeners) fn(snap);
      });
      off.push(() => net.destroy());

      // Worker setup & silent warmup so rhythm_learned.js + rhythm_model.js load BEFORE user drops a file
      let worker = null;
      let progressRefs = null;
      let elapsedTimer = 0;

      let lastSampleBlob = null;
      const runSampleInPage = async (blob) => {
        if (!blob || destroyed) return;
        activeJobId = -1;
        clearInterval(elapsedTimer);
        const t0 = Date.now();
        runMeta = { label: "exportlab_sample.csv", bytes: blob.size, filesCount: 1, isSynthetic: true, startedAt: performance.now() };
        scoreBeforeNet = net.beginScore();
        try {
          const text = await blob.text();
          const opts = { rates: [6, 10, 15] };
          if (ctx.state && ctx.state.thresholds) {
            opts.thresholds = { arousal_step_bpm: ctx.state.thresholds.arousal_step_bpm, rhythm_learned: ctx.state.thresholds.rhythm_learned };
          }
          const out = await run_export(parse_export(text), opts);
          out.meta.ms.total = Date.now() - t0;
          handleResult(out, summarize(out.readings));
        } catch (e) {
          showError({ title: "Synthetic sample failed", message: String(e && e.message || e), facts: [] });
        }
      };
      // If Chrome's stock --screenshot virtual clock is active (motion.js detects <3 frames/500ms and settles),
      // virtual timers expire before a background Worker finishes CPU work; finish ?sample=1 in-page so the picture settles.
      off.push(motion.onSettle(() => {
        if (!destroyed && mode === "busy" && runMeta && runMeta.isSynthetic && lastSampleBlob) {
          runSampleInPage(lastSampleBlob);
        }
      }));

      function spawnWorker() {
        if (worker) { try { worker.terminate(); } catch {} }
        workerReady = false;
        worker = new Worker(workerUrl, { type: "module" });
        worker.onmessage = ({ data }) => {
          if (destroyed || !data) return;
          if (data.type === "ready") {
            // Silent zero-row warmup loads rhythm_learned.js + models/rhythm_model.js during boot
            worker.postMessage({ id: 0, text: "user_id,date,ts(ns),bbiVal,temperature_degC\n" });
            return;
          }
          if (data.id === 0) {
            workerReady = true;
            learnedReady = !!(data.result && data.result.meta && data.result.meta.rhythm_learned && data.result.meta.rhythm_learned.available);
            // Allow browser PerformanceObserver microtask to register worker module loads before sealing baseline
            setTimeout(() => {
              if (destroyed) return;
              net.markReady();
              if (mode === "landing") updateLandingReady();
              if (pendingSample) { pendingSample = false; loadSyntheticSample({ auto: true }); }
            }, 30);
            return;
          }
          if (data.id !== activeJobId) return;

          if (data.type === "progress") {
            paintProgress(data);
          } else if (data.type === "result") {
            handleResult(data.result, data.summary);
          } else if (data.type === "error") {
            clearInterval(elapsedTimer);
            const duringScore = net.endScore(scoreBeforeNet);
            showError({
              title: classifyErrorTitle(data.message),
              message: data.message || "This file could not be read as a Sensor Bio raw export.",
              facts: [
                `Source: ${runMeta.label}`,
                `Size: ${fmtBytes(runMeta.bytes)}`,
                `Expected columns: ${EXPECTED_COLUMNS.join(", ")}`,
                `Network requests during read & score: ${duringScore}`,
              ],
            });
          }
        };
        worker.onerror = ev => {
          if (destroyed) return;
          clearInterval(elapsedTimer);
          const msg = (ev && ev.message) || "The background scoring worker stopped unexpectedly.";
          spawnWorker();
          if (mode === "busy") {
            showError({
              title: "Worker stopped",
              message: `${msg} A fresh local worker has been started — try a smaller export or another file.`,
              facts: runMeta ? [`Source: ${runMeta.label}`, `Size: ${fmtBytes(runMeta.bytes)}`] : [],
            });
          }
        };
      }
      spawnWorker();
      off.push(() => { clearInterval(elapsedTimer); if (worker) try { worker.terminate(); } catch {} });

      function handleResult(out, summary) {
        clearInterval(elapsedTimer);
        const duringScore = net.endScore(scoreBeforeNet);
        if (!out || !out.meta || out.meta.counts.readings === 0) {
          const f = (out && out.meta && out.meta.file) || {};
          const inp = (out && out.meta && out.meta.input) || {};
          const facts = [
            `Source: ${runMeta.label}`,
            `Size: ${fmtBytes(runMeta.bytes)}`,
            has(f.rows) ? `Data rows: ${fmt.int(f.rows)} (${fmt.int(f.beat_rows || 0)} beat rows, ${fmt.int(f.temperature_rows || 0)} temperature rows)` : null,
            has(inp.bursts_too_short) && inp.bursts_too_short > 0 ? `Bursts shorter than 20 beats: ${fmt.int(inp.bursts_too_short)}` : null,
            has(inp.bursts_impossible) && inp.bursts_impossible > 0 ? `Impossible bursts skipped: ${fmt.int(inp.bursts_impossible)}` : null,
            `Network requests during read & score: ${duringScore}`,
          ].filter(Boolean);
          showError({
            title: "0 readings could be made",
            message: (out && out.warnings && out.warnings[0]) || "No reading could be made: a reading needs at least 20 beat intervals of 300 to 2000 ms within 45 seconds.",
            facts,
            warnings: (out && out.warnings) || [],
          });
          return;
        }
        lastResult = { out, summary, meta: { ...runMeta, duringScore } };
        mode = "result";
        renderResult();
      }

      function classifyErrorTitle(msg) {
        const s = String(msg || "").toLowerCase();
        if (s.includes("zip file")) return "Unzip the export first";
        if (s.includes("time stamps") && s.includes("repeat")) return "Time stamps were rounded";
        if (s.includes("no ts(ns)")) return "Not a raw beat-interval export";
        if (s.includes("no bbival")) return "Missing beat-interval columns";
        return "Could not read this file";
      }

      /* ---------- File & Sample Runners ---------- */
      async function startFiles(fileList) {
        const check = await preflightFiles(fileList);
        if (check.emptyList) return;
        if (!check.ok) {
          showError({ title: check.title, message: check.message, facts: check.facts });
          return;
        }
        runInWorker({
          files: check.files,
          label: check.label,
          bytes: check.totalBytes,
          filesCount: check.files.length,
          isSynthetic: false,
        });
      }

      async function loadSyntheticSample({ auto = false } = {}) {
        mode = "busy";
        runMeta = { label: "exportlab_sample.csv", bytes: 0, filesCount: 1, isSynthetic: true, startedAt: performance.now() };
        renderProgress("Loading synthetic sample CSV from this local server…");
        let blob = null;
        let lastStatus = "";
        for (const url of sampleUrls) {
          try {
            net.markSampleFetch();
            const r = await fetch(url);
            if (!r.ok) { lastStatus = `${url} (${r.status})`; continue; }
            const b = await r.blob();
            const peek = await b.slice(0, 64).text();
            if (peek.trimStart().startsWith("<")) { lastStatus = `${url} returned HTML`; continue; }
            blob = b;
            net.refresh();
            break;
          } catch (e) { lastStatus = String(e && e.message || e); }
        }
        net.refresh();
        if (destroyed) return;
        if (!blob) {
          showError({
            title: "Synthetic sample did not load",
            message: `Could not load the local synthetic sample (${lastStatus || "file missing"}). Drop your own CSV export instead.`,
            facts: [`Tried: ${sampleUrls.join(", ")}`],
          });
          return;
        }
        lastSampleBlob = blob;
        if (auto && motion.frozen) {
          await runSampleInPage(blob);
          return;
        }
        const file = new File([blob], "exportlab_sample.csv", { type: "text/csv" });
        runInWorker({
          files: [file],
          label: "exportlab_sample.csv",
          bytes: file.size,
          filesCount: 1,
          isSynthetic: true,
        });
      }

      function runInWorker({ files, label, bytes, filesCount, isSynthetic }) {
        const id = nextJobId++;
        activeJobId = id;
        mode = "busy";
        runMeta = { label, bytes, filesCount, isSynthetic, startedAt: performance.now() };
        renderProgress(bytes > 15 * 1024 * 1024
          ? `Large export (${fmtBytes(bytes)}) — streaming in chunks in a background worker; this may take several seconds.`
          : "Streaming CSV rows in a background worker.");
        scoreBeforeNet = net.beginScore();
        const opts = { rates: [6, 10, 15] };
        if (ctx.state && ctx.state.thresholds) {
          opts.thresholds = {
            arousal_step_bpm: ctx.state.thresholds.arousal_step_bpm,
            rhythm_learned: ctx.state.thresholds.rhythm_learned,
          };
        }
        worker.postMessage({ id, files, options: opts });
      }

      function cancelRun() {
        activeJobId = -1;
        clearInterval(elapsedTimer);
        spawnWorker();
        if (lastResult) { mode = "result"; renderResult(); }
        else { mode = "landing"; renderLanding(); }
      }

      function showError(err) {
        lastError = err;
        mode = "error";
        renderError();
      }

      /* ---------- Global drag-and-drop (works on landing, error, AND while viewing results) ---------- */
      let dragDepth = 0;
      const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
      const onDragEnter = e => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth++;
        if (mode === "landing") {
          const dropEl = body.querySelector(".bd-drop");
          if (dropEl) dropEl.classList.add("is-over");
        } else {
          dragVeil.hidden = false;
        }
      };
      const onDragOver = e => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      };
      const onDragLeave = e => {
        if (!hasFiles(e)) return;
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) {
          const dropEl = body.querySelector(".bd-drop");
          if (dropEl) dropEl.classList.remove("is-over");
          dragVeil.hidden = true;
        }
      };
      const onDrop = e => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth = 0;
        const dropEl = body.querySelector(".bd-drop");
        if (dropEl) dropEl.classList.remove("is-over");
        dragVeil.hidden = true;
        if (e.dataTransfer.files && e.dataTransfer.files.length) startFiles(e.dataTransfer.files);
      };
      window.addEventListener("dragenter", onDragEnter);
      window.addEventListener("dragover", onDragOver);
      window.addEventListener("dragleave", onDragLeave);
      window.addEventListener("drop", onDrop);
      off.push(() => {
        window.removeEventListener("dragenter", onDragEnter);
        window.removeEventListener("dragover", onDragOver);
        window.removeEventListener("dragleave", onDragLeave);
        window.removeEventListener("drop", onDrop);
      });

      /* =================================================================================
         VIEW 1: LANDING (poster-scale drop zone + proof receipt + honest primer)
         ================================================================================= */
      const statusText = () => workerReady
        ? (learnedReady ? "Local worker ready · 300-tree rhythm model loaded in memory." : "Local worker ready · no-fit fallback mode.")
        : "Starting local worker and preloading rhythm model…";

      function updateLandingReady() {
        net.refresh();
      }

      function renderLanding() {
        clearView();
        netListeners.clear();
        const slip = buildProofSlip({ net, netListeners, mode: "landing", statusFn: statusText });

        const findBox = h("aside", { class: "bd-findbox", "aria-label": "Where to find your Sensor Bio export" },
          h("p", { class: "bd-findbox__k" }, "Where to find the file"),
          h("ol", { class: "bd-findbox__steps" },
            h("li", {}, h("b", {}, "1"), h("span", {}, "Download your raw export from the Sensor Bio dashboard.")),
            h("li", {}, h("b", {}, "2"), h("span", {}, "Unzip the archive and open ", h("code", {}, "raw_bbi_temperature\\"))),
            h("li", {}, h("b", {}, "3"), h("span", {}, "Drop ", h("code", {}, "<user id>.csv"), " here. Drop several at once if you have multiple exports."))));

        const drop = h("div", { class: "bd-drop" },
          h("div", { class: "bd-drop__top" },
            h("span", { class: "bd-drop__kicker" }, "raw_bbi_temperature\\<user id>.csv"),
            h("span", { class: "bd-drop__tag" }, "Multiple CSVs OK · Up to 250 MB")),
          h("div", {},
            h("h1", { class: "bd-drop__title", tabindex: "-1" }, "Drop your band's export"),
            h("p", { class: "bd-drop__lede" }, "Drop one or more Sensor Bio raw beat-interval CSV files anywhere on this page to see your heart-rate relief map, rhythm field, breathing estimates, and recordings — computed right here on your machine.")),
          h("div", { class: "bd-drop__actions" },
            h("button", { class: "btn", type: "button", onclick: () => fileInput.click() }, "Choose CSV file"),
            h("button", { class: "btn btn--quiet bd-sample-btn", type: "button", onclick: () => loadSyntheticSample() },
              h("span", {}, "Use the synthetic sample"),
              h("span", { class: "chip chip--sim" }, "Synthetic sample"))),
          h("div", { class: "bd-drop__foot" },
            h("span", {}, "Read and scored in this browser; not uploaded."),
            h("span", {}, "Unzip first · Plain CSV only")));

        const primer = h("section", { class: "bd-primer", "aria-label": "What an export shows and what it does not" },
          h("div", { class: "bd-primer__grid" },
            h("div", { class: "bd-primer__col" },
              h("h3", {}, "Heart rate & map"),
              h("p", {}, "Hourly medians drawn as a thermal relief map (2+ days) or a 24-hour strip (1 day). Gaps stay blank paper.")),
            h("div", { class: "bd-primer__col" },
              h("h3", {}, "Breathing (asleep unknown)"),
              h("p", {}, "A raw export has no sleep sessions, so asleep breathing is not known. All-worn estimates are shown instead.")),
            h("div", { class: "bd-primer__col" },
              h("h3", {}, "Rhythm against the line"),
              h("p", {}, "Every worn 45-second burst scored by the 300-tree browser model against the 1.28 validation line.")),
            h("div", { class: "bd-primer__col" },
              h("h3", {}, "Recordings & pacer check"),
              h("p", {}, "Continuous stretches of 2.5+ minutes checked across six 30-second windows at 5, 6, 10, and 15 breaths/min."))),
          h("div", { class: "bd-primer__no" },
            h("b", {}, "Wellness device — candidate episodes only"),
            h("span", {}, "Never detects, diagnoses, or gives medical advice. Sleep sessions and step counts are not in a raw export.")));

        body.replaceChildren(h("section", { class: "bd-landing" }, drop, h("div", { class: "bd-landing__side" }, slip.el, findBox)), primer);
      }

      /* =================================================================================
         VIEW 2: LIVE WORKER PROGRESS
         ================================================================================= */
      function renderProgress(initialDetail) {
        clearView();
        netListeners.clear();
        const pct = h("span", { class: "num bd-progress__pct" }, "0%");
        const stageHead = h("h2", {}, "Reading export");
        const detail = h("p", {}, initialDetail || "Working in a background thread.");
        const bar = h("div", { class: "bd-progress__bar" });
        const elapsed = h("span", {}, "0.0 s elapsed");
        const netLine = h("span", {}, "Read and scored in this browser; not uploaded · 0 requests during run");
        const cancelBtn = h("button", { class: "btn bd-progress__cancel", type: "button", onclick: cancelRun }, "Cancel");

        progressRefs = { pct, stageHead, detail, bar, elapsed, netLine };
        clearInterval(elapsedTimer);
        elapsedTimer = setInterval(() => {
          if (!runMeta || !progressRefs) return;
          const s = (performance.now() - runMeta.startedAt) / 1000;
          progressRefs.elapsed.textContent = `${fmt.num(s, 1)} s elapsed`;
          const d = Math.max(0, performance.getEntriesByType("resource").length - scoreBeforeNet);
          progressRefs.netLine.textContent = `Read and scored in this browser; not uploaded · ${d} network requests during run`;
        }, 120);

        body.replaceChildren(
          h("section", { class: "bd-progress-wrap", role: "status", "aria-live": "polite" },
            h("div", { class: "bd-progress" },
              h("div", { class: "bd-progress__top" },
                pct,
                h("div", { class: "bd-progress__stage" },
                  runMeta.isSynthetic && h("span", { class: "chip chip--sim", style: { justifySelf: "start", color: "var(--ink)" } }, "Synthetic sample"),
                  stageHead,
                  detail)),
              h("div", { class: "bd-progress__track", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "0" }, bar),
              h("div", { class: "bd-progress__meta" },
                h("span", {}, `${runMeta.label}${runMeta.bytes ? ` · ${fmtBytes(runMeta.bytes)}` : ""}`),
                elapsed,
                netLine,
                cancelBtn))));
      }

      function paintProgress(d) {
        if (!progressRefs) return;
        const frac = Math.max(0.02, Math.min(1, Number(d.fraction) || 0));
        const p = Math.round(frac * 100);
        progressRefs.pct.textContent = `${p}%`;
        progressRefs.bar.style.transform = `scaleX(${frac.toFixed(4)})`;
        const track = progressRefs.bar.parentElement;
        if (track) track.setAttribute("aria-valuenow", String(p));
        if (d.stage === "read") {
          progressRefs.stageHead.textContent = d.files > 1 ? `Reading file ${d.file} of ${d.files}` : "Reading CSV stream";
          progressRefs.detail.textContent = d.total ? `${fmtBytes(d.done)} of ${fmtBytes(d.total)} parsed off the main thread` : `${fmtBytes(d.done)} parsed`;
        } else if (d.stage === "prepare") {
          progressRefs.stageHead.textContent = "Cutting bursts";
          progressRefs.detail.textContent = "Sorting heartbeats, dropping duplicates, cutting 30-second bursts into 45-second readings.";
        } else if (d.stage === "score") {
          progressRefs.stageHead.textContent = "Scoring readings";
          progressRefs.detail.textContent = `${fmt.int(d.done)} of ${fmt.int(d.total)} readings — breathing, 300-tree rhythm model, heart-rate steps.`;
        }
      }

      /* =================================================================================
         VIEW 3: HOSTILE / ERROR STATE
         ================================================================================= */
      function renderError() {
        clearView();
        netListeners.clear();
        const e = lastError || { title: "Could not read file", message: "Unknown error.", facts: [] };
        const errBox = h("section", { class: "bd-error-wrap" },
          h("div", { class: "bd-error", role: "alert" },
            h("p", { class: "bd-error__k" }, "Export not scored · Nothing uploaded"),
            h("h1", { tabindex: "-1" }, e.title),
            h("p", { class: "bd-error__msg" }, e.message),
            (e.facts && e.facts.length) || (e.warnings && e.warnings.length)
              ? h("div", { class: "bd-error__facts" },
                (e.facts || []).map(line => h("span", {}, line)),
                e.warnings && e.warnings.length ? h("ul", {}, e.warnings.map(w => h("li", {}, w))) : null)
              : null,
            h("div", { class: "bd-error__acts" },
              h("button", { class: "btn", type: "button", onclick: () => fileInput.click() }, "Choose another file"),
              h("button", { class: "btn btn--quiet bd-sample-btn", type: "button", onclick: () => loadSyntheticSample() },
                h("span", {}, "Use the synthetic sample"),
                h("span", { class: "chip chip--sim" }, "Synthetic sample")),
              h("button", { class: "btn btn--quiet", type: "button", onclick: () => { mode = "landing"; renderLanding(); } }, "Back to drop zone"))));
        body.replaceChildren(errBox);
        errBox.querySelector("h1")?.focus({ preventScroll: true });
      }

      /* =================================================================================
         VIEW 4: THE RESULT AS ONE HEAT POSTER
         ================================================================================= */
      function renderResult() {
        clearView();
        netListeners.clear();
        const { out, meta } = lastResult;
        const f = out.meta.file || {};
        const spanText = f.first_sample_ms && f.last_sample_ms
          ? `${fmt.stamp(f.first_sample_ms)} to ${fmt.stamp(f.last_sample_ms)}`
          : out.meta.first_reading_ms && out.meta.last_reading_ms
            ? `${fmt.stamp(out.meta.first_reading_ms)} to ${fmt.stamp(out.meta.last_reading_ms)}`
            : "Span unknown";
        const totalMs = out.meta.ms && (out.meta.ms.total ?? ((out.meta.ms.read || 0) + (out.meta.ms.prepare || 0) + (out.meta.ms.score || 0)));

        const sourcebar = h("div", { class: "bd-sourcebar" },
          h("div", { class: "bd-sourcebar__left" },
            meta.isSynthetic
              ? h("span", { class: "chip chip--sim" }, "Synthetic sample")
              : h("span", { class: "chip" }, "Your band export"),
            h("span", { class: "bd-sourcebar__meta" },
              `${meta.label} · ${fmtBytes(meta.bytes)} · ${spanText}${has(totalMs) ? ` · scored in ${fmt.num(totalMs / 1000, 2)} s` : ""}`)),
          h("div", { class: "bd-sourcebar__acts" },
            h("button", { class: "btn", type: "button", onclick: () => fileInput.click() }, "Drop or choose another CSV"),
            !meta.isSynthetic && h("button", { class: "btn btn--quiet", type: "button", onclick: () => loadSyntheticSample() }, "Synthetic sample"),
            h("button", { class: "btn btn--quiet", type: "button", onclick: () => { lastResult = null; mode = "landing"; renderLanding(); } }, "Clear")));

        const warnBar = out.warnings && out.warnings.length
          ? h("aside", { class: "bd-warnings", role: "note" },
            h("b", {}, `${fmt.plural(out.warnings.length, "warning")} from this file`),
            h("ul", {}, out.warnings.map(w => h("li", {}, w))))
          : null;

        const heroSec = buildHero(out, meta, net, netListeners, viewOff);
        const daysSec = buildDaysAndSteps(out, viewOff);
        const breathSec = buildBreathing(out, viewOff);
        const rhythmSec = buildRhythm(out, viewOff);
        const recSec = buildRecordings(out, viewOff);
        const assumpSec = buildAssumptions(out, meta, net, netListeners);
        const foot = h("footer", { class: "bd-foot" },
          h("span", {}, "Read and scored in this browser; not uploaded. Plain ES modules + Web Worker."),
          h("span", {}, "Wellness device: candidate episodes only, never a diagnosis or medical advice."));

        body.replaceChildren(...[sourcebar, warnBar, heroSec, daysSec, breathSec, rhythmSec, recSec, assumpSec, foot].filter(Boolean));
        net.refresh();
      }

      /* ---------- Start in landing or ?sample=1 ---------- */
      renderLanding();
      if (ctx.query && (ctx.query.sample === "1" || ctx.query.sample === "true")) {
        pendingSample = true;
        off.push(motion.onSettle(() => {
          if (!destroyed && pendingSample) {
            pendingSample = false;
            net.markReady();
            loadSyntheticSample({ auto: true });
          }
        }));
      }

      return () => {
        destroyed = true;
        clearView();
        off.forEach(fn => fn());
      };
    },
  };
}

/* =====================================================================================
   SHARED PROOF SLIP (Performance API live counts)
   ===================================================================================== */
function buildProofSlip({ net, netListeners, mode, runMeta = null, out = null, detailed = false, id = null, statusFn = null }) {
  const paper = h("div", { class: "bd-slip__paper" });
  const el = h("aside", { class: "bd-slip", id, "aria-label": "Browser network proof from Performance API" }, paper);

  const row = (k, v, zeroHighlight = false) =>
    h("span", { class: "bd-slip__row" + (zeroHighlight ? " bd-slip__row--zero" : "") }, h("span", {}, k), h("span", {}, v));

  function paint(snap) {
    const isSample = !!(runMeta && runMeta.isSynthetic);
    const kids = [
      h("span", { class: "bd-slip__row bd-slip__row--head" }, h("b", {}, "Even Keel"), h("span", {}, detailed ? "export receipt" : "network proof")),
      h("div", { class: "bd-slip__pledge" }, "Read and scored in this browser; not uploaded."),
    ];

    if (detailed && out) {
      const f = out.meta.file || {}, inp = out.meta.input || {}, ms = out.meta.ms || {};
      kids.push(
        row("files read", fmt.int(f.files || 1)),
        row("bytes read", fmtBytes(f.bytes || 0)),
        row("data rows", fmt.int(f.rows || 0)),
        row("beat intervals", fmt.int(inp.beats || 0)),
        inp.duplicate_beats ? row("duplicates dropped", fmt.int(inp.duplicate_beats)) : null,
        row("temperature rows", fmt.int(inp.temperature_samples || 0)),
        row("bursts cut / short", `${fmt.int(inp.bursts || 0)} / ${fmt.int(inp.bursts_too_short || 0)}`),
        row("user_id column", `${fmt.int(f.user_ids || 0)} seen, never printed`),
        f.first_sample_ms ? row("first sample", dayTime(f.first_sample_ms)) : null,
        f.last_sample_ms ? row("last sample", dayTime(f.last_sample_ms)) : null,
        has(ms.total) ? row("total time", `${fmt.num(ms.total / 1000, 2)} s`) : null,
        h("hr", { class: "bd-slip__cut" }),
        h("span", { class: "bd-slip__row bd-slip__row--head" }, h("b", {}, "Performance API"), h("span", {}, "live count")),
      );
    }

    kids.push(
      row("boot assets (local GET)", fmt.int(snap.bootCount)),
      isSample
        ? row("requests during read & score", fmt.int(snap.duringScore), snap.duringScore === 0)
        : row("requests after load", fmt.int(snap.afterLoad), snap.afterLoad === 0),
      isSample
        ? row("local sample CSV GETs", fmt.int(snap.sampleFetches))
        : row("requests during read & score", fmt.int(snap.duringScore), snap.duringScore === 0),
      row("uploads / POSTs", "0", true),
      row("external hosts contacted", fmt.int(snap.externalCount), snap.externalCount === 0),
    );

    if (!detailed && out) {
      kids.push(
        h("hr", { class: "bd-slip__cut" }),
        row("meta.sleep_known", out.meta.sleep_known ? "true" : "false"),
        row("meta.steps_known", out.meta.steps_known ? "true" : "false"),
        row("rhythm model", out.meta.rhythm_learned.available ? "300 trees (JS)" : "not available"),
      );
    }

    if (isSample) {
      kids.push(h("p", { class: "bd-slip__note" },
        "Only the local GET to load the synthetic sample CSV happened after boot. Scoring made 0 requests; dropping your own CSV makes 0 requests after load."));
    } else if (mode === "result") {
      kids.push(h("p", { class: "bd-slip__note" },
        "Your CSV was read through File.stream() inside a local Web Worker. Performance API confirms 0 network requests after load."));
    } else if (mode === "landing") {
      kids.push(row("user_id column", "counted only"));
      if (statusFn) kids.push(h("hr", { class: "bd-slip__cut" }), h("p", { class: "bd-slip__note", role: "status" }, statusFn()));
    }

    if (detailed) {
      const entries = snap.afterEntries;
      kids.push(
        h("details", { class: "bd-slip__details" },
          h("summary", {}, `Inspect Performance API (${fmt.int(snap.afterLoad)} after load)`),
          entries.length
            ? h("ul", { class: "bd-slip__log" }, entries.map(e => h("li", {}, h("span", {}, e.name), h("span", {}, `${e.initiator}${e.status ? ` ${e.status}` : ""}`))))
            : h("p", { class: "bd-slip__note", style: { marginTop: "6px" } }, "0 resource entries recorded by performance.getEntriesByType('resource') after page ready.")));
    }

    paper.replaceChildren(...kids.filter(Boolean));
  }

  paint(net.snapshot());
  netListeners.add(paint);
  return { el, paper };
}

/* =====================================================================================
   SECTION 1: HERO (readings, days, proof receipt, thermal HR relief map)
   ===================================================================================== */
function buildHero(out, meta, net, netListeners, off) {
  const c = out.meta.counts, inp = out.meta.input, latest = out.latest;
  const worn = c.readings - c.not_worn;
  const g = out.hr_grid || { days: [], bpm: [] };

  const slip = buildProofSlip({ net, netListeners, mode: "result", runMeta: meta, out, detailed: false });

  const top = h("div", { class: "bd-hero__top" },
    h("div", { class: "bd-hero__nums" },
      h("div", { class: "bd-hero__leadrow" },
        h("div", { class: "bd-hero__stat bd-hero__stat--main" },
          h("span", { class: "bd-hero__k" }, "45-second readings"),
          h("span", { class: "num bd-hero__big" }, fmt.int(c.readings))),
        h("div", { class: "bd-hero__stat" },
          h("span", { class: "bd-hero__k" }, "Local days"),
          h("span", { class: "num bd-hero__subnum" }, fmt.int(c.days))),
        latest && has(latest.bpm)
          ? h("div", { class: "bd-hero__stat" },
            h("span", { class: "bd-hero__k" }, "Last reading"),
            h("span", { class: "num bd-hero__subnum" }, fmt.num(latest.bpm, 1), h("span", { class: "unit" }, "bpm")))
          : null),
      h("div", { class: "bd-hero__counts" },
        h("span", {}, h("b", {}, fmt.int(worn)), " worn"),
        h("span", {}, h("b", {}, fmt.int(c.not_worn)), " off wrist"),
        h("span", {}, h("b", {}, fmt.int(inp.beats)), " heartbeats"),
        h("span", {}, h("b", {}, fmt.int(c.recordings)), c.recordings === 1 ? " recording" : " recordings"),
        h("span", {}, h("b", {}, fmt.int(c.arousal_flags)), " heart-rate steps (sleep and movement not known)"),
        h("span", {}, h("b", {}, fmt.int(c.rhythm_flags)), " rhythm above line")),
      h("p", { class: "bd-hero__pledge" },
        h("b", {}, "Read and scored in this browser; not uploaded. "),
        meta.isSynthetic
          ? "You are viewing the built-in SYNTHETIC SAMPLE (no real person's data). Drop your own Sensor Bio raw CSV at any time to replace it."
          : "Every figure below was computed on this machine from your raw beat intervals and skin temperature. Sleep sessions and step counts are not in a raw export.")),
    slip.el);

  // Heart-rate thermal relief map (if >= 2 calendar days) or 24-hour heat strip (if 1 day)
  const mapEl = buildHeartRateMap(out, g, off);
  return h("section", { class: "bd-hero" }, top, mapEl);
}

function buildHeartRateMap(out, g, off) {
  const gdays = g.days || [];
  const byDay = new Map(gdays.map((d, i) => [d, g.bpm[i]]));
  const allDays = gdays.length ? fmt.daysBetween(gdays[0], gdays[gdays.length - 1]).slice(-WINDOW_DAYS) : [];
  const rows = allDays.map(d => byDay.get(d) || new Array(24).fill(null));
  const [d0, d1] = HEAT_DOMAIN;

  const legend = h("div", { class: "legend-heat bd-map__legend", role: "img", "aria-label": `Color shows heart rate from ${d0} to ${d1} beats a minute, cool to hot.` },
    h("span", {}, "Heart rate, beats a minute"),
    h("div", { class: "legend-heat__bar" }),
    h("div", { class: "legend-heat__ticks" },
      [0, 1, 2, 3, 4].map(i => h("span", { style: { left: `${i * 25}%` } }, Math.round(d0 + (i * (d1 - d0)) / 4)))));

  const head = h("div", { class: "bd-map__head" },
    h("h2", {}, allDays.length >= 2
      ? `Heart rate from ${fmt.dayShort(allDays[0])} to ${fmt.dayShort(allDays[allDays.length - 1])}, drawn as land`
      : allDays.length === 1
        ? `Heart rate on ${fmt.day(allDays[0])}, hour by hour`
        : "Heart-rate map"),
    h("span", { class: "micro" }, allDays.length >= 2
      ? `Hourly median bpm across ${fmt.plural(allDays.length, "day")} · 5 bpm contour steps · sleep and wake are not split`
      : "Raw export hourly medians"));

  if (allDays.length >= 2) {
    const plotBox = h("div", { class: "bd-map__plot" });
    const tall = window.matchMedia("(max-width: 719px)");
    const compact = rows.length < 6;
    let map = null, played = false;
    let mark = null;
    if (out.latest && has(out.latest.bpm) && out.latest.t_ms) {
      const d = new Date(out.latest.t_ms);
      const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const r = allDays.indexOf(ymd);
      if (r >= 0) mark = { r, c: d.getHours(), label: "Latest" };
    }

    const build = () => {
      if (map) map.destroy();
      const every = allDays.length <= 5 ? 1 : tall.matches ? 4 : 3;
      map = thermalMap({
        grid: rows,
        transpose: tall.matches,
        step: 5,
        mark,
        intro: !played,
        gapLabel: "no readings",
        rowLabel: r => fmt.dayShort(allDays[r]),
        colLabel: cc => fmt.hourOfDay(cc),
        rowTicks: allDays.map((_, i) => i).filter(i => i % every === 0 || i === allDays.length - 1),
        colTicks: [0, 3, 6, 9, 12, 15, 18, 21],
        label: "Heart rate by day and hour from your raw export. Use arrow keys to step through hours.",
        describe: (r, cc, v) => {
          const when = `${fmt.day(allDays[r])}, ${fmt.hourOfDay(cc)} to ${fmt.hourOfDay(cc + 1)}`;
          return {
            title: v === null ? "No reading" : `${fmt.num(v, 1)} bpm`,
            line: when,
            say: `${fmt.day(allDays[r])}, ${fmt.hourOfDay(cc)}: ${v === null ? "no reading" : fmt.num(v, 1) + " beats a minute"}.`,
          };
        },
      });
      played = true;
      plotBox.replaceChildren(map.el);
    };
    tall.addEventListener("change", build);
    off.push(() => { tall.removeEventListener("change", build); if (map) map.destroy(); });
    build();

    return h("div", { class: "bd-map" + (compact ? " bd-map--compact" : "") },
      head,
      plotBox,
      h("div", { class: "bd-map__foot" },
        legend,
        h("p", { class: "micro bd-map__key" }, h("i", { class: "bd-key-sea" }), "Hatched paper: no worn readings · built from raw export 45 s bursts")));
  }

  if (allDays.length === 1) {
    const hrs = rows[0];
    const read = h("p", { class: "micro", "aria-live": "polite" }, "Point at an hour to inspect its median heart rate.");
    const cells = hrs.map((v, hr) => {
      const cell = h("div", {
        class: "bd-hourstrip__cell",
        tabindex: "0",
        dataset: has(v) ? { v: String(v) } : {},
        style: has(v) ? { background: heat(v), color: inkOn(v) } : {},
        "aria-label": `${fmt.hourOfDay(hr)}: ${has(v) ? `${fmt.num(v, 1)} bpm` : "no reading"}`,
      }, has(v) ? fmt.num(v, 0) : "—");
      const show = () => { read.textContent = `${fmt.day(allDays[0])}, ${fmt.hourOfDay(hr)} to ${fmt.hourOfDay(hr + 1)}: ${has(v) ? `${fmt.num(v, 1)} bpm median` : "no worn reading"}.`; };
      cell.addEventListener("pointerenter", show);
      cell.addEventListener("focus", show);
      return cell;
    });
    return h("div", { class: "bd-map bd-hourstrip" },
      head,
      h("p", { class: "bd-hourstrip__note" }, "The thermal relief map needs at least 2 calendar days; this export covers 1 day, shown hour by hour below."),
      h("div", { class: "bd-hourstrip__grid" }, cells),
      h("div", { class: "bd-hourstrip__ticks" }, [0, 6, 12, 18, 23].map(hr => h("span", {}, fmt.hourOfDay(hr)))),
      read,
      legend);
  }

  return h("div", { class: "bd-map" },
    head,
    h("p", { class: "bd-hourstrip__note" }, "No worn readings with heart-rate values were available to draw the map."));
}

/* =====================================================================================
   SECTION 2: DAY BY DAY & HEART-RATE STEPS (SLEEP AND MOVEMENT NOT KNOWN)
   ===================================================================================== */
function buildDaysAndSteps(out, off) {
  const days = out.days || [];
  const r = out.readings;
  const thAr = out.thresholds.arousal_step_bpm;
  const stepHits = [];
  for (let i = 0; i < r.t_ms.length; i++) {
    if (r.arousal_flag[i]) stepHits.push({ i, t_ms: r.t_ms[i], hr: r.hr[i], step: r.arousal[i] });
  }

  const table = h("div", { class: "bd-days__tablewrap" },
    h("table", { class: "bd-days__table" },
      h("thead", {},
        h("tr", {},
          h("th", {}, "Local day"),
          h("th", {}, "Worn / total"),
          h("th", {}, "HR median (all worn)"),
          h("th", {}, "Awake / asleep"),
          h("th", {}, "Breath (all worn)"),
          h("th", {}, "HR steps"),
          h("th", {}, "Rhythm > line"))),
      h("tbody", {}, days.map(d =>
        h("tr", {},
          h("td", {}, h("span", { class: "bd-day-date" }, fmt.day(d.local_date))),
          h("td", {}, `${fmt.int(d.worn_readings)} / ${fmt.int(d.readings)}`),
          h("td", {}, has(d.hr_median)
            ? h("span", { class: "bd-day-hr" },
              h("i", { class: "bd-day-swatch", style: { background: heat(d.hr_median) }, "aria-hidden": "true" }),
              `${fmt.num(d.hr_median, 1)} bpm`)
            : h("span", { class: "bd-day-unknown" }, "n/a")),
          h("td", {}, h("span", { class: "bd-day-unknown" }, out.meta.sleep_known
            ? `${has(d.hr_awake_median) ? fmt.num(d.hr_awake_median, 1) : "n/a"} / ${has(d.hr_asleep_median) ? fmt.num(d.hr_asleep_median, 1) : "n/a"}`
            : "not known")),
          h("td", {}, has(d.breath_median) ? `${fmt.num(d.breath_median, 1)} /min` : h("span", { class: "bd-day-unknown" }, "n/a")),
          h("td", {}, h("span", { class: "bd-day-flag" + (d.arousal_flags ? "" : " bd-day-flag--zero") }, fmt.int(d.arousal_flags))),
          h("td", {}, h("span", { class: "bd-day-flag" + (d.rhythm_flags ? " bd-day-flag--hot" : " bd-day-flag--zero") }, fmt.int(d.rhythm_flags))))))));

  const MAX_SHOW = 8;
  const stepsBlock = h("div", { class: "bd-steps reveal" },
    h("p", { class: "bd-steps__k" }, "Heart-rate steps (sleep and movement not known)"),
    h("span", { class: "num bd-steps__num" }, fmt.int(stepHits.length)),
    h("p", {}, `candidate step${stepHits.length === 1 ? "" : "s"} rising more than +${fmt.num(thAr, 1)} bpm from the previous worn reading.`),
    stepHits.length
      ? h("ul", { class: "bd-steps__list" },
        stepHits.slice(0, MAX_SHOW).map(s =>
          h("li", {},
            h("span", {}, dayTime(s.t_ms)),
            h("span", {}, `+${fmt.num(s.step, 1)} bpm (to ${fmt.num(s.hr, 1)})`))),
        stepHits.length > MAX_SHOW ? h("li", {}, h("span", {}, `+ ${fmt.int(stepHits.length - MAX_SHOW)} more`), h("span", {}, "")) : null)
      : h("p", { class: "micro", style: { color: "var(--ink)" } }, `No worn reading jumped more than +${fmt.num(thAr, 1)} bpm above the preceding one.`),
    h("p", { class: "bd-steps__caveat" },
      "From an export alone, sleep sessions and step counts are missing (meta.sleep_known is false, meta.steps_known is false), so every worn reading is scored as awake and still. Flags here can fall during sleep, standing up, or movement. Not a measure of stress, anxiety, or panic."));
  off.push(reveal(stepsBlock, { threshold: 0.25 }));

  return h("section", { class: "section bd-days" },
    h("div", { class: "bd-head" },
      h("h2", {}, "Day by day"),
      h("p", { class: "section__lede" },
        `Local calendar days in ${out.meta.time_zone}. Because a raw export carries no sleep sessions, awake and asleep medians are left blank and every daily median covers all worn readings.`)),
    h("div", { class: "bd-days__grid" }, table, stepsBlock));
}

/* =====================================================================================
   SECTION 3: BREATHING RATE (asleep NOT known; show what IS known instead)
   ===================================================================================== */
function buildBreathing(out, off) {
  const r = out.readings;
  const wornBreath = [];
  for (let i = 0; i < r.breath.length; i++) if (r.worn[i] && has(r.breath[i])) wornBreath.push(r.breath[i]);
  const med = median(wornBreath), q1 = quantile(wornBreath, 0.25), q3 = quantile(wornBreath, 0.75);

  const refusal = h("div", { class: "bd-breath__refusal reveal" },
    h("p", { class: "bd-breath__k" }, "Not known from an export"),
    h("h3", {}, "Breathing rate while asleep is not known"),
    h("p", {}, "A Sensor Bio raw beat-interval CSV contains no sleep sessions. Per-day asleep breathing medians are left empty rather than guessed from clock hours."),
    h("p", { class: "bd-breath__flagline" }, `meta.sleep_known: ${String(out.meta.sleep_known)} · asleep readings: ${out.meta.counts.asleep === null ? "null" : fmt.int(out.meta.counts.asleep)}`));
  off.push(reveal(refusal, { threshold: 0.25 }));

  const knownBlock = h("div", { class: "bd-breath__block reveal" },
    h("p", { class: "bd-breath__k" }, "Known instead · all worn readings"),
    h("span", { class: "num bd-breath__num" }, has(med) ? fmt.num(med, 1) : "n/a"),
    h("p", {}, has(med)
      ? `breaths a minute, the middle of ${fmt.int(wornBreath.length)} worn readings (day and night combined). Half fall between ${fmt.num(q1, 1)} and ${fmt.num(q3, 1)}.`
      : "No worn readings produced a breathing estimate."));
  off.push(reveal(knownBlock, { threshold: 0.25 }));

  const hist = h("div", {
    class: "chart bd-breath__hist",
    role: "img",
    "aria-label": has(med)
      ? `Spread of ${fmt.int(wornBreath.length)} all-worn breathing estimates: middle half falls between ${fmt.num(q1, 1)} and ${fmt.num(q3, 1)} breaths a minute.`
      : "No breathing estimates.",
  });
  if (wornBreath.length) {
    off.push(autosize(hist, W => {
      const H = 260, m = { l: 6, r: 6, t: 28, b: 32 };
      const LO = Math.floor(Math.min(...wornBreath)), HI = Math.max(LO + 2, Math.ceil(Math.max(...wornBreath)));
      const bins = histogram(wornBreath, LO, HI, Math.max(2, Math.min(28, HI - LO)));
      const top = Math.max(1, ...bins.map(b => b.n));
      const x = scaleLinear([LO, HI], [m.l, W - m.r]);
      const y = scaleLinear([0, top], [H - m.b, m.t + 8]);
      const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
      if (has(q1) && has(q3) && q3 > q1) {
        svg.append(
          s("rect", { class: "chart__band", x: x(q1), width: Math.max(2, x(q3) - x(q1)), y: m.t, height: H - m.b - m.t }),
          s("text", { class: "chart__label", x: (x(q1) + x(q3)) / 2, y: m.t - 8, "text-anchor": "middle" }, "middle half"));
      }
      bins.forEach(bn => {
        if (!bn.n) return;
        svg.append(s("rect", {
          class: "bd-breath__bar",
          x: x(bn.x0) + 1.5,
          width: Math.max(2, x(bn.x1) - x(bn.x0) - 3),
          y: y(bn.n),
          height: H - m.b - y(bn.n),
        }, s("title", {}, `${fmt.num(bn.x0, 1)} to ${fmt.num(bn.x1, 1)} breaths/min: ${fmt.int(bn.n)} readings`)));
      });
      svg.append(s("line", { class: "chart__axis", x1: 0, x2: W, y1: H - m.b, y2: H - m.b }));
      const stepT = (HI - LO) * 32 > W ? 5 : 2;
      for (let tk = Math.ceil(LO / stepT) * stepT; tk <= HI; tk += stepT) {
        svg.append(s("text", { class: "chart__tick", x: x(tk), y: H - 8, "text-anchor": tk === LO ? "start" : tk === HI ? "end" : "middle" }, tk));
      }
      return svg;
    }));
  }

  return h("section", { class: "section bd-breath" },
    h("div", { class: "bd-head" },
      h("h2", {}, "Breathing rate"),
      h("p", { class: "section__lede" }, "Breathing rate while asleep is NOT known from a raw export. What is known instead is the breathing rate read from heartbeat timing across all worn 45-second bursts, mixing waking and sleeping hours.")),
    h("div", { class: "bd-breath__grid" },
      refusal,
      knownBlock,
      h("figure", { class: "bd-breath__fig" },
        h("figcaption", {},
          h("h3", {}, "All worn readings (day & night)"),
          h("p", { class: "micro" }, has(med) ? `${fmt.int(wornBreath.length)} worn bursts · range ${fmt.num(Math.min(...wornBreath), 1)} to ${fmt.num(Math.max(...wornBreath), 1)} breaths/min` : "No estimates")),
        hist)),
    h("p", { class: "small bd-breath__caveat" },
      "Evidence limit: on held-out public recordings, this heartbeat-timing estimator was within 0.9 breaths/min at slow rates (95% interval 0.5 to 1.4, 23 slow breathers) and 3.2 breaths/min off across all rates (2.5 to 3.9, 64 people). It has never been checked against a reference on this band."));
}

/* =====================================================================================
   SECTION 4: RHYTHM FIELD AGAINST THE THRESHOLD + BEAT-AGAINST-BEAT EXEMPLARS
   ===================================================================================== */
function buildRhythm(out, off) {
  const r = out.readings;
  const learnedAvail = !!(out.meta.rhythm_learned && out.meta.rhythm_learned.available);
  const thr = out.thresholds.rhythm_learned;
  const S = learnedAvail ? r.rhythm_learned : r.rhythm;
  const T = r.t_ms;

  const scored = [], crossed = [];
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < T.length; i++) {
    const v = S[i];
    if (!has(v) || !has(T[i])) continue;
    scored.push(i);
    if (v < min) min = v;
    if (v > max) max = v;
    if (learnedAvail && has(thr) && v > thr) crossed.push(i);
  }
  const crossedSet = new Set(crossed);
  let closest = null;
  for (let k = 1; k < crossed.length; k++) {
    const hours = (T[crossed[k]] - T[crossed[k - 1]]) / HOUR;
    if (!closest || hours < closest.hours) closest = { a: crossed[k - 1], b: crossed[k], hours };
  }
  const persistent = !!closest && closest.hours <= WINDOW_H;

  const verdict = !learnedAvail
    ? "Learned rhythm score not computed."
    : persistent
      ? "Worth a second look."
      : "Nothing that needs a second look.";

  const countsRow = h("div", { class: "bd-rhythm__counts" },
    h("div", { class: "bd-rhythm__cell " + (learnedAvail ? "bd-rhythm__cell--hot" : "bd-rhythm__cell--warn") },
      h("p", { class: "bd-rhythm__ck" }, learnedAvail ? "Above the line" : "Learned model"),
      h("p", { class: "num bd-rhythm__cnum" }, learnedAvail ? fmt.int(crossed.length) : "off"),
      h("p", { class: "bd-rhythm__cnote" }, learnedAvail
        ? `Out of ${fmt.plural(scored.length, "scored worn reading")}.${out.meta.counts.not_worn ? ` ${fmt.int(out.meta.counts.not_worn)} off-wrist bursts left unscored.` : ""}`
        : `Unavailable (${out.meta.rhythm_learned.reason || "missing model"}). Not computed is not the same as clear.`)),
    h("div", { class: "bd-rhythm__cell" },
      h("p", { class: "bd-rhythm__ck" }, "The line (threshold)"),
      h("p", { class: "num bd-rhythm__cnum" }, has(thr) ? fmt.num(thr, 2) : "n/a"),
      h("p", { class: "bd-rhythm__cnote" }, "Set on 6 unseen band wearers in validation (1-in-2000 level; not a guaranteed personal false-alarm rate).")),
    h("div", { class: "bd-rhythm__cell" },
      h("p", { class: "bd-rhythm__ck" }, closest ? "Closest two above line" : "Highest score in export"),
      h("p", { class: "num bd-rhythm__cnum" }, closest
        ? spanHours(closest.hours)
        : scored.length ? fmt.num(max, 2) : "n/a"),
      h("p", { class: "bd-rhythm__cnote" }, closest
        ? (persistent ? `Inside the ${WINDOW_H}-hour persistence window.` : `Outside the ${WINDOW_H}-hour persistence window; one reading alone is never an alert.`)
        : scored.length && learnedAvail && has(thr)
          ? `${fmt.num(thr - max, 2)} below the ${fmt.num(thr, 2)} line. A quiet field is not reassurance.`
          : "No readings scored.")));

  const fieldEl = scored.length && learnedAvail && has(thr)
    ? buildRhythmField({ T, S, r, thr, scored, crossed, crossedSet, min, max, off })
    : h("p", { class: "bd-hourstrip__note" }, !learnedAvail
      ? "The learned rhythm model was not loaded, so no readings are plotted against the 1.28 threshold."
      : "No worn readings were scored for rhythm.");

  const beatsEl = buildBeatExemplars(out, thr, learnedAvail);

  return h("section", { class: "section bd-rhythm" },
    h("div", { class: "bd-head" },
      h("h2", {}, "Rhythm against the line"),
      h("p", { class: "section__lede" }, "Every worn 45-second reading scored by the 300-tree browser model and set against the 1.28 line. Flags candidate irregular-rhythm episodes; never detects or diagnoses AF, and has never been shown a real AF case on this band.")),
    h("div", { class: "bd-rhythm__top" },
      h("h3", { class: "bd-rhythm__verdict" }, verdict),
      countsRow),
    fieldEl,
    beatsEl);
}

function buildRhythmField({ T, S, r, thr, scored, crossed, crossedSet, min, max, off }) {
  const read = h("p", { class: "small bd-field__read", "aria-live": "polite" },
    "Point at any mark, or focus the field and use Left / Right arrows, to inspect a reading.");
  const box = h("div", { class: "bd-field__box" });
  const uid = "bdf" + Math.random().toString(36).slice(2, 7);

  const describe = i => `${fmt.stamp(T[i])}: ${has(r.hr[i]) ? `${fmt.num(r.hr[i], 1)} bpm, ` : ""}sleep not known. Score ${fmt.num(S[i], 2)} (${S[i] > thr ? "above" : "below"} the ${fmt.num(thr, 2)} line).`;

  // Split silent stretches >= GAP_H hours
  const segs = [];
  for (const i of scored) {
    const last = segs[segs.length - 1];
    if (last && T[i] - last.t1 <= GAP_H * HOUR) last.t1 = T[i];
    else segs.push({ t0: T[i], t1: T[i], gap: last ? (T[i] - last.t1) / HOUR : 0 });
  }
  const segOf = new Int16Array(T.length);
  { let k = 0; for (const i of scored) { while (k < segs.length - 1 && T[i] > segs[k].t1) k++; segOf[i] = k; } }

  let px = null, py = null, cursor = null, cur = -1, played = false;

  const draw = W => {
    const phone = W < 640, ax = phone ? 30 : 46, shadow = 7, bw = phone ? 14 : 34;
    const plotW = Math.max(120, W - ax - shadow), skyH = phone ? 84 : 74, blockH = phone ? 250 : 280;
    const H = skyH + blockH, axisH = 30;

    const minW = phone ? 12 : 24, avail = Math.max(60, plotW - bw * (segs.length - 1));
    const durs = segs.map(sg => Math.max(sg.t1 - sg.t0, HOUR));
    const w = new Array(segs.length).fill(0), fixed = new Set();
    for (let pass = 0; pass < 4; pass++) {
      let tot = 0, changed = false;
      durs.forEach((d, k) => { if (!fixed.has(k)) tot += d; });
      const free = Math.max(1, avail - fixed.size * minW);
      durs.forEach((d, k) => {
        if (fixed.has(k)) { w[k] = minW; return; }
        w[k] = (free * d) / (tot || 1);
        if (w[k] < minW) { fixed.add(k); changed = true; }
      });
      if (!changed) break;
    }
    let x0 = 0;
    segs.forEach((sg, k) => { sg.x0 = x0; sg.w = w[k]; x0 += w[k] + bw; });

    const loScore = Math.min(min - 0.5, thr - 2.0);
    let k = blockH / Math.max(0.5, thr - loScore);
    if (max > thr && (max - thr) * k > skyH - 28) k = (skyH - 28) / (max - thr);
    const y = v => skyH - (v - thr) * k;
    const lo = thr - blockH / k;

    px = new Float32Array(T.length);
    py = new Float32Array(T.length);
    for (const i of scored) {
      const sg = segs[segOf[i]];
      px[i] = sg.x0 + ((T[i] - sg.t0) / ((sg.t1 - sg.t0) || 1)) * sg.w + (sg.t1 === sg.t0 ? sg.w / 2 : 0);
      py[i] = y(S[i]);
    }

    const svg = s("svg", { class: "bd-field__svg", width: W, height: H + axisH, viewBox: `0 0 ${W} ${H + axisH}`, "aria-hidden": "true" },
      s("defs", {}, s("pattern", { id: uid, width: 7, height: 7, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
        s("rect", { width: 7, height: 7, fill: "var(--paper-lo)" }),
        s("line", { x1: 0, y1: 0, x2: 0, y2: 7, stroke: "var(--ink)", "stroke-width": 1.5, opacity: 0.34 }))),
      s("rect", { x: ax + shadow, y: skyH + shadow, width: plotW, height: blockH, fill: "var(--ink)" }),
      s("rect", { class: "bd-field__water", x: ax, y: skyH, width: plotW, height: blockH }));

    segs.forEach((sg, kk) => {
      if (!kk) return;
      const bx = ax + sg.x0 - bw;
      svg.append(
        s("rect", { x: bx, y: skyH, width: bw, height: blockH, fill: `url(#${uid})` }),
        s("line", { class: "bd-field__cut", x1: bx, x2: bx, y1: skyH, y2: skyH + blockH }),
        s("line", { class: "bd-field__cut", x1: bx + bw, x2: bx + bw, y1: skyH, y2: skyH + blockH }));
      if (bw >= 28) svg.append(s("text", { class: "bd-field__gap", transform: `translate(${bx + bw / 2 + 4} ${skyH + blockH / 2}) rotate(-90)`, "text-anchor": "middle" }, `gap, ${spanHours(sg.gap)}`));
    });

    for (const tk of niceTicks(Math.ceil(lo), Math.floor(thr), 4)) {
      const yy = y(tk);
      if (yy < skyH + 10 || yy > H - 6) continue;
      svg.append(
        s("line", { class: "bd-field__tick", x1: ax - 7, x2: ax, y1: yy, y2: yy }),
        s("text", { class: "chart__tick", x: ax - 11, y: yy + 4, "text-anchor": "end" }, fmt.num(tk)));
    }
    svg.append(s("text", { class: "chart__tick", x: ax - 11, y: skyH + 4, "text-anchor": "end", style: { fontWeight: 900, fill: "var(--ink)" } }, fmt.num(thr, 2)));

    // Time ticks along the bottom
    let lastLabel = -Infinity;
    const addTick = (xx, label) => {
      svg.append(s("line", { class: "bd-field__tick", x1: xx, x2: xx, y1: H, y2: H + 7 }));
      if (xx - lastLabel < (phone ? 58 : 82) || xx > ax + plotW - 18) return;
      lastLabel = xx;
      svg.append(s("text", { class: "chart__tick", x: xx, y: H + 23, "text-anchor": "middle" }, label));
    };
    segs.forEach(sg => {
      const span = sg.t1 - sg.t0;
      if (span <= 72 * HOUR) {
        const stepH = phone ? 12 : 6;
        const d = new Date(sg.t0);
        d.setMinutes(0, 0, 0);
        d.setHours(Math.ceil(d.getHours() / stepH) * stepH);
        for (; d.getTime() <= sg.t1; d.setHours(d.getHours() + stepH)) {
          const xx = ax + sg.x0 + ((d.getTime() - sg.t0) / (span || 1)) * sg.w;
          const lab = d.getHours() === 0 ? fmt.dateOf(d.getTime()) : fmt.hourOfDay(d.getHours());
          addTick(xx, lab);
        }
      } else {
        const d = new Date(sg.t0); d.setHours(24, 0, 0, 0);
        let any = false;
        for (; d.getTime() <= sg.t1; d.setDate(d.getDate() + 1)) {
          any = true;
          addTick(ax + sg.x0 + ((d.getTime() - sg.t0) / (span || 1)) * sg.w, fmt.dateOf(d.getTime()));
        }
        if (!any) addTick(ax + sg.x0 + sg.w / 2, fmt.dateOf(sg.t0));
      }
    });

    svg.append(
      s("rect", { class: "bd-field__frame", x: ax, y: skyH, width: plotW, height: blockH }),
      s("line", { class: "bd-field__line", x1: 0, x2: ax + plotW + shadow, y1: skyH, y2: skyH }));

    // Canvas dots: uniform cream mark because raw exports do not distinguish asleep vs awake
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cv = h("canvas", {
      class: "bd-field__dots",
      width: Math.round(plotW * dpr),
      height: Math.round(H * dpr),
      "aria-hidden": "true",
      style: { left: `${ax}px`, width: `${plotW}px`, height: `${H}px` },
    });
    const ctx2d = cv.getContext("2d");
    ctx2d.scale(dpr, dpr);
    ctx2d.fillStyle = "#FBF5E6";
    const rad = phone ? 2.1 : 2.8;
    for (const i of scored) {
      if (crossedSet.has(i)) continue;
      ctx2d.beginPath();
      ctx2d.arc(px[i], py[i], rad, 0, Math.PI * 2);
      ctx2d.fill();
    }

    const lineLabel = h("p", { class: "bd-field__label", style: { bottom: `${blockH + 10}px` } },
      h("b", {}, `The line · ${fmt.num(thr, 2)}`),
      h("span", {}, "1 in 2,000 validation level on 6 unseen band wearers."));

    cursor = h("i", { class: "bd-field__cursor", hidden: true });
    const layer = h("div", {
      class: "bd-field__layer",
      tabindex: "0",
      role: "group",
      style: { left: `${ax}px`, width: `${plotW}px`, height: `${H}px` },
      "aria-label": `Rhythm field: ${fmt.int(scored.length)} worn readings, ${fmt.int(crossed.length)} above the ${fmt.num(thr, 2)} line. Use Left and Right arrow keys to inspect readings.`,
    }, lineLabel, cursor);

    // Readings above the line get red discs and interactive tags
    const tagW = phone ? 68 : 124, rights = [-Infinity, -Infinity];
    crossed.forEach(i => {
      const left = Math.max(0, Math.min(plotW - tagW, px[i] - tagW / 2));
      const level = left > rights[0] + 6 ? 0 : 1;
      rights[level] = left + tagW;
      const top = level * 30;
      const btn = h("button", {
        class: "bd-flag",
        type: "button",
        style: { left: `${left}px`, top: `${top}px`, width: `${tagW}px` },
        onclick: e => { e.stopPropagation(); point(i); },
      }, phone ? fmt.dateOf(T[i]) : dayTime(T[i]));
      const stem = h("i", { class: "bd-flag__stem", style: { left: `${px[i]}px`, top: `${top + 28}px`, height: `${Math.max(0, py[i] - top - 28)}px` } });
      const dot = h("i", { class: "bd-flag__dot", style: { left: `${px[i]}px`, top: `${py[i]}px` } });
      layer.append(stem, dot, btn);
    });

    const point = (i, announce = true) => {
      if (!cursor || i < 0 || !px) return;
      cursor.hidden = false;
      cursor.style.transform = `translate(${px[i].toFixed(1)}px, ${py[i].toFixed(1)}px)`;
      if (announce) read.textContent = describe(i);
    };
    const nearest = e => {
      const b = layer.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top;
      let best = -1, bd = 28 * 28;
      for (const i of scored) {
        const dx = px[i] - mx, dy = py[i] - my, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    };
    const hover = e => {
      const i = nearest(e);
      if (i < 0) { tip.hide(); return; }
      cur = scored.indexOf(i);
      point(i);
      tip.show([
        h("b", {}, fmt.num(S[i], 2)),
        h("div", {}, `${S[i] > thr ? "above" : "below"} line (${fmt.num(thr, 2)})`),
        h("div", {}, `${dayTime(T[i])}${has(r.hr[i]) ? ` · ${fmt.num(r.hr[i], 1)} bpm` : ""}`),
      ], e.clientX, e.clientY);
    };
    layer.addEventListener("pointermove", hover);
    layer.addEventListener("pointerdown", hover);
    layer.addEventListener("pointerleave", () => { tip.hide(); cursor.hidden = true; });
    layer.addEventListener("keydown", e => {
      if (e.target !== layer) return;
      const N = scored.length;
      if (e.key === "ArrowRight") cur = Math.min(N - 1, cur + 1);
      else if (e.key === "ArrowLeft") cur = Math.max(0, cur < 0 ? N - 1 : cur - 1);
      else if (e.key === "Home") cur = 0;
      else if (e.key === "End") cur = N - 1;
      else if (e.key === "Escape") { cursor.hidden = true; tip.hide(); return; }
      else return;
      e.preventDefault();
      point(scored[cur]);
    });

    if (!played) { played = true; wipe(cv, { duration: 900 }); }
    return h("div", { class: "bd-field__stage", style: { height: `${H + axisH}px` } }, svg, cv, layer);
  };

  off.push(autosize(box, draw));

  const key = h("ul", { class: "bd-key micro" },
    h("li", {}, h("i", {}), `Worn reading, sleep not known (${fmt.int(scored.length - crossed.length)})`),
    h("li", {}, h("i", { class: "bd-key__hot" }), `Above the ${fmt.num(thr, 2)} line (${fmt.int(crossed.length)})`),
    segs.length > 1 ? h("li", {}, h("i", { class: "bd-key__gap" }), `Silent stretch (${GAP_H} h+)`) : null);

  return h("figure", { class: "bd-field" },
    box,
    h("figcaption", { class: "bd-field__foot" }, key, read,
      h("p", { class: "micro" }, "Vertical axis: raw model score (not a probability). Horizontal axis: time across this export, with silent gaps cut out.")));
}

function buildBeatExemplars(out, thr, learnedAvail) {
  const ex = out.exemplars || {};
  const RANK = ["Highest score", "2nd highest", "3rd highest"];
  const items = [
    ...(ex.typical || []).map(e => ({ e, rank: "A typical reading" })),
    ...(ex.highest || []).map((e, k) => ({ e, rank: RANK[k] || `${k + 1}th highest` })),
  ].filter(it => Array.isArray(it.e.rr_ms) && it.e.rr_ms.length > 2);
  if (!items.length) return null;

  const all = items.flatMap(it => it.e.rr_ms);
  const lo = Math.floor((Math.min(...all) - 40) / 100) * 100;
  const hi = Math.ceil((Math.max(...all) + 40) / 100) * 100;
  const u = v => ((v - lo) / ((hi - lo) || 1)) * 100;

  return h("div", { class: "bd-beats" },
    h("div", { class: "bd-beats__head" },
      h("h3", {}, "Beat against beat"),
      h("p", { class: "micro" }, `Each dot plots one beat gap against the next (${fmt.int(lo)} to ${fmt.int(hi)} ms). Block color is that reading's heart rate.`)),
    h("div", { class: "bd-beats__grid" },
      items.map(({ e, rank }) => {
        const rr = e.rr_ms;
        const scVal = learnedAvail ? e.rhythm_learned : e.rhythm;
        const over = learnedAvail && has(thr) && has(scVal) && scVal > thr;
        const tone = heat(e.hr || 65), ink = inkOn(e.hr || 65), dark = ink === "#0C0A08";
        const ratio = Math.max(...rr) / Math.max(1, Math.min(...rr));
        const svg = s("svg", {
          viewBox: "0 0 100 100",
          role: "img",
          "aria-label": `${rank}: ${rr.length - 1} consecutive beat pairs from ${fmt.int(Math.min(...rr))} to ${fmt.int(Math.max(...rr))} ms.`,
        },
        s("line", { class: "bd-beat__diag", x1: 0, y1: 100, x2: 100, y2: 0 }),
        rr.slice(0, -1).map((v, i) => s("circle", { class: "bd-beat__dot", cx: u(v).toFixed(2), cy: (100 - u(rr[i + 1])).toFixed(2), r: 3 })));
        return h("figure", {
          class: "bd-beat",
          style: { "--tone": tone, "--tone-ink": ink, "--tone-ring": dark ? "var(--paper-hi)" : "var(--ink)" },
        },
        h("h4", { class: "bd-beat__rank" }, rank),
        h("div", { class: "bd-beat__block" }, svg),
        h("figcaption", {},
          h("p", { class: "bd-beat__ratio" }, `${fmt.num(ratio, 1)}×`, h("span", {}, "longest / shortest gap")),
          h("b", {}, dayTime(e.t_ms)),
          h("span", {}, `${fmt.num(e.hr, 1)} bpm · ${fmt.int(rr.length)} beats · sleep not known`),
          h("span", {}, `Score ${fmt.num(scVal, 2)}${learnedAvail && has(thr) ? (over ? " (above line)" : " (below line)") : ""}`)));
      })),
    h("p", { class: "small" }, "A steady rhythm clusters tight on the diagonal. Wide scatter can come from the heart or from a slipped or moving wrist — one picture alone cannot separate them."));
}

/* =====================================================================================
   SECTION 5: CONTINUOUS RECORDINGS & INTERACTIVE PACER CHECK
   ===================================================================================== */
function buildRecordings(out, off) {
  const recs = out.recordings || [];
  const th = out.thresholds;
  const minPass = th.pacer_min_pass;        // strict call: 4 of 6 (never contradict with pacer.following's 3)
  const cut = th.pacer_window_score;        // 0.187
  const nWins = th.pacer_windows || 6;
  const winS = th.pacer_window_s || 30;

  const head = h("div", { class: "bd-head" },
    h("h2", {}, "Recordings & pacer check"),
    h("p", { class: "section__lede" },
      `Continuous stretches of 2.5 minutes or longer are split into ${nWins} windows of ${winS} seconds and scored to check whether heartbeats rose and fell at a breathing pacer's rhythm.`));

  if (!recs.length) {
    return h("section", { class: "section bd-rec" },
      head,
      h("div", { class: "bd-rec__empty" },
        h("h3", {}, "No continuous recordings in this export"),
        h("p", {}, "Every burst in this file was shorter than 2.5 minutes (normal 5-minute spot bursts are 45 seconds each). Start a 3-minute continuous recording on the band to see the pacer check here.")));
  }

  let recIdx = 0;
  // Default rate: whichever precomputed rate in [6, 10, 15] passed the most windows on recording 0
  const pickBestRate = rec => {
    let best = 6, bestPass = -1;
    for (const rate of [6, 10, 15]) {
      const p = rec.pacer && rec.pacer[String(rate)];
      if (p && p.n_pass > bestPass) { bestPass = p.n_pass; best = rate; }
    }
    return best;
  };
  let rate = pickBestRate(recs[0]);

  const panelHost = h("div", {});
  let traceOff = null;
  off.push(() => { if (traceOff) traceOff(); });

  const rateBtns = TEST_RATES.map(rt => {
    const b = h("button", {
      class: "bd-rate-btn",
      type: "button",
      "aria-pressed": String(rt === rate),
      onclick: () => {
        rate = rt;
        rateBtns.forEach(x => x.btn.setAttribute("aria-pressed", String(x.rt === rate)));
        paint();
      },
    }, `${rt} /min`);
    return { rt, btn: b };
  });

  const recSelect = recs.length > 1
    ? h("div", { class: "bd-rec__field" },
      h("label", { class: "bd-rec__label", for: "bd-rec-pick" }, `Recording (${recs.length} found)`),
      h("select", {
        class: "bd-rec__select",
        id: "bd-rec-pick",
        onchange: e => {
          recIdx = Number(e.target.value);
          rate = pickBestRate(recs[recIdx]);
          rateBtns.forEach(x => x.btn.setAttribute("aria-pressed", String(x.rt === rate)));
          paint();
        },
      }, recs.map((rec, i) => h("option", { value: String(i) }, `${dayTime(rec.t_ms)} · ${fmt.num(rec.dur_s, 0)} s · ${fmt.int(rec.rr_ms.length)} beats`))))
    : h("div", { class: "bd-rec__field" },
      h("span", { class: "bd-rec__label" }, "1 continuous recording found"),
      h("p", { class: "micro", style: { color: "var(--ink)" } }, `${fmt.stamp(recs[0].t_ms)} · ${fmt.num(recs[0].dur_s, 1)} s · ${fmt.int(recs[0].rr_ms.length)} beats`));

  function paint() {
    if (traceOff) { traceOff(); traceOff = null; }
    const rec = recs[recIdx];
    // Use precomputed pacer result if available, otherwise score live via pacer_for (0 network requests!)
    const res = (rec.pacer && rec.pacer[String(rate)]) || pacer_for(rec, rate, minPass);
    const following = res.n_pass >= minPass;

    const rateSummary = TEST_RATES.map(rt => {
      const pr = (rec.pacer && rec.pacer[String(rt)]) || pacer_for(rec, rt, minPass);
      const yes = pr.n_pass >= minPass;
      return h("span", { class: yes ? "is-yes" : null }, `${rt} /min: ${pr.n_pass}/${nWins}`);
    });

    const verdict = h("div", { class: "bd-pacer-verdict", dataset: { yes: following ? "1" : "0" } },
      h("span", { class: "bd-head__k", style: { color: "var(--ink)" } }, `Tested at ${rate} breaths/min`),
      h("span", { class: "num bd-pacer-verdict__num" }, fmt.int(res.n_pass), h("span", { class: "unit" }, `of ${nWins}`)),
      h("p", { class: "bd-pacer-verdict__word" }, following ? `Following at ${rate} /min` : `Not following at ${rate} /min`),
      h("p", { class: "small", style: { color: "var(--ink)" } }, following
        ? `${res.n_pass} of ${nWins} windows scored above ${fmt.num(cut, 3)} (strict rule asks for ${minPass}).`
        : `Only ${res.n_pass} of ${nWins} windows scored above ${fmt.num(cut, 3)}; the strict call asks for ${minPass}.`),
      h("div", { class: "bd-pacer-summary", "aria-label": "Scores across tested breathing rates" }, rateSummary));

    // Beat-to-beat interval trace across the 180 s (6 x 30 s) window grid
    const traceHost = h("div", {
      class: "chart bd-rec__trace",
      role: "img",
      "aria-label": `Beat-to-beat intervals across ${nWins} thirty-second windows of this recording, tested at ${rate} breaths a minute. ${res.n_pass} of ${nWins} windows passed.`,
    });
    const TOTAL = nWins * winS;
    traceOff = autosize(traceHost, W => {
      const H = 200, m = { l: 60, r: 10, t: 10, b: 26 };
      const plotW = W - m.l - m.r, plotH = H - m.t - m.b;
      const x = t => m.l + (Math.min(TOTAL, Math.max(0, t)) / TOTAL) * plotW;
      const vals = [];
      for (let i = 0; i < rec.beat_s.length; i++) if (rec.beat_s[i] <= TOTAL) vals.push(rec.rr_ms[i]);
      const med = vals.length ? median(vals) : 900;
      const lo = vals.length ? Math.min(med - 100, Math.min(...vals) - 20) : 700;
      const hi = vals.length ? Math.max(med + 100, Math.max(...vals) + 20) : 1100;
      // Shorter interval (faster heart) sits higher on the trace, matching Breathe
      const y = rr => m.t + ((rr - lo) / ((hi - lo) || 1)) * plotH;

      const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
      for (let k = 0; k < nWins; k++) {
        svg.append(s("rect", {
          class: "bd-rec__trace-col",
          dataset: { pass: res.passed[k] ? "1" : "0" },
          x: x(k * winS),
          y: m.t,
          width: x((k + 1) * winS) - x(k * winS),
          height: plotH,
        }));
      }
      const pts = [];
      let prevT = null;
      for (let i = 0; i < rec.beat_s.length; i++) {
        const bt = rec.beat_s[i], rr = rec.rr_ms[i];
        if (bt > TOTAL) break;
        if (prevT !== null && bt - prevT > Math.max(2.5, (2.2 * rr) / 1000)) pts.push([0, null]);
        pts.push([x(bt), y(rr)]);
        prevT = bt;
      }
      svg.append(
        s("path", { class: "bd-rec__trace-line", d: linePath(pts) }),
        s("rect", { x: m.l, y: m.t, width: plotW, height: plotH, fill: "none", stroke: "var(--ink)", "stroke-width": 2.5 }),
        s("text", { class: "chart__tick", x: m.l - 8, y: m.t + 11, "text-anchor": "end" }, `${fmt.num(lo)} ms`),
        s("text", { class: "chart__tick", x: m.l - 8, y: m.t + plotH - 2, "text-anchor": "end" }, `${fmt.num(hi)} ms`));
      for (let k = 0; k <= nWins; k++) {
        svg.append(s("text", { class: "chart__tick", x: x(k * winS), y: H - 6, "text-anchor": k === 0 ? "start" : k === nWins ? "end" : "middle" }, mmss(k * winS)));
      }
      return svg;
    });

    const winsEl = h("ol", { class: "bd-wins", "aria-label": "Pacer scores by 30-second window" },
      res.scores.map((sc, k) => h("li", { class: "bd-win", dataset: { pass: res.passed[k] ? "1" : "0" } },
        h("span", { class: "bd-win__idx" }, `Win ${k + 1}`),
        h("span", { class: "bd-win__word" }, res.passed[k] ? "Pass" : "Miss"),
        h("span", { class: "bd-win__score" }, has(sc) ? fmt.num(sc, 2) : "n/a"))));

    const b45 = (rec.breath_per_45s || []).filter(has);
    const b45El = h("div", { class: "bd-b45" },
      h("b", {}, "45 s breathing estimates:"),
      b45.length
        ? h("div", { class: "bd-b45__vals" }, rec.breath_per_45s.map((v, i) => h("span", {}, has(v) ? `#${i + 1}: ${fmt.num(v, 1)} /min` : `#${i + 1}: n/a`)))
        : h("span", {}, "none computed"));

    panelHost.replaceChildren(
      h("div", { class: "bd-rec__panel" },
        verdict,
        h("div", { class: "bd-rec__visual" }, traceHost, winsEl, b45El)));
  }

  paint();

  return h("section", { class: "section bd-rec" },
    head,
    h("div", { class: "bd-rec__controls" },
      recSelect,
      h("div", { class: "bd-rec__field" },
        h("span", { class: "bd-rec__label" }, "Check against pacer rate (computed live in browser)"),
        h("div", { class: "bd-rates", role: "group", "aria-label": "Test pacer breathing rate" }, rateBtns.map(x => x.btn)))),
    panelHost,
    h("p", { class: "small bd-breath__caveat" },
      "Evidence limit: on held-out public ECG recordings (8 paced people on the one-time final test), a 30-second window recognized pacing in 86.3% of cases (95% interval 72.8% to 98.7%) while passing 2.7% off-pace and 26.3% of people with a natural ~6/min heart rhythm. Never yet tested on a paced session recorded on this band."));
}

/* =====================================================================================
   SECTION 6: ASSUMPTIONS (out.assumptions, meta.sleep_known) & ENGINE / NETWORK RECEIPT
   ===================================================================================== */
function buildAssumptions(out, meta, net, netListeners) {
  const m = out.meta;
  const errEntries = Object.entries((m.input && m.input.score_errors) || {}).filter(([, v]) => v > 0);

  const flagGrid = h("div", { class: "bd-flags" },
    h("div", { class: "bd-flagcell", dataset: { known: m.sleep_known ? "1" : "0" } },
      h("span", {}, "meta.sleep_known"),
      h("b", {}, m.sleep_known ? "true (supplied)" : "false (unknown)")),
    h("div", { class: "bd-flagcell", dataset: { known: m.steps_known ? "1" : "0" } },
      h("span", {}, "meta.steps_known"),
      h("b", {}, m.steps_known ? "true (supplied)" : "false (unknown)")),
    h("div", { class: "bd-flagcell", dataset: { known: m.rhythm_learned.available ? "1" : "0" } },
      h("span", {}, "rhythm_learned"),
      h("b", {}, m.rhythm_learned.available ? "loaded (300 trees)" : "unavailable")),
    h("div", { class: "bd-flagcell", dataset: { known: "1" } },
      h("span", {}, "local days zone"),
      h("b", {}, m.time_zone || "device")));

  const list = h("ol", { class: "bd-assump__list" },
    (out.assumptions || []).map((line, i) =>
      h("li", {},
        h("span", { class: "bd-assump__idx" }, String(i + 1)),
        h("p", {}, line))));

  const errNotice = errEntries.length
    ? h("div", { class: "bd-assump__errors", role: "note" },
      `Score errors left empty (never fabricated): ${errEntries.map(([k, v]) => `${k}: ${fmt.int(v)}`).join(", ")}.`)
    : null;

  const receipt = buildProofSlip({ net, netListeners, mode: "result", runMeta: meta, out, detailed: true, id: "bd-network-proof" });

  return h("section", { class: "section bd-assump" },
    h("div", { class: "bd-head" },
      h("h2", {}, "Assumptions & receipt"),
      h("p", { class: "section__lede" }, "Every assumption the scoring engine reported on this export, printed verbatim beside the raw input counts and the live browser Performance API audit.")),
    h("div", { class: "bd-assump__grid" },
      h("div", { class: "bd-assump__left" }, flagGrid, errNotice, list),
      receipt.el));
}

export default createBandScreen();
