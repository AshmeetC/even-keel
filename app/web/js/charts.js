/* Shared helpers: formatting, data loading and small SVG charts drawn at the container's real width. */
(function () {
  const SB = (window.SB = window.SB || {});
  const C = (SB.C = { paper: "#EEF1F5", panel: "#FAFBFD", ink: "#18202E", muted: "#586379", dusk: "#34466E", duskSoft: "#DCE2EE", you: "#B0306A", group: "#AEB9CC", groupDeep: "#7D8AA3", breath: "#1F7A72", breathSoft: "#D3E9E6", line: "#D3D9E3", warn: "#8A5A00" });

  SB.esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  SB.num = (v, nd = 0) => (v == null || !isFinite(v) ? "n/a" : Number(v).toLocaleString("en-US", { minimumFractionDigits: nd, maximumFractionDigits: nd }).replace(/^-/, "−"));
  SB.clock = (bedH) => {
    if (bedH == null) return "n/a";
    let h = ((bedH % 24) + 24) % 24;
    let m = Math.round((h % 1) * 60);
    let hh = Math.floor(h);
    if (m === 60) { m = 0; hh = (hh + 1) % 24; }
    return String(hh).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  };
  SB.hm = (hours) => {
    if (hours == null) return "n/a";
    const h = Math.floor(hours), m = Math.round((hours - h) * 60);
    return m === 60 ? `${h + 1} h` : m ? `${h} h ${m} min` : `${h} h`;
  };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  SB.date = (iso, withYear) => {
    if (!iso) return "n/a";
    const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
    return `${d} ${MONTHS[m - 1]}${withYear ? " " + y : ""}`;
  };
  SB.span = (s) => (s && s.from ? `${SB.date(s.from)} to ${SB.date(s.to, true)}` : "no dates");
  SB.time = (iso) => (iso ? iso.slice(11, 16) : "");
  SB.plural = (n, one, many) => `${SB.num(n)} ${n === 1 ? one : many || one + "s"}`;
  SB.words = (n) => ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][n] || String(n);

  /* ---------- data: JSON over http, bundle.js when opened from the folder ---------- */
  SB.load = async function () {
    const names = ["meta", "you", "twin", "forecast_log", "moments", "friends", "longview"];
    const out = { source: "json", sessions: [] };
    const bundle = window.SB_DATA;
    if (location.protocol === "file:") {
      if (!bundle) throw new Error("data/bundle.js is missing. Run app/export_data.py first.");
      Object.assign(out, bundle, { source: "bundle" });
      return out;
    }
    await Promise.all(names.map(async (n) => {
      try {
        const r = await fetch(`data/${n}.json`, { cache: "no-store" });
        out[n] = r.ok ? await r.json() : null;
      } catch (e) { out[n] = null; }
    }));
    if (!out.you && bundle) { Object.assign(out, bundle, { source: "bundle" }); return out; }
    try {
      const r = await fetch("data/sessions/index.json", { cache: "no-store" });
      if (r.ok) {
        const idx = await r.json();
        for (const f of idx.files || []) {
          try {
            const s = await fetch(`data/sessions/${encodeURIComponent(f)}`, { cache: "no-store" });
            out.sessions.push(s.ok ? { file: f, data: await s.json() } : { file: f, error: `HTTP ${s.status}` });
          } catch (e) { out.sessions.push({ file: f, error: "unreadable" }); }
        }
      }
    } catch (e) { /* no sessions folder index */ }
    return out;
  };

  /* ---------- charts ---------- */
  const mounts = [];
  SB.mount = function (el, draw) {
    const render = () => {
      const w = Math.max(240, Math.floor(el.clientWidth || el.getBoundingClientRect().width || 320));
      el.innerHTML = draw(w);
    };
    render();
    mounts.push({ el, render, w: el.clientWidth });
    if (window.ResizeObserver) {
      let last = el.clientWidth;
      new ResizeObserver(() => { if (Math.abs(el.clientWidth - last) > 4) { last = el.clientWidth; render(); } }).observe(el);
    }
    return render;
  };

  SB.scale = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
  SB.ticks = function (min, max, count) {
    const span = max - min || 1;
    const raw = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
    const t = [];
    for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) t.push(+v.toFixed(6));
    return t;
  };

  /* A horizontal strip: group middle half as a band, group median as a tick, the wearer as a dot. */
  SB.rangeStrip = function (w, o) {
    const pad = 14, h = 64, y = 22;
    const vals = [o.you, o.p25, o.p75, o.median].filter((v) => v != null);
    let lo = o.min != null ? o.min : Math.min(...vals), hi = o.max != null ? o.max : Math.max(...vals);
    const m = (hi - lo) * 0.18 || 1; lo -= m; hi += m;
    const x = SB.scale(lo, hi, pad, w - pad);
    const fmt = o.fmt || ((v) => SB.num(v, 0));
    const ticks = SB.ticks(lo, hi, w < 420 ? 4 : 6);
    let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${SB.esc(o.aria || "")}">`;
    s += `<line x1="${pad}" x2="${w - pad}" y1="${y}" y2="${y}" stroke="${C.line}" stroke-width="2"/>`;
    if (o.p25 != null) {
      s += `<rect x="${x(o.p25)}" y="${y - 9}" width="${Math.max(2, x(o.p75) - x(o.p25))}" height="18" rx="4" fill="${C.group}"/>`;
      s += `<line x1="${x(o.median)}" x2="${x(o.median)}" y1="${y - 13}" y2="${y + 13}" stroke="${C.groupDeep}" stroke-width="3"/>`;
    }
    for (const t of ticks) {
      if (x(t) < pad - 1 || x(t) > w - pad + 1) continue;
      s += `<line x1="${x(t)}" x2="${x(t)}" y1="${y + 16}" y2="${y + 20}" stroke="${C.groupDeep}"/>`;
      s += `<text x="${x(t)}" y="${y + 34}" text-anchor="middle">${SB.esc(fmt(t))}</text>`;
    }
    if (o.you != null) s += `<circle cx="${x(o.you)}" cy="${y}" r="8" fill="${C.you}" stroke="${C.panel}" stroke-width="3"/>`;
    return s + "</svg>";
  };

  /* An interval bar for a forecast: lo..hi band, estimate tick, optional reference marker. */
  SB.intervalBar = function (w, o) {
    const pad = 10, h = 34, y = 12;
    const x = SB.scale(o.min, o.max, pad, w - pad);
    const c = (v) => Math.max(pad, Math.min(w - pad, x(v)));
    let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">`;
    s += `<line x1="${pad}" x2="${w - pad}" y1="${y}" y2="${y}" stroke="#3B465C" stroke-width="2"/>`;
    s += `<rect x="${c(o.lo)}" y="${y - 6}" width="${Math.max(3, c(o.hi) - c(o.lo))}" height="12" rx="6" fill="#56688F"/>`;
    if (o.ref != null) s += `<line x1="${c(o.ref)}" x2="${c(o.ref)}" y1="${y - 10}" y2="${y + 10}" stroke="#C3CBDA" stroke-width="2" stroke-dasharray="2 2"/>`;
    s += `<circle cx="${c(o.est)}" cy="${y}" r="7" fill="#fff"/>`;
    s += `<text x="${pad}" y="${h - 1}" text-anchor="start">${SB.esc(o.minLabel || o.min)}</text>`;
    s += `<text x="${w - pad}" y="${h - 1}" text-anchor="end">${SB.esc(o.maxLabel || o.max)}</text>`;
    return s + "</svg>";
  };
})();
