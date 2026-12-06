// Export Lab worker: reads raw exports and scores them off the main thread. Nothing leaves the machine.
//
//   const w = new Worker(new URL("./exportlab_worker.js", import.meta.url), { type: "module" });
//   w.onmessage = ({ data }) => {
//     if (data.type === "progress") ...   // { stage: "read" | "prepare" | "score", done, total, fraction, file, files }
//     if (data.type === "result")   ...   // { result, summary }   result is shaped like the app's state.json
//     if (data.type === "error")    ...   // { message }
//   };
//   w.postMessage({ id: 1, file });                         // a File from a drop or an <input type=file>
//   w.postMessage({ id: 2, files: [f1, f2], options: { rates: [6, 10, 15], tz: "Europe/London" } });
//   w.postMessage({ id: 3, text: csvText });                // or texts: [...], buffer: ArrayBuffer, buffers: [...]
//
// options are those of readings_from_beats in exportlab.js that can be posted (rates, thresholds, tz, sleep, steps,
// debug, and rhythm_score_learned: null to leave the learned score out). Several files are read as one wearer.
// Also runs as a Node worker_threads worker (used by tests/test_exportlab.mjs).
import { create_parser, parse_export_stream, run_export, summarize } from "./exportlab.js";

let port;                                               // { post(msg), listen(fn) }
if (typeof self !== "undefined" && typeof self.postMessage === "function" && typeof self.addEventListener === "function") {
  port = { post: m => self.postMessage(m), listen: fn => self.addEventListener("message", ev => fn(ev.data)) };
} else {
  const { parentPort } = await import("node:worker_threads");
  port = { post: m => parentPort.postMessage(m), listen: fn => parentPort.on("message", fn) };
}

function sources(msg) {
  if (msg.files && msg.files.length) return Array.from(msg.files);
  if (msg.file) return [msg.file];
  if (msg.texts && msg.texts.length) return Array.from(msg.texts);
  if (typeof msg.text === "string") return [msg.text];
  if (msg.buffers && msg.buffers.length) return Array.from(msg.buffers);
  if (msg.buffer) return [msg.buffer];
  return [];
}

async function handle(msg) {
  const id = msg && msg.id !== undefined ? msg.id : null;
  try {
    const list = sources(msg || {});
    if (!list.length) throw new Error("Nothing to read: post { file }, { files }, { text } or { buffer }.");
    const sizes = list.map(s => (typeof s === "string" ? s.length : typeof s.size === "number" ? s.size : s.byteLength || 0));
    const total = sizes.reduce((a, b) => a + b, 0), parser = create_parser(), t0 = Date.now();
    let before = 0, last = 0;
    for (let k = 0; k < list.length; k++) {
      await parse_export_stream(list[k], (done) => {
        const now = Date.now();
        if (now - last < 50 && done < sizes[k]) return;   // at most 20 progress messages a second
        last = now;
        port.post({ type: "progress", id, stage: "read", done: before + done, total, fraction: total ? 0.3 * (before + done) / total : 0, file: k + 1, files: list.length });
      }, parser);
      before += sizes[k];
    }
    const parsed = parser.finish(), t1 = Date.now();
    port.post({ type: "progress", id, stage: "prepare", done: 0, total: 1, fraction: 0.3, file: list.length, files: list.length });
    const opts = { ...(msg.options || {}) };
    let lastScore = 0;
    opts.on_progress = (stage, done, n) => {
      const now = Date.now();
      if (stage === "score" && done < n && now - lastScore < 50) return;
      lastScore = now;
      port.post({ type: "progress", id, stage, done, total: n, fraction: stage === "score" ? 0.35 + 0.65 * (n ? done / n : 1) : 0.3, file: list.length, files: list.length });
    };
    const result = await run_export(parsed, opts);
    result.meta.ms.read = t1 - t0;
    result.meta.ms.total = Date.now() - t0;
    port.post({ type: "result", id, result, summary: summarize(result.readings, { tz: opts.tz }) });
  } catch (e) {
    port.post({ type: "error", id, message: e && e.message ? e.message : String(e) });
  }
}

let queue = Promise.resolve();                          // one job at a time, in the order posted
port.listen(msg => { queue = queue.then(() => handle(msg)); });
port.post({ type: "ready" });
