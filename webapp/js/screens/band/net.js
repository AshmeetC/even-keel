// YOUR BAND: the request counter behind "not uploaded". It watches the browser's own resource timing for this page,
// and takes the scoring worker's entries from js/screens/band/worker.js, then counts every request that started after
// the file was chosen. It does not block anything: it only reports what the browser did.
export function netWatch(onChange) {
  const seen = [];                 // {url, kind, at, where: "page" | "worker"}
  let since = null, blind = false;
  const origin = performance.timeOrigin;
  const add = (e, where) => { seen.push({ ...e, where }); if (since !== null && e.at >= since) onChange(); };
  let po = null;
  try {
    po = new PerformanceObserver(list => { for (const e of list.getEntries()) add({ url: e.name, kind: e.initiatorType, at: origin + e.startTime }, "page"); });
    po.observe({ type: "resource", buffered: true });
  } catch { blind = true; }
  return {
    /** start counting now (the moment a file is chosen) */
    start() { since = origin + performance.now(); onChange(); },
    stop() { since = null; },
    fromWorker(msg) { if (msg.type === "net-blind") blind = true; else add({ url: msg.url, kind: msg.kind, at: msg.at }, "worker"); },
    /** requests since start(): [{url, kind, at, where, local}] */
    list() {
      if (since === null) return [];
      return seen.filter(e => e.at >= since).map(e => {
        let local = false, path = e.url;
        try { const u = new URL(e.url, location.href); local = u.origin === location.origin; path = local ? u.pathname.split("/").slice(-2).join("/") : u.host; } catch { /* keep the raw text */ }
        return { ...e, local, path };
      });
    },
    get counting() { return since !== null; },
    get blind() { return blind; },
    destroy() { if (po) po.disconnect(); },
  };
}
