// Even Keel shell: hash router with query parameters, data loader, navigation, sync, reduced motion, receipt deep links.
import { h } from "./ui/dom.js";
import { fmt } from "./ui/format.js";
import { motion } from "./ui/motion.js";
import { initReceipts, openReceipt, findReceipt } from "./ui/receipt.js";

const ROUTES = {
  "/": () => import("./screens/now.js"),
  "/breathe": () => import("./screens/breathe.js"),
  "/rhythm": () => import("./screens/rhythm.js"),
  "/lab": () => import("./screens/lab.js"),
};
const main = document.getElementById("main");
const syncbox = document.getElementById("syncbox");
const data = { state: null, evidence: null, program: null };
const api = { available: false, busy: false, message: "" };
let cleanup = null, renderToken = 0, firstRender = true, openSheetRef = null;

/* ---------- URL: #/path?key=value ---------- */
export function parseHash(hash = location.hash) {
  const raw = hash.replace(/^#/, "") || "/";
  const [p, q = ""] = raw.split("?");
  const path = ROUTES[p] ? p : ROUTES["/" + p.replace(/^\/+|\/+$/g, "")] ? "/" + p.replace(/^\/+|\/+$/g, "") : "/";
  return { path, query: Object.fromEntries(new URLSearchParams(q)) };
}
function buildHash(path, query) {
  const q = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== null && v !== undefined && v !== "")).toString();
  return "#" + path + (q ? "?" + q : "");
}
/** Change query parameters without re-rendering the screen (for state the screen already shows). */
function setQuery(patch) {
  const { path, query } = parseHash();
  history.replaceState(null, "", buildHash(path, { ...query, ...patch }));
}
/** Go to a route (re-renders). navigate("/breathe", {source: "sim"}) */
function navigate(path, query = {}) { location.hash = buildHash(path, query); }

/* ---------- Data ---------- */
async function getJSON(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r.json();
}
async function loadData() {
  const [state, evidence, program] = await Promise.all([getJSON("data/state.json"), getJSON("data/evidence.json"), getJSON("data/program.json")]);
  Object.assign(data, { state, evidence, program });
  initReceipts({ evidence, state });
}
function freshness() {
  const m = data.state?.meta || {};
  const lastMs = Math.max(m.last_rest_reading_ms || 0, m.last_reading_ms || 0, data.state?.latest?.t_ms || 0);
  const age = Date.now() - lastMs;
  return { lastMs, ageMs: age, stale: !lastMs || age > 6 * 3600000, ago: lastMs ? fmt.ago(lastMs) : "never", built: m.generated_local || null };
}

/* ---------- Sync control (only when the local API exists) ---------- */
async function detectApi() {
  try {
    const r = await fetch("api/health", { cache: "no-store" });
    if (!r.ok) return false;
    const j = await r.json();
    return !!(j && j.ok && j.sync);
  } catch { return false; }
}
const ICON_SYNC = () => { const t = document.createElement("template"); t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 0 1-13.7 5.6M4 12a8 8 0 0 1 13.7-5.6"/><path d="M18 2.5v4h-4M6 21.5v-4h4"/></svg>'; return t.content.firstChild; };
function renderSync() {
  if (!data.state) return;
  const f = freshness();
  const kids = [h("div", { class: "syncbox__when" },
    h("b", {}, f.lastMs ? `Last reading ${f.ago}` : "No readings yet"),
    h("span", { class: "syncbox__more" }, f.lastMs ? `${fmt.stamp(f.lastMs)}. ` : "", f.built ? `Snapshot built ${f.built}.` : ""))];
  if (api.available) {
    kids.push(h("button", { class: "btn btn--quiet" + (api.busy ? " is-busy" : ""), type: "button", disabled: api.busy, onclick: runSync }, ICON_SYNC(), api.busy ? "Syncing" : "Sync band"));
    if (api.message) kids.push(h("p", { class: "syncbox__more", role: "status" }, api.message));
  }
  syncbox.dataset.stale = String(f.stale);
  syncbox.replaceChildren(...kids);
}
async function runSync() {
  if (api.busy) return;
  api.busy = true; api.message = "Asking the Sensor Bio API for new data."; renderSync();
  try {
    const r = await fetch("api/sync", { method: "POST" });
    const j = await r.json().catch(() => ({ ok: false, error: `The sync service answered ${r.status}.` }));
    if (!j.ok) throw new Error(j.error || "The sync did not finish.");
    await loadData();
    api.message = (j.new_readings || j.new_nights)
      ? `Synced in ${fmt.num(j.took_s, 0)} s: ${fmt.plural(j.new_readings || 0, "new reading")}, ${fmt.plural(j.new_nights || 0, "new night")}.`
      : `Synced in ${fmt.num(j.took_s, 0)} s. Nothing new on the band's side yet.`;
    api.busy = false;
    await render({ keepScroll: true });
  } catch (err) {
    api.busy = false;
    api.message = `Sync failed. ${err.message} Showing the last snapshot.`;
    renderSync();
  }
}

/* ---------- Render ---------- */
function ensureCSS(href) {
  if (!href || document.querySelector(`link[href="${href}"]`)) return Promise.resolve();
  return new Promise(resolve => { const l = h("link", { rel: "stylesheet", href }); l.onload = l.onerror = resolve; document.head.append(l); });
}
function markNav(path) {
  for (const a of document.querySelectorAll(".nav__item")) a.dataset.route === path ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
}
function showError(title, detail) {
  main.replaceChildren(h("div", { class: "screen" }, h("header", { class: "screen__head" }, h("h1", { tabindex: "-1" }, title), h("p", {}, detail))));
}

async function render({ keepScroll = false } = {}) {
  const token = ++renderToken;
  const { path, query } = parseHash();
  motion.force(query.motion);
  markNav(path);
  let mod;
  try { mod = (await ROUTES[path]()).default; await ensureCSS(mod.css); }
  catch (err) { console.error(err); return showError("This screen did not load", String(err.message || err)); }
  if (token !== renderToken) return;
  if (openSheetRef) { openSheetRef.close(); openSheetRef = null; }
  if (cleanup) { try { cleanup(); } catch (err) { console.error(err); } cleanup = null; }
  document.title = `${mod.title} | Even Keel`;
  const root = h("div", { class: "screen", dataset: { screen: path } });
  const ctx = { ...data, path, query, navigate, setQuery, motion, api, fresh: freshness() };
  main.replaceChildren(root);
  try { cleanup = mod.render(root, ctx) || null; }
  catch (err) { console.error(err); showError("This screen hit a problem", String(err.message || err)); }
  setTimeout(() => root.classList.add("is-settled"), 3300);      // every one-shot entrance is over: see "Settle" in DESIGN.md
  renderSync();
  if (!firstRender && !keepScroll) {
    window.scrollTo(0, 0);
    (root.querySelector("h1") || main).focus({ preventScroll: true });
  }
  firstRender = false;
  if (query.receipt && findReceipt(query.receipt)) openSheetRef = openReceipt(query.receipt);
}

// Receipts are part of the URL, so any open receipt can be linked or screenshotted.
document.addEventListener("receipt:open", e => setQuery({ receipt: e.detail.key }));
document.addEventListener("receipt:close", () => { setQuery({ receipt: null }); openSheetRef = null; });
window.addEventListener("hashchange", () => render());
motion.onChange(() => render({ keepScroll: true }));

(async function boot() {
  if (!location.hash) history.replaceState(null, "", "#/");
  try { await loadData(); }
  catch (err) {
    console.error(err);
    return showError("The data did not load", "Even Keel reads data/state.json, data/evidence.json and data/program.json. Serve the webapp folder (python -m http.server) and reload. " + err.message);
  }
  await render();
  api.available = await detectApi();
  renderSync();
})();
