import SwiftUI
import Observation

/// One row of the on-phone session log. Encoded as snake_case JSON so the
/// team's web app can read it as-is:
///
/// {
///   "schema": "sensrcalm.session_log.v1",
///   "exported_at": "2026-12-06T10:00:00Z",
///   "entries": [
///     { "id": "…", "kind": "calm", "start_time": "2026-12-06T09:40:00Z",
///       "duration_seconds": 180, "heart_rate_start": 82.4, "heart_rate_end": 74.1,
///       "breathing_rate_start": 11.0, "breathing_rate_end": 6.2,
///       "breathing_source": "coherence", "settled": true, "mean_alignment": 0.61,
///       "pace_alerts": null, "hr_limit": null, "note": null }
///   ]
/// }
///
/// Heart rate is bpm (mean over the first / last 30 s). Breathing rate is
/// breaths per minute (median over the first / last 30 s). `settled` is true
/// when the last-30-s breathing rate was 8 or less, false when above, null
/// when the band reported no breathing rate (and always null for "pace").
struct SessionLogEntry: Codable, Identifiable, Equatable {
    var id: UUID = UUID()
    var kind: String                      // "calm" or "pace"
    var startTime: Date
    var durationSeconds: Int
    var heartRateStart: Double?
    var heartRateEnd: Double?
    var breathingRateStart: Double?
    var breathingRateEnd: Double?
    var breathingSource: String?          // "coherence" (SB_CoherenceReading.breathsPerMinute) or "band_rr" (rr stream)
    var settled: Bool?
    var meanAlignment: Double?            // SB_CoherenceReport.meanAlignment, 0...1
    var paceAlerts: Int?
    var hrLimit: Int?
    var note: String?
}

private struct SessionLogFile: Codable {
    var schema: String = "sensrcalm.session_log.v1"
    var exportedAt: Date = Date()
    var entries: [SessionLogEntry]
}

@Observable
final class SessionLogStore {
    static let shared = SessionLogStore()

    private(set) var entries: [SessionLogEntry] = []
    var lastError: String? = nil

    let fileURL: URL = {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        return docs.appendingPathComponent("session-log.json")
    }()

    private init() {
        load()
        if !FileManager.default.fileExists(atPath: fileURL.path) { save() }
    }

    func add(_ entry: SessionLogEntry) {
        entries.insert(entry, at: 0)
        save()
    }

    func update(_ entry: SessionLogEntry) {
        if let i = entries.firstIndex(where: { $0.id == entry.id }) {
            entries[i] = entry
        } else {
            entries.insert(entry, at: 0)
        }
        save()
    }

    func clear() {
        entries = []
        save()
    }

    private func load() {
        guard let data = try? Data(contentsOf: fileURL) else { return }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .iso8601
        if let file = try? decoder.decode(SessionLogFile.self, from: data) {
            entries = file.entries
        } else {
            lastError = "The saved log couldn't be read; a new one will be started."
        }
    }

    private func save() {
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        do {
            let data = try encoder.encode(SessionLogFile(entries: entries))
            try data.write(to: fileURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            lastError = nil
        } catch {
            lastError = "Couldn't save the log: \(error.localizedDescription)"
        }
    }
}

struct SessionLogView: View {
    @State private var store = SessionLogStore.shared
    @State private var confirmClear = false

    var body: some View {
        List {
            Section {
                ShareLink(item: store.fileURL) {
                    Label("Share log (JSON)", systemImage: "square.and.arrow.up")
                }
            } footer: {
                Text("The file is session-log.json. It is also visible in the Files app under On My iPhone > Sensr Calm.")
            }

            if let error = store.lastError {
                Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange) }
            }

            if store.entries.isEmpty {
                Section { Text("No sessions yet.").foregroundStyle(.secondary) }
            } else {
                Section("Sessions") {
                    ForEach(store.entries) { entry in
                        SessionLogRow(entry: entry)
                    }
                }
                Section {
                    Button("Clear log", role: .destructive) { confirmClear = true }
                }
            }
        }
        .navigationTitle("Session log")
        .confirmationDialog("Delete every entry in the log?", isPresented: $confirmClear, titleVisibility: .visible) {
            Button("Delete all", role: .destructive) { store.clear() }
        }
    }
}

private struct SessionLogRow: View {
    let entry: SessionLogEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(entry.kind == "calm" ? "Calm" : "Pace").bold()
                Spacer()
                Text(entry.startTime.formatted(date: .abbreviated, time: .shortened))
                    .font(.caption).foregroundStyle(.secondary)
            }
            Text("\(clockText(TimeInterval(entry.durationSeconds))) · HR \(fmt(entry.heartRateStart)) → \(fmt(entry.heartRateEnd)) bpm · breathing \(fmt(entry.breathingRateStart)) → \(fmt(entry.breathingRateEnd))/min")
                .font(.caption)
            if entry.kind == "calm" {
                Text(entry.settled == true ? "Settled" : (entry.settled == false ? "Did not settle" : "Breathing rate not available"))
                    .font(.caption).foregroundStyle(entry.settled == true ? Color.green : Color.orange)
            } else if let alerts = entry.paceAlerts {
                Text("\(alerts) pace alert\(alerts == 1 ? "" : "s") over \(entry.hrLimit ?? 0) bpm")
                    .font(.caption).foregroundStyle(.secondary)
            }
        }
    }

    private func fmt(_ value: Double?) -> String {
        guard let value else { return "–" }
        return String(format: "%.0f", value)
    }
}
