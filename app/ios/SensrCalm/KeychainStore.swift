import Foundation
import Security

/// Keeps the organization SDK Key in the iOS Keychain, and nowhere else.
///
/// The example app stores the key in UserDefaults. This app does not: the key
/// is typed in at runtime, and if the wearer ticks "Remember on this phone" it
/// goes into the Keychain (this device only, readable after first unlock).
/// Untick it and the key lives only in memory until the app quits.
enum KeychainStore {
    private static let service = "SensrCalm.sdkKey"
    private static let account = "organization-sdk-key"

    static var hasSDKKey: Bool { readSDKKey() != nil }

    static func readSDKKey() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else { return nil }
        let value = String(decoding: data, as: UTF8.self)
        return value.isEmpty ? nil : value
    }

    @discardableResult
    static func saveSDKKey(_ key: String) -> Bool {
        deleteSDKKey()
        let attributes: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
            kSecValueData as String: Data(key.utf8)
        ]
        return SecItemAdd(attributes as CFDictionary, nil) == errSecSuccess
    }

    static func deleteSDKKey() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
    }
}
