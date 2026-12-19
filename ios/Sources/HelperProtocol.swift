// Protocol v1, the same as the Android helper (the other side is src/helper-companion.ts).
//
//   in:  bitjang-helper://pair  (only shows the app's own screen)
//   in:  bitjang-helper://unlock?v=1&n=NONCE&vault=NAME
//   out: obsidian://bitjang?v=1&op=unlock&n=NONCE&vault=NAME&sig=..
//        obsidian://bitjang?v=1&op=fail&n=NONCE&vault=NAME&reason=..
//   out, from the app's own screen: obsidian://bitjang?v=1&op=offer&pk=PUBLICKEY&r=NONCE
//
// No UI and no keys here, so that test.sh can run this file on a Mac.
import CryptoKit
import Foundation
import LocalAuthentication

enum HelperProtocol {
    static let version = "1"
    static let scheme = "bitjang-helper"

    /// Why nothing was signed. The raw values are what the plugin reads.
    enum Failure: String {
        case cancel
        case lockout
        case noneEnrolled = "none_enrolled"
        case noKey = "no_key"
        case keyInvalidated = "key_invalidated"
        case version
        case unsupported
    }

    /// The plugin's button: show the pairing screen. Nothing else is read from it,
    /// and the key is sent only by a tap there.
    static func isPairingLink(_ url: URL) -> Bool {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return false }
        return parts.scheme?.lowercased() == scheme && parts.host == "pair"
    }

    /// Any app can open the link: everything is checked, anything else is ignored.
    /// Signing is all it can ask for; nothing here creates, replaces or deletes the key.
    struct Request: Equatable {
        /// Nil or another number than `HelperProtocol.version`: answered with `version`.
        let version: String?
        let nonce: String
        let vault: String

        init?(url: URL) {
            guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
                  parts.scheme?.lowercased() == HelperProtocol.scheme,
                  parts.host == "unlock"
            else { return nil }
            func value(_ name: String) -> String? {
                parts.queryItems?.first { $0.name == name }?.value
            }
            guard let nonce = value("n"), nonce.utf8.count == 32,
                  nonce.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) }),
                  let vault = value("vault"), !vault.isEmpty, vault.utf16.count <= 200,
                  // A line break would change what the signature says.
                  !vault.unicodeScalars.contains(where: { $0.value < 0x20 || (0x7f...0x9f).contains($0.value) })
            else { return nil }
            self.version = value("v")
            self.nonce = nonce
            self.vault = vault
        }

        /// What gets signed. The fixed prefix keeps the key from signing anything else.
        var message: Data {
            Data("bitjang:v1\nunlock\n\(vault)\n\(nonce)".utf8)
        }

        func signed(_ signature: Data) -> URL {
            answer("unlock", "sig", HelperProtocol.base64URL(signature))
        }

        func failed(_ reason: Failure) -> URL {
            answer("fail", "reason", reason.rawValue)
        }

        private func answer(_ operation: String, _ name: String, _ value: String) -> URL {
            // Only the unreserved characters of RFC 3986 stay as they are.
            let plain = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
            let query = [("v", HelperProtocol.version), ("op", operation), ("n", nonce), ("vault", vault), (name, value)]
                .map { "\($0.0)=\($0.1.addingPercentEncoding(withAllowedCharacters: plain) ?? "")" }
                .joined(separator: "&")
            // Only unreserved characters, `%XX`, `=` and `&`: always a URL.
            return URL(string: "obsidian://bitjang?\(query)")!
        }
    }

    /// What to tell the plugin after a LocalAuthentication error; nil: say nothing,
    /// because the system took the prompt away (answering would pull Obsidian back).
    static func failure(for code: LAError.Code) -> Failure? {
        switch code {
        case .systemCancel, .appCancel, .notInteractive:
            return nil
        case .userCancel, .userFallback, .authenticationFailed:
            return .cancel
        case .biometryLockout:
            return .lockout
        case .biometryNotEnrolled, .passcodeNotSet:
            return .noneEnrolled
        default:
            return .unsupported
        }
    }

    /// Pairing: offers the public key to the plugin, which takes it only while its
    /// connect dialog is open and after the user has picked the code shown here.
    static func offerURL(publicKey: Data, nonce: String) -> URL {
        // base64url has only characters that need no escaping.
        URL(string: "obsidian://bitjang?v=\(version)&op=offer&pk=\(base64URL(publicKey))&r=\(nonce)")!
    }

    static func newNonce() -> String {
        var generator = SystemRandomNumberGenerator()
        return (0..<16).map { _ in String(format: "%02x", UInt8.random(in: .min ... .max, using: &generator)) }.joined()
    }

    /// The code of an offer: of the key and the number drawn for it, so that knowing
    /// the public key alone is not enough to prepare another key with the same code.
    static func offerCode(publicKey: Data, nonce: String) -> String {
        sixDigits(Data("bitjang:pair\n\(base64URL(publicKey))\n\(nonce)".utf8))
    }

    static func base64URL(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    /// For pasting by hand: six digits of the key alone, as before "Connect with this code".
    static func confirmationCode(publicKey: Data) -> String {
        sixDigits(publicKey)
    }

    private static func sixDigits(_ data: Data) -> String {
        let value = SHA256.hash(data: data).prefix(4).reduce(UInt32(0)) { $0 << 8 | UInt32($1) }
        return String(format: "%06u", value % 1_000_000)
    }
}
