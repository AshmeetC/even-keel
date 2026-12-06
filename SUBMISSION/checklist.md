# What the team does by hand

Commands run from `C:\Users\DarkerCyan\sensorbio` unless stated.

## Three decisions only the team can make (settle these first)

1. **Opening story.** Does a team member have a true personal story to open with? If yes, it replaces the first
   sentence of the pitch (at most 15 words, told as it happened). If not, open on the night as written. Never invent one.
2. **The wearer's nights on the projector.** Does the wearer agree to their real nights (date, hours asleep, night
   measures) being shown to the room and in Devpost screenshots? If not, use "If the wearer does not agree" in
   `pitch.md`, leave the night card out of the Devpost images, and do not open Now, Nights or Rhythm on stage.
3. **Who presents.** Who speaks, who wears the band and holds the phone, and who drives the laptop. The wearer should not
   also be the speaker: they need to breathe with the pacer for three minutes.

## Before 4:00 PM: the submission

### Repository, ready to be made visible

- [ ] **The SDK vendor's documents are still in git.** `.gitignore` now lists `app/ios/SPEC/sdk/`, but the folder was
      committed earlier and pushed. That means it is in the history of `origin/main`, and ignoring it does not remove it.
      Stop tracking it:
      `git rm -r --cached app/ios/SPEC/sdk` (the files stay on disk; `app/ios/SPEC/FETCH_SDK_DOCS.md` fetches them again).
- [ ] Decide how the history is cleaned **before** anything is made public. The simplest route that needs no force-push:
      commit, then `git checkout --orphan submission`, `git commit -m "Even Keel, Team 18"`, create a **new empty**
      GitHub repository, run `git push <new repository URL> submission:main`, and make only that new one public. Making
      the current repository public as it stands would publish the vendor's documents in its history.
- [ ] Check what would be published: `git ls-files | findstr /i /l ".env .csv .pem key"` should show only
      `.env.example`, synthetic samples (`exportlab_sample.csv` and `*.csv.txt` copies, user id `synthetic-sample`),
      `KeychainStore.swift` and the three `cards_public_key.json` files. `.env` and
      `webapp/data/state.json` must not appear.
- [ ] Commit the new and changed files: `README.md`, `ARCHITECTURE.md`, `requirements.txt`, `.gitignore`,
      `docs/SENSORBIO_NOTES.md`, `SUBMISSION/`, `app/ios/SPEC/FETCH_SDK_DOCS.md`. The working tree also has other
      people's uncommitted edits under `webapp/`: commit them only if their owner says they are done.
- [ ] Know this limit before a judge finds it: a fresh clone does not run the app, because `webapp/data/state.json`
      (the wearer's data) is git-ignored and the app shows "The data did not load" without it. The README says so.
      The live demo on the laptop is the working demo.
- [ ] Make it visible to judges: GitHub, the repository, Settings, General, Danger Zone, Change visibility, Public.
      Or, if the rules allow a private repository, add the judges' accounts under Settings, Collaborators. Then open
      the link in a private browser window to check.

### Devpost fields

- [ ] Project name: **Even Keel**. Tagline: **The health app that shows its receipts.**
- [ ] Team number: **18**.
- [ ] Description: paste `SUBMISSION/devpost.md` from "What it is" down. If the phone app streamed live beats before
      4 PM, you may change the one sentence "It is being built and run for the first time on demo day" to what was
      actually seen. Change only that sentence.
- [ ] "Built with" tags: as listed in `devpost.md`.
- [ ] Repository link: the URL of the public repository (`git remote get-url origin`, or the new one).
- [ ] Images (optional), from `webapp\shots\` (git-ignored, so upload by hand): `sub_failed.png` (stopped feature),
      `sub_cards.png` (signed receipts), `sub_bench.png` (the bench), `sub_breathe_sim.png` (labelled SIMULATED),
      and `sub_night.png` only if the wearer agreed (decision 2).
- [ ] Press Submit before 4:00 PM, then reopen the page and check the link works.

## Before 6:00 PM: the pitch

### The band and the data

- [ ] **Sync the band.** The wearer opens the official Sensor Bio app with the band nearby and lets it sync: data stays
      on the band until that app uploads it. Do this **before** the band is paired with the Even Keel phone app.
      A band synced to two phones leaves partial data on each.
- [ ] Then, in rehearsal and not on stage, press **SYNC BAND** in the laptop app once. Open
      `http://127.0.0.1:8770/#/` and write down the night card's date, hours asleep and stamp. The pitch's
      first line reads those words (if the newest night is no longer Sun Nov 29, drop "last Sunday" and say its day).
      Without this sync the header reads "Newest reading Fri Dec 4", the card says "7 NIGHTS AGO" and Nights says
      "Newest night" instead of "Last night". Rhythm and recordings come from the raw export and do not change with a
      sync. After the pre-show sync, reload Tab 1 so the bar goes back to "Newest reading <date>".
- [ ] Pitch tabs, not bookmarks: full screen (F11) hides the bookmarks bar. Seven tabs in one window, in order,
      each loaded while it is in front: `#/`, `#/breathe?source=live&rate=6`, `#/lab?section=failed`,
      `#/lab?section=cards`, `#/bench`, `/proto/dutycycle/?focus=code`, `#/bench?close=1` (all on
      `http://127.0.0.1:8770`; the list is at the top of `pitch.md`). Every move on stage is `Ctrl+1` to `Ctrl+7`.
      F11 last. Rehearse at least once in F11.
- [ ] Charge the band at 5:15 (MAC_DAY), on the wrist 10 minutes before the pitch.

### The phone app (Mac build)

- [ ] Follow `app/ios/SPEC/MAC_DAY.md` and keep its cut lines: 1:50 switch to Path B if XcodeGen will not build; 2:15
      no beats on the phone means no live link; 3:00 Link LIVE on the hotspot for 5 minutes or the phone-only demo;
      4:00 stop adding; 5:00 no rebuilds unless broken.
- [ ] **By 3:00 PM choose the pitch version.** Use the main script if Link held LIVE for 5 minutes. Otherwise use
      "Complete version for when the phone link is not working" in `pitch.md`. Tell the presenter which one.
      `webapp/REHEARSAL.md` section 8 holds a third, shorter arc from the simulated judges' review (Rhythm in, Bench
      out); if the team prefers it, decide now and rehearse only that one.
- [ ] On stage the phone app's "Simulated beats" setting is **off**. Simulated beats are never called live.

### Starting the demo and rehearsing

- [ ] Start with `powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1 -Rehearse` and run the ten-minute check in
      `webapp/REHEARSAL.md`, sections 1 to 6: sync ready, phone reaches `/api/health`, one sync, stand-in phone shows
      SIMULATED, every screen draws at 1440x900.
- [ ] Rehearse the full pitch three times with the timings in `pitch.md` (MAC_DAY 4:00 to 5:15), including the wearer
      pressing BEGIN one minute before the pitch clock. Rehearse the no-phone version once.
- [ ] Rehearse the receipt moment: tap a digit, see VOID, press Restore the digit.
- [ ] Before walking on: Ctrl+C, then start again **without** `-Rehearse`
      (`powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1`), type the new address and token into the phone,
      open the seven tabs in order as at the top of `pitch.md`, browser zoom 100%, Ctrl+1, then F11. Do Not Disturb on laptop and phone.
- [ ] Have `SUBMISSION/qa.md` on paper. Question 13 has a blank to fill in with what the phone app actually did today.
- [ ] After the pitch: Ctrl+C stops the server (while it runs, anyone on that wifi can read the app).
