MODEL: gemini-4-neon-high
# Task: submission and pitch writing

Write ONLY under `gemini/writing/`. Read `features/RESULTS.md`, `features/results.json`, `webapp/data/program.json`, `README.md`, `ROADMAP.md` (section 2 only) and `webapp/DESIGN.md` first. Use only numbers that appear in `features/RESULTS.md`, `features/results.json` or `webapp/data/program.json`, each with its interval where one exists; never invent a number, never say "detects" or "diagnoses", and never hide that several final results came in lower than validation.

Produce:
1. `devpost.md`: the Devpost project description in two versions (about 250 and about 600 words), with the sections Inspiration, What it does, How we built it (Sensor Bio REST API, raw data export, the phone SDK for live beats, the research program with sealed tests), Challenges, What we learned (including what failed and was left out), What's next. Plain, concrete, no hype words.
2. `pitch.md`: a 3-minute pitch script timed to the second in three versions (safe, bold, and one built around a live breathing demo), each with what is on screen at each moment and a fallback line if the live part fails.
3. `qa.md`: the 40 questions judges from a wearable company are most likely to ask (accuracy, validation, medical claims, privacy, what is novel, why believe it, what the band's limits are, business), each with an honest answer of at most three sentences and the source of every number.
4. `one-liners.md`: 20 candidate taglines and 10 one-sentence descriptions; mark your best three.
