# Final walk-through, 6 Dec, 14:45 to 15:15

## What works (checked by running it)

- **Laptop app, http://127.0.0.1:8770/**: every menu route (Now, Breathe, Trials, Nights, Sleep, Twin, Rhythm, Ask, Your band,
  Lab, More, Connect, Account) at 1440x900 and 390x844 in headless Chrome: no script errors, no sideways overflow, every
  `proto/` link in the app answers 200. The phone MORE sheet lists Sleep window, Twin, Rhythm, Ask, Your band, Lab, More
  features and Connect your band (no Account on the laptop, as intended).
- **Pitch path (SUBMISSION/pitch.md)**: `#/`, `#/trials` and `?section=sample` (SAMPLE receipt), Breathe live (WAITING FOR
  THE PHONE), the replay fallback at 10x run to its end (NOT PICKED UP, 0 of 6, as the script says), `#/twin?section=whatif`
  (KEEP THIS UP / CHANGE THIS), `#/schedule?section=proposal` (HYPOTHESIS stamp, TEST THIS WINDOW button), `#/lab?section=failed`,
  cards "21 of 21", tamper "20 of 21" with VOID, `#/nights?section=last`, the PRINTED EARLIER Ask fallback.
- **Ask, live**: "How did I sleep last night?" printed ANSWERED in 3.8 s with 4 citations and 14 figures checked. The pitch
  chip "Do I have sleep apnea?" printed REFUSED in 6.9 s, citing the stopped breathing-events screen (0.65 vs 0.58).
- **Public copy** (`build_public.py --deploy`, rebuilt at 15:12, scan clean, every import resolves), served with its own
  `api/` through a copy of `tools/accounts_dev.mjs`:
  - signed out: tag "Demo wearer: the presenter's band. Sign in for yours.", all routes clean at 390 and 1440;
  - connected by key against `tools/sb_mock_api.py`: tag "A test band from the local test API, this tab only", Now, Trials,
    Nights, Sleep window, Twin, Ask, Account all on the connected band;
  - signed in (sign up, claim code, Sync 21 of 21 dates): tag "Your band: <handle>, from your account" on every screen.
    Account B shows its own figures (band resting figure 57 bpm) where the demo wearer and mock account A show 50.

## Fixed in this pass

- Breathe: removed UNTESTED, PROTOTYPE, "experimental", "not tested", "Not yet tried end to end", "untried source".
  Facts kept in plain words ("No paced session recorded with this band yet.").
- Your band: PROTOTYPE stamp removed; now links to Connect your band.
- Lab privacy chapter: "were not tested" reworded ("were outside this check").
- Public copy: the Now sync note no longer says "public copy, read-only"; the build script's no-readings poster no
  longer says read-only, prototype or Bench.
- Nights on a connected or account band: the fixed-window chart now says why it has no numbers.
- Handout: em dash out of its title; it has a More tile picture now.

## Still wrong or unverified

- Not run on Vercel, against the real Sensor Bio API, a real Blob store or a real phone. Pitch Tab 9 (public `#/account`)
  only works once `public_build/deploy/even-keel/` is deployed with the account keys set.
- Lab has no link to Ask, and Nights none to "Your day, from your nights" (left alone: both are pitch pages).
- On a connected band, Nights shows a long dash as the "no value" mark in big number slots.
- Laptop `#/account` asks `api/me` and gets a 404 (a failed request in the console, no script error).
- Stage mode and Find your rate on the public copy ask `api/live/status` and get a 404 (harmless).
- A plain Sign out keeps local trials, so the next account on that browser takes them in.
- The gallery and the film still show the old navigation (not checked).
- `public_build/wearer` and `guest` are from 14:35 without `--accounts`; only the deploy folder was rebuilt.

## Five things not to click on stage

1. Tab 2 Breathe while live: no F5, no Stop, no SIMULATED or RECORDING button (each leaves the live session).
2. Tab 3 Trials: "Start. Flip the coins" on the form. It starts a real 14-night trial on the laptop and changes the Today band on Now.
3. The round sync button at the top right. It pulls from Sensor Bio over the hotspot and can fail on screen.
4. Ask: anything but the apnea chip, and not twice. Free questions print whatever the model writes.
5. Tab 9 public site: Sign in, Sync or Delete. Leave the page as it draws.
