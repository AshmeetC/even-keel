# Even Keel: twelve hard questions on the four new parts

Prepared for the afternoon additions: (1) Ask the receipts, (2) the public read-only copy from a QR code, (3) the direct Bluetooth heart-rate link, and (4) Pocket receipt on a phone camera.

Each spoken answer is at most 45 words and concedes what is true first. **Must hold** states what the afternoon build must actually do for the spoken answer to stay true. **Rests on** cites the repo record where a fact or number comes from it. Never say "detects", "diagnoses", "anonymous", "audited", "certified", "independently verified" or "validated on the band".

## 1. Ask the receipts

**1. [Engineer] Your checker only verifies figures. The model can still say something wrong without a number in it.**
You are right. Checking figures misses wrong wording, swapped labels, or vague words like "almost always." The checker is only a floor, not proof the text is right, so every answer links straight to the signed card and its limits.
*Must hold:* Every answer links to or prints the cited signed card (`webapp/data/cards.json`) alongside its `do_not_claim` list, and plain code withholds any line containing a figure not traced to that card or the cited wearer reading.

**2. [Clinician] A worried wearer asks what a flagged reading means for them and gets fluent English back. Is this medical advice?**
Fluent chat can easily cross into medical advice, which is a real risk. The box refuses diagnosis and personal advice. It answers only with what the card measured, its limits, and that a flag is a candidate worth a second look.
*Rests on:* Every feature is for wellness, not diagnosis; a flag points to a candidate episode worth a second look and a low score is never reassurance (`README.md`, `features/RESULTS.md`).
*Must hold:* Refusals trigger reliably on diagnosis, treatment, medication and reassurance queries (such as "am I fine?"), and the screen states wellness use, not medical advice.

**3. [Investor] If it refuses advice and withholds lines it cannot trace, why would anyone use it instead of a general chatbot?**
Anyone can paste text into a general chatbot, and strict refusals feel stiffer. A general chatbot can invent numbers and offer false reassurance. Our value is the signed evidence and tracing code underneath, not the chat box itself.
*Must hold:* The tracing code actually withholds untraced lines in the live build. If the language model runs on a remote server rather than on the laptop, the app must disclose what leaves the device and send only what the question needs.

## 2. Public read-only copy from a QR code

**4. [Engineer] You hold the signing key and serve the checking page yourself. What does the signature in my browser actually prove?**
Against us, very little. We ran the research, hold the unencrypted key on this laptop, serve the page, and have no trusted clock. It only proves the 21 cards match what our key signed, not an outside audit or accuracy.
*Rests on:* 21 signed cards, Ed25519 key `00435a6f8c8f74bb`, unencrypted key file on the laptop, no trusted clock (`SUBMISSION/qa.md` Q4, `webapp/data/SCHEMA.md` section 3).
*Must hold:* The public copy runs over HTTPS so WebCrypto is available, pins key `00435a6f8c8f74bb`, shows `unsupported` as "cannot verify in this browser" rather than verified (only Node 22 and Chrome 158 were checked, not Safari or Firefox), and never marks unsigned prose or readings as verified.

**5. [Clinician] Your own study says raw nights act like a fingerprint. Whose readings are on this public QR link, and did they consent?**
Putting a real wearer's nights on a public link would be a real privacy risk, since our study picked the right person 7 of 8 times from other nights. A public copy must show synthetic data labelled SIMULATED, or explicitly consented data.
*Rests on:* In the reserved-half privacy test on 8 people, the best of three attackers picked the right person 7 of 8 times before transformation (`SUBMISSION/qa.md` Q10, `webapp/data/SCHEMA.md` section 4); raw wearer data (`state.json`) stays out of the repo (`README.md`).
*Must hold:* The public QR build ships either synthetic data clearly labelled SIMULATED on screen or readings with explicit wearer consent, and includes no other band wearer's data.

**6. [Investor] Anyone who scans that QR code sees caveats and stopped ideas. Who pays for an app whose headline is what the wearable cannot prove?**
Selling limits to consumers is hard when rivals promise stress scores and sleep grades. We have no paying customer yet. The buyer is a wearable maker, wellness program, or research team that wants defensible claims instead of opaque scores.
*Must hold:* State plainly that this is a hackathon prototype with no paying customer or clinical contract yet.

## 3. Direct Bluetooth heart-rate link

**7. [Engineer] This Bluetooth link is untested with the Sensor Bio band. What if the band does not expose the standard heart-rate service, or omits beat intervals?**
We have not tested it with the band, so it may not pair or may omit beat intervals. Our breathing and rhythm scores require beat intervals. Without them, it will not score, and we fall back to the SDK or labelled replay.
*Rests on:* The band streams live beat intervals only through SensorBioSDK 7.0.0 during an app-started recording (`README.md`).
*Must hold:* The Bluetooth code checks that beat-to-beat intervals are actually present, refuses to run interval-based scores on heart-rate-only packets, keeps the "not tested on this band" caveat visible on any live score, and labels any fallback REPLAY or SIMULATED.

**8. [Investor] Sensor Bio already provides an iOS SDK. Why build an untested laptop Bluetooth link on demo day instead of proving the SDK works?**
Today is the first day our Swift app meets a Mac, so direct Bluetooth is backup if pairing stalls. It also checks whether standard heart rate straps can feed the laptop, while full band access still depends on Sensor Bio's SDK.
*Rests on:* The Swift phone app uses SensorBioSDK 7.0.0 and is compiled and run on a Mac for the first time on demo day (`README.md`, `SUBMISSION/qa.md` Q13).
*Must hold:* Say plainly during the pitch which live route actually worked today (SDK, Bluetooth, or labelled REPLAY), and never present a third-party Bluetooth strap as the Sensor Bio band.

## 4. Pocket receipt (phone camera)

**9. [Clinician] Why should a camera reading sit next to band data when the two sensors are completely different?**
It should not be mixed with band data or treated as equal. A phone camera has different noise and no accuracy testing here. Pocket receipt sits separate, stamped PROTOTYPE with no accuracy claim, only so anyone can try the flow.
*Must hold:* Pocket receipt stays visually and logically separate from band records, never writes camera readings into the wearer's band history or usual range, and displays the PROTOTYPE stamp with an explicit statement of no accuracy claim.

**10. [Engineer] What happens to my camera video when I put my fingertip on the phone lens?**
Camera access is sensitive, and you should not take our word on it. The page reads pulse in the browser, saves no video, and uploads no frames, so you can verify zero camera traffic in the network tab.
*Must hold:* Verify in the Pocket receipt code and browser developer tools before the pitch that frames stay strictly in browser memory, nothing is written to disk or storage, nothing is uploaded, and the camera stream stops when the reading ends.

**11. [Investor] If a phone camera can print a pocket receipt for free, why does anyone need the Sensor Bio band?**
For a brief spot check, you do not need a band. A phone camera cannot read you passively while you sleep or move. Night metrics, usual ranges, and rhythm checks across days still require a band on the wrist.
*Rests on:* Night metrics, personal usual ranges, and multi-day rhythm screening rely on continuous band wear (`README.md`, `features/RESULTS.md`, `webapp/data/SCHEMA.md`).
*Must hold:* Pocket receipt states clearly that it is a single spot-check prototype with no accuracy claim, not a substitute for continuous band readings.

## 5. Overall

**12. [Clinician] You added a question box, a QR proof page, a Bluetooth link, and a camera check. What is the health outcome?**
We have not proven any health outcome, and these four features do not treat or prevent disease. Today they only aim to prevent harm from overclaiming: fewer false alarms, no false reassurance, and clearer proof before anyone acts on a wrist reading.
*Rests on:* Every method in `features/RESULTS.md` and `README.md` is a wellness tool; no clinical outcome study has been run.
*Must hold:* Never claim on stage or in the app that Even Keel improves health, lowers risk, or prevents disease.
