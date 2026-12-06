// Even Keel shell: hash router with query parameters, data loader, navigation, sync, reduced motion, receipt deep links.
import { h } from "./ui/dom.js";
import { fmt } from "./ui/format.js";
import { motion } from "./ui/motion.js";
import { initReceipts, openReceipt, findReceipt } from "./ui/receipt.js";

// A destination is one entry here plus one <a class="nav__item" data-route="..."> in index.html. The navigation takes six.
const ROUTES = {
  "/": () => import("./screens/now.js"),
  "/breathe": () => import("./screens/breathe.js"),
  "/rhythm": () => import("./screens/rhythm.js"),
  "/lab": () => import("./screens/lab.js"),
  "/kit": () => import("./ui/kit.js"),          // not in the navigation: the shared patterns on one page, for review pictures
};
const main = document.getElementById("main");
const syncbox = document.getElementById("syncbox");
const data = { state: null, evidence: null, program: null };
// The sync state every screen can read as ctx.sync (ctx.api is the same object). It changes in place; listen for "sync:change" on document.
//   phase: "idle" | "busy" | "ok" | "fail"     last: null | {ok, took_s, new_readings, new_nights, error, at_ms, simulated}
//   newNights: dates ("2026-12-05") the last sync added; screens mark those nights as new      run(): start a sync
const api = { available: false, busy: false, phase: "idle", startedMs: 0, simulated: false, last: null, newNights: [], message: "", run: () => runSync() };
let cleanup = null, renderToken = 0, firstRender = true, openSheetRef = null, previewRan = null, ticker = 0;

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
  const m = data.state?.meta || {}, nights = data.state?.nights || [];
  const lastMs = Math.max(m.last_rest_reading_ms || 0, m.last_reading_ms || 0, data.state?.latest?.t_ms || 0);
  const age = Date.now() - lastMs;
  return { lastMs, ageMs: age, stale: !lastMs || age > 6 * 3600000, ago: lastMs ? fmt.ago(lastMs) : "never", built: m.generated_local || null,
    lastNight: nights.length ? nights[nights.length - 1].date : null };
}

/* ---------- Sync: a first-class moment. The bar shows it on every screen; Now shows it large (js/ui/syncpanel.js). ---------- */
async function detectApi() {
  try {
    const r = await fetch("api/health", { cache: "no-store" });
    if (!r.ok) return false;
    const j = await r.json();
    return !!(j && j.ok && j.sync);
  } catch { return false; }
}
const ICON_SYNC = () => { const t = document.createElement("template"); t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 0 1-13.7 5.6M4 12a8 8 0 0 1 13.7-5.6"/><path d="M18 2.5v4h-4M6 21.5v-4h4"/></svg>'; return t.content.firstChild; };
const elapsedS = () => Math.max(0, Math.round((performance.now() - api.startedMs) / 1000));
/** One sentence for the outcome of the last sync. A failure is the server's own sentence, word for word. */
export function syncSentence(last = api.last) {
  if (!last) return "";
  if (!last.ok) return last.error;
  const took = `Synced in ${fmt.num(last.took_s, 0)} s`;
  return last.new_readings || last.new_nights
    ? `${took}: ${fmt.plural(last.new_readings || 0, "new reading")}, ${fmt.plural(last.new_nights || 0, "new night")}.`
    : `${took}. Nothing new has reached Sensor Bio from the band yet.`;
}
function emitSync() {
  api.message = api.busy ? "Asking the Sensor Bio API for new data." : syncSentence();
  renderSync();
  clearInterval(ticker);
  if (api.busy) ticker = setInterval(() => { for (const el of document.querySelectorAll("[data-sync-elapsed]")) el.textContent = `${elapsedS()} s`; }, 250);
  document.dispatchEvent(new CustomEvent("sync:change", { detail: api }));
}
function renderSync() {
  if (!data.state) return;
  const f = freshness(), canSync = api.available || api.simulated;
  let head, detail, more;
  if (api.busy) { head = "Syncing"; detail = h("span", { "data-sync-elapsed": "" }, `${elapsedS()} s`); more = "Asking the Sensor Bio API for new data."; }
  else if (api.last && !api.last.ok) { head = "Sync failed"; detail = "last snapshot shown"; more = api.last.error; }
  else if (api.last) { head = "Synced"; detail = api.last.new_nights ? fmt.plural(api.last.new_nights, "new night") : api.last.new_readings ? fmt.plural(api.last.new_readings, "new reading") : "nothing new"; more = syncSentence(); }
  else { head = f.lastMs ? "Last reading" : "No readings yet"; detail = f.lastMs ? f.ago : ""; more = `${f.lastMs ? fmt.stamp(f.lastMs) + ". " : ""}${f.built ? `Snapshot built ${f.built}.` : ""}`; }
  const kids = [h("div", { class: "syncbox__when" }, h("b", {}, h("span", {}, head, " "), h("span", {}, detail)), h("span", { class: "syncbox__more" }, more))];
  if (canSync) kids.push(h("button", { class: "btn btn--quiet syncbox__btn" + (api.busy ? " is-busy" : ""), type: "button", disabled: api.busy, onclick: () => runSync(),
    "aria-label": api.busy ? "Syncing the band" : "Sync band: pull the newest nights and readings from Sensor Bio" },
    ICON_SYNC(), h("span", { class: "syncbox__label" }, api.busy ? "Syncing" : api.last && !api.last.ok ? "Try again" : "Sync band")));
  syncbox.dataset.phase = api.phase;
  syncbox.replaceChildren(...kids);
}
const wait = ms => new Promise(r => setTimeout(r, ms));
/** #/?sync=preview-busy | preview-ok | preview-new | preview-fail: the same code path with a stand-in answer, labelled SIMULATED on screen. No request is made. */
async function previewAnswer(kind) {
  await wait(kind === "busy" ? 600000 : 1400);
  if (kind === "fail") return { ok: false, error: "Could not reach the Sensor Bio API. Check the internet connection and try again." };
  return kind === "new" ? { ok: true, took_s: 6, new_nights: 1, new_readings: 96 } : { ok: true, took_s: 6, new_nights: 0, new_readings: 0 };
}
async function runSync({ preview = null } = {}) {
  if (api.busy) return;
  const before = new Set((data.state?.nights || []).map(n => n.date));
  Object.assign(api, { busy: true, phase: "busy", startedMs: performance.now(), simulated: !!preview });
  emitSync();
  let j;
  try {
    if (preview) j = await previewAnswer(preview);
    else {
      const r = await fetch("api/sync", { method: "POST" });
      j = await r.json().catch(() => ({ ok: false, error: `The sync service answered ${r.status}.` }));
    }
    if (j.ok && !preview) await loadData();
  } catch (err) {
    j = { ok: false, error: j && j.ok ? `The sync finished, but the new snapshot did not load. ${err.message}` : "The sync service on this laptop did not answer. Check that server.py is still running." };
  }
  const took_s = typeof j.took_s === "number" ? j.took_s : (performance.now() - api.startedMs) / 1000;
  api.busy = false;
  if (j.ok) {
    const nights = (data.state.nights || []).map(n => n.date);
    api.newNights = preview === "new" ? nights.slice(-1) : nights.filter(d => !before.has(d));
    api.last = { ok: true, took_s, new_readings: j.new_readings || 0, new_nights: j.new_nights || 0, at_ms: Date.now(), simulated: !!preview };
    api.phase = "ok";
    await render({ keepScroll: true });          // every screen redraws from the new snapshot
    emitSync();
  } else {
    api.last = { ok: false, error: j.error || "The sync did not finish.", at_ms: Date.now(), simulated: !!preview };
    api.phase = "fail";
    emitSync();
  }
}

/* ---------- Render ---------- */
function ensureCSS(href) {
  if (!href || document.querySelector(`link[href="${href}"]`)) return Promise.resolve();
  return new Promise(resolve => { const l = h("link", { rel: "stylesheet", href }); l.onload = l.onerror = resolve; document.head.append(l); });
}
function markNav(path) {
  const items = document.querySelectorAll(".nav__item");
  for (const a of items) a.dataset.route === path ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  document.querySelector(".nav")?.style.setProperty("--nav-n", items.length);
}
function showError(title, detail) {
  main.replaceChildren(h("div", { class: "screen" }, h("header", { class: "screen__head" }, h("h1", { tabindex: "-1" }, title), h("p", {}, detail))));
}

async function render({ keepScroll = false } = {}) {
  const token = ++renderToken;
  const { path, query } = parseHash();
  motion.force(query.motion);
  if (query.navtest && !document.querySelector(".nav__item[data-test]")) {       // #/?navtest=6 pads the navigation to six, to picture it before the last two screens exist
    const nav = document.querySelector(".nav"), svg = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="4" y="4" width="16" height="16"/></svg>';
    for (const name of ["Sleep", "Trends"].slice(0, Math.max(0, Number(query.navtest) - nav.children.length))) { const a = h("a", { class: "nav__item", href: location.hash, "data-test": "" }, h("span", {}, name)); a.insertAdjacentHTML("afterbegin", svg); nav.append(a); }
  }
  markNav(path);
  let mod;
  try { mod = (await ROUTES[path]()).default; await ensureCSS(mod.css); }
  catch (err) { console.error(err); return showError("This screen did not load", String(err.message || err)); }
  if (token !== renderToken) return;
  if (openSheetRef) { openSheetRef.close(); openSheetRef = null; }
  if (cleanup) { try { cleanup(); } catch (err) { console.error(err); } cleanup = null; }
  document.title = `${mod.title} | Even Keel`;
  const root = h("div", { class: "screen", dataset: { screen: path } });
  const ctx = { ...data, path, query, navigate, setQuery, motion, api, sync: api, fresh: freshness() };
  main.replaceChildren(root);
  try { cleanup = mod.render(root, ctx) || null; }
  catch (err) { console.error(err); showError("This screen hit a problem", String(err.message || err)); }
  renderSync();
  if (!firstRender && !keepScroll) {
    window.scrollTo(0, 0);
    (root.querySelector("h1") || main).focus({ preventScroll: true });
  }
  firstRender = false;
  if (query.receipt && findReceipt(query.receipt)) openSheetRef = openReceipt(query.receipt);
  if (query.t) setTimeout(() => motion.freezeAt(Number(query.t) || 0), 80);      // #/?t=1200 holds the entrance at 1.2 s
  const pv = /^preview-(busy|ok|new|fail)$/.exec(query.sync || "");
  if (pv && previewRan !== query.sync) { previewRan = query.sync; runSync({ preview: pv[1] }); }
  if (query.audit) import("./ui/audit.js").then(m => m.audit());                 // #/?audit=1 measures contrast and the tab order: see DESIGN.md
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
  emitSync();
})();
