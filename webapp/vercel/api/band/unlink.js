// POST /api/band/unlink: forget this account's band link (and its own key, if it had one). Saved items stay.
import { handler, send } from "../../lib/http.js";
import { requireAccount, unlink, publicView } from "../../lib/accounts.js";

export default handler({
  async POST(req, res) {
    const acct = await requireAccount(req);
    await unlink(acct);
    send(res, 200, publicView(acct));
  },
});
