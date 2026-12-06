import Foundation
import Combine
import Observation
#if canImport(EvenKeelKit)
import EvenKeelKit
#endif

/// What the Link screen shows (SPEC section 5).
enum LinkState: Equatable {
    case off                        // no laptop address
    case idle                       // address set, stream off
    case connecting                 // stream on, nothing acknowledged yet
    case live                       // last acknowledgement under 3 s ago
    case retrying(sinceMs: Int64)   // 3 s or more without one; beats are kept
    case refused(String)            // the server answered ok:false; its sentence
    case blocked(String)            // iOS will not let the request out; the fix
}

/// M1 Link: relays every beat to the laptop once a second (CONTRACTS 1, 2, 6.5 and 7).
///
/// Whenever the stream is on (or simulated beats run) and an address is set, a `link` session runs (`sim` while
/// beats are simulated). Breathe and Rhythm call `begin(kind:pacerBpm:t0Ms:)` at their t0 and `end()` when they
/// finish; Link goes back
/// to a `link` session by itself. Two loops on the main actor do the work: one seals a payload every second,
/// the other sends the head of the queue, one request at a time, with the waits of CONTRACTS 1.3.
/// This file calls no SDK function; it reads BeatHub, BandMonitor and RecordingController.
@Observable
final class LinkStore {
    static let shared = LinkStore()

    static let addressKey = "link.address"
    static let opticalKey = "link.optical"
    static let liveWindowMs: Int64 = 3_000

    var state: LinkState = .off
    var stats = RelayStats()
    /// What the person typed; saved in UserDefaults "link.address". The token is in the Keychain, not here.
    var addressText: String {
        get { storedAddress }
        set {
            guard newValue != storedAddress else { return }
            storedAddress = newValue
            UserDefaults.standard.set(newValue, forKey: LinkStore.addressKey)
            addressChanged()
        }
    }
    /// The relay session running now, or nil.
    var sessionID: String?

    private var storedAddress: String = UserDefaults.standard.string(forKey: LinkStore.addressKey) ?? ""

    // Not shown directly, so not observed.
    private struct Track {
        var pushesAcked = 0
        var beatsAcked = 0
        var ended = false
        var stopSeq: Int?
    }

    @ObservationIgnored private var batcher = RelayBatcher()
    private let client = RelayClient.shared
    @ObservationIgnored private var subscriptions: Set<AnyCancellable> = []
    @ObservationIgnored private var autoSession = false           // the running session is Link's own `link`/`sim`
    @ObservationIgnored private var sessionStartMs: Int64 = 0
    @ObservationIgnored private var lastIssuedMs: Int64 = 0
    @ObservationIgnored private var tracks: [String: Track] = [:]
    @ObservationIgnored private var trackOrder: [String] = []
    @ObservationIgnored private var refusedText: String?
    @ObservationIgnored private var blockedText: String?
    @ObservationIgnored private var wasActive = false
    @ObservationIgnored private var activeSinceMs: Int64 = 0
    @ObservationIgnored private var nextSendAtMs: Int64 = 0
    @ObservationIgnored private var headKey = ""
    @ObservationIgnored private var headNetworkFailures = 0
    @ObservationIgnored private var opticalOn = false
    @ObservationIgnored private var opticalBuffer: [(tMs: Int64, value: Double)] = []

    private init() {
        // CONTRACTS 7: both subjects publish on the main queue.
        BeatHub.shared.beats
            .receive(on: DispatchQueue.main)
            .sink { [weak self] beat in self?.take(beat) }
            .store(in: &subscriptions)
        BeatHub.shared.optical
            .receive(on: DispatchQueue.main)
            .sink { [weak self] sample in self?.takeOptical(tMs: sample.0, value: sample.1) }
            .store(in: &subscriptions)
        Task { @MainActor [weak self] in await self?.tickLoop() }
        Task { @MainActor [weak self] in await self?.sendLoop() }
    }

    // MARK: Sessions (CONTRACTS 2)

    /// Closes the running session with "stop" and opens a new one. Returns its relay session id.
    /// `t0Ms` is the caller's engine t0, so the relay and the engine keep the same first beat.
    /// With no laptop address nothing is queued (else a session run offline would flood the laptop ahead of the
    /// live beats the moment an address is typed); the id is still unique so the log entry has one.
    @MainActor
    func begin(kind: String, pacerBpm: Double?, t0Ms: Int64? = nil) -> String {
        let now = t0Ms ?? LinkStore.nowMs()
        closeSession(nowMs: now)
        guard RelayAddress.normalize(storedAddress) != nil else {
            let issued = max(now, lastIssuedMs + 1)
            lastIssuedMs = issued
            return SessionID.make(kind: BeatHub.shared.isSimulated ? "sim" : kind, nowMs: issued)
        }
        return openSession(kind: kind, pacerBpm: pacerBpm, nowMs: now, auto: false)
    }

    /// The stream counts as on while the band records, or while simulated beats run (debug builds: they need no
    /// band and no recording, so the Simulator can drive Link against Tools/fake_relay.py, WORK_PACKAGES P2).
    @MainActor
    private var streaming: Bool {
        RecordingController.shared.isOn || BeatHub.shared.isSimulated
    }

    /// Closes the session `begin` opened ("stop"), then goes back to a `link` session if the stream is on.
    @MainActor
    func end() {
        guard sessionID != nil, !autoSession else { return }
        let now = LinkStore.nowMs()
        closeSession(nowMs: now)
        if streaming && RelayAddress.normalize(storedAddress) != nil {
            openSession(kind: "link", pacerBpm: nil, nowMs: now, auto: true)
        }
    }

    /// What reached the laptop for one of the last 20 sessions. `complete` = the session ended and every one
    /// of its payloads, up to and including the "stop" one, was acknowledged.
    func relayBlock(for sessionID: String) -> RelayBlock? {
        guard let track = tracks[sessionID] else { return nil }
        let complete = track.ended && track.stopSeq != nil && track.pushesAcked == track.stopSeq
        return RelayBlock(session: sessionID, pushesAcked: track.pushesAcked, beatsAcked: track.beatsAcked,
                          complete: complete)
    }

    @MainActor
    @discardableResult
    private func openSession(kind: String, pacerBpm: Double?, nowMs: Int64, auto: Bool) -> String {
        // Two sessions opened in the same millisecond would share an id (and the server de-duplicates by
        // session and seq), so the stamp used for the id only ever moves forward.
        let issued = max(nowMs, lastIssuedMs + 1)
        lastIssuedMs = issued
        let id = SessionID.make(kind: BeatHub.shared.isSimulated ? "sim" : kind, nowMs: issued)
        pushVitals()
        batcher.startSession(id, pacerBpm: pacerBpm)
        sessionID = id
        autoSession = auto
        sessionStartMs = nowMs
        tracks[id] = Track()
        trackOrder.append(id)
        while trackOrder.count > 20 {
            tracks.removeValue(forKey: trackOrder.removeFirst())
        }
        if activeSinceMs == 0 { activeSinceMs = nowMs }
        syncStats()
        return id
    }

    @MainActor
    private func closeSession(nowMs: Int64) {
        guard let id = sessionID else { return }
        pushVitals()
        batcher.endSession(nowMs: nowMs)
        tracks[id]?.ended = true
        sessionID = nil
        autoSession = false
        syncStats()
    }

    // MARK: Input

    private func take(_ beat: LiveBeat) {
        guard sessionID != nil else { return }
        // CONTRACTS 2: a Breathe (or Rhythm) session's first payload holds only beats from its t0 on. A beat
        // stamped earlier that arrives late belonged to the session that was closed; it is not relayed.
        if !autoSession && beat.tMs < sessionStartMs { return }
        batcher.add(beat)
    }

    private func takeOptical(tMs: Int64, value: Double) {
        guard opticalOn else { return }
        opticalBuffer.append((tMs: tMs, value: value))
        if opticalBuffer.count > 300 {
            opticalBuffer.removeFirst(opticalBuffer.count - 300)
        }
    }

    @MainActor
    private func pushVitals() {
        let monitor = BandMonitor.shared
        let hr: Double? = monitor.freshHR.map { Double($0) }
        batcher.setVitals(hr: hr, snr: monitor.freshSNR, worn: monitor.worn)
    }

    /// The second's optical samples, only when "Send optical signal" is on and the measured rate is 48...52 Hz.
    @MainActor
    private func takePPG() -> RelayPPG? {
        defer { opticalBuffer.removeAll(keepingCapacity: true) }
        guard opticalOn, let hz = BeatHub.shared.opticalHz, hz >= 48, hz <= 52,
              let first = opticalBuffer.first else { return nil }
        let values = opticalBuffer.map { $0.value }
        guard values.allSatisfy({ $0.isFinite }) else { return nil }
        return RelayPPG(t0_ms: first.tMs, hz: 50, green: values)
    }

    private func addressChanged() {
        refusedText = nil
        blockedText = nil
        headNetworkFailures = 0
        nextSendAtMs = 0
        activeSinceMs = LinkStore.nowMs()
    }

    // MARK: The once-a-second loop (rule 1) and the state

    @MainActor
    private func tickLoop() async {
        var nextSealMs = LinkStore.nowMs() + 1_000
        while !Task.isCancelled {
            let now = LinkStore.nowMs()
            opticalOn = UserDefaults.standard.bool(forKey: LinkStore.opticalKey)
            reconcile(nowMs: now)
            if now >= nextSealMs {
                sealNow(nowMs: now)
                nextSealMs += 1_000
                if nextSealMs <= now { nextSealMs = now + 1_000 }
            }
            refreshState(nowMs: now)
            let wait = max(10, min(250, nextSealMs - LinkStore.nowMs()))
            await LinkStore.pause(ms: wait)
        }
    }

    /// Whenever the stream is on and an address is set, a session runs; when either goes, Link's own session
    /// closes (a Breathe or Rhythm session is closed only by `end()`).
    @MainActor
    private func reconcile(nowMs: Int64) {
        let streaming = self.streaming
        let hasAddress = RelayAddress.normalize(storedAddress) != nil
        let active = hasAddress && (streaming || batcher.head() != nil)
        if active && !wasActive {
            activeSinceMs = nowMs
            refusedText = nil
            blockedText = nil
        }
        wasActive = active
        let want = streaming && hasAddress
        if want && sessionID == nil {
            openSession(kind: "link", pacerBpm: nil, nowMs: nowMs, auto: true)
        } else if !want && sessionID != nil && autoSession {
            closeSession(nowMs: nowMs)
        }
    }

    @MainActor
    private func sealNow(nowMs: Int64) {
        if batcher.session != nil {
            pushVitals()
            batcher.setPPG(takePPG())
            batcher.seal(nowMs: nowMs)
        } else {
            opticalBuffer.removeAll(keepingCapacity: true)
        }
        syncStats()
    }

    private func syncStats() {
        let next = batcher.stats
        if next != stats { stats = next }
    }

    @MainActor
    private func refreshState(nowMs: Int64) {
        let next = computeState(nowMs: nowMs)
        if next != state { state = next }
    }

    @MainActor
    private func computeState(nowMs: Int64) -> LinkState {
        guard RelayAddress.normalize(storedAddress) != nil else { return .off }
        let streaming = self.streaming
        if !streaming && batcher.head() == nil { return .idle }
        if let blockedText { return .blocked(blockedText) }
        if let refusedText { return .refused(refusedText) }
        if let ack = stats.lastAckMs, ack >= activeSinceMs {
            return nowMs - ack < LinkStore.liveWindowMs ? .live : .retrying(sinceMs: ack)
        }
        return nowMs - activeSinceMs < LinkStore.liveWindowMs ? .connecting : .retrying(sinceMs: activeSinceMs)
    }

    // MARK: The sending loop (rules 2 to 5)

    @MainActor
    private func sendLoop() async {
        while !Task.isCancelled {
            guard let push = batcher.head(), let base = RelayAddress.normalize(storedAddress) else {
                await LinkStore.pause(ms: 50)
                continue
            }
            let before = LinkStore.nowMs()
            if before < nextSendAtMs {
                await LinkStore.pause(ms: min(250, nextSendAtMs - before))
                continue
            }
            let key = "\(push.session)#\(push.seq)"
            if key != headKey {
                headKey = key
                headNetworkFailures = 0
            }
            let body: Data
            do {
                body = try push.jsonData()
            } catch {
                // Cannot happen with finite numbers; counted as a refusal so the payload is dropped after 5.
                batcher.failed(seq: push.seq, session: push.session, refused: true)
                refusedText = "This phone could not write that push as JSON."
                nextSendAtMs = LinkStore.nowMs() + 3_000
                syncStats()
                continue
            }
            let sentAt = LinkStore.nowMs()
            let result = await client.push(body, base: base, token: LinkTokenStore.current)
            let now = LinkStore.nowMs()
            switch result {
            case .acked(let reply):
                noteAcked(push)
                batcher.acked(seq: push.seq, session: push.session, sentAtMs: sentAt, nowMs: now,
                              serverMs: reply.serverMs)
                refusedText = nil
                blockedText = nil
                // Rule 5: while a backlog drains, 100 ms between sends; otherwise send the next one when sealed.
                nextSendAtMs = batcher.head() != nil ? now + 100 : now
            case .refused(let sentence):
                // Rule 4: same payload every 3 s; the batcher drops it after 5 refusals.
                batcher.failed(seq: push.seq, session: push.session, refused: true)
                refusedText = sentence
                blockedText = nil
                nextSendAtMs = now + 3_000
            case .network(let code):
                // Rule 3: the same bytes again after 250 ms, then every 1000 ms.
                batcher.failed(seq: push.seq, session: push.session, refused: false)
                headNetworkFailures += 1
                refusedText = nil
                blockedText = LinkStore.blockedSentence(for: code)
                nextSendAtMs = now + (headNetworkFailures == 1 ? 250 : 1_000)
            case .notJSON:
                batcher.failed(seq: push.seq, session: push.session, refused: false)
                headNetworkFailures += 1
                refusedText = nil
                blockedText = nil
                nextSendAtMs = now + (headNetworkFailures == 1 ? 250 : 1_000)
            }
            syncStats()
            refreshState(nowMs: now)
        }
    }

    /// Per-session bookkeeping for `relayBlock(for:)`, before the batcher pops the head.
    private func noteAcked(_ push: RelayPush) {
        guard let head = batcher.head(), head.seq == push.seq, head.session == push.session,
              var track = tracks[push.session] else { return }
        track.pushesAcked += 1
        track.beatsAcked += push.beats.count
        if push.event == "stop" { track.stopSeq = push.seq }
        tracks[push.session] = track
    }

    // MARK: Replay ("Send to laptop" of a saved session)

    /// Sends a saved session's beats as a new `replay` session: id `ek-replay-<suffix>-r<n>`, batches of 60
    /// beats, 100 ms apart, "start" on the first and "stop" on the last. True when every batch was acknowledged.
    @MainActor
    func replay(_ record: SessionRecord) async -> Bool {
        guard let base = RelayAddress.normalize(storedAddress) else { return false }
        let t0 = Int64(record.tMs)
        var beats: [RelayBeat] = []
        let count = min(record.beatS.count, record.rrMs.count)
        for i in 0..<count {
            let seconds = Double(record.beatS[i])
            let rr = Int(record.rrMs[i])
            guard seconds.isFinite, rr >= 100, rr <= 5000 else { continue }
            let t = t0 + Int64((seconds * 1000).rounded())
            if let last = beats.last, t <= last.t_ms { continue }
            beats.append(RelayBeat(t_ms: t, rr_ms: rr))
        }
        guard !beats.isEmpty else { return false }

        // n counts up per saved session, so a second replay is a new session id (the server keeps 15 minutes
        // and ignores a seq it has already seen in a session).
        let countKey = "link.replayCount." + SessionID.savedSuffix(record.id)
        let n = UserDefaults.standard.integer(forKey: countKey) + 1
        UserDefaults.standard.set(n, forKey: countKey)
        let id = SessionID.replay(of: record.id, n: n)
        let pacer: Double? = record.pacedBpm.map { Double($0) }

        var chunks: [[RelayBeat]] = []
        var start = 0
        while start < beats.count {
            let end = min(start + 60, beats.count)
            chunks.append(Array(beats[start..<end]))
            start = end
        }
        if chunks.count == 1 { chunks.append([]) }      // one payload cannot carry both "start" and "stop"

        for (i, chunk) in chunks.enumerated() {
            var event: String? = nil
            if i == 0 { event = "start" }
            if i == chunks.count - 1 { event = "stop" }
            let push = RelayPush(session: id, seq: i + 1, t_ms: LinkStore.nowMs(), beats: chunk, hr: nil,
                                 snr: nil, worn: nil, pacer_bpm: pacer, event: event, ppg: nil)
            guard let body = try? push.jsonData() else { return false }
            guard await sendReplayPayload(body, base: base) else { return false }
            if i < chunks.count - 1 { await LinkStore.pause(ms: 100) }
        }
        return true
    }

    /// One replay payload: the same bytes up to 4 times on network trouble; a refusal ends the replay.
    @MainActor
    private func sendReplayPayload(_ body: Data, base: URL) async -> Bool {
        for attempt in 0..<4 {
            switch await client.push(body, base: base, token: LinkTokenStore.current) {
            case .acked:
                return true
            case .refused(let sentence):
                refusedText = sentence
                return false
            case .network(let code):
                if let blocked = LinkStore.blockedSentence(for: code) { blockedText = blocked }
                if attempt < 3 { await LinkStore.pause(ms: 1_000) }
            case .notJSON:
                if attempt < 3 { await LinkStore.pause(ms: 1_000) }
            }
        }
        return false
    }

    // MARK: Check laptop, find laptop

    /// GET /api/live/status on the typed address. Also triggers iOS's local-network prompt the first time.
    @MainActor
    func checkLaptop() async -> String {
        guard let base = RelayAddress.normalize(storedAddress) else {
            return "Type the address the laptop printed."
        }
        let place = base.absoluteString
        switch await client.status(base: base) {
        case .answered(let status):
            if blockedText != nil {
                blockedText = nil
                refreshState(nowMs: LinkStore.nowMs())
            }
            var sentence = "The laptop answered at \(place)."
            if status.connected {
                sentence += " It is receiving pushes" + (status.session.map { " for \($0)" } ?? "") + "."
            } else {
                sentence += " No push has reached it in the last 5 seconds."
            }
            if let n = status.beatsBuffered { sentence += " Beats held: \(n)." }
            return sentence
        case .network(let code):
            if let blocked = LinkStore.blockedSentence(for: code) {
                blockedText = blocked
                refreshState(nowMs: LinkStore.nowMs())
                return blocked
            }
            return "No answer from \(place): " + LinkStore.networkSentence(for: code)
        case .notJSON:
            return "Something answered at \(place), but not the Even Keel server. Check the address and port."
        }
    }

    /// Asks every hotspot address at once; fills in the address of the laptop that answers.
    @MainActor
    func findOnHotspot() async -> Bool {
        guard let host = await LaptopFinder.find() else { return false }
        addressText = host
        return true
    }

    // MARK: Helpers

    static func nowMs() -> Int64 {
        Int64((Date().timeIntervalSince1970 * 1000).rounded())
    }

    static func pause(ms: Int64) async {
        try? await Task.sleep(nanoseconds: UInt64(max(1, ms)) * 1_000_000)
    }

    /// SPEC section 5: the two ways iOS itself stops the request.
    /// VERIFY: SPEC.md section 5 ("If it was denied the request fails at once with NSURLErrorNotConnectedToInternet
    /// (-1009)"): Apple does not document which code a denied Local Network permission gives; check on the phone
    /// with the permission off (Settings > Privacy & Security > Local Network). A real offline phone gives the same
    /// code, so the sentence names both.
    static func blockedSentence(for code: URLError.Code) -> String? {
        switch code {
        case .notConnectedToInternet:
            return "Allow Even Keel in Settings > Privacy & Security > Local Network, then come back. (If it is already on, this phone has no network: join the laptop's network or turn the hotspot on.)"
        case .appTransportSecurityRequiresSecureConnection:
            // NSURLErrorAppTransportSecurityRequiresSecureConnection = -1022. Info.plist ships NSAllowsArbitraryLoads
            // alone (NSAllowsLocalNetworking would make iOS ignore it), so this should never appear.
            return "This build may not use plain http. Info.plist must have NSAppTransportSecurity > NSAllowsArbitraryLoads = true and nothing else in that dictionary; rebuild."
        default:
            return nil
        }
    }

    /// A plain sentence for the other network errors, with the code for the WORK_PACKAGES P2 table.
    static func networkSentence(for code: URLError.Code) -> String {
        let text: String
        switch code {
        case .cannotConnectToHost:
            text = "nothing is listening there. Start the laptop with webapp\\run_demo.ps1 and mark its network Private (the laptop's firewall blocks Python on Public networks)."
        case .timedOut:
            text = "no answer within 2 seconds. Check both are on the same network; venue Wi-Fi often blocks this, so use the phone's hotspot."
        case .cannotFindHost, .dnsLookupFailed:
            text = "that name was not found. Type the laptop's numeric address."
        case .networkConnectionLost:
            text = "the connection dropped. Try again."
        case .badURL, .unsupportedURL:
            text = "that is not an address this app can use."
        default:
            text = "the network said no."
        }
        return text + " (error \(code.rawValue))"
    }
}
