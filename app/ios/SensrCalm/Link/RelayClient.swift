import Foundation
#if canImport(EvenKeelKit)
import EvenKeelKit
#endif

/// The laptop's answer to `GET /api/live/status` (CONTRACTS 1.2). Only "connected" is required; the server
/// may send more keys than these.
struct LaptopStatus: Equatable {
    var connected: Bool
    var session: String?
    var lastPushMs: Int64?
    var beatsBuffered: Int?

    /// nil when the body is not a JSON object with a boolean "connected".
    static func parse(_ data: Data) -> LaptopStatus? {
        guard let object = try? JSONSerialization.jsonObject(with: data, options: []),
              let dict = object as? [String: Any],
              let connected = dict["connected"] as? Bool else { return nil }
        return LaptopStatus(connected: connected,
                            session: dict["session"] as? String,
                            lastPushMs: (dict["last_push_ms"] as? NSNumber)?.int64Value,
                            beatsBuffered: (dict["beats_buffered"] as? NSNumber)?.intValue)
    }
}

/// HTTP to the laptop (CONTRACTS 1.1, SPEC section 5). One ephemeral session, 2 s timeout, no waiting for
/// connectivity, one connection per host so pushes go out one at a time. Nothing here retries; LinkStore does.
final class RelayClient {
    static let shared = RelayClient()

    enum PushResult: Equatable {
        case acked(RelayReply)          // {"ok":true,...}
        case refused(String)            // {"ok":false,"error":...}: the server's sentence, shown as it is
        case network(URLError.Code)     // no answer: offline, timeout, refused connection, blocked by iOS
        case notJSON                    // something answered, but not with a JSON object with "ok"
    }

    enum StatusResult: Equatable {
        case answered(LaptopStatus)
        case network(URLError.Code)
        case notJSON
    }

    static let timeoutSeconds: TimeInterval = 2

    private let session: URLSession

    private init() {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = RelayClient.timeoutSeconds
        config.timeoutIntervalForResource = RelayClient.timeoutSeconds * 2
        config.waitsForConnectivity = false
        config.httpMaximumConnectionsPerHost = 1
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.urlCache = nil
        session = URLSession(configuration: config)
    }

    /// `POST <base>/api/live/push` with the exact bytes given. `X-EK-Token` only when `token` is not empty.
    func push(_ body: Data, base: URL, token: String) async -> PushResult {
        guard let url = URL(string: base.absoluteString + "/api/live/push") else { return .network(.badURL) }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = RelayClient.timeoutSeconds
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !token.isEmpty {
            request.setValue(token, forHTTPHeaderField: "X-EK-Token")
        }
        // A Data body goes out with a Content-Length header, which the server requires (it refuses chunked).
        // VERIFY: webapp/server.py _live_post (411 on Transfer-Encoding): the first fake_relay.py line shows it worked.
        request.httpBody = body
        let data: Data
        do {
            let (received, _) = try await session.data(for: request)
            data = received
        } catch let error as URLError {
            return .network(error.code)
        } catch {
            return .network(.unknown)
        }
        // Any HTTP status is treated the same way: the body decides (CONTRACTS 1.1).
        guard let reply = RelayReply.parse(data) else { return .notJSON }
        if reply.ok { return .acked(reply) }
        let sentence = reply.error ?? "The laptop refused the push without saying why."
        return .refused(sentence)
    }

    /// `GET <base>/api/live/status`. No token is sent.
    func status(base: URL) async -> StatusResult {
        guard let url = URL(string: base.absoluteString + "/api/live/status") else { return .network(.badURL) }
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.timeoutInterval = RelayClient.timeoutSeconds
        let data: Data
        do {
            let (received, _) = try await session.data(for: request)
            data = received
        } catch let error as URLError {
            return .network(error.code)
        } catch {
            return .network(.unknown)
        }
        guard let status = LaptopStatus.parse(data) else { return .notJSON }
        return .answered(status)
    }
}
