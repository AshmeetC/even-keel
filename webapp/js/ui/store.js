// LOCAL STORE: a tiny namespaced localStorage for things the wearer makes in the app (the breathing-session log, choices).
// JSON in an envelope {v, t, d}; every box has a version and an optional migrate(); the whole namespace has a size cap.
// Nothing here leaves the device. If localStorage is refused (private mode, a file:// page) the store keeps working in memory
// for the visit and `store.persistent` is false, so a screen can say "this log will not survive a reload".
//
//   import { store, sessionLog, prefs } from "../ui/store.js";
//   sessionLog.push({ t_ms: Date.now(), dur_s: 180, paced_bpm: 6, n_pass: 5, windows: 6, following: true, source: "simulated" });
//   sessionLog.get()                      -> [...]            (oldest first, capped at 200 entries)
//   prefs.update(p => ({ ...p, pace: 6 })); prefs.get().pace
//   const off = sessionLog.onChange(list => redraw(list));   (this tab and other tabs)
//   const box = store.box("rhythm.seen", { version: 1, fallback: {} });   // your own box

const PREFIX = "evenkeel:";
export const CAP_BYTES = 256 * 1024;          // the whole namespace; localStorage itself allows about 5 MB
const mem = new Map();
const listeners = new Map();                  // key -> Set(cb)

function disk() {
  try { const k = PREFIX + "__probe"; localStorage.setItem(k, "1"); localStorage.removeItem(k); return localStorage; }
  catch { return null; }
}
const ls = disk();
const rawGet = k => (ls ? ls.getItem(PREFIX + k) : mem.has(k) ? mem.get(k) : null);
const rawSet = (k, s) => { if (ls) ls.setItem(PREFIX + k, s); else mem.set(k, s); };
const rawDel = k => { if (ls) ls.removeItem(PREFIX + k); else mem.delete(k); };
const allKeys = () => (ls ? Object.keys(ls).filter(k => k.startsWith(PREFIX)).map(k => k.slice(PREFIX.length)) : [...mem.keys()]);
const sizeOf = s => (s ? s.length * 2 : 0);   // UTF-16 code units, as browsers count the quota
function usedBytes(except) { let n = 0; for (const k of allKeys()) if (k !== except) n += sizeOf(rawGet(k)) + sizeOf(PREFIX + k); return n; }
function emit(key, value) { for (const cb of listeners.get(key) || []) { try { cb(value); } catch (err) { console.error(err); } } }

/**
 * store.box(key, {version: 1, fallback: null, migrate: (oldValue, oldVersion) => newValue, max: null})
 *   -> { key, get(), set(value) -> boolean, update(fn) -> boolean, push(item) -> boolean, clear(), onChange(cb) -> off }
 * set() answers false, and stores nothing, when the value cannot be serialized or would take the namespace past CAP_BYTES.
 * push() is for logs: it appends to an array, keeps the newest `max` entries, and drops the oldest ones until it fits the cap.
 */
function box(key, { version = 1, fallback = null, migrate = null, max = null } = {}) {
  const fresh = () => (fallback && typeof fallback === "object" ? JSON.parse(JSON.stringify(fallback)) : fallback);
  function get() {
    const raw = rawGet(key);
    if (raw === null) return fresh();
    try {
      const env = JSON.parse(raw);
      if (!env || typeof env !== "object" || !("d" in env)) return fresh();
      if (env.v === version) return env.d;
      if (migrate) { const d = migrate(env.d, env.v); if (d !== undefined) { set(d); return d; } }
      return fresh();                              // an older shape nobody can read: start again rather than crash
    } catch { return fresh(); }
  }
  function write(value) {
    let s;
    try { s = JSON.stringify({ v: version, t: Date.now(), d: value }); } catch { return false; }
    if (usedBytes(key) + sizeOf(s) + sizeOf(PREFIX + key) > CAP_BYTES) return false;
    try { rawSet(key, s); } catch { return false; }  // quota or a storage error
    return true;
  }
  function set(value) { const ok = write(value); if (ok) emit(key, value); return ok; }
  function update(fn) { return set(fn(get())); }
  function push(item) {
    let list = get(); if (!Array.isArray(list)) list = [];
    list = [...list, item];
    if (max && list.length > max) list = list.slice(list.length - max);
    while (list.length && !write(list)) list = list.slice(1);
    if (!list.length) return false;
    emit(key, list);
    return true;
  }
  function clear() { rawDel(key); emit(key, fresh()); }
  function onChange(cb) {
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key).add(cb);
    return () => listeners.get(key).delete(cb);
  }
  return { key, get, set, update, push, clear, onChange };
}

// another tab changed a box: tell this tab's listeners
window.addEventListener("storage", e => {
  if (!e.key || !e.key.startsWith(PREFIX)) return;
  const key = e.key.slice(PREFIX.length);
  if (!listeners.has(key)) return;
  let value = null; try { value = e.newValue ? JSON.parse(e.newValue).d : null; } catch { /* unreadable: report null */ }
  emit(key, value);
});

export const store = {
  box,
  /** true when values survive a reload */
  persistent: !!ls,
  /** bytes the namespace uses now, and the cap */
  usage() { return { bytes: usedBytes(), cap: CAP_BYTES }; },
  keys: allKeys,
  /** forget everything Even Keel stored on this device */
  clearAll() { for (const k of allKeys()) { rawDel(k); emit(k, null); } },
};

/** The breathing-session log: one entry per finished (or abandoned) session, oldest first. Shape is the Breathe screen's to define; keep t_ms and source. */
export const sessionLog = box("breathe.sessions", { version: 1, fallback: [], max: 200 });
/** The wearer's choices (pace, sound, which screen they opened last): one flat object. */
export const prefs = box("prefs", { version: 1, fallback: {} });
