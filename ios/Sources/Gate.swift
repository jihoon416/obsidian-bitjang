// Answers one `bitjang-helper://unlock` link at a time: Face ID or Touch ID, sign,
// open Obsidian again.
//
// iOS does not tell which app opened the link, and it cannot be told which app
// shall receive `obsidian://`. See README.md in this folder.
@preconcurrency import LocalAuthentication
import SwiftUI
import UIKit
import os

@MainActor
final class Gate: ObservableObject {
    /// The request being worked on; nil shows the app's own screen.
    @Published private(set) var request: HelperProtocol.Request?
    /// A key of a `.lproj` string about the last call, if something is worth saying.
    @Published private(set) var note: String?

    /// True from an unlock link until the app has been left: its screen then offers no pairing.
    @Published private(set) var calledByLink = false

    private let log = Logger(subsystem: "bitjang", category: "gate")
    private var context: LAContext?
    /// Not started yet, because the app was not active.
    private var waiting = false

    func receive(_ url: URL) {
        if HelperProtocol.isPairingLink(url) {
            // Also after an unlock link, whose screen offers no pairing.
            abandon()
            note = nil
            calledByLink = false
            return
        }
        guard let request = HelperProtocol.Request(url: url) else { return }
        // A newer link replaces an earlier call, which then stays unanswered.
        abandon()
        note = nil
        calledByLink = true
        self.request = request
        waiting = true
        startIfActive()
    }

    /// The app went to the background: the next opening is the user's own.
    func leave() {
        abandon()
        calledByLink = false
        note = nil
    }

    /// Face ID cannot be shown before the app is active.
    func startIfActive() {
        guard waiting, UIApplication.shared.applicationState == .active, let request else { return }
        waiting = false
        start(request)
    }

    /// Left the screen without an answer: give up quietly.
    func abandon() {
        waiting = false
        request = nil
        context?.invalidate()
        context = nil
    }

    private func start(_ request: HelperProtocol.Request) {
        guard request.version == HelperProtocol.version else { return fail(request, .version) }
        let context = LAContext()
        // No "Enter Password" button: there is nothing behind it.
        context.localizedFallbackTitle = ""
        self.context = context

        var error: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error) else {
            return end(request, with: error)
        }
        let key: DeviceKey
        let access: SecAccessControl
        do {
            guard let stored = try DeviceKey.load() else { return fail(request, .noKey) }
            key = stored
            access = try DeviceKey.accessControl()
        } catch {
            log.warning("cannot read the key: \(error)")
            return fail(request, .unsupported)
        }

        let reason = String(format: NSLocalizedString("gate_reason", comment: ""), request.vault)
        context.evaluateAccessControl(access, operation: .useKeySign, localizedReason: reason) { success, error in
            Task { @MainActor in
                // Replaced or abandoned meanwhile.
                guard self.context === context, self.request == request else { return }
                guard success else {
                    return self.end(request, with: error, invalidated: key.enrolmentChanged(context))
                }
                do {
                    let signature = try key.sign(request.message, context: context)
                    self.send(request.signed(signature))
                } catch {
                    self.log.warning("signing failed: \(error)")
                    self.fail(request, key.enrolmentChanged(context) ? .keyInvalidated : .unsupported)
                }
            }
        }
    }

    private func end(_ request: HelperProtocol.Request, with error: Error?, invalidated: Bool = false) {
        log.notice("not signed: \(String(describing: error), privacy: .public)")
        let code = (error as NSError?).flatMap { LAError.Code(rawValue: $0.code) }
        guard let code else { return fail(request, .unsupported) }
        guard let failure = HelperProtocol.failure(for: code) else { return abandon() }
        // A key of another face or set of fingers: say that, whatever the prompt said.
        fail(request, invalidated && failure == .unsupported ? .keyInvalidated : failure)
    }

    private func fail(_ request: HelperProtocol.Request, _ reason: HelperProtocol.Failure) {
        send(request.failed(reason))
    }

    private func send(_ url: URL) {
        abandon()
        UIApplication.shared.open(url, options: [:]) { opened in
            Task { @MainActor in
                if !opened { self.note = "obsidian_not_found" }
            }
        }
    }
}
