// GET /api/me: who is signed in ({signed_in: false} when nobody is). The app also uses this answer to learn that accounts exist here.
// DELETE /api/me: removes the account, its band link and everything saved for it.
import { handler, send } from "../../lib/http.js";
import { currentAccount, requireAccount, deleteAccount, publicView, clearCookie } from "../../lib/accounts.js";

export default handler({
  async GET(req, res) {
    const acct = await currentAccount(req);
    send(res, 200, acct ? publicView(acct) : { signed_in: false });
  },
  async DELETE(req, res) {
    const acct = await requireAccount(req);
    await deleteAccount(acct);
    send(res, 200, { signed_in: false, deleted: true }, { "Set-Cookie": clearCookie() });
  },
});
