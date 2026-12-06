# Ten-minute check before going on stage

Run this on the pitch laptop, joined to the phone's own hotspot (as in `app/ios/SPEC/MAC_DAY.md`, H7 and L2), at 5:15, after the last stage run, so it is done by 5:30 when the
projector goes up (`SUBMISSION/checklist.md`, step 5). Commands are run from `C:\Users\DarkerCyan\sensorbio`.
Projector at 1440x900, browser zoom 100%.

## 1. Start (1 min)

Network first. On the phone: Settings, Personal Hotspot, Allow Others to Join **On**, Maximize Compatibility **On**;
stay on that screen until the laptop has joined (iOS drops an idle hotspot). On the laptop: join that hotspot, then
Windows Settings, Network and Internet, the hotspot's properties, Network profile **Private** (the firewall allows
Python on Private and blocks it on Public; no administrator needed). Its sync goes out over the phone's mobile data.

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
  hotspot network Private (Settings, Network and Internet, the hotspot's properties, Private), Ctrl+C and start again.

## 2. Phone can reach the laptop (1 min)

On the phone (the hotspot's host), open URL 3 in Safari (`http://172.20.10.x:8770/api/health`). It must show
`{"ok":true,...}`. If it spins or fails: section 6.

## 3. Sync (1 min)

On the laptop open URL 1 (the plain `#/`, never a `#/?sync=preview-...` link: a preview link never calls the real
API) and press **Sync band**. It takes up to about 25 s the first time after start-up (the
server warms up for about 20 s first). Expect the blue "done" band. A red band reads the reason aloud; the earlier
data is kept, so the app is still correct, just older. On stage: one sync at most, never a retry.

Only nights and the 5-minute readings come with a sync. Rhythm, night breathing and recordings come from the band's
raw export, so they do not change.

Sync here, before 6 PM, not on stage: the header's "Newest reading" and the yellow band on Now then show a recent
time, and the night card on `#/` (the pitch's Tab 1) shows the newest night. Then re-read the card's date, hours asleep and
stamp into the pitch's opening words (`SUBMISSION/pitch.md`, 0:00). After the sync, reload Tab 1 so the bar goes
back to "Newest reading <date>": the sync message stays on every screen of that tab until a reload.

**The paper receipt** (only if the wearer agreed to show their nights): now open
`http://127.0.0.1:8770/proto/print/` and reload it, so it reads the synced data. The line under the buttons says what
it read ("10 nights, two rhythm readings, three refusals..." before today's sync). Press PRINT: Margins None, Scale
Default, Headers and footers off. On Letter it prints one 80 mm strip, cut along the dashed lines; `?paper=roll`
(and `&width=58`) for a receipt printer. A print made earlier today is fine if its top lines (date range, recorded nights) match the screen.

## 4. Live stream with the stand-in phone (3 min)

`-Rehearse` already started the stand-in phone: about 3 minutes of made-up beats, following a 6/min pacer.
Open URL 2. It joins the stand-in's session by itself (the button reads **Stop**). Press **Start** only if it still
reads Start after 5 seconds.

- Beats arrive about once a second and the six windows fill one by one; most should read IN STEP, and the verdict
  stamp should read FOLLOWING (the other verdicts are NOT PICKED UP and NOT ENOUGH SIGNAL). Between windows the black
  band reads LISTENING, IN STEP SO FAR, IN STEP AGAIN, DRIFTED OFF THE PACE or STILL SETTLING IN; rehearse the
  pitch's line for each (`SUBMISSION/pitch.md`, about 0:31 and 1:58).
- The stand-in's beats are marked `"simulated":true` by the server. **The screen must say SIMULATED.** If it shows
  "Band, live" for the stand-in, that screen has not picked up the mark yet: never run the stand-in during the
  pitch, and say "simulated" out loud if it is ever on screen.
- When the stand-in stops, open `http://127.0.0.1:8770/api/live/sessions`: the session `ek-breathe-sim-...` is
  listed with `"simulated":true`. Simulated sessions are kept in `E:\sensorbio\out\live\simulated\`, never in the
  saved list.

Do not run `tools\fake_phone.py --kind rhythm` against the pitch server: simulated rhythm sessions stay listed
until the server restarts.

With the real phone, only after the stand-in has stopped (it must never run while the real phone streams) and only if
the band is off its charger (MAC_DAY: it charges 5:00 to 5:35, stream off): type the token, then the laptop address, run one rhythm check, and look for an
`ek-rhythm-...` entry in `/api/live/sessions` and its file in `E:\sensorbio\out\live\` (each finished session is
saved by itself after its stop, or 10 s of silence).

## 5. Each screen once (3 min)

In the laptop browser, at 1440x900: **Now, Breathe, Rhythm, Nights, Your band, Lab, Bench**. On each: it draws
without "This screen didn't open", the big type fits, and nothing reads as an error. Then put the browser back on
the first screen of the pitch.

- Open the seven pitch tabs listed at the top of `SUBMISSION/pitch.md`, each loaded while it is in front, then press
  **F11** last. Full screen hides the tab strip and the bookmarks bar, so every move on stage is `Ctrl+1` to `Ctrl+7`;
  without F11 the page is only about 760 px tall and the script's positions (the 0.58, the VOID stamp, the C
  header's last lines) fall below the fold. Rehearse once in F11. On Stage mode (`/proto/stage/`), press **F**.
- Reopen a pitch tab while it is in front by retyping its exact address (`Ctrl+L`, paste, Enter), not F5: a scrolled
  Lab tab rewrites its own address. Do not alt-tab away in its first seconds: the entrances run once.
- On Breathe in the presenter's browser, press **Clear the log**, always, before -1:10 (when the wearer taps BEGIN).
- In the F11 rehearsal, check two moves the script relies on: `Ctrl+L` drops the address bar down in full screen
  (the Tab 4 `&tamper=1` fallback), and F5 on Tab 7 replays the "0 OF 14 TESTED" stamp.
- **The backup deck**: open `webapp\proto\deck\index.html` from disk in its **own window** (Ctrl+N, drag the file
  in; a double-click may land it as an extra tab in the pitch window and shift the tab numbers). Press 1 to 7 and see
  each slide draw, then minimise it and leave it open. It needs no server: the pitch in still pictures, words in
  `speaker-notes.md` beside it. When to switch: `SUBMISSION/pitch.md`, "If the app fails on stage".
- Clicking the tab of the screen you are on now scrolls to its top and does not redraw it, so a running Breathe
  session survives a stray click. A sync while Breathe is running keeps the session too; the other screens pick up
  the new data on the next tab change.

## 6. If the network fails

- **Phone cannot reach the laptop**: check that the laptop is on the phone's hotspot (not the venue wifi; the
  hotspot screen open on the phone), that the network is marked Private, and that the server is running. Then
  Ctrl+C and run `run_demo.ps1` again (the token is new each run; the address too if the banner shows a new one).
  Retype the token, then the address, on the phone and repeat section 2. On the phone's Link screen: -1009 = Local
  Network permission (Settings, Privacy & Security, Local Network, Even Keel); -1004 = network not Private or server
  down; -1001 = not on the hotspot; REFUSED = token typo.
- **Judges wanting the app on their own phones**: the laptop is on the team phone's hotspot, not the venue wifi, so
  their phones cannot reach it unless they join that hotspot. Even then it is plain http from another device, so their
  browser cannot check the Ed25519 signatures (Lab, Signed receipts says "needs https or localhost") and the camera
  in Two sensors is blocked. Do the signature and camera demos on the laptop at `127.0.0.1`; say so if asked.
- **No internet at all** (the phone's mobile data is down; the hotspot itself still carries the live link):
  everything but Sync works offline. Skip the sync and say the data is from the last sync
  (the header shows when).
- **Live stream dead on stage**: switch Breathe's source to RECORDING (a real recording from this band, replayed;
  the screen labels it) and carry on. Do not debug in front of the judges.
- **Server will not start**: plain local server, no phone, no live view:
  `E:\sensorbio\research\venv\Scripts\python.exe webapp\server.py`, then URL 1. If that fails too, pitch from the
  backup deck (section 5).

## 7. Before walking on

Ctrl+C, then start again **without** `-Rehearse`:

```
powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1
```

This clears the stand-in's session from memory and makes a fresh token: type it into the phone. **Reopen every pitch
tab after the restart** (each while it is in front, by retyping its exact address from `pitch.md`, not F5; before
the wearer presses BEGIN), or an open live page
keeps a red "Stalled" chip from the old server. Then, if the wearer agreed to show their nights, open the eighth
tab, `http://127.0.0.1:8770/proto/attract/`: a silent loop of six posters from the app's data, for the projector
from 5:30. F11 with it in front. Any plain key or a click on it opens the app in that tab (`Ctrl+number` and F11 do
not); if that happens, `Ctrl+L`, retype the address, Enter. At -1:10, when the wearer taps BEGIN, `Ctrl+2` to check Tab 2, then `Ctrl+1`. Leave
the window open; Ctrl+C after the pitch stops the server. While it runs, anyone on the hotspot can read the app (not change it):
stop it when the pitch is over.

## 8. Another arc: the four stops from the judges' review

The script of record is `SUBMISSION/pitch.md` (night, live breathing, what failed, the void receipt, the verdict,
the bench). This is the shorter arc a simulated judges' review suggested (`gemini/reviews/judges.md`); it adds Rhythm
and drops the Bench. The team picks one by 3:00 PM and rehearses only that one. Either way, say a few anchor numbers
out loud; let the receipts on screen carry the intervals, and keep the brackets for Q&A.

1. **0:00 to 0:40, `#/?night=latest`, then `#/`.** The newest night and the line that says it is all the check is
   allowed to say. Scroll to the map's hatched NO READINGS sea, then the heart-forecast refusal (skill 0.000).
2. **0:40 to 1:35, Breathe or Stage.** Live only if real beats from the band have flowed in rehearsal. Otherwise the
   replay of a real recording, which the screen labels. Never the stand-in phone, and never call it live.
3. **1:35 to 2:10, `#/rhythm?reading=2033`.** 2 of 2,675 readings over the line, 75 hours apart; the HELD BACK slip
   (23 beats where about 63 were due); the WEAK stamp.
4. **2:10 to 2:50, `#/lab?section=cards`, then `section=failed`, then `section=signature`.** Change one digit: VOID.
   The stopped breathing-events screen (0.58 against a 0.65 rule). Close on the spiral and one human sentence.

With this arc, stay off Nights and Bench on stage; they are for the table afterwards, with Your band
(`#/band?sample=1`: a synthetic sample, scored here, `0 REQUESTS` since it was loaded) for anyone carrying their own
export file.
