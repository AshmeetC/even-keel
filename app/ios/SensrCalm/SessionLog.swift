#if canImport(EvenKeelKit)
import EvenKeelKit
#endif
import SwiftUI
import Observation

// Session log v2 (CONTRACTS 3 and 7): the store and the Log screen.
//
// File `session-log-v2.json` in the app's Documents folder, schema `evenkeel.session_log.v2`, sessions newest
// first, encoded only through `SessionLogFile.encode` (sorted keys, snake_case, non-finite numbers as null).
// Written on init and on every change, atomically, with file protection. Only the newest 50 sessions keep
// `beat_s`, `rr_ms` and `hr_samples`; older ones keep the rest with those three empty.
// Never written into the file: a user id, organization id, key, token, laptop address or contact detail. The
// records hold relay session ids (kind + clock suffix) and band numbers only; the app block holds the app name,
// its version and the SDK version.
//
// The v1 file (`session-log.json`, `sensrcalm.session_log.v1`) is no longer written and is not migrated.

@Observable
final class SessionLogStore {
    static let shared = SessionLogStore()

    static let fileName = "session-log-v2.json"
    static let schema = SessionLogFile.schemaV2
    /// Sessions beyond this many (newest first) lose their raw arrays.
    static let rawKeptFor = 50

    private(set) var sessions: [SessionRecord] = []
    var lastError: String? = nil
    let fileURL: URL

    @ObservationIgnored private var lastErrorIsFromSave = false

    private init() {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        fileURL = docs.appendingPathComponent(SessionLogStore.fileName)
        load()
        save()
    }

    // MARK: Changes

    /// Newest first. A record whose id is already in the log replaces it.
    func add(_ record: SessionRecord) {
        sessions.removeAll { $0.id == record.id }
        sessions.insert(record, at: 0)
        save()
    }

    /// Replaces the record with the same id in place; adds it at the top if there is none.
    func update(_ record: SessionRecord) {
        if let index = sessions.firstIndex(where: { $0.id == record.id }) {
            sessions[index] = record
        } else {
            sessions.insert(record, at: 0)
        }
        save()
    }

    func clear() {
        sessions = []
        save()
    }

    // MARK: File

    private func load() {
        guard FileManager.default.fileExists(atPath: fileURL.path) else { return }
        do {
            let data = try Data(contentsOf: fileURL)
            let file = try SessionLogFile.decode(data)
            sessions = file.sessions
        } catch {
            // Keep the unreadable file beside the new one instead of writing over it.
            let aside = fileURL.deletingLastPathComponent()
                .appendingPathComponent("session-log-v2.unreadable-\(SessionLogStore.nowMs()).json")
            try? FileManager.default.moveItem(at: fileURL, to: aside)
            lastError = "The saved log could not be read. It was kept as \(aside.lastPathComponent) and a new log was started."
            lastErrorIsFromSave = false
        }
    }

    private func save() {
        trimRawArrays()
        do {
            let data = try SessionLogFile.encode(makeFile())
            try data.write(to: fileURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            if lastErrorIsFromSave {
                lastError = nil
                lastErrorIsFromSave = false
            }
        } catch {
            lastError = "Could not save the log: \(error.localizedDescription)"
            lastErrorIsFromSave = true
        }
    }

    /// Raw arrays are kept for the newest 50 sessions only (kit `trimmed(keepingRawFor:)`, newest by t_ms).
    private func trimRawArrays() {
        guard sessions.count > SessionLogStore.rawKeptFor else { return }
        let trimmed = sessions.trimmed(keepingRawFor: SessionLogStore.rawKeptFor)
        if trimmed != sessions { sessions = trimmed }
    }

    private func makeFile() -> SessionLogFile {
        SessionLogFile(schema: SessionLogStore.schema,
                       exportedAtMs: SessionLogStore.nowMs(),
                       app: SessionLogFile.AppInfo(name: "Even Keel", version: SessionLogStore.appVersion, sdk: "7.0.0"),
                       sessions: sessions)
    }

    /// "1.0 (1)" from the bundle.
    static var appVersion: String {
        let info = Bundle.main.infoDictionary
        let short = info?["CFBundleShortVersionString"] as? String ?? "?"
        let build = info?["CFBundleVersion"] as? String ?? "?"
        return "\(short) (\(build))"
    }

    static func nowMs() -> Int64 {
        Int64((Date().timeIntervalSince1970 * 1000).rounded())
    }
}

// MARK: - Wording access for this package

/// Verdict stamps for the log list. Titles come from the kit's `Wording` (CONTRACTS 8) unchanged.
enum LogWording {
    /// Verdict title for a logged session (CONTRACTS 3 `verdict`), or nil when there is none.
    static func verdictTitle(kind: String, verdict: String?) -> String? {
        guard let verdict else { return nil }
        return Wording.title(forVerdict: verdict) ?? verdict.uppercased()
    }

    /// Stamp colour on paper. Rhythm verdicts stay ink: no colour that could read as reassurance or alarm.
    static func stampColor(kind: String, verdict: String?) -> Color {
        switch verdict {
        case "following": return Theme.stampHeld
        case "not_following": return Theme.stampWeak
        default: return Theme.ink
        }
    }
}

// MARK: - Log screen

struct SessionLogView: View {
    @State private var store = SessionLogStore.shared
    @State private var confirmClear = false

    var body: some View {
        PosterScreen("LOG") {
            VStack(alignment: .leading, spacing: 16) {
                ShareLink(item: store.fileURL) {
                    Text("SHARE LOG (JSON)")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(PosterButtonStyle())

                Text("Saved on this phone as \(SessionLogStore.fileName). Newest first; beat-by-beat data is kept for the newest \(SessionLogStore.rawKeptFor) sessions.")
                    .font(Theme.body)
                    .foregroundStyle(Theme.ink2)

                if let error = store.lastError {
                    Text(error)
                        .font(Theme.body)
                        .foregroundStyle(Theme.stampStopped)
                }

                PosterRule()

                if store.sessions.isEmpty {
                    Text("No sessions yet.")
                        .font(Theme.body)
                        .foregroundStyle(Theme.ink3)
                } else {
                    ForEach(Array(store.sessions.enumerated()), id: \.offset) { index, record in
                        SessionLogRow(record: record, rawKept: index < SessionLogStore.rawKeptFor)
                        PosterRule()
                    }
                    Button {
                        confirmClear = true
                    } label: {
                        Text("Clear log")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PosterButtonStyle(quiet: true))
                }

                Text(Wording.footerWellness)
                    .font(Theme.mono(12))
                    .foregroundStyle(Theme.ink3)
                    .padding(.top, 8)
            }
        }
        .confirmationDialog("Delete every session in the log?", isPresented: $confirmClear, titleVisibility: .visible) {
            Button("Delete all", role: .destructive) { store.clear() }
            Button("Keep", role: .cancel) {}
        }
    }
}

private struct SessionLogRow: View {
    let record: SessionRecord
    let rawKept: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(kindWord)
                    .font(Theme.display(28))
                    .textCase(.uppercase)
                    .foregroundStyle(Theme.ink)
                Spacer()
                Text(timeText)
                    .font(Theme.mono(13))
                    .foregroundStyle(Theme.ink2)
            }
            HStack(alignment: .center, spacing: 12) {
                if let title = LogWording.verdictTitle(kind: record.kind, verdict: record.verdict) {
                    StampView(title, color: LogWording.stampColor(kind: record.kind, verdict: record.verdict))
                } else {
                    Text("No verdict")
                        .font(Theme.mono(13))
                        .foregroundStyle(Theme.ink3)
                }
                Spacer()
                Text(beatsText)
                    .font(Theme.mono(13))
                    .foregroundStyle(Theme.ink2)
            }
        }
        .padding(.vertical, 4)
    }

    private var kindWord: String {
        switch record.kind {
        case "breathe": return "Breathe"
        case "rhythm": return "Rhythm check"
        case "link": return "Link"
        default: return record.kind
        }
    }

    private var timeText: String {
        let date = Date(timeIntervalSince1970: Double(record.tMs) / 1000)
        return date.formatted(date: .abbreviated, time: .shortened)
    }

    private var beatsText: String {
        rawKept ? "\(record.rrMs.count) beats" : "beats not kept"
    }
}
