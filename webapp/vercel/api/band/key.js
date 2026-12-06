// POST /api/band/key {api_key, user_id}: door b, someone from another Sensor Bio organisation. One cheap call checks
// that the key can read that user; then the key is stored sealed on the account. It never comes back out.
import { handler, readJSON, send, HttpError } from "../../lib/http.js";
import { createHash, timingSafeEqual } from "node:crypto";
import { requireAccount, getAccount, link, guard, hit, publicView, USER_ID_RE } from "../../lib/accounts.js";
import { sbRequest } from "../../lib/sbapi.js";

const digest = s => createHash("sha256").update(s).digest();
const sameText = (a, b) => !!b && timingSafeEqual(digest(a), digest(b));

export default handler({
  async POST(req, res) {
    const acct = await requireAccount(req);
    if (acct.link) throw new HttpError(409, "This account already has a band. Unlink it first.");
    const { api_key, user_id } = await readJSON(req, 4096);
    const key = String(api_key ?? "").trim(), uid = String(user_id ?? "").trim();
    if (!/^[A-Za-z0-9._-]{16,200}$/.test(key) || !USER_ID_RE.test(uid)) throw new HttpError(400, "Paste the whole API key and the user id.");
    // every try counts, the org-key check included, so this cannot be used to guess our key
    await guard([["keyAccount", acct.id]]);
    await hit("keyAccount", acct.id);
    if (sameText(key, String(process.env.SENSORBIO_API_KEY || "").trim())) throw new HttpError(400, "Use a claim code for bands in our organisation.");
    let r;
    try { r = await sbRequest({ path: "/v1/device-info", params: { user_id: uid }, auth: `APIKey ${key}`, timeoutMs: 15000 }); }
    catch { throw new HttpError(502, "Could not reach Sensor Bio to check the key. Try again."); }
    if (r.status === 401) throw new HttpError(400, "Sensor Bio did not accept that key.");
    if (r.status === 403 || r.status === 404) throw new HttpError(400, "That key cannot read that user id.");
    if (!(r.status >= 200 && r.status < 300)) throw new HttpError(502, `Sensor Bio answered ${r.status} while checking the key.`);
    // the check can take seconds: link the account as it is now, so a sign-out or delete meanwhile is not undone
    const fresh = await getAccount(acct.id);
    if (!fresh || (fresh.sv || 1) !== (acct.sv || 1)) throw new HttpError(401, "You were signed out. Sign in and try again.");
    await link(fresh, uid, "key", { key });
    send(res, 200, publicView(fresh));
  },
});
