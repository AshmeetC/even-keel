// Persistent worker for running sb feature calls with hang / crash isolation.
import { parentPort } from "node:worker_threads";
import * as sb from "../../webapp/js/sb/index.js";

parentPort.on("message", ({ id, fn, args }) => {
  try {
    const res = sb[fn](...args);
    parentPort.postMessage({ id, ok: true, res });
  } catch (err) {
    parentPort.postMessage({
      id,
      ok: false,
      error: `${err?.name || "Error"}: ${err?.message || String(err)}`,
      stack: err?.stack ? err.stack.split("\n").slice(0, 3).join(" | ") : "",
    });
  }
});
