import Foundation
#if canImport(EvenKeelKit)
import EvenKeelKit
#endif

/// "FIND LAPTOP ON MY HOTSPOT" (SPEC section 5): asks `GET /api/live/status` on every address an iPhone hotspot
/// hands out (172.20.10.2 to .14) and on the Windows Mobile hotspot's own address (192.168.137.1), all at
/// once, 600 ms each. The first JSON answer that has "connected" wins.
enum LaptopFinder {
    static let candidates: [String] = (2...14).map { "172.20.10.\($0)" } + ["192.168.137.1"]
    static let timeoutSeconds: TimeInterval = 0.6

    /// The host that answered (for example "172.20.10.3"), or nil when none did.
    /// VERIFY: SPEC.md section 5 (local network): until the person has answered iOS's local-network prompt every
    /// probe fails, so the first FIND may come back empty; tap it again after Allow. Also check on the phone that
    /// a probe to an address nobody holds gives up within about 0.6 s (`timeoutIntervalForRequest` is an idle
    /// timeout, and the resource timeout below caps it at 1.2 s).
    static func find(port: Int = RelayAddress.defaultPort) async -> String? {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = timeoutSeconds
        config.timeoutIntervalForResource = timeoutSeconds * 2
        config.waitsForConnectivity = false
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.urlCache = nil
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel() }

        return await withTaskGroup(of: String?.self) { group -> String? in
            for host in candidates {
                group.addTask { await LaptopFinder.probe(host: host, port: port, session: session) }
            }
            for await answer in group {
                if let answer {
                    group.cancelAll()
                    return answer
                }
            }
            return nil
        }
    }

    private static func probe(host: String, port: Int, session: URLSession) async -> String? {
        guard let url = URL(string: "http://\(host):\(port)/api/live/status") else { return nil }
        var request = URLRequest(url: url)
        request.timeoutInterval = timeoutSeconds
        guard let received = try? await session.data(for: request) else { return nil }
        guard let object = try? JSONSerialization.jsonObject(with: received.0, options: []),
              let dict = object as? [String: Any],
              dict["connected"] != nil else { return nil }
        return host
    }
}
