// POST /api/sdk/token: door c, the phone app. SWITCHED OFF: it answers 503 "not available yet" and mints nothing.
//
// Why it is off (security review, 6 Dec 2026): POST /sdk/v1/token takes an empty body, so the token it returns is not
// bound to any user id, and the SDK's registerUser(userId) is register-or-login on ANY id the caller chooses
// (docs/SENSORBIO_NOTES.md, "Users"). Anyone can sign up here, so handing that token to a signed-in browser would let
// any visitor sign in as any user in our organisation through the SDK, including the demo wearer and every claimed band.
//
// To open it safely we need one of: a token Sensor Bio binds to one user id at mint time, or a phone-side flow where
// the token never leaves code we control. Until then this door stays shut. The minting code was removed on purpose so
// it cannot be switched back on by an environment variable. See app/ios/SPEC/ACCOUNTS.md.
import { handler, send } from "../../lib/http.js";
import { requireAccount } from "../../lib/accounts.js";

export default handler({
  async POST(req, res) {
    await requireAccount(req);
    send(res, 503, { error: "The phone app door is not available yet.", door: "sdk", available: false });
  },
});
