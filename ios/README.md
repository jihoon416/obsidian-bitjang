# Bitjang helper for iOS

A small app that lets the Bitjang plugin use **Face ID or Touch ID** on an iPhone or iPad. It is the iOS counterpart of the Android helper in [`../android`](../android) and speaks the same protocol.

> **What has been tried:** connecting and Face ID unlock on a real iPhone. The screen changes of 0.1.8 and later have not been tried on a real device; iPads and Touch ID have not been tried. The simulator supports neither the Secure Enclave nor the key-use prompt (`evaluateAccessControl`), so it cannot run the success path.

It is not on the App Store. You build it yourself. It is a screen lock helper, not encryption.

## You need

- A Mac with Xcode 16 or later (built here with Xcode 27.2).
- An iPhone or iPad with iOS 17 or later, Face ID or Touch ID set up, and Obsidian.
- An Apple ID. A free one works, with one catch: **the app stops opening after 7 days** and has to be installed again. A paid Apple Developer account makes this about a year.
- The Bitjang plugin, 0.1.5 or later (0.1.6 or later for "Connect with this code").

## Build and install

1. In this folder, copy `Config/Local.xcconfig.example` to `Config/Local.xcconfig`. git ignores the copy.
2. Open `BitjangHelper.xcodeproj` in Xcode and sign in under Xcode > Settings > Accounts.
3. Put your team identifier in `Local.xcconfig`. If you do not know it: choose your team once in the target's Signing & Capabilities tab, copy the `DEVELOPMENT_TEAM` value that Xcode wrote into the project file, put it in `Local.xcconfig`, and undo the change to the project file. Do not commit a team.
4. If Xcode says the bundle identifier `io.github.jihoon416.bitjang` is not available, set your own `BITJANG_BUNDLE_ID` in `Local.xcconfig`. An identifier belongs to one Apple account only. The plugin does not care which one you use.
5. Connect the device, trust the computer, turn on Developer Mode (Settings > Privacy & Security), choose the device in Xcode and press Run.
6. With a free Apple ID, trust your certificate on the device: Settings > General > VPN & Device Management. Until then the app is installed but does not start.

From the command line, at the repository root. Your account must be listed under Xcode > Settings > Accounts; if signing fails with `No Accounts`, sign in again. Keep the device unlocked.

```sh
xcodebuild -project ios/BitjangHelper.xcodeproj -scheme BitjangHelper -configuration Release \
  -destination 'platform=iOS,id=<device id>' -derivedDataPath ios/build -allowProvisioningUpdates -allowProvisioningDeviceRegistration build
xcrun devicectl device install app --device <device id> ios/build/Build/Products/Release-iphoneos/BitjangHelper.app
```

Without a listed account, a build can still be signed if Xcode already has an unexpired profile of yours for some identifier and you set `BITJANG_BUNDLE_ID` to that identifier (leave out the two `-allowProvisioning` options). It replaces the app that had that identifier. Changing the identifier later installs a separate app without your key, so you have to pair again.

## Pair it

1. In Obsidian, set a Bitjang backup password first.
2. In Obsidian: Bitjang settings > Unlock with Face ID or Touch ID > type that password in the field there > Connect.
3. Open **Bitjang for Obsidian** (Korean: **Obsidian용 빗장**; the home screen may cut the name short) with "Open Bitjang for Obsidian" in that window or from the home screen ("Create key" the first time), note the 6-digit code and tap "Connect with this code".
4. Back in Obsidian, tap the same code among the three, then confirm with Face ID once. If iOS asks whether to open the other app, tap Open. The first use also asks whether Bitjang may use Face ID.

A key that arrives by link is only taken while the connect window is open and after its code has been picked (one pick: a wrong one, or "None of these", ends the attempt); two different keys connect nothing until the window is closed and opened again. For up to 2 minutes from when the window opens, the vault does not lock, also while you are in the helper app. If nothing arrives, use "Paste the public key instead" in the same window with "Copy public key" (under "When the connect button doesn't work" in the app) and the app's "Code for pasting by hand".

## After 7 days, and when you have to pair again

- When the signing has expired the helper does not open. Obsidian waits a few seconds and offers your password. Install again **over the old app** (do not delete it). The key is expected to survive that and pairing to stay; this has not been confirmed.
- Pair again after: adding or removing a finger (Touch ID) or setting up Face ID again (Apple documents that the key then stops working; not tried here), creating a new key, installing with another team or bundle identifier, erasing the device or restoring to a new one. Unlock with your password, turn the Face ID unlock off and on in the plugin settings. After a finger or Face ID change, **Unlock and reconnect** on the lock screen does this in one step.

## Security, and what iOS does not allow

- The private key is an EC P-256 key in the Secure Enclave with `biometryCurrentSet`: every signature needs Face ID or Touch ID, the device passcode is **not** accepted instead. Apple documents that the key stops working when a finger is added or removed (Touch ID) or Face ID is enrolled again. The refusal of the passcode and the end of the key have not been checked.
- **Not known: whether adding an alternate appearance to Face ID ends the key.** Apple's text does not cover it. If it does not, someone who knows the device passcode could add their face and then unlock.
- The app has no network code and no third-party code. A link can only ask for a signature or open the pairing screen; creating, replacing or sending the key takes a tap in the app.
- **The app cannot tell who called it, and nobody can choose who receives a link.** iOS names the caller only to apps of the same team, and any app may claim `bitjang-helper` or `obsidian`. So any app, or a web page (Safari asks first), can make a Face ID prompt appear, and Face ID may succeed just because you are looking at the screen.
- **Pairing is the weak moment.** An impostor helper whose key gets paired, through the open button or a pasted key, can from then on unlock **without Face ID**, and iOS shows no app chooser to warn you. Open the helper you built from the home screen and check the code there. Once its key is paired, an impostor cannot sign, though it can make a check fail or ask for your backup password; **the real helper never asks for a password.** Install only apps you trust.

Each attack, and why the open button's capture is accepted, is in the [threat model](../docs/threat-model.md).

## To check on a device

Ordinary use is covered by the maintainer's release checks. These have not been confirmed, because ordinary use does not show them:

- Adding a Face ID alternate appearance: does the key stop working? (Unknown. Changes your Face ID settings.)
- Setting up Face ID again, or adding a finger: the key should stop working, and the app and Obsidian should say so.
- No passcode offered after failed attempts.
- After the 7 days: whether the key survives installing again.

## Tests

`sh ios/test.sh` checks the protocol code on a Mac. `pnpm test` also runs it and feeds its answers to the plugin's verification. Neither touches the Secure Enclave or biometrics.
