// POST /api/auth/signup {handle, password}: a new account, signed in. No email, no name.
import { handler, readJSON, send } from "../../lib/http.js";
import { createAccount, guard, hit, addr, sessionCookie, publicView } from "../../lib/accounts.js";

export default handler({
  async POST(req, res) {
    const { handle, password } = await readJSON(req, 4096);
    const ip = addr(req);
    await guard([["signupAddr", ip]]);
    await hit("signupAddr", ip);
    const acct = await createAccount(handle, password);
    send(res, 201, publicView(acct), { "Set-Cookie": sessionCookie(acct) });
  },
});
