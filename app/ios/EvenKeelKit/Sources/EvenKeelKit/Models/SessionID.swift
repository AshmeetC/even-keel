import Foundation

/// Relay session ids (CONTRACTS 2): `ek-<kind>-<8 lowercase base36 chars>`, the chars being the last 8 of
/// `String(Int64(nowMs), radix: 36)`. Kinds: `link`, `breathe`, `rhythm`, `replay`, `sim`.
/// The server treats ids as opaque; this is a phone-side convention.
public enum SessionID {
    /// A new id such as `ek-breathe-mxc5cg00` (for nowMs 1796580000000).
    public static func make(kind: String, nowMs: Int64) -> String {
        "ek-\(kind)-\(suffix(nowMs: nowMs))"
    }

    /// The last 8 base36 characters of `nowMs` (left-padded with "0" for tiny values, so it is always 8).
    public static func suffix(nowMs: Int64) -> String {
        let digits = String(nowMs.magnitude, radix: 36)        // lowercase, no sign
        if digits.count >= 8 { return String(digits.suffix(8)) }
        return String(repeating: "0", count: 8 - digits.count) + digits
    }

    /// The id for the `n`-th replay of a saved session (CONTRACTS 2 and 7): `ek-replay-<saved suffix>-r<n>`.
    /// The saved suffix is everything after the second dash of the saved id, so a replay of
    /// `ek-breathe-mxc5cg00` is `ek-replay-mxc5cg00-r1`. A replay of a simulated session keeps the mark:
    /// `ek-sim-mxc5cg00` gives `ek-replay-sim-mxc5cg00-r1`, which the laptop server still reads as kind `replay`
    /// and as simulated ("-sim-" in the id, webapp/server.py is_simulated_id).
    public static func replay(of savedID: String, n: Int) -> String {
        let prefix = savedID.hasPrefix("ek-sim-") ? "ek-replay-sim-" : "ek-replay-"
        return "\(prefix)\(savedSuffix(savedID))-r\(n)"
    }

    /// Everything after `ek-<kind>-` in an id; the whole id when it does not have that shape.
    public static func savedSuffix(_ id: String) -> String {
        let parts = id.split(separator: "-", maxSplits: 2, omittingEmptySubsequences: false)
        if parts.count == 3, parts[0] == "ek" { return String(parts[2]) }
        return id
    }
}
