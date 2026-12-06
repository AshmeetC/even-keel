import Foundation

/// Turns what the person typed into the laptop's base URL (CONTRACTS 6.5).
///
///     "172.20.10.2"                 -> http://172.20.10.2:8770
///     " http://172.20.10.2:8770/ "  -> http://172.20.10.2:8770
///     "laptop.local:9000/x"         -> http://laptop.local:9000
///     "https://laptop.local"        -> https://laptop.local:8770
///     ""                            -> nil
///
/// Spaces are removed, a missing scheme becomes http, a typed port is kept (8770 otherwise), and any path,
/// query, fragment or user name is dropped. The result never ends in a slash.
public enum RelayAddress {
    public static let defaultPort = 8770

    public static func normalize(_ typed: String) -> URL? {
        let compact = String(typed.filter { !$0.isWhitespace })
        if compact.isEmpty { return nil }
        let withScheme = compact.contains("://") ? compact : "http://" + compact
        guard let parts = URLComponents(string: withScheme) else { return nil }
        guard let scheme = parts.scheme?.lowercased(), scheme == "http" || scheme == "https" else { return nil }
        guard let host = parts.host, !host.isEmpty, isPlainHost(host) else { return nil }
        let port = parts.port ?? defaultPort
        guard port > 0 && port <= 65535 else { return nil }
        return URL(string: "\(scheme)://\(host):\(port)")
    }

    /// Letters, digits, dots and dashes (names and IPv4), or a bracketed IPv6 literal.
    private static func isPlainHost(_ host: String) -> Bool {
        if host.hasPrefix("[") && host.hasSuffix("]") {
            return host.dropFirst().dropLast().allSatisfy { $0.isHexDigit || $0 == ":" || $0 == "." }
        }
        return host.allSatisfy { ($0.isASCII && ($0.isLetter || $0.isNumber)) || $0 == "." || $0 == "-" }
    }
}
