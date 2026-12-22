// Opened by the user, from the home screen or the plugin's button, for pairing. "Connect with this code" sends
// the public key to Obsidian, where the user picks the code shown here; it can also
// be copied and pasted by hand, from a section that is folded away until asked for.
import LocalAuthentication
import os
import SwiftUI
import UIKit
import UniformTypeIdentifiers

struct PairingView: View {
    let note: String?
    /// An unlock link brought the app up: no pairing until the user opens it again.
    let calledByLink: Bool

    private enum Phase {
        case noBiometrics(String)
        case noKey
        case ready(DeviceKey, changed: Bool)
        case unreadable
    }

    @Environment(\.scenePhase) private var scenePhase
    /// Follows the text size setting, so the code stays larger than the text around it.
    @ScaledMetric(relativeTo: .largeTitle) private var codeSize: CGFloat = 40
    @State private var phase = Phase.noKey
    @State private var failed = false
    @State private var copied = false
    @State private var confirming = false
    @State private var openFailed = false
    @State private var manualOpen = false
    /// A key was made since the app was last left; said where the status is.
    @State private var justCreated = false
    /// Goes up after each "create key" tap, to scroll to what came of it.
    @State private var creations = 0
    /// Part of the code on screen and of the offer; see HelperProtocol.offerCode.
    @State private var nonce = HelperProtocol.newNonce()
    @State private var nonceAt = Date.now

    var body: some View {
        ScrollViewReader { scroll in
            page
                // The button is at the bottom; what came of it is said at the top.
                .onChange(of: creations) { scroll.scrollTo("top", anchor: .top) }
        }
        // Keeps scrolled text from running under the clock.
        .safeAreaInset(edge: .top, spacing: 0) {
            Color.clear.frame(height: 0).background(.background)
        }
        .onAppear(perform: refresh)
        // Again on every return: Face ID may have been set up meanwhile.
        .onChange(of: scenePhase) { _, now in
            if now == .active { refresh() }
            if now == .background {
                justCreated = false
                openFailed = false
            }
        }
        // An alert, not a confirmation dialog: iOS 26 shows that one without "Cancel".
        .alert("discard_title", isPresented: $confirming) {
            Button("discard_confirm", role: .destructive, action: createKey)
            Button("cancel", role: .cancel) {}
        } message: {
            Text("discard_message")
        }
    }

    private var page: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("app_title").font(.title2.bold()).id("top")
                if let note { Text(LocalizedStringKey(note)).foregroundStyle(.red) }
                if failed { Text("key_error").foregroundStyle(.red) }
                if openFailed { Text("obsidian_not_found").foregroundStyle(.red) }
                content
                // The browser loads it: this app has no network code.
                if let url = URL(string: NSLocalizedString("privacy_url", comment: "")) {
                    Link("privacy_policy", destination: url).font(.footnote)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
        }
    }

    @ViewBuilder private var content: some View {
        switch phase {
        case .noBiometrics(let message):
            Text(LocalizedStringKey(message))
        case .noKey:
            Text("no_key_yet")
            if !calledByLink {
                Button("create_key", action: createKey).buttonStyle(.borderedProminent)
            }
        case .unreadable:
            Text("key_unusable")
            Button("replace_key") { confirming = true }
        case .ready(let key, let changed):
            if changed {
                Text("key_invalidated").foregroundStyle(.red)
            }
            // A key can be made after an unlock link too: say so although no code is shown.
            if !changed && (justCreated || !calledByLink) {
                Text(LocalizedStringKey(justCreated ? "key_created" : "key_ready")).bold()
            }
            if calledByLink {
                Text("reopen_to_connect")
            } else {
                Text("confirmation_code")
                let code = HelperProtocol.offerCode(publicKey: key.publicKey, nonce: nonce)
                Text(code)
                    .font(.system(size: codeSize, weight: .semibold).monospacedDigit())
                    // Shrinks rather than breaking where the screen is too narrow.
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                    // VoiceOver reads the digits one by one.
                    .accessibilityLabel(code.map(String.init).joined(separator: " "))
                Text("pairing_prerequisites")
                Text("pairing_steps")
                Button("connect_obsidian") { connect(key) }
                    .buttonStyle(.borderedProminent)
                DisclosureGroup("manual_toggle", isExpanded: $manualOpen) {
                    VStack(alignment: .leading, spacing: 16) {
                        manualPath(key)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 8)
                }
            }
            Button("create_new_key") { confirming = true }
                .font(.footnote)
        }
    }

    /// Copy and paste, for when the connect button gets no reaction.
    @ViewBuilder private func manualPath(_ key: DeviceKey) -> some View {
        Text("copy_instead").font(.footnote).foregroundStyle(.secondary)
        Button("copy_public_key") {
            // Not handed to the user's other devices: it is pasted on this one.
            UIPasteboard.general.setItems(
                [[UTType.plainText.identifier: HelperProtocol.base64URL(key.publicKey)]],
                options: [.localOnly: true]
            )
            copied = true
        }
        .buttonStyle(.bordered)
        if copied { Text("copied").foregroundStyle(.secondary) }
        Text(String(format: NSLocalizedString("paste_code", comment: ""), HelperProtocol.confirmationCode(publicKey: key.publicKey)))
            .font(.footnote).foregroundStyle(.secondary)
        Text("public_key_note").font(.footnote).foregroundStyle(.secondary)
        Text(HelperProtocol.base64URL(key.publicKey))
            .font(.caption.monospaced())
            .foregroundStyle(.secondary)
            .textSelection(.enabled)
    }

    private func connect(_ key: DeviceKey) {
        UIApplication.shared.open(HelperProtocol.offerURL(publicKey: key.publicKey, nonce: nonce), options: [:]) { opened in
            Task { @MainActor in openFailed = !opened }
        }
    }

    private func refresh() {
        // Kept while the user goes to Obsidian and back, not for long.
        if Date.now.timeIntervalSince(nonceAt) > 5 * 60 {
            nonce = HelperProtocol.newNonce()
            nonceAt = .now
        }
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
            justCreated = true
        } catch {
            Logger(subsystem: "bitjang", category: "pairing").warning("cannot create the key: \(String(describing: error), privacy: .public)")
            failed = true
            justCreated = false
        }
        copied = false
        refresh()
        creations += 1
    }
}
