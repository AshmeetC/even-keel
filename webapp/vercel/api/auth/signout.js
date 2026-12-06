// POST /api/auth/signout: ends every session of this account (on every device) and clears the cookie.
import { handler, send } from "../../lib/http.js";
import { currentAccount, saveAccount, clearCookie } from "../../lib/accounts.js";

export default handler({
  async POST(req, res) {
    const acct = await currentAccount(req);
    if (acct) { acct.sv = (acct.sv || 1) + 1; await saveAccount(acct); }
    send(res, 200, { signed_in: false }, { "Set-Cookie": clearCookie() });
  },
});
