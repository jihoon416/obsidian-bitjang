import SwiftUI
import UIKit

@main
struct BitjangHelperApp: App {
    @StateObject private var gate = Gate()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            Group {
                if let request = gate.request {
                    UnlockView(vault: request.vault)
                } else {
                    PairingView(note: gate.note, calledByLink: gate.calledByLink)
                }
            }
            .onOpenURL { gate.receive($0) }
            .onReceive(NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)) { _ in
                gate.startIfActive()
            }
            // Not `.inactive`: the Face ID prompt itself makes the app inactive.
            .onChange(of: phase) { _, now in
                if now == .background { gate.leave() }
            }
        }
    }
}

struct UnlockView: View {
    let vault: String

    var body: some View {
        VStack(spacing: 12) {
            Text("gate_title").font(.title2.bold())
            Text(String(format: NSLocalizedString("gate_subtitle", comment: ""), vault))
        }
        .multilineTextAlignment(.center)
        .padding()
    }
}
