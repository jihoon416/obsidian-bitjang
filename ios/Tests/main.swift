// Runs HelperProtocol.swift on a Mac (see test.sh). The key here is a CryptoKit
// software key: same public key and signature forms as the Secure Enclave one,
// but nothing about biometrics is tested.
//
//   protocol-test                 checks; exits with 1 on a failure
//   protocol-test <launch link>   prints JSON: public key, code, the two answers
import CryptoKit
import Foundation
import LocalAuthentication

let key = P256.Signing.PrivateKey()

if CommandLine.arguments.count > 1 {
    guard let url = URL(string: CommandLine.arguments[1]), let request = HelperProtocol.Request(url: url) else {
        print("{}")
        exit(0)
    }
    let publicKey = key.publicKey.derRepresentation
    let out = [
        "key": HelperProtocol.base64URL(publicKey),
        "code": HelperProtocol.confirmationCode(publicKey: publicKey),
        "signed": request.signed(try key.signature(for: request.message).derRepresentation).absoluteString,
        "failed": request.failed(.noneEnrolled).absoluteString,
    ]
    print(String(data: try JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
    exit(0)
}

var failures = 0
func check(_ ok: Bool, _ what: String) {
    if !ok {
        failures += 1
        print("FAIL: \(what)")
    }
}
func request(_ text: String) -> HelperProtocol.Request? {
    URL(string: text).flatMap(HelperProtocol.Request.init(url:))
}

let nonce = String(repeating: "0a", count: 16)
let good = "bitjang-helper://unlock?v=1&n=\(nonce)&vault=My%20notes%26more"
check(request(good)?.vault == "My notes&more", "vault is decoded")
check(request(good)?.version == "1", "version is read")
check(request(good)?.message == Data("bitjang:v1\nunlock\nMy notes&more\n\(nonce)".utf8), "signed message")
check(request("bitjang-helper://unlock?n=\(nonce)&vault=a")?.version == nil, "a missing version is kept as such")
for bad in [
    "other://unlock?v=1&n=\(nonce)&vault=a",
    "bitjang-helper://pair?v=1&n=\(nonce)&vault=a",
    "bitjang-helper://unlock?v=1&vault=a",
    "bitjang-helper://unlock?v=1&n=\(nonce)",
    "bitjang-helper://unlock?v=1&n=\(nonce)&vault=",
    "bitjang-helper://unlock?v=1&n=\(nonce.uppercased())&vault=a",
    "bitjang-helper://unlock?v=1&n=\(nonce)0&vault=a",
    "bitjang-helper://unlock?v=1&n=\(nonce)&vault=a%0Ab",
    "bitjang-helper://unlock?v=1&n=\(nonce)&vault=a%C2%85b",
    "bitjang-helper://unlock?v=1&n=\(nonce)&vault=\(String(repeating: "a", count: 201))",
] {
    check(request(bad) == nil, "refused: \(bad.prefix(90))")
}
check(request("bitjang-helper://unlock?v=1&n=\(nonce)&vault=\(String(repeating: "a", count: 200))") != nil, "200 characters pass")
check(
    request(good)?.failed(.cancel).absoluteString
        == "obsidian://bitjang?v=1&op=fail&n=\(nonce)&vault=My%20notes%26more&reason=cancel",
    "failure link"
)

for code in [LAError.Code.systemCancel, .appCancel, .notInteractive] {
    check(HelperProtocol.failure(for: code) == nil, "no answer for \(code.rawValue)")
}
for code in [LAError.Code.userCancel, .userFallback, .authenticationFailed] {
    check(HelperProtocol.failure(for: code) == .cancel, "cancel for \(code.rawValue)")
}
let pairNonce = String(repeating: "0123456789abcdef", count: 2)
check(
    HelperProtocol.offerURL(publicKey: Data([0xfb, 0xff, 0x01]), nonce: pairNonce).absoluteString
        == "obsidian://bitjang?v=1&op=offer&pk=-_8B&r=\(pairNonce)",
    "offer link"
)
// The same value as in test/pairing-offer.test.ts.
check(HelperProtocol.offerCode(publicKey: Data([0xfb, 0xff, 0x01]), nonce: pairNonce) == "663902", "offer code")
check(HelperProtocol.newNonce().count == 32 && HelperProtocol.newNonce() != HelperProtocol.newNonce(), "nonce")

check(HelperProtocol.isPairingLink(URL(string: "bitjang-helper://pair")!), "pairing link")
for other in ["bitjang-helper://unlock?v=1", "obsidian://pair", "bitjang-helper:pair"] {
    check(!HelperProtocol.isPairingLink(URL(string: other)!), "not a pairing link: \(other)")
}

check(HelperProtocol.failure(for: .biometryLockout) == .lockout, "lockout")
check(HelperProtocol.failure(for: .biometryNotEnrolled) == .noneEnrolled, "not enrolled")
check(HelperProtocol.failure(for: .biometryNotAvailable) == .unsupported, "not available")

print(failures == 0 ? "ok" : "\(failures) failed")
exit(failures == 0 ? 0 : 1)
