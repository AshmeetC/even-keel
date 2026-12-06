// One small store with two back ends behind get / put / del / list(prefix).
//   EK_STORE_DIR set        a folder on disk (local development and tests)
//   otherwise               Vercel Blob, private access (@vercel/blob 2.x: BLOB_READ_WRITE_TOKEN, or OIDC with BLOB_STORE_ID)
// Every value is sealed with AES-256-GCM (lib/crypto.js) before it leaves this file, with its record name as the AAD.
// Record names are opaque (blind() hashes of handles and user ids, random account ids), so the store holds nothing readable.
import fs from "node:fs/promises";
import path from "node:path";
import { seal, open, ConfigError } from "./crypto.js";

const PREFIX = "ek/";
const okKey = k => typeof k === "string" && /^[a-z]\/[A-Za-z0-9_-]{1,80}$/.test(k);
function check(k) { if (!okKey(k)) throw new Error("bad record name"); return k; }

function diskBackend(dir) {
  const file = k => path.join(dir, ...check(k).split("/")) + ".bin";
  return {
    kind: "disk",
    async getRaw(k) { try { return await fs.readFile(file(k)); } catch (e) { if (e.code === "ENOENT") return null; throw e; } },
    async putRaw(k, buf) {
      const f = file(k); await fs.mkdir(path.dirname(f), { recursive: true });
      const tmp = f + "." + process.pid + "." + Math.random().toString(36).slice(2) + ".tmp";
      await fs.writeFile(tmp, buf);
      for (let i = 0; ; i++) {      // Windows refuses a rename over a file another rename is replacing (EPERM): try again briefly
        try { await fs.rename(tmp, f); return; }
        catch (e) { if (i >= 20 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) { await fs.rm(tmp, { force: true }); throw e; } await new Promise(r => setTimeout(r, 5 + Math.random() * 20)); }
      }
    },
    /** Create only if absent, atomically: a hard link fails when the name exists. */
    async addRaw(k, buf) {
      const f = file(k); await fs.mkdir(path.dirname(f), { recursive: true });
      const tmp = f + "." + process.pid + "." + Math.random().toString(36).slice(2) + ".tmp";
      await fs.writeFile(tmp, buf);
      try { await fs.link(tmp, f); return true; } catch (e) { if (e.code === "EEXIST") return false; throw e; } finally { await fs.rm(tmp, { force: true }); }
    },
    async del(k) { await fs.rm(file(k), { force: true }); },
    async list(prefix) {
      const [d, rest = ""] = prefix.split("/");
      let names = [];
      try { names = await fs.readdir(path.join(dir, d)); } catch { return []; }
      return names.filter(n => n.endsWith(".bin")).map(n => d + "/" + n.slice(0, -4)).filter(k => k.startsWith(d + "/" + rest));
    },
  };
}

function blobBackend() {
  let mod;
  const blob = async () => (mod ||= await import("@vercel/blob"));
  return {
    kind: "blob",
    async getRaw(k) {
      const { get } = await blob();
      const r = await get(PREFIX + check(k), { access: "private", useCache: false });
      if (!r || r.statusCode !== 200 || !r.stream) return null;
      return Buffer.from(await new Response(r.stream).arrayBuffer());
    },
    async putRaw(k, buf) {
      const { put } = await blob();
      await put(PREFIX + check(k), buf, { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/octet-stream" });
    },
    /** Create only if absent: without allowOverwrite, Blob refuses to write over an existing name (@vercel/blob 2.x). */
    async addRaw(k, buf) {
      const { put } = await blob();
      try { await put(PREFIX + check(k), buf, { access: "private", allowOverwrite: false, addRandomSuffix: false, contentType: "application/octet-stream" }); return true; }
      catch (e) { if (await this.getRaw(k)) return false; throw e; }   // refused because it exists: taken. Anything else is a real error.
    },
    async del(k) { const { del } = await blob(); await del(PREFIX + check(k)); },
    async list(prefix) {
      const { list } = await blob(), out = [];
      let cursor;
      do {
        const r = await list({ prefix: PREFIX + prefix, cursor, limit: 1000 });
        for (const b of r.blobs) out.push(b.pathname.slice(PREFIX.length));
        cursor = r.hasMore ? r.cursor : undefined;
      } while (cursor);
      return out;
    },
  };
}

let backend = null;
function pick() {
  if (backend) return backend;
  const dir = (process.env.EK_STORE_DIR || "").trim();
  if (dir) return (backend = diskBackend(dir));
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return (backend = blobBackend());
  throw new ConfigError("No account store is configured on the server.");
}

export const store = {
  get kind() { return pick().kind; },
  async get(k) { const raw = await pick().getRaw(check(k)); return raw ? open(raw, k) : null; },
  async put(k, value) { await pick().putRaw(check(k), seal(value, k)); },
  /** Write only if nothing is stored under k yet. true = written, false = already taken. Used for one-owner names. */
  async add(k, value) { return pick().addRaw(check(k), seal(value, k)); },
  async del(k) { await pick().del(check(k)); },
  async list(prefix) { if (!/^[a-z]\/[A-Za-z0-9_-]*$/.test(prefix)) throw new Error("bad prefix"); return pick().list(prefix); },
};
