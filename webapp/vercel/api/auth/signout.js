// POST /api/auth/signout: ends every session of this account (on every device) and clears the cookie.
import { handler, send } from "../../lib/http.js";
import { currentAccount, getAccount, saveAccount, clearCookie } from "../../lib/accounts.js";

export default handler({
  async POST(req, res) {
    const acct = await currentAccount(req);
    // read again just before writing, so an unlink or link a moment earlier is kept
    const fresh = acct ? await getAccount(acct.id) : null;
    if (fresh) { fresh.sv = Math.max(fresh.sv || 1, acct.sv || 1) + 1; await saveAccount(fresh); }
    send(res, 200, { signed_in: false }, { "Set-Cookie": clearCookie() });
  },
});
