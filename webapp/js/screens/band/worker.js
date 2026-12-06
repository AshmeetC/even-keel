// YOUR BAND: the scoring worker, wrapped. It does three things and then hands over to the engine unchanged:
//   1. reports every network request this worker makes ({type: "net", url, kind, at}), so the screen can count them
//      (a worker's requests never show in the page's own resource timing);
//   2. loads the learned rhythm model now, so scoring a file later needs nothing more from the network;
//   3. imports js/sb/exportlab_worker.js, which listens for jobs and posts "ready", "progress", "result" or "error".
const origin = performance.timeOrigin;
try {
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) self.postMessage({ type: "net", url: e.name, kind: e.initiatorType, at: origin + e.startTime });
  }).observe({ type: "resource", buffered: true });
} catch { /* no resource timing in this browser: the screen says the count covers the page only */ self.postMessage({ type: "net-blind" }); }

try { await import("../../sb/rhythm_learned.js"); } catch { /* the engine reports the learned score as not available */ }
await import("../../sb/exportlab_worker.js");
