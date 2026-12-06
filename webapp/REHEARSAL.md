# Ten-minute check before going on stage

Run this on the pitch laptop, on the venue wifi, about 30 minutes before 6 PM. Commands are run from
`C:\Users\DarkerCyan\sensorbio`. Projector at 1440x900, browser zoom 100%.

## 1. Start (1 min)

Stop any other Even Keel server first (a server already on port 8770 makes the script stop with a message).

```
powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1 -Rehearse
```

The banner prints the **laptop address** and **token** for the phone, and three URLs:

1. the app: `http://127.0.0.1:8770/`
2. Breathe with live beats: `http://127.0.0.1:8770/#/breathe?source=live&rate=6`
3. the phone's reachability check: `http://<laptop address>:8770/api/health`

Check the banner:

- `sync ready`. If it says `SYNC IS OFF`, the key or the earlier data is missing on this laptop: the app still shows
  the data already built, and the Sync button is hidden. Do not promise a sync in the pitch.
- A red `PUBLIC network` warning means Windows Firewall blocks Python here and the phone cannot connect. Mark the
  wifi Private (Settings, Network and Internet, the wifi, Private) and start again, or go to section 6.

## 2. Phone can reach the laptop (1 min)

On the phone, same wifi, open URL 3 in Safari. It must show `{"ok":true,...}`.
If it spins or fails: the venue wifi probably keeps devices apart. Go to section 6 (hotspot).

## 3. Sync (1 min)

On the laptop open URL 1 and press **Sync band**. It takes up to about 25 s the first time after start-up (the
server warms up for about 20 s first). Expect the blue "done" band. A red band reads the reason aloud; the earlier
data is kept, so the app is still correct, just older. On stage: one sync at most, never a retry.

Only nights and the 5-minute readings come with a sync. Rhythm, night breathing and recordings come from the band's
raw export, so they do not change.

## 4. Live stream with the stand-in phone (3 min)

`-Rehearse` already started the stand-in phone: about 3 minutes of made-up beats, following a 6/min pacer.
Open URL 2 and press **Start**.

- Beats arrive about once a second and the six windows fill one by one; most should read FOLLOWED.
- The stand-in's beats are marked `"simulated":true` by the server. **The screen must say SIMULATED.** If it shows
  "Band, live" for the stand-in, that screen has not picked up the mark yet: never run the stand-in during the
  pitch, and say "simulated" out loud if it is ever on screen.
- When the stand-in stops, open `http://127.0.0.1:8770/api/live/sessions`: the session `ek-breathe-sim-...` is
  listed with `"simulated":true`. Simulated sessions are kept in `E:\sensorbio\out\live\simulated\`, never in the
  saved list.

With the real phone, if it is in hand: type the laptop address and the token, run one rhythm check, and look for an
`ek-rhythm-...` entry in `/api/live/sessions` and its file in `E:\sensorbio\out\live\` (each finished session is
saved by itself after its stop, or 10 s of silence).

## 5. Each screen once (3 min)

In the laptop browser, at 1440x900: **Now, Breathe, Rhythm, Nights, Your band, Lab, Bench**. On each: it draws
without "This screen did not load", the big type fits, and nothing reads as an error. Then put the browser back on
the first screen of the pitch.

## 6. If the network fails

- **Phone cannot reach the laptop**: turn on the phone's hotspot, join it with the laptop, mark that network
  Private, then Ctrl+C and run `run_demo.ps1` again (the address changes; the token is new each run). Retype both
  on the phone and repeat section 2.
- **No internet at all**: everything but Sync works offline. Skip the sync and say the data is from the last sync
  (the header shows when).
- **Live stream dead on stage**: switch Breathe's source to RECORDING (a real recording from this band, replayed;
  the screen labels it) and carry on. Do not debug in front of the judges.
- **Server will not start**: plain local server, no phone, no live view:
  `E:\sensorbio\research\venv\Scripts\python.exe webapp\server.py`, then URL 1.

## 7. Before walking on

Ctrl+C, then start again **without** `-Rehearse`:

```
powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1
```

This clears the stand-in's session from memory and makes a fresh token: type it into the phone. Leave the window
open; Ctrl+C after the pitch stops the server. While it runs, anyone on the wifi can read the app (not change it):
stop it when the pitch is over.
