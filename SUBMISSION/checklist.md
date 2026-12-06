# What the team does by hand

Commands run from `C:\Users\DarkerCyan\sensorbio` unless stated. Detail for each step is further down.

## The five things only the team can do, in order

1. **Now, before 1 PM: sync the band.** The wearer opens the official Sensor Bio app with the band nearby and lets it
   sync: data stays on the band until that app uploads it. Do it **before** the band is paired with the Even Keel
   phone app at 1 PM; a band synced to two phones leaves partial data on each.
2. **Before 1 PM: decide.** (a) Does a team member have a true personal story to open with? If yes, it replaces the
   pitch's first sentence (at most 15 words, told as it happened). Never invent one. (b) Do the wearer's real nights go
   on the projector? That one answer also covers the paper receipt, the 5:30 loop and slide 1 of the backup deck,
   which all show those nights. If not, use "If the wearer does not agree" in `pitch.md`. Also decide who speaks, who
   wears the band and holds the phone, and who drives the laptop (the wearer should not also speak).
3. **By 4 PM: make the repository visible to the judges and paste `SUBMISSION\devpost.md` into Devpost, team number
   18.** Can run alongside step 4. Press Submit before 4:00.
4. **1 PM: the Mac build,** following `app\ios\SPEC\MAC_DAY.md` and its cut lines. By 3 PM choose the pitch version.
5. **4:00 to 5:30: the rehearsal.** Three full runs 4:00 to 5:15, then the ten-minute check (`webapp\REHEARSAL.md`)
   from 5:15, then the projector is set at 5:30.

## Step 3 in detail: the submission (before 4:00 PM)

### Repository, ready to be made visible

- [ ] **The SDK vendor's documents are still in git.** `.gitignore` now lists `app/ios/SPEC/sdk/`, but the folder was
      committed earlier and pushed, so it is in the history of `origin/main`. Stop tracking it:
      `git rm -r --cached app/ios/SPEC/sdk` (the files stay on disk; `app/ios/SPEC/FETCH_SDK_DOCS.md` fetches them again).
- [ ] Clean the history **before** anything is made public. The simplest route, no force-push: commit, then
      `git checkout --orphan submission`, `git commit -m "Even Keel, Team 18"`, create a **new empty** GitHub
      repository, run `git push <new repository URL> submission:main`, and make only that new one public. Making the
      current repository public as it stands would publish the vendor's documents in its history.
- [ ] Check what would be published: `git ls-files | findstr /i /l ".env .csv .pem key"` should show only
      `.env.example`, synthetic samples (`exportlab_sample.csv` and `*.csv.txt` copies, user id `synthetic-sample`),
      `KeychainStore.swift` and the three `cards_public_key.json` files. `.env` and `webapp/data/state.json` must not
      appear.
- [ ] Commit the new and changed files: `README.md`, `ARCHITECTURE.md`, `requirements.txt`, `.gitignore`,
      `docs/SENSORBIO_NOTES.md`, `SUBMISSION/`, `app/ios/SPEC/FETCH_SDK_DOCS.md`. Other uncommitted edits under
      `webapp/` (including the new `webapp/proto/print/`, `deck/` and `attract/`): commit them only if their owner
      says they are done.
- [ ] Know this limit before a judge finds it: a fresh clone does not run the app, because `webapp/data/state.json`
      (the wearer's data) is git-ignored and the app shows "The data did not load" without it. The README says so.
      The live demo on the laptop is the working demo.
- [ ] Make it visible: GitHub, the repository, Settings, General, Danger Zone, Change visibility, Public. Or, if the
      rules allow a private repository, add the judges' accounts under Settings, Collaborators. Then open the link in
      a private browser window to check.

### Devpost fields

- [ ] Project name: **Even Keel**. Tagline: **The health app that shows its receipts.** Team number: **18**.
- [ ] Description: paste `SUBMISSION/devpost.md` from "What it is" down. If the phone app streamed live beats before
      4 PM, you may change the one sentence "It is being built and run for the first time on demo day" to what was
      actually seen. Change only that sentence.
- [ ] "Built with" tags: as listed in `devpost.md`. Repository link: the public one (`git remote get-url origin`, or
      the new one).
- [ ] Images (optional), from `webapp\shots\` (git-ignored, so upload by hand): `sub_failed.png`, `sub_cards.png`,
      `sub_bench.png`, `sub_breathe_sim.png` (labelled SIMULATED), and `sub_night.png` only if the wearer agreed.
- [ ] Press Submit before 4:00 PM, then reopen the page and check the link works.

## Step 4 in detail: the phone app (Mac build)

- [ ] Keep `MAC_DAY.md`'s cut lines: 1:50 switch to Path B if XcodeGen will not build; 2:15 no beats on the phone
      means no live link; 3:00 Link LIVE on the hotspot for 5 minutes or the phone-only demo; 4:00 stop adding; 5:00
      no rebuilds unless broken.
- [ ] **By 3:00 PM choose the pitch version:** the main script if Link held LIVE for 5 minutes, otherwise "Complete
      version for when the phone link is not working" in `pitch.md`. `webapp/REHEARSAL.md` section 8 holds a third,
      shorter arc (Rhythm in, Bench out). Tell the presenter which one and rehearse only that.
- [ ] On stage the phone app's "Simulated beats" setting is **off**. Simulated beats are never called live.

## Step 5 in detail: rehearsal, props and the projector

- [ ] **4:00 to 5:15:** the full pitch three times with the timings in `pitch.md`, including the wearer pressing BEGIN
      one minute before the pitch clock. Once with the no-phone version. Rehearse the receipt moment (tap a digit, VOID,
      Restore the digit), holding up the paper receipt, and switching to the backup deck once.
- [ ] **5:15, the band charges** (MAC_DAY); back on the wrist 10 minutes before the pitch.
- [ ] **5:15, the ten-minute check:** `powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1 -Rehearse`, then
      `webapp/REHEARSAL.md` sections 1 to 7. Section 3 is the one laptop **SYNC BAND** of the evening (never on stage):
      then open `http://127.0.0.1:8770/#/` and note the night card's date, hours asleep and stamp; the pitch's first
      line reads those words. Without a sync the header reads "Newest reading Fri Dec 4", the card "7 NIGHTS AGO"
      (Sun Nov 29, 4 h 06 min).
- [ ] **The paper receipt** (only if the wearer agreed). After that sync, open
      `http://127.0.0.1:8770/proto/print/` and reload it so it reads the new data. It prints the wearer's last two
      weeks as a till receipt: nights against a 7 h line, the hours short over the last 7 days, the rhythm readings
      held back and the things the app refused to say. Press PRINT; in Chrome's print dialog: Margins None, Scale
      Default, Headers and footers off. Letter paper (default) prints one 80 mm strip down the page, shrunk to fit:
      cut along the dashed lines. A receipt printer: `?paper=roll` (add `&width=58` for a 58 mm roll). No printer
      there: Save as PDF and print it elsewhere. If a later sync brings a newer night, reprint or leave it out.
- [ ] **The backup deck:** `C:\Users\DarkerCyan\sensorbio\webapp\proto\deck\index.html`, the pitch beat for beat in
      7 slides of still pictures; it opens from disk with no server and no network. Its words are in
      `speaker-notes.md` beside it. Before walking on, open it in its **own window** (Ctrl+N, then drag the file in;
      double-clicking it may add an eighth tab to the pitch window and shift the tab numbers), then minimise it.
      Switch to it only if the app fails on stage (see `pitch.md`, "If the app fails on stage"). Optional: Ctrl+P, Save
      as PDF (7 pages) onto a USB stick, in case the laptop itself fails.
- [ ] **5:30, the projector:** the server running **without** `-Rehearse` (REHEARSAL section 7), the seven pitch tabs
      open in order (top of `pitch.md`), then an eighth tab, `http://127.0.0.1:8770/proto/attract/`: a silent loop of
      six posters drawn from the app's data (the wearer's heart-rate map first). F11 with it in front. Do not press
      plain keys or click on it: that turns the tab into the app (`Ctrl+number` and F11 are safe). If the wearer did
      not agree, skip the loop: projector on Tab 1 or off until the pitch. Do Not Disturb on laptop and phone.
- [ ] **At -1:00:** `Ctrl+2`, check Tab 2 has joined the phone's session (button reads Stop), `Ctrl+1`. The pitch starts.
- [ ] Have `SUBMISSION/qa.md` on paper. Question 13 has a blank to fill in with what the phone app actually did today.
- [ ] After the pitch: Ctrl+C stops the server (while it runs, anyone on that wifi can read the app).
