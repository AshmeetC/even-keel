// Even Keel shell: hash router with query parameters, data loader, navigation, sync, reduced motion, receipt deep links.
import { h } from "./ui/dom.js";
import { fmt } from "./ui/format.js";
import { motion } from "./ui/motion.js";
import { initReceipts, openReceipt, findReceipt } from "./ui/receipt.js";
import { PUBLIC, moduleFor, publicQuery, noServer } from "./ui/publicmode.js";   // the public site (tools/build_public.py): the demo wearer, or your own band
import { visitorState, visitorRoute, visitorTag } from "./visitor/hook.js";      // a band connected (#/connect) or synced (#/account) in this tab; no-ops when none

// A destination is one entry here (the module path, imported when the route is first opened) plus one <a class="nav__item" data-route="...">
// in index.html (and one row in its More sheet if it is not in the phone's bottom bar). One menu, two groups: the wearer's screens
// (Now, Breathe, Trials, Nights, Sleep, Twin, Rhythm, Ask), then Your band, Lab and More (the feature hub at #/bench). See DESIGN.md.
const ROUTES = {
  "/": "./screens/now.js",
  "/breathe": "./screens/breathe.js",
  "/rhythm": "./screens/rhythm.js",
  "/nights": "./screens/nights.js",
  "/trials": "./screens/trials.js",    // Trials: one habit, 14 nights, a coin each evening, a verdict and a ledger
  "/schedule": "./screens/schedule.js", // Sleep window: your sleep timing, a window by printed rules, handed to Trials
  "/twin": "./screens/twin.js",        // Twin: published curves for your habits; your own twin stays locked until it passes its test
  "/band": "./screens/band.js",
  "/lab": "./screens/lab.js",
  "/bench": "./screens/bench.js",      // More: every other feature, each on its own page
  "/ask": "./screens/ask.js",          // Ask: a model writes the words, code checks every figure
  "/kit": "./ui/kit.js",          // not in the navigation: the shared patterns on one page, for review pictures
  "/connect": "./screens/connect.js",  // the More sheet and the demo tag: any wearer reads their own nights with their API key, in their browser
  "/cardcheck": "./ui/cardcheck.js",   // not in the navigation: every receipt beside its signed card, for review
  "/judge": "./screens/judge.js",      // not in the navigation: the phone page a judge opens from the QR code
  "/account": "./screens/account.js",  // the More sheet, the chip and the demo tag: sign in and link your own band (public site only; js/account/)
};
const main = document.getElementById("main");
const syncbox = document.getElementById("syncbox");
const data = { state: null, evidence: null, program: null };
// The sync state every screen can read as ctx.sync (ctx.api is the same object). It changes in place; listen for "sync:change" on document.
//   phase: "idle" | "busy" | "ok" | "fail"     last: null | {ok, took_s, new_readings, new_nights, error, at_ms, simulated}
//   newNights: dates ("2026-12-05") the last sync added; screens mark those nights as new      run(): start a sync
const api = { available: false, busy: false, phase: "idle", startedMs: 0, simulated: false, last: null, newNights: [], message: "", run: () => runSync({ preview: previewKind() }) };
/** "busy" | "ok" | "new" | "fail" while the URL is a rehearsal link (#/?sync=preview-new), else null */
function previewKind() { const m = /^preview-(busy|ok|new|fail)$/.exec(parseHash().query.sync || ""); return m ? m[1] : null; }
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
  const [state, evidence, program] = await Promise.all([getJSON(PUBLIC.stateUrl), getJSON("data/evidence.json"), getJSON("data/program.json")]);
  Object.assign(data, { state: visitorState(state) || state, evidence, program });   // a connected band's state replaces the snapshot in this tab only
  visitorTag(data.state);
  initReceipts({ evidence, state: data.state });
}
/** The newest hour with any heart rate on the map (state.hr_grid, local day and hour): {ms, label} or null.
 *  Heart-rate-only readings can run later than the newest scored reading, so the bar says the hour, not a minute. */
function newestHour() {
  const g = data.state?.hr_grid;
  if (!g || !Array.isArray(g.days)) return null;
  for (let d = g.days.length - 1; d >= 0; d--) {
    const row = (g.bpm || [])[d] || [];
    for (let i = row.length - 1; i >= 0; i--) if (row[i] !== null && row[i] !== undefined) {
      const [y, mo, da] = g.days[d].split("-").map(Number), hr = (g.hours || [])[i] ?? i;
      const ms = new Date(y, mo - 1, da, hr).getTime();
      const day = new Date(ms).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
      return { ms, label: `${day}, ${hr % 12 || 12} ${hr < 12 ? "AM" : "PM"} hour`, short: `${day.replace(",", "")}, ${hr % 12 || 12} ${hr < 12 ? "AM" : "PM"}` };
    }
  }
  return null;
}
function freshness() {
  const m = data.state?.meta || {}, nights = data.state?.nights || [];
  const lastMs = Math.max(m.last_rest_reading_ms || 0, m.last_reading_ms || 0, data.state?.latest?.t_ms || 0);
  const hour = newestHour(), heardMs = Math.max(lastMs, hour ? hour.ms : 0);
  const age = Date.now() - heardMs;
  // lastMs: the newest scored reading (exact minute). heard: the newest hour with any reading at all (what the bar prints).
  return { lastMs, ageMs: age, stale: !heardMs || age > 6 * 3600000, ago: heardMs ? fmt.ago(heardMs) : "never",
    heardMs, heardLabel: hour && hour.ms > lastMs ? hour.label : lastMs ? fmt.stamp(lastMs) : null,
    // the bar's one line: a date, never an age ("Fri Dec 4, 8 PM"); the age is said once, in the Now sync band
    heardShort: hour && hour.ms > lastMs ? hour.short : lastMs ? fmt.stamp(lastMs).replace(/^(\w+),/, "$1") : null,
    built: m.generated_ms ? fmt.stamp(m.generated_ms) : m.generated_local || null,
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
/** One sentence for the outcome of the last sync. A failure is the server's own sentence, word for word.
 *  short: the bar's version, which must fit one line beside the button (the Now sync band prints the full one). */
export function syncSentence(last = api.last, { short = false } = {}) {
  if (!last) return "";
  if (!last.ok) return last.error;
  const took = `Synced in ${fmt.num(last.took_s, 0)} s`;
  // never "up to date": the newest reading can be days old, so say since when (the Now sync band does the same)
  const since = data.state ? freshness().heardShort : null;
  return last.new_readings || last.new_nights
    ? `${took}: ${fmt.plural(last.new_readings || 0, "new reading")}, ${fmt.plural(last.new_nights || 0, "new night")}.`
    : short ? [`${took}.`, since ? [" Newest reading ", h("span", { class: "syncbox__date" }, since), "."] : ""]   // the head already says "nothing new"; nodes: the date never splits across lines
    : `${took}. You're caught up with Sensor Bio: nothing newer has come off the band${since ? ` since ${since}` : " yet"}.`;
}
function emitSync() {
  api.message = api.busy ? "Checking Sensor Bio for new readings." : syncSentence();
  renderSync();
  clearInterval(ticker);
  if (api.busy) ticker = setInterval(() => { for (const el of document.querySelectorAll("[data-sync-elapsed]")) el.textContent = `${elapsedS()} s`; }, 250);
  document.dispatchEvent(new CustomEvent("sync:change", { detail: api }));
}
function renderSync() {
  if (!data.state) return;
  // while a visitor's own band is showing, Sync (which pulls the laptop's band) stays out of reach
  const f = freshness(), canSync = (api.available || api.simulated) && !data.state?.meta?.visitor;
  let head, detail, more;
  const sim = api.busy ? api.simulated : !!(api.last && api.last.simulated);       // a preview sync is labelled wherever it shows
  if (api.busy) { head = sim ? "Simulated sync" : "Syncing"; detail = h("span", { "data-sync-elapsed": "", "aria-hidden": "true" }, `${elapsedS()} s`); more = sim ? "A stand-in answer. No request is made." : "Checking Sensor Bio for new readings."; }
  else if (api.last && !api.last.ok) { head = sim ? "Simulated sync" : "Couldn't sync"; detail = sim ? "failed" : "showing your last readings"; more = "Your earlier readings are still here."; }
  else if (api.last) { head = sim ? "Simulated sync" : "Synced"; detail = api.last.new_nights ? fmt.plural(api.last.new_nights, "new night") : api.last.new_readings ? fmt.plural(api.last.new_readings, "new reading") : "nothing new"; more = sim ? "A stand-in answer, not the band." : syncSentence(api.last, { short: true }); }
  else { head = f.heardMs ? "Newest reading" : "No readings yet"; detail = f.heardShort || ""; more = null; }   // one line: the snapshot time is on the Lab tally and Now's sync band
  const kids = [h("div", { class: "syncbox__when" }, h("b", {}, h("span", {}, head, " "), h("span", {}, detail)), more ? h("span", { class: "syncbox__more" }, more) : null)];
  if (sim) kids.unshift(h("span", { class: "chip chip--sim syncbox__sim" }, "Simulated"));
  if (canSync) kids.push(h("button", { class: "btn btn--quiet syncbox__btn" + (api.busy ? " is-busy" : ""), type: "button", disabled: api.busy, onclick: () => api.run(),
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
      j = await r.json().catch(() => ({ ok: false, error: `Couldn't finish syncing right now (status ${r.status}). Your earlier readings are still here.` }));
    }
    if (j.ok && !preview) await loadData();
  } catch (err) {
    j = { ok: false, error: j && j.ok ? `The sync finished, but the new snapshot did not load. ${err.message}` : "Couldn't reach the sync helper on this laptop just now. Your earlier readings are still shown; check that server.py is running and try again." };
  }
  const took_s = typeof j.took_s === "number" ? j.took_s : (performance.now() - api.startedMs) / 1000;
  api.busy = false;
  if (j.ok) {
    const nights = (data.state.nights || []).map(n => n.date);
    api.newNights = preview === "new" ? nights.slice(-1) : nights.filter(d => !before.has(d));
    api.last = { ok: true, took_s, new_readings: j.new_readings || 0, new_nights: j.new_nights || 0, at_ms: Date.now(), simulated: !!preview };
    api.phase = "ok";
    // every screen redraws from the new snapshot, except a Breathe session that is running: a redraw would end it
    if (!document.querySelector('.br-go[data-act="stop"]')) await render({ keepScroll: true });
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
// the bottom bar on a phone or tablet holds these four plus More; every other destination is in the More sheet
const BOTTOM = new Set(["/", "/breathe", "/trials", "/nights"]);
function markNav(path) {
  for (const a of document.querySelectorAll(".nav__item[data-route], .navsheet__item")) a.dataset.route === path ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  document.querySelector(".nav__more")?.classList.toggle("is-current", !BOTTOM.has(path));
}
/* ---------- The More sheet (phone and tablet) ---------- */
const sheet = document.getElementById("navsheet"), moreBtn = document.querySelector(".nav__more");
function closeSheet() { if (sheet?.open) sheet.close(); }
if (sheet && moreBtn && typeof sheet.showModal === "function") {
  moreBtn.addEventListener("click", () => { sheet.showModal(); moreBtn.setAttribute("aria-expanded", "true"); });
  sheet.addEventListener("close", () => moreBtn.setAttribute("aria-expanded", "false"));
  sheet.addEventListener("click", e => { if (e.target === sheet || e.target.closest("[data-close], .navsheet__item")) closeSheet(); });   // the backdrop, Close, or a destination
  matchMedia("(min-width: 1024px)").addEventListener("change", e => { if (e.matches) closeSheet(); });          // the laptop bar lists everything
}
function showError(title, detail) {
  main.replaceChildren(h("div", { class: "screen" }, h("header", { class: "screen__head" }, h("h1", { tabindex: "-1" }, title), h("p", {}, detail))));
}

async function render({ keepScroll = false } = {}) {
  const token = ++renderToken;
  const { path, query: q0 } = parseHash(), query = publicQuery(path, q0);
  motion.force(query.motion);
  if (query.navtest && !document.querySelector(".nav__item[data-test]")) {       // #/?navtest=6 pads the navigation to six, to picture it before the last two screens exist
    const nav = document.querySelector(".nav"), svg = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="4" y="4" width="16" height="16"/></svg>';
    for (const name of ["Sleep", "Trends"].slice(0, Math.max(0, Number(query.navtest) - nav.children.length))) { const a = h("a", { class: "nav__item", href: location.hash, "data-test": "" }, h("span", {}, name)); a.insertAdjacentHTML("afterbegin", svg); nav.append(a); }
  }
  markNav(path);
  closeSheet();
  let mod;
  // a busy server can drop one module request; try again twice before showing the error page
  for (let attempt = 0; ; attempt++) {
    // a failed import can stay cached under its URL, so a retry asks for the same file under a fresh query
    try { mod = (await import(new URL(visitorRoute(path, data.state) || moduleFor(path, ROUTES[path]), import.meta.url).href + (attempt ? `?retry=${attempt}` : ""))).default; await ensureCSS(mod.css); break; }
    catch (err) {
      if (attempt < 2 && token === renderToken) { await wait(300 + attempt * 500); continue; }
      console.error(err); return showError("This screen didn't open", "The page could not fetch its code from the laptop's server. Reload the page to try again.");
    }
  }
  if (token !== renderToken) return;
  if (openSheetRef) { openSheetRef.close(); openSheetRef = null; }
  if (cleanup) { try { cleanup(); } catch (err) { console.error(err); } cleanup = null; }
  document.title = `${mod.title} | Even Keel`;
  const root = h("div", { class: "screen", dataset: { screen: path } });
  const ctx = { ...data, path, query, navigate, setQuery, motion, api, sync: api, fresh: freshness() };
  main.replaceChildren(root);
  try { cleanup = mod.render(root, ctx) || null; }
  catch (err) { console.error(err); showError("Something went wrong opening this screen", String(err.message || err)); }
  renderSync();
  if (!firstRender && !keepScroll) {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });   // not the root's smooth scroll: a glide up would replay every entrance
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
// the tab for the screen already open goes back to its top instead of drawing it again, so a running Breathe session survives
document.querySelector(".nav")?.addEventListener("click", e => {
  const a = e.target.closest(".nav__item");
  if (!a || a.dataset.route !== parseHash().path) return;
  const bare = !location.hash.includes("?"), running = !!document.querySelector('.br-go[data-act="stop"]');
  if (bare || running) { e.preventDefault(); window.scrollTo({ top: 0, left: 0, behavior: "instant" }); }
});
motion.onChange(() => render({ keepScroll: true }));

(async function boot() {
  if (!location.hash) history.replaceState(null, "", "#/");
  // a slow first load says so, instead of an unchanging line that looks stuck
  const slow = setTimeout(() => { const b = document.querySelector("#main > .boot"); if (b) b.textContent = "Still loading your readings. The laptop is busy; a few more seconds."; }, 4000);
  try { await loadData(); }
  catch (err) {
    clearTimeout(slow);
    console.error(err);
    return showError("The data did not load", "Even Keel reads data/state.json, data/evidence.json and data/program.json. Serve the webapp folder (python -m http.server) and reload. " + err.message);
  }
  clearTimeout(slow);
  await render();
  api.available = PUBLIC.askApi ? await detectApi() : false;     // a built public copy never asks: no server, no 404 in the console
  if (!api.available) noServer();                                  // off this laptop with no server: public mode (does nothing on localhost)
  emitSync();
  if (!api.available && PUBLIC.accounts) import("./account/chip.js").then(m => m.initAccounts()).catch(() => {});   // accounts chip: only with no laptop server, and only if api/me answers
})();
