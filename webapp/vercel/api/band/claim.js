// POST /api/band/claim {user_id, code}: door a, a band already in our organisation. The owner hands each wearer the code
// for their user id (tools/claim_codes.py). One user id can belong to one account only; wrong codes are limited.
import { handler, readJSON, send, HttpError } from "../../lib/http.js";
import { requireAccount, link, guard, hit, addr, publicView, USER_ID_RE } from "../../lib/accounts.js";
import { claimCode, normalizeCode, safeEqual } from "../../lib/crypto.js";

export default handler({
  async POST(req, res) {
    const acct = await requireAccount(req);
    const { user_id, code } = await readJSON(req, 4096);
    const ip = addr(req);
    await guard([["claimAccount", acct.id], ["claimAddr", ip]]);
    const uid = String(user_id ?? "").trim();
    const ok = USER_ID_RE.test(uid) && safeEqual(normalizeCode(code), claimCode(uid));
    if (!ok) {
      await hit("claimAccount", acct.id);
      await hit("claimAddr", ip);
      throw new HttpError(400, "That user id and code do not match.");
    }
    await link(acct, uid, "claim");
    send(res, 200, publicView(acct));
  },
});
