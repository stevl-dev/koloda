import Foundation
import Security

private let service = "koloda-secrets"

// The app's secrets, as generic-password items in the iOS Keychain, one per key.
// INVARIANT: readable after the first unlock, so background sync can read its token while the phone is locked, and
// on this device only, so no backup or device transfer carries a secret to a phone with another sync identity.
final class KeychainVault: SecretVault {
  func get(key: String) throws -> String? {
    var query = itemQuery(key)
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    if status == errSecItemNotFound { return nil }
    try check(status, "read", key)
    guard let data = result as? Data, let value = String(data: data, encoding: .utf8) else {
      throw VaultError.App(code: "secret-store", details: "could not decode \(key)")
    }
    return value
  }

  func set(key: String, value: String) throws {
    let data = Data(value.utf8)
    let status = SecItemUpdate(itemQuery(key) as CFDictionary, [kSecValueData as String: data] as CFDictionary)
    if status != errSecItemNotFound {
      return try check(status, "store", key)
    }
    var item = itemQuery(key)
    item[kSecValueData as String] = data
    item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    let added = SecItemAdd(item as CFDictionary, nil)
    // WHY: another call may have added the key since the update above missed it.
    if added == errSecDuplicateItem {
      return try check(
        SecItemUpdate(itemQuery(key) as CFDictionary, [kSecValueData as String: data] as CFDictionary), "store", key)
    }
    try check(added, "store", key)
  }

  func remove(key: String) throws {
    let status = SecItemDelete(itemQuery(key) as CFDictionary)
    if status == errSecItemNotFound { return }
    try check(status, "remove", key)
  }

  // WHY: iOS keeps an app's Keychain items when the app is deleted, so a new install finds the old one's.
  func clear() throws {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
    ]
    let status = SecItemDelete(query as CFDictionary)
    if status == errSecItemNotFound { return }
    try check(status, "remove", "every secret")
  }

  private func itemQuery(_ key: String) -> [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: key,
    ]
  }

  // WHY: Rust expects failures as the `VaultError` it declared, with the code the Android vault uses.
  private func check(_ status: OSStatus, _ action: String, _ key: String) throws {
    if status == errSecSuccess { return }
    let message = SecCopyErrorMessageString(status, nil) as String? ?? "OSStatus \(status)"
    throw VaultError.App(code: "secret-store", details: "could not \(action) \(key): \(message)")
  }
}
