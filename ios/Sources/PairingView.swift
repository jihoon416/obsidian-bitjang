// Opened by the user from the home screen, for pairing: the key is carried to
// Obsidian by hand, so no other app can slip in its own.
import LocalAuthentication
import os
import SwiftUI
import UIKit
import UniformTypeIdentifiers

struct PairingView: View {
    let note: String?

    private enum Phase {
        case noBiometrics(String)
        case noKey
        case ready(DeviceKey, changed: Bool)
        case unreadable
    }

    @Environment(\.scenePhase) private var scenePhase
    @State private var phase = Phase.noKey
    @State private var failed = false
    @State private var copied = false
    @State private var confirming = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("app_title").font(.title2.bold())
                if let note { Text(LocalizedStringKey(note)).foregroundStyle(.red) }
                if failed { Text("key_error").foregroundStyle(.red) }
                content
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
        }
        .onAppear(perform: refresh)
        // Again on every return: Face ID may have been set up meanwhile.
        .onChange(of: scenePhase) { _, now in
            if now == .active { refresh() }
        }
        .confirmationDialog("discard_title", isPresented: $confirming, titleVisibility: .visible) {
            Button("discard_confirm", role: .destructive, action: createKey)
            Button("cancel", role: .cancel) {}
        } message: {
            Text("discard_message")
        }
    }

    @ViewBuilder private var content: some View {
        switch phase {
        case .noBiometrics(let message):
            Text(LocalizedStringKey(message))
        case .noKey:
            Text("no_key_yet")
            Button("create_key", action: createKey).buttonStyle(.borderedProminent)
        case .unreadable:
            Text("key_unusable")
            Button("replace_key") { confirming = true }
        case .ready(let key, let changed):
            if changed {
                Text("key_invalidated").foregroundStyle(.red)
            }
            Text("confirmation_code")
            Text(HelperProtocol.confirmationCode(publicKey: key.publicKey))
                .font(.system(size: 40, weight: .semibold).monospacedDigit())
            Text("pairing_steps")
            Button("copy_public_key") {
                // Not handed to the user's other devices: it is pasted on this one.
                UIPasteboard.general.setItems(
                    [[UTType.plainText.identifier: HelperProtocol.base64URL(key.publicKey)]],
                    options: [.localOnly: true]
                )
                copied = true
            }
            .buttonStyle(.borderedProminent)
            if copied { Text("copied").foregroundStyle(.secondary) }
            Text("public_key_note").font(.footnote).foregroundStyle(.secondary)
            Text(HelperProtocol.base64URL(key.publicKey))
                .font(.caption.monospaced())
                .foregroundStyle(.secondary)
                .textSelection(.enabled)
            Button("replace_key") { confirming = true }.font(.footnote)
        }
    }

    private func refresh() {
        let context = LAContext()
        var error: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error) else {
            let notEnrolled = error?.code == LAError.Code.biometryNotEnrolled.rawValue
                || error?.code == LAError.Code.passcodeNotSet.rawValue
            phase = .noBiometrics(notEnrolled ? "not_enrolled" : "sensor_unavailable")
            return
        }
        do {
            if let key = try DeviceKey.load() {
                phase = .ready(key, changed: key.enrolmentChanged(context))
            } else {
                phase = .noKey
            }
        } catch {
            phase = .unreadable
        }
    }

    private func createKey() {
        do {
            try DeviceKey.create()
            failed = false
        } catch {
            Logger(subsystem: "bitjang", category: "pairing").warning("cannot create the key: \(String(describing: error), privacy: .public)")
            failed = true
        }
        copied = false
        refresh()
    }
}
