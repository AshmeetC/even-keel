// TRIALS storage: the one place trials are read and written. localStorage now ("evenkeel.trials.v1", one JSON
// document {v: 1, trials: [...]}). Nothing here leaves the browser.
//
// THE SEAM for a signed-in account (js/account/, GET and PUT /api/me/saved): call setRemote(adapter) once, where
//   adapter = { load: async () => doc | null,  save: async doc => void }
// pullRemote() then replaces the local copy with the account's when the account's is newer (doc.t), and every save()
// also calls adapter.save(doc) without waiting. The account module can instead copy the key above as one of its saved
// items (account/client.js LOCAL_KEYS: add  trials: "evenkeel.trials.v1"). This module never calls the API itself.
export const KEY = "evenkeel.trials.v1";
const EMPTY = () => ({ v: 1, t: 0, trials: [] });
let memory = null, persistent = true, remote = null;
const listeners = new Set();

export function load() {
  if (memory) return memory;
  try {
    const raw = localStorage.getItem(KEY), doc = raw ? JSON.parse(raw) : null;
    memory = doc && doc.v === 1 && Array.isArray(doc.trials) ? doc : EMPTY();
  } catch { persistent = false; memory = EMPTY(); }
  return memory;
}
export function save(doc) {
  doc.t = Date.now(); memory = doc;
  try { localStorage.setItem(KEY, JSON.stringify(doc)); persistent = true; }
  catch { persistent = false; }
  if (remote && remote.save) Promise.resolve().then(() => remote.save(doc)).catch(() => {});
  for (const fn of listeners) { try { fn(doc); } catch { /* a listener never breaks a save */ } }
  return persistent;
}
export const isPersistent = () => persistent;
export const onChange = fn => (listeners.add(fn), () => listeners.delete(fn));
/** re-read from localStorage (another tab, or the account restored saved items) */
export function reload() { memory = null; return load(); }

export function setRemote(adapter) { remote = adapter || null; }
export async function pullRemote() {
  if (!remote || !remote.load) return false;
  const doc = await remote.load().catch(() => null);
  if (!doc || doc.v !== 1 || !Array.isArray(doc.trials) || (doc.t || 0) <= (load().t || 0)) return false;
  memory = doc;
  try { localStorage.setItem(KEY, JSON.stringify(doc)); } catch { persistent = false; }
  for (const fn of listeners) { try { fn(doc); } catch { /* ignore */ } }
  return true;
}

/* ---------- the trial list ---------- */
export const all = () => load().trials.slice();
/** the running trial (not ended, not abandoned), newest first */
export const running = () => all().filter(t => !t.ended_ms && !t.abandoned_ms).pop() || null;
/** finished trials, newest first */
export const finished = () => all().filter(t => t.ended_ms && !t.abandoned_ms).sort((a, b) => b.ended_ms - a.ended_ms);
export function add(trial) { const d = load(); d.trials.push(trial); return save(d); }
export function update(id, fn) {
  const d = load(), i = d.trials.findIndex(t => t.id === id);
  if (i < 0) return false;
  d.trials[i] = fn({ ...d.trials[i] }) || d.trials[i];
  return save(d);
}
/** mark or unmark night k as "I did not follow it" (allowed until the verdict prints) */
export function toggleSkip(id, k) {
  return update(id, t => { const s = new Set(t.skipped || []); s.has(k) ? s.delete(k) : s.add(k); t.skipped = [...s].sort((a, b) => a - b); return t; });
}
