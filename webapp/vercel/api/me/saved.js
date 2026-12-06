// GET /api/me/saved: this account's saved items ({} when none). PUT /api/me/saved {...}: replaces them. At most 96 KB
// (a full breathing-check log of 200 entries is about 60 KB).
import { handler, readJSON, send } from "../../lib/http.js";
import { requireAccount, savedKey } from "../../lib/accounts.js";
import { store } from "../../lib/store.js";

const MAX = 96 * 1024;
export default handler({
  async GET(req, res) {
    const acct = await requireAccount(req);
    send(res, 200, { saved: (await store.get(savedKey(acct.id))) || {} });
  },
  async PUT(req, res) {
    const acct = await requireAccount(req);
    const body = await readJSON(req, MAX);
    const saved = body.saved && typeof body.saved === "object" && !Array.isArray(body.saved) ? body.saved : body;
    await store.put(savedKey(acct.id), { ...saved, saved_ms: Date.now() });
    send(res, 200, { ok: true });
  },
});
