import Foundation
import Security

/// The laptop's relay token (sent as `X-EK-Token`), kept in the iOS Keychain and nowhere else: never in
/// UserDefaults, never in a log, never in the session log. An empty token means "send no header".
enum LinkTokenStore {
    private static let service = "EvenKeel.relayToken"
    private static let account = "relay-token"

    /// Read once from the Keychain, then kept in memory; `save` updates it. Main thread only.
    private static var cached: String?

    /// The token to send now ("" when none).
    static var current: String {
        if let cached { return cached }
        let value = read()
        cached = value
        return value
    }

    static func read() -> String {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else { return "" }
        return String(decoding: data, as: UTF8.self)
    }

    /// Stores the token (spaces and line breaks at either end removed). An empty token deletes the item.
    @discardableResult
    static func save(_ token: String) -> Bool {
        let value = token.trimmingCharacters(in: .whitespacesAndNewlines)
        cached = value
        delete()
        if value.isEmpty { return true }
        let attributes: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
            kSecValueData as String: Data(value.utf8)
        ]
        return SecItemAdd(attributes as CFDictionary, nil) == errSecSuccess
    }

    private static func delete() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
    }
}
