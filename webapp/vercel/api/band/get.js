// GET /api/band/get?path=/v1/...&<params>: the signed-in account's own band, read from Sensor Bio.
// This is the one place another person's health data could leak, so:
//   - the session must be valid and the account must have a band linked;
//   - user_id ALWAYS comes from the account record; any user_id the browser sends is dropped;
//   - only an allow-list of read-only paths and parameters passes;
//   - the organisation key (doors a and c) or the account's own stored key (door b) is used, and never logged or returned;
//   - nothing is cached (Cache-Control: no-store).
import { handler, send, query, HttpError } from "../../lib/http.js";
import { requireAccount } from "../../lib/accounts.js";
import { sbRequest } from "../../lib/sbapi.js";

// the GET paths webapp/server.py's sync and pull_data.py use
export const PATHS = new Set([
  "/v1/sleep", "/v1/sleep/details/day", "/v1/scores", "/v1/biometrics", "/v1/steps", "/v1/activities",
  "/v1/device-info", "/v1/timeseries/activity-normalized",
]);
const PARAMS = new Set(["date", "last-timestamp", "limit", "start_timestamp_ms", "end_timestamp_ms", "granularity"]);
const VALUE_RE = /^[0-9A-Za-z:._-]{1,40}$/;

export default handler({
  async GET(req, res) {
    const acct = await requireAccount(req);
    if (!acct.link) throw new HttpError(409, "Link a band to this account first.");
    const q = query(req), path = q.get("path") || "";
    if (!PATHS.has(path)) throw new HttpError(400, "That path is not one this app reads.");
    const params = {};
    for (const [k, v] of q) {
      if (k === "path" || k === "user_id") continue;                  // user_id from the browser is ignored, always
      if (!PARAMS.has(k) || !VALUE_RE.test(v)) throw new HttpError(400, `The parameter ${k.slice(0, 30)} is not allowed.`);
      params[k] = v;
    }
    params.user_id = acct.link.user_id;                                // the account's own band, and no other
    const key = acct.link.via === "key" ? acct.link.key : String(process.env.SENSORBIO_API_KEY || "").trim();
    if (!key) throw new HttpError(503, "Reading bands is not set up on this server.");
    let r;
    try { r = await sbRequest({ path, params, auth: `APIKey ${key}` }); }
    catch { throw new HttpError(502, "Could not reach Sensor Bio. Try again."); }
    if (r.status === 204 || (r.status < 300 && !r.body.length)) { res.statusCode = 204; res.setHeader("Cache-Control", "no-store"); return res.end(); }
    if (r.status >= 300) {
      const status = r.status === 401 || r.status === 403 ? 502 : r.status >= 500 ? 502 : r.status;
      throw new HttpError(status, r.status === 401 || r.status === 403 ? "Sensor Bio refused to read this band." : `Sensor Bio answered ${r.status}.`, { upstream_status: r.status });
    }
    let body;
    try { body = JSON.parse(r.body.toString("utf8")); } catch { throw new HttpError(502, "Sensor Bio sent an answer we could not read."); }
    send(res, 200, body);
  },
});
