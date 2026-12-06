// POST /api/auth/signin {handle, password}. Unknown handle and wrong password get the same answer.
import { handler, readJSON, send, HttpError } from "../../lib/http.js";
import { checkLogin, guard, hit, addr, sessionCookie, publicView } from "../../lib/accounts.js";

export default handler({
  async POST(req, res) {
    const { handle, password } = await readJSON(req, 4096);
    const who = String(handle ?? "").toLowerCase().slice(0, 40), ip = addr(req);
    await guard([["signinHandle", who], ["signinAddr", ip]]);
    const acct = await checkLogin(handle, password);
    if (!acct) {
      await hit("signinHandle", who);
      await hit("signinAddr", ip);
      throw new HttpError(401, "That handle and password do not match.");
    }
    send(res, 200, publicView(acct), { "Set-Cookie": sessionCookie(acct) });
  },
});
