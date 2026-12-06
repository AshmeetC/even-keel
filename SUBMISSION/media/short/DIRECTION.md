# DIRECTION: one animated short for "Even Keel" (owner-requested, 6 Dec 2026)

## Who is asking and what is authorised
The owner of this machine is pitching a hackathon project today (Hack the Waveform, Team 18, pitch at 6 PM, submission
at 4 PM). On 6 Dec 2026 at about 13:30 they told the Claude session running that project, in these words:
"if animated use Users/DarkerCyan/Adgen, launch a claude session, and prompt it to make short form content with
precise direction". This file is that direction. It is the owner's go for THIS ONE PIECE ONLY. It does not lift the
STOPPED state in shortform/NIGHT-STATE.md for anything else: do not resume, render or voice any pending item there.
When you finish, add three lines to NIGHT-STATE.md saying this piece was made, where it is, and what it cost.

## Limits for this run
- Deliver by 15:00 local today. Hard stop 15:10 (check with Get-Date). A finished simple cut beats an unfinished fine one.
  One build, one review round, fix only what is plainly wrong, ship.
- This PC is busy with seven other agents and video renders. Run at most 3 subagents at once, one render at a time.
  Builders and writers on Opus; do not use Fable subagents.
- Voice: follow the factory's standing rules. Free voice first. One paid take of the final script is allowed only if it
  keeps the paid balance above the 20,000-character floor; log it in COSTS.md. If the voice fails, ship with captions
  and sound only.
- Write outputs ONLY to C:\Users\DarkerCyan\sensorbio\SUBMISSION\media\short\ (plus your own work folders in Adgen or
  E:\shortform-data). Do not edit anything else under C:\Users\DarkerCyan\sensorbio. Never open its .env file.
  No git commands in that repository.

## The product (all facts below are checked; use no other numbers)
Even Keel is a wellness app for the Sensor Bio wrist band. Its line: "the health app that shows its receipts".
Every feature carries a till receipt with the evidence behind it and a rubber stamp: HELD UP, WEAK or STOPPED.
- Breathing check (does the wearer really follow a 6-breaths-a-minute pacer): on the final test it recognised paced
  breathing 0.86 of the time, in 8 people it had never seen. Stamp: HELD UP.
- Stress-like score: 0.57 on the final test, where 0.50 is a coin flip. Stamp: WEAK. The app never calls it stress.
- Night breathing screen (the idea the team started with): it needed 0.65 by a rule written first and reached 0.58.
  Stamp: STOPPED. It is not in the app.
- 54 methods tried, 49 sealed validation runs, 13 one-time final tests. 21 results are signed; changing one digit makes
  the check fail and the card is stamped VOID.
Wording rules: it is a wellness tool. Never say "detects", "diagnoses", "treats", "medical" or "clinically proven".
No brand names or logos of any other wearable or app. No person's name. Do not invent any number, study or quote.
The "stress 72" in the hook is a made-up number on a made-up generic wearable; draw that screen as plainly generic.

## The look (match the app, not the factory's usual style)
Read C:\Users\DarkerCyan\sensorbio\webapp\DESIGN.md and C:\Users\DarkerCyan\sensorbio\webapp\css\tokens.css and use
those colours and the same local typeface (the font files are under C:\Users\DarkerCyan\sensorbio\webapp; copy them
into your work folder). "HEAT POSTER": bone paper background, enormous condensed black capitals set tight, blocks of
heat colour, white till receipts with monospaced line items and torn edges, rubber stamps slammed on at a slight
angle with ink bleed. Flat and graphic, hard cuts, no gradients, no glow, no 3D, no stock footage, no emoji.
Real screens of the running app may be used as inserts: http://127.0.0.1:8770/ is live (read-only; do not restart it);
capture with: E:\sensorbio\research\venv\Scripts\python.exe C:\Users\DarkerCyan\sensorbio\webapp\tools\shot.py --help
Useful pages: #/lab?section=cards , #/lab?section=cards&tamper=1 , #/lab?section=failed , #/nights?section=last

## Deliverable 1: vertical short, 1080x1920, 30 fps, 28 to 32 s, MP4 H.264 + AAC
File: C:\Users\DarkerCyan\sensorbio\SUBMISSION\media\short\evenkeel_short_vertical.mp4
Captions burned in, large, two or three words at a time, in the app's type. Every stamp lands on a cut with a thud.
| Time | Picture | Voice (say exactly this) |
|---|---|---|
| 0.0-3.0 | Bone screen. A plain generic wearable face reads STRESS 72. Giant black type slams in: SAYS WHO? stamped across it. | "Your wearable says your stress is seventy-two. Says who?" |
| 3.0-7.5 | A white till receipt prints down from the top edge, line by line, header EVEN KEEL. | "Even Keel is a health app for the Sensor Bio band that prints a receipt for every claim it makes." |
| 7.5-12.0 | Receipt line: BREATHING CHECK ... 0.86 ... 8 PEOPLE IT HAD NEVER SEEN. Stamp: HELD UP. | "Our breathing check, tested on people it had never seen. Held up." |
| 12.0-17.0 | Receipt line: STRESS SCORE ... 0.57 ... COIN FLIP = 0.50. Stamp: WEAK. | "Our stress score is close to a coin flip. Weak. So the app never says stress." |
| 17.0-22.0 | Receipt line: NIGHT BREATHING ... NEEDED 0.65 ... GOT 0.58. Stamp: STOPPED. The line is struck through. | "The night screen we wanted most missed its own bar. Stopped. It is not in the app." |
| 22.0-26.0 | The signed cards (real screen insert or drawn). One digit changes. Stamp: VOID. | "Every result is signed. Change one digit and it voids." |
| 26.0-30.0 | End card: EVEN KEEL / the health app that shows its receipts / TEAM 18, HACK THE WAVEFORM. Hold 1.5 s silent. | "Even Keel. The health app that shows its receipts." |
Sound: a dry thermal-printer tick under the printing, one heavy stamp thud per stamp, a low restrained bed. Near -16 LUFS.

## Deliverable 2 (only if deliverable 1 is done by 14:45): 16:9 opener, 1920x1080, 30 fps, 10 to 13 s
File: C:\Users\DarkerCyan\sensorbio\SUBMISSION\media\short\evenkeel_open_16x9.mp4
The first row and the last row of the table, re-laid for landscape, same voice lines. It will be put in front of a
screen recording of the real app, so end on the title and a hard cut.

## Checks before you hand over
Pull a frame every 2 s and look at each: every number matches this file, no clipped text, no stray names or paths,
captions inside the safe area. Confirm duration, size, audio stream. Then write
C:\Users\DarkerCyan\sensorbio\SUBMISSION\media\short\REPORT.md: what was made, what was not, voice used (free or paid),
anything that differs from this direction.
