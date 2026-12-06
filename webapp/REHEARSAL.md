# Ten-minute check before going on stage

Run this on the pitch laptop, joined to the phone's own hotspot (as in `app/ios/SPEC/MAC_DAY.md`, H7 and L2), at 5:15, after the last stage run, so it is done by 5:30 when the
projector goes up (`SUBMISSION/checklist.md`, step 8). Commands are run from `C:\Users\DarkerCyan\sensorbio`.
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
  pitch's line for each (`SUBMISSION/pitch.md`, about 1:00 and 1:58).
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

## 5. Each screen once, then the pitch tabs (4 min)

In the laptop browser, at 1440x900, every entry in the tab bar: **Now, Breathe, Trials, Nights, Sleep (the sleep
window, `#/schedule`), Twin, Rhythm, Ask, Your band, Lab, More**. On each: it draws without "This screen didn't open", the big
type fits, and nothing reads as an error.

- **Now:** the Today band sits on top. Read what it says; the pitch's first beat points at it. Tonight's coin shows
  only from 5 PM and only if a trial is running on this laptop. If none is, the pitch uses the "where tonight's coin
  lands" line.
- **Trials:** find the fastest way from `#/trials` to the SAMPLE receipt (scroll, or `Ctrl+L`,
  `http://127.0.0.1:8770/#/trials?section=sample`, Enter). Use that one way every time.
- **Twin and Sleep window:** the pitch opens them part-way down, on `#/twin?section=whatif` and
  `#/schedule?section=proposal`. In F11 the Twin slider's red knob sits at the very bottom edge of the screen;
  rehearse dragging it once and check that CHANGE THIS moves. If the knob is off screen, press the down arrow once
  before the pitch, not on stage.
- **Ask:** tap the chip "Do I have sleep apnea?" once. It must print within about 9 seconds (it needs this server,
  started by `run_demo.ps1`, which has `/api/ask`). If it says no model or nothing prints, use the saved answer on
  stage: `http://127.0.0.1:8770/#/ask?cached=1&q=Do%20I%20have%20sleep%20apnea%3F`, labelled PRINTED EARLIER.
- **Public account page:** open `https://even-keel-nine.vercel.app/#/account` once over the hotspot. If it does not
  draw, the close is said over Tab 8 instead.
- Then open the nine pitch tabs listed at the top of `SUBMISSION/pitch.md`, each loaded while it is in front, then
  press **F11** last with Tab 1 in front. Full screen hides the tab strip, so every move on stage is `Ctrl+1` to
  `Ctrl+8`, and `Ctrl+9` for the last tab. Without F11 the page is only about 760 px tall and the 0.58 and the VOID
  stamp fall below the fold. Rehearse once in F11.
- Reopen a pitch tab while it is in front by retyping its exact address (`Ctrl+L`, paste, Enter), not F5: a scrolled
  Lab tab rewrites its own address. Do not alt-tab away in its first seconds: the entrances run once.
- On Breathe in the presenter's browser, press **Clear the log**, always, before -1:10 (when the wearer taps BEGIN).
- In the F11 rehearsal, check that `Ctrl+L` drops the address bar down in full screen (the Trials, Ask and Breathe
  fallbacks use it), and that Tab 8 opens with VOID stamped and **Restore the digit** clears it.
- **The backup deck**: open `webapp\proto\deck\index.html` from disk in its **own window** (Ctrl+N, drag the file
  in; a double-click may land it as an extra tab in the pitch window and shift the tab numbers). Press 1 to 7 and see
  each slide draw, then minimise it and leave it open. It needs no server. It still follows the earlier pitch order:
  if it is needed, say the product sentences from `pitch.md` over it. When to switch: `SUBMISSION/pitch.md`, "If the
  app fails on stage".
- **More** (`#/bench`) is for the table afterwards, not the projector. Its pages that open on a replay, a sample or a
  simulated fingertip say so on screen; say so too if a judge asks.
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
  in Two sensors is blocked. For the signature check, hand them the judge handout: its QR code opens `#/judge` on
  the public site over https. Do camera demos on the laptop at `127.0.0.1`.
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
keeps a red "Stalled" chip from the old server. Then, if the wearer agreed to show their nights, open
`http://127.0.0.1:8770/proto/attract/` in its **own window** (`Ctrl+N`), not as a tenth tab: `Ctrl+9` must still
land on the public account page. It is a silent loop of posters from the app's data, for the projector from 5:30;
F11 with it in front. Any plain key or a click on it opens the app in that window (`Ctrl+number` and F11 do not); if
that happens, `Ctrl+L`, retype the address, Enter. Just before the pitch, `Alt+Tab` to the pitch window (F11, Tab 1).
At -1:10, when the wearer taps BEGIN, `Ctrl+2` to check Tab 2, then `Ctrl+1`. Leave the window open; Ctrl+C after
the pitch stops the server. While it runs, anyone on the hotspot can read the app (not change it): stop it when the
pitch is over.

## 8. The judges' phones

Print the handout from `http://127.0.0.1:8770/proto/handout/?u=https://even-keel-nine.vercel.app/%23/judge` and put
it on the judges' table. Scan its QR code once with a phone: `#/judge` on the public site must show 21 of 21 checked,
VERIFY must pass on the three slips, and "Change one digit" must stamp VOID. The laptop app is not reachable from
their phones (it is on the team hotspot, plain http), so every judge-phone demo goes through the public site.
