// The Sensor Bio REST API over HTTP/2 (it answers 464 to HTTP/1.x, and Node's fetch speaks HTTP/1.1).
// SENSORBIO_BASE_URL overrides the address (the local mock in tools/accounts_dev.mjs speaks HTTP/2 in clear text).
import http2 from "node:http2";

export const baseUrl = () => (process.env.SENSORBIO_BASE_URL || "https://api.sensorbio.com").replace(/\/+$/, "");

/** One request. Returns {status, body: Buffer, contentType}. Never logs anything. */
export function sbRequest({ method = "GET", path, params = null, auth, body = null, timeoutMs = 25000 }) {
  return new Promise((resolve, reject) => {
    const base = baseUrl();
    const qs = params ? new URLSearchParams(params).toString() : "";
    const session = http2.connect(base);
    let done = false;
    const finish = (err, val) => { if (done) return; done = true; clearTimeout(timer); try { session.close(); } catch {} err ? reject(err) : resolve(val); };
    const timer = setTimeout(() => { try { session.destroy(); } catch {} finish(new Error("Sensor Bio did not answer in time")); }, timeoutMs);
    session.on("error", () => finish(new Error("Could not reach Sensor Bio")));
    const headers = { ":method": method, ":path": path + (qs ? "?" + qs : ""), accept: "application/json" };
    if (auth) headers.authorization = auth;
    if (body !== null) headers["content-type"] = "application/json";
    const req = session.request(headers);
    let status = 0, ctype = "";
    const chunks = [];
    req.on("response", h => { status = Number(h[":status"]) || 0; ctype = String(h["content-type"] || ""); });
    req.on("data", c => chunks.push(c));
    req.on("end", () => finish(null, { status, body: Buffer.concat(chunks), contentType: ctype }));
    req.on("error", () => finish(new Error("The request to Sensor Bio failed")));
    if (body !== null) req.end(typeof body === "string" ? body : JSON.stringify(body)); else req.end();
  });
}
