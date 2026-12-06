# Even Keel short: report (6 Dec 2026)

## Made
| File | Size | Length | Video | Audio |
|---|---|---|---|---|
| evenkeel_short_vertical.mp4 | 1080x1920, 30 fps | 30.4 s | H.264 | AAC stereo 48 kHz, -16.5 LUFS integrated |
| evenkeel_open_16x9.mp4 | 1920x1080, 30 fps | 10.5 s | H.264 | AAC stereo 48 kHz, -16.4 LUFS integrated |

Vertical: the seven rows of the direction table in order. Generic watch reading STRESS 72, then SAYS WHO? slammed across it.
An EVEN KEEL till receipt prints line by line. Then three receipts, each with its stamp landing on the spoken word with a thud:
BREATHING CHECK 0.86 / 8 people it had never seen / HELD UP; STRESS SCORE 0.57 / coin flip 0.50 / WEAK; NIGHT BREATHING needed
0.65 / got 0.58 / STOPPED, with the title line struck through. Then a drawn signed card where one digit changes and VOID lands.
The end card reads EVEN KEEL / the health app that shows its receipts / TEAM 18, HACK THE WAVEFORM, and the last 1.5 s are silent.
Burned-in captions, two or three words at a time, in Archivo condensed (the app's display face).
16:9 opener: row 1 (watch, SAYS WHO?) and the end card, same voice lines; ends on the title with a hard cut (sound and picture).

Look: the app's tokens.css colours and its local fonts (Archivo, Inconsolata, Atkinson Hyperlegible), with bone paper, heat blocks
(orange, blue, pink, black, yellow), torn-edge receipts, and stamps in the app's three stamp inks with ink bleed. No gradients, glow or 3D.

## Voice: PAID (one take), after a free take
- The free voice (Kokoro, the factory default) came first and was cut and checked. The final uses one paid ElevenLabs take of the
  final script: voice Mark, model eleven_v4, 481 characters, one call per line, no retakes.
- Balance before: 46,782 characters left (read from the account). After: the account reads 46,569 left (it falls slower than the characters sent, a known quirk), well above the 20,000 floor.
  Logged automatically in C:\Users\DarkerCyan\AdGen\shortform\COSTS.md (7 rows, track "evenkeel-short", ledger now 200,233).
- A whisper transcription of the final mix matches the script word for word.

## Checks done
- A frame every 2 s on both films, plus every receipt mid-print. All numbers are from DIRECTION.md (0.86, 8, 0.57, 0.50, 0.65,
  0.58, 21, 72, TEAM 18). No clipped text, no names or paths, captions between y 1480 and 1600 (inside the safe area).
- ffprobe: duration, size, 30 fps, H.264 + AAC confirmed. Loudness measured with ffmpeg ebur128.

## Differs from the direction
1. **Timing follows the paid voice.** The paid voice reads slower than the free one, so it is sped up 1.12x (pitch kept) and each
   scene runs as long as its line. Scene starts drift from the table by up to 0.9 s (row 3 starts 8.4 s, not 7.5 s). The order and
   pictures are the table's, and the total is 30.4 s (inside 28 to 32).
2. **Signed cards are drawn, not a screen insert.** The tamper is shown as 0.86 becoming 0.96 (the changed digit is the point, as in
   the app's own tamper view). The card's lines are SIGNED CARD · BREATHING CHECK, 21 RESULTS SIGNED, and the app's wording
   "SIGNATURE CHECKS OUT", which turns to "SIGNATURE FAILS".
3. **Added on-screen words, none of them new facts:** section heads (RECEIPTS., BREATHING CHECK, STRESS SCORE, NIGHT BREATHING,
   SIGNED.), and receipt lines "HEALTH APP · SENSOR BIO BAND", "ONE RECEIPT FOR EVERY CLAIM IT MAKES", "STAMPS: HELD UP / WEAK /
   STOPPED", "6-BREATHS-A-MINUTE PACER", "THE APP NEVER SAYS STRESS", "NOT IN THE APP". The caption shows "72" for "seventy-two".
4. **Sound is synthesised in code** (printer ticks, a stamp thud, a low bed with a soft pulse). The earshot listening tool was not
   permitted in this session, so the sound was measured but not listened to.

## Not made
- Nothing in the direction was skipped (both deliverables made).

## Work files
E:\shortform-data\evenkeel_short\ (scene.html, build.py, render.js, voice_free\, voice_paid\, stills\).
To rebuild: `build.py v voice_paid 1.12`, then `node render.js v out.mp4`.
