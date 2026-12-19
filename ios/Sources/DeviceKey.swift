// The one key of this device: an EC P-256 key inside the Secure Enclave that signs
// only after Face ID or Touch ID, with no passcode in its place. With
// `biometryCurrentSet`, Apple documents that it stops working when a finger is added
// or removed, or Face ID is enrolled again. Not known for a Face ID alternate
// appearance.
import CryptoKit
import Foundation
import LocalAuthentication
import Security

struct DeviceKey: Codable {
    /// The Secure Enclave's wrapped form of the private key: useless on another device.
    let wrapped: Data
    /// X.509 form, what the plugin stores.
    let publicKey: Data
    /// Which face or fingers were enrolled when the key was made. Only used to say
    /// why a key stopped working; the Secure Enclave does the refusing.
    let enrolment: Data?

    struct KeychainError: Error {
        let status: OSStatus
    }

    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "gate-v1",
        kSecAttrAccount as String: "signing-key",
    ]

    static func accessControl() throws -> SecAccessControl {
        var error: Unmanaged<CFError>?
        guard let access = SecAccessControlCreateWithFlags(
            nil,
            kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
            [.privateKeyUsage, .biometryCurrentSet],
            &error
        ) else {
            throw error!.takeRetainedValue()
        }
        return access
    }

    /// Nil only when there is no key. Any other trouble throws, so that a key that
    /// cannot be read right now is not taken for a missing one.
    static func load() throws -> DeviceKey? {
        var search = query
        search[kSecReturnData as String] = true
        var found: CFTypeRef?
        let status = SecItemCopyMatching(search as CFDictionary, &found)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = found as? Data else { throw KeychainError(status: status) }
        return try JSONDecoder().decode(DeviceKey.self, from: data)
    }

    /// Replaces whatever is there. Only the app's own screen calls this; a link never does.
    static func create() throws {
        let key = try SecureEnclave.P256.Signing.PrivateKey(accessControl: accessControl())
        let context = LAContext()
        _ = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        let stored = DeviceKey(
            wrapped: key.dataRepresentation,
            publicKey: key.publicKey.derRepresentation,
            enrolment: enrolment(of: context)
        )
        var item = query
        item[kSecValueData as String] = try JSONEncoder().encode(stored)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let removed = SecItemDelete(query as CFDictionary)
        guard removed == errSecSuccess || removed == errSecItemNotFound else { throw KeychainError(status: removed) }
        let added = SecItemAdd(item as CFDictionary, nil)
        guard added == errSecSuccess else { throw KeychainError(status: added) }
    }

    /// Call after `canEvaluatePolicy`.
    private static func enrolment(of context: LAContext) -> Data? {
        if #available(iOS 18.0, *) {
            return context.domainState.biometry.stateHash
        }
        return context.evaluatedPolicyDomainState
    }

    /// True if the enrolled face or fingers differ from those the key was made with.
    /// Call with a context that `canEvaluatePolicy` has accepted.
    func enrolmentChanged(_ context: LAContext) -> Bool {
        guard let then = enrolment, let now = Self.enrolment(of: context) else { return false }
        return then != now
    }

    /// `context` must have passed `evaluateAccessControl` for signing.
    func sign(_ message: Data, context: LAContext) throws -> Data {
        let key = try SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: wrapped, authenticationContext: context)
        return try key.signature(for: message).derRepresentation
    }
}
