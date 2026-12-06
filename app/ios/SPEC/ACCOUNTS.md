# Even Keel accounts in the phone app (door c: SWITCHED OFF)

`POST /api/sdk/token` answers **503 "The phone app door is not available yet."** and mints nothing. Do not build
against it until the problem below is solved.

## Why it is off

- `POST /sdk/v1/token` takes an empty body. The `sdk_token` it returns is tied to our organisation, not to one user id.
- `registerUser(userId)` is register-or-login on **any** id the caller chooses (docs/SENSORBIO_NOTES.md, "Users").
- Anyone can make an Even Keel account. A server that hands a fresh SDK token to every signed-in account therefore hands
  every visitor a way to call `registerUser` with someone else's id: the demo wearer's, or another account's band. The
  SDK reads that user's timeline and uploads into it. "Use exactly the user_id the server returned" is a request to the
  phone, not a control: a modified app or a plain HTTP client ignores it.

## What would make it safe (pick one, then reopen the door)

1. Sensor Bio binds a token to one user id at mint time (a `user_id` in the `/sdk/v1/token` body that `registerUser`
   then enforces). Ask Sensor Bio whether this exists; the public docs do not show it.
2. Or the exchange and `registerUser` run only in code we control end to end, never in a client a stranger can drive.

When it reopens, the server side is small: mint for `"ek-" + account id`, link the account to that id (via `"sdk"`),
and keep the per-account limit in `webapp/vercel/lib/accounts.js` (`tokenAccount`). `api/band/get.js` already reads
`via: "sdk"` links with the organisation key.

## What the phone app can use today

Server: `https://even-keel-nine.vercel.app`, HTTPS JSON. Every POST, PUT and DELETE must carry
`Origin: https://even-keel-nine.vercel.app` (URLSession does not add it), or the server answers 403.

- `POST /api/auth/signup` or `/api/auth/signin` with `{"handle": "river-7", "password": "..."}`. A handle is 3 to 20
  letters, digits or dashes; we collect no email and no name. 200 sets the cookie `ek_session` (HttpOnly, Secure,
  SameSite=Lax, 14 days); `HTTPCookieStorage.shared` keeps it. 401 is the same answer for an unknown handle and a wrong
  password. 429 means too many tries.
- `GET /api/me`: who is signed in and how the band is linked (`band.via`: `"claim"` or `"key"`).
- `GET /api/band/get?path=/v1/sleep&date=YYYY-MM-DD` (and `/v1/biometrics`, `/v1/device-info`, ...): the account's own
  band. The server always sets `user_id` itself.
- `POST /api/auth/signout` ends every session of the account. `DELETE /api/me` deletes the account and everything we hold for it.
