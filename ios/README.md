# Bitjang helper for iOS (experimental)

A small app that lets the Bitjang plugin use **Face ID or Touch ID** on an iPhone or iPad. It is the iOS counterpart of the Android helper in [`../android`](../android) and speaks the same protocol.

> **Barely tried on a device.** On one iPhone 16e, with a build signed by a free team, this app and the plugin's iOS code did these: the key was created, Obsidian was paired with it, Face ID unlocked the vault, going back to Obsidian without answering left it locked, and after quitting and reopening Obsidian no note showed first and Face ID unlocked. Nothing else in the [list below](#to-check-on-a-device) has been checked. The simulator supports neither the Secure Enclave nor the key-use prompt (`evaluateAccessControl`), so the success path there was run only with a temporary copy of the app (software key, `evaluatePolicy`), which is not in the repository.

It is not on the App Store. You build it yourself. It is a screen lock helper, not encryption.

## You need

- A Mac with Xcode 16 or later (built here with Xcode 27.2).
- An iPhone or iPad with iOS 17 or later, Face ID or Touch ID set up, and Obsidian.
- An Apple ID. A free one works, with one catch: **the app stops opening after 7 days** and has to be installed again. A paid Apple Developer account makes this about a year.
- The Bitjang plugin, 0.1.5 or later.

## Build and install

1. In this folder, copy `Config/Local.xcconfig.example` to `Config/Local.xcconfig`. git ignores the copy.
2. Open `BitjangHelper.xcodeproj` in Xcode and sign in under Xcode > Settings > Accounts.
3. Put your team identifier in `Local.xcconfig`. If you do not know it: choose your team once in the target's Signing & Capabilities tab, copy the `DEVELOPMENT_TEAM` value that Xcode wrote into the project file, put it in `Local.xcconfig`, and undo the change to the project file. Do not commit a team.
4. If Xcode says the bundle identifier `io.github.jihoon416.bitjang` is not available, set your own `BITJANG_BUNDLE_ID` in `Local.xcconfig`. An identifier belongs to one Apple account only. The plugin does not care which one you use.
5. Connect the device, trust the computer, turn on Developer Mode (Settings > Privacy & Security), choose the device in Xcode and press Run.
6. With a free Apple ID, trust your certificate on the device: Settings > General > VPN & Device Management. Until then the app is installed but does not start.

From the command line. Your account must still be listed under Xcode > Settings > Accounts when you build: automatic signing has failed with `No Accounts: Add a new account in Accounts settings` after it had worked earlier the same day; if you see that, sign in again. Keep the device unlocked.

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

A key that arrives by link is only taken while the connect window is open and after its code has been picked (one pick: a wrong one, or "None of these", ends the attempt); two different keys connect nothing until the window is closed and opened again. For up to 2 minutes from when the window opens, the vault does not lock while you are in the helper app. If nothing arrives, use "Paste the public key instead" in the same window with "Copy public key" and the app's "Code for pasting by hand". Pairing with "Connect with this code" (first by typing the code, then by picking it from three) and the earlier paste way were tried on an iPhone 16e. So was the connect window's open button.

## After 7 days, and when you have to pair again

- When the signing has expired the helper does not open. Obsidian waits a few seconds and offers your password. Install again **over the old app** (do not delete it). The key is expected to survive that and pairing to stay; this has not been checked on a device.
- Pair again after: adding or removing a finger (Touch ID) or setting up Face ID again (Apple documents that the key then stops working; not tried here), creating a new key, installing with another team or bundle identifier, erasing the device or restoring to a new one. Unlock with your password, turn the Face ID unlock off and on in the plugin settings.

## Security, and what iOS does not allow

- The private key is an EC P-256 key in the Secure Enclave with `biometryCurrentSet`: every signature needs Face ID or Touch ID, the device passcode is **not** accepted instead. Apple documents that the key stops working when a finger is added or removed (Touch ID) or Face ID is enrolled again. Of this, only signing after Face ID has been seen on a device; the refusal of the passcode and the end of the key have not.
- **Not known: whether adding an alternate appearance to Face ID ends the key.** Apple's text does not cover it. If it does not, someone who knows the device passcode could add their face and then unlock.
- The app has no network code and no third-party code. A link can only ask for a signature or open the pairing screen; creating, replacing or sending the key takes a tap in the app.
- **The app cannot tell who called it.** iOS names the calling app only to apps of the same developer team, so any app, or a web page (Safari asks first), can open `bitjang-helper://` and make a Face ID prompt appear. Face ID may succeed just because you are looking at the screen.
- **Nobody can choose who receives a link.** Any app may claim `bitjang-helper` or `obsidian`, and which one iOS then opens is not defined. Android lets the helper name Obsidian as the receiver; iOS has no such thing.
  - An app posing as the helper gets the one-time request number and the vault name. It cannot sign, but it can make the check fail, or show a screen that asks for your backup password. **The real helper never asks for a password.**
  - An app posing as Obsidian can receive the helper's answer. The answer is a signature over one random number and one vault name; the plugin accepts only the number it is waiting for, once, for two minutes.
  - **The connect window's open button can be captured.** An impostor that receives its link can show a look-alike screen; if you pick its code, its key is paired, it passes the test signature and can sign from then on **without Face ID**. This is accepted and not defended against (see [docs/threat-model.md](../docs/threat-model.md)). Opening the helper from the home screen avoids it.
  - **Pairing is the weak moment.** If you paste the key of an impostor (copied from a fake app, or put on the clipboard by one, with a matching code), an impostor that receives `bitjang-helper://` links passes the test signature and can sign from then on **without Face ID**. iOS shows no app chooser that would warn you. Copy the key only from the helper you built, and check the code in that app.
  - Once the real helper's key is paired, there is no signature without your face or finger, so the above do not by themselves give a way past the lock. Install only apps you trust.

## To check on a device

Only the ticked items have been tried, once, on an iPhone 16e.

- [x] Signing with a free team, install, first launch.
- [x] Creating the key, pairing by pasting, the test signature.
- [x] Pairing with "Connect with this code" and picking the code (re-lock setting not noted; with a build from before the button was renamed from "Connect to Obsidian").
- [ ] The same with re-lock set to "immediately"; that after more than 2 minutes away the vault is locked.
- [x] "Open Bitjang for Obsidian" in the connect window: it shows the pairing screen.
- [ ] The same right after an unlock.
- [ ] In the connect window: the keyboard does not cover the code field.
- [x] Unlocking with Face ID (not noted: whether the plugin called by itself or by the button).
- [x] Quitting Obsidian while unlocked and opening it again: no note showed first, and Face ID unlocked.
- [ ] Unlock after leaving Obsidian for longer than the relock time (the plugin calls the helper by itself 0.6 s after the app is loaded or visible again; if iOS drops that call, the button still works).
- [ ] Unlock after Obsidian was killed while the helper was open.
- [x] Going back to Obsidian without answering: it stayed locked.
- [ ] Cancel in the prompt.
- [ ] Which confirmation dialogs iOS shows, and whether every time.
- [ ] Adding a Face ID alternate appearance: does the key stop working? (Unknown. Changes your Face ID settings.)
- [ ] Setting up Face ID again, or adding a finger: the key should stop working, and the app and Obsidian should say so.
- [ ] No passcode offered after failed attempts.
- [ ] After the 7 days: what happens when Obsidian opens the expired app, and whether the key survives installing again.
- [x] The app switcher while unlocked: the preview showed the note, as on Android. A limit on both (see [threat model](../docs/threat-model.md)).

## Tests

`sh ios/test.sh` checks the protocol code on a Mac. `pnpm test` also runs it and feeds its answers to the plugin's verification. Neither touches the Secure Enclave or biometrics.
