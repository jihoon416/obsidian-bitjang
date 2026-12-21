# Bitjang

<p align="center"><img src="assets/bitjang-hero.png" width="160" alt="Bitjang icon: a purple Korean gate with a tiled roof, a bar across its two doors and two turtle-shaped bar holders"></p>

Open Obsidian with Touch ID, Windows Hello, or your Android fingerprint. A screen lock, not encryption.

Bitjang (빗장, "door bar") asks for your device's biometrics, or a backup password, when you open an Obsidian vault.

**It is a screen lock, not encryption.** It covers the Obsidian window so that someone looking at your screen cannot read your notes. It does not encrypt files, and anyone who can open the vault folder with another program can read them. See [What it does not protect](#what-it-does-not-protect).

It locks the whole vault window, not individual notes. If you only want to protect some notes, this plugin is the wrong tool.

Unofficial software. Not affiliated with, endorsed by, or sponsored by Obsidian.

[Korean / 한국어](README.ko.md)

> Status: an early (0.x) public release, written for one person's vaults. It is not in the Obsidian community plugin list yet.
> Source and releases: <https://github.com/jihoon416/obsidian-bitjang>.

## Platform status

"Tested" means the author ran it on a real device and saw it work. "Not tested" means exactly that. Automated tests run on Linux (see [Development](#development)), but they are not a substitute for a real device.

| Platform | Unlock methods | Status |
|---|---|---|
| macOS | Touch ID (the system dialog also accepts the Mac login password), plugin password | Tested on a real Mac: the Touch ID dialog opens when Obsidian starts, Touch ID and the plugin password unlock, and the settings shortcut (`Cmd+,`) is blocked while locked. |
| Windows 11 | Windows Hello (the system dialog also accepts the Windows PIN), plugin password | Tested on a real PC: Windows Hello unlocks, and the plugin password unlocks. Not separately checked: whether the Hello window always appears in front of Obsidian. |
| Android | Fingerprint through the helper app, Bitjang for Obsidian (optional), plugin password | Tested on a real phone (Samsung, One UI): the password unlocks, and the fingerprint unlocks after the helper app is installed and paired (by pasting the key; [pairing by picking a code](#3-pair-it-with-obsidian) has not been tried on a real Android phone). The startup snippet (see below) and its switch in the settings also work on the same phone. |
| Linux | Plugin password; fingerprint through fprintd (experimental, on by default when a finger is enrolled) | Not tried on a real Linux desktop; the lock screen and password ran in an automated Linux test container. **The fingerprint option is not tested on real hardware**: the container ran it with stand-ins for `fprintd-list` and `fprintd-verify` (no fprintd service, no reader). The refusal of programs not owned by root or writable by others was checked only by unit tests. |
| iOS and iPadOS | Face ID or Touch ID through a helper app that you build yourself (experimental), plugin password | Tried on one iPhone 16e with development builds: pairing, unlocking with Face ID, staying locked after going back without answering, a fresh start of Obsidian, and (0.1.7) connecting after typing the current password and changing the password with Face ID. **Not confirmed**: relock, Face ID changes, the 7-day expiry, iPads and Touch ID, among others. See [iOS](#ios-face-id-experimental). |

The Mac, Windows and Android checks in this table were made on development builds before release 0.1.1. What later releases changed has not been tried again on a real Mac, Windows PC or Android phone, including 0.1.7's 8-character rule, wrong-password delay, proof before changing or connecting, and eye button (those were tried on an Android emulator).

Not confirmed on a real device on any platform: the timed auto-lock, the re-lock when the app returns from the background, the screen shade while the app is in the background, and the Obsidian 1.16 native mobile UI. If you rely on these, test them yourself first.

Requires Obsidian 1.13.0 or later. The Android helper app requires Android 11 or later.

## What it protects and what it does not

### What it protects

A person who is at your computer or holding your phone while the vault is locked, and who tries to read it by looking at the screen or by using the keyboard, mouse, or touch screen. Once the vault is locked, a cover hides every Obsidian window (including pop-out windows), the rest of the interface is disabled, and keyboard shortcuts and the command palette do not work.

### What it does not protect

| Case | Protected? | Why |
|---|---|---|
| Someone reading the files with another program, or copying the vault folder or disk | No | The notes are plain files. Use FileVault or BitLocker, or an encrypted notes plugin, if you need this. |
| Someone who can turn off or remove the plugin | No | Restricted mode, deleting the plugin folder, or opening developer tools removes the lock. |
| Other plugins, `obsidian://` links, the Obsidian CLI, home screen widgets, Local REST API | No | They keep working while the vault is locked. |
| The moment Obsidian starts, before the plugin loads | Partly | On desktop the plugin blanks Obsidian's start-up snapshot. On Android the plugin adds a startup snippet (below) and turns it on once when a password is set; you can turn it off. Both depend on undocumented Obsidian behavior and can break after an Obsidian update. |
| The recent-apps preview (Android) or app switcher (iOS) while the vault is unlocked | No | The notes are visible in the preview. This is a limit on both kinds of phone; the plugin does not hide them there. |
| Someone who has your Obsidian Sync account or `data.json` | The password hash is exposed | The hash can be attacked offline. A short or common password gives little protection against that. Passwords of 4 to 7 characters set with an earlier version still work. |
| Someone at an unlocked vault who wants to change the password or connect a helper app | Partly | The settings ask for the current password or a new Touch ID, Windows Hello, fingerprint, or Face ID check. Whoever can turn off the plugin, edit `data.json`, or use developer tools is not stopped, and a change spreads to your other devices with Sync. |
| Repeated password guessing at the lock screen | Slowed | After 4 wrong passwords the next tries wait 30 seconds, doubling up to 5 minutes. No permanent lockout. It does not affect guessing against a copied `data.json`. |

The same table, with more detail, is in [docs/threat-model.md](docs/threat-model.md).

## Install

Each vault and each device is set up separately. Try it first in a test vault without Sync.

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/jihoon416/obsidian-bitjang/releases/latest).
2. Copy them to `<vault>/<config folder>/plugins/bitjang/` (the config folder is usually `.obsidian`).
3. In Obsidian, open Settings, Community plugins, turn off Restricted mode, and turn on **Bitjang**.
4. Open the Bitjang settings and set a password; the vault is not locked until you do. It must be at least 8 printable ASCII characters (letters, digits, symbols), so that it can be typed on every device you sync. An older password of 4 to 7 characters still opens the vault.

**Phone or tablet:** the config folder is hidden and may be hard to reach. You can install on a computer and let Obsidian Sync carry the plugin over (see [Obsidian Sync](#obsidian-sync-and-other-devices)); this has reached an iPhone. Copying the files by hand on a phone has not been tried.

Once the plugin is listed in the community plugin directory, you can install it from Settings, Community plugins, Browse instead.

The password is the backup for devices without biometrics or when they fail. On macOS and Windows the biometric dialog is the main way to unlock and the password is under a "use password" button. On Android the settings also warn about vaults kept in the Obsidian app's own storage (see [Recovery](#recovery)).

### Update

A manual installation does not update itself. To hear about new versions, open the repository on GitHub and choose Watch, Custom, Releases. To update, replace `main.js`, `manifest.json`, and `styles.css` in the plugin folder, keep `data.json`, then close Obsidian completely and open it again. Check that the lock screen appears. Update the helper app from the same source you installed it from.

### Verify a download

The three plugin files of a release are built by GitHub Actions and have a build provenance attestation. With the [GitHub CLI](https://cli.github.com/):

```sh
gh attestation verify main.js -R jihoon416/obsidian-bitjang
gh attestation verify manifest.json -R jihoon416/obsidian-bitjang
gh attestation verify styles.css -R jihoon416/obsidian-bitjang
```

This shows which repository and workflow built a file. It is not a security audit.

The helper APK on GitHub releases is built and signed on the maintainer's computer, so it has no attestation. Check its package name and signing certificate SHA-256:

```
io.github.jihoon416.bitjang
66:69:40:79:90:8E:34:5F:B9:EE:A3:7C:29:07:8E:67:8A:38:C9:DA:50:E4:F6:56:FA:90:C9:FD:26:49:7F:C7
```

```sh
apksigner verify --print-certs bitjang-helper.apk
```

`apksigner` (Android SDK build tools) prints the digest in lowercase without colons. The certificate name reads "Auth gate helper", the project's earlier working name.

## Using it

- **Unlocking.** On macOS and Windows, a biometric dialog opens once when Obsidian starts (when the plugin loads), as soon as an Obsidian window has focus. If it ends without a result, it does not reopen on its own; use the button on the lock screen. On Windows, if Windows Hello is not available on the device, the password field opens. On a Mac, select **Use password** if Touch ID does not work.
- **Auto-lock.** The vault locks after a period with no keyboard, mouse, scroll, or touch input in Obsidian. The default is 10 minutes. Choose off, 1, 5, 10, 15, 30, or 60 minutes in the settings. Input inside an embedded frame such as a web viewer may not be counted, so the vault can lock while you read there.
- **Changing the password or connecting a helper app.** Once a password is set, the settings ask for the current password, or (with the field left empty) a new Touch ID, Windows Hello, fingerprint, or Face ID check. Having just unlocked is not enough. Connecting a phone's helper app always takes the current password. If the saved password cannot be read, the device check is asked for where there is one, and nothing is asked where there is none. Every password field has a button to show what you typed.
- **Wrong passwords.** The first 4 have no delay. The 5th starts a wait of 30 seconds, which doubles with each further wrong one up to 5 minutes; there is no permanent lockout. The count is shared by the lock screen and the settings, kept on the device over restarts, and returns to zero after the right password or a password change. Biometric unlock is not delayed and does not reset it. Inputs that cannot be a password (under 4 characters, or not ASCII) are not counted.
- **Lock now.** Click the lock icon in the left ribbon, or run the **Lock now** command from the command palette (you can bind it to a hotkey in Settings, Hotkeys). After auto-lock and Lock now, the biometric dialog does not open by itself; press the button.
- **Phones and tablets.** The vault locks again when the app has been in the background for the chosen time or more: immediately, 15 seconds, 30 seconds, 1 minute (the default), or 5 minutes. There is no "off". While in the background the app is covered; if you come back sooner the cover is removed without asking.
  - While the helper app's connect window is open and nothing is connected yet, both re-lock and auto-lock are paused for up to 2 minutes from when it opened, so that you can go to the helper app and back. **For that long, whoever picks up the phone finds the vault open, even with re-lock set to "immediately".** Closing the window or connecting a key ends the pause; leaving again does not restart it.
  - While a fingerprint or Face ID check from that window, or from the settings before a password change, is waiting on the helper app, an absence of less than a minute does not re-lock.
- **Different values on one device.** Auto-lock and the re-lock time are saved in `data.json`, so Sync gives them to all your devices. **Use different values on this device** keeps separate values on the device in your hand; they and the switch are not synced. The password is always shared.
- **Fingerprint on Linux (experimental).** On by default, and offered only when `fprintd` is installed and a finger is enrolled for your user account on a reader; otherwise you see only the password. This is checked when the plugin loads and when you turn the switch on, so restart Obsidian after enrolling a finger. The lock screen unlocks only when `fprintd-verify` (see Disclosures) reports a match, and asks by itself in the same cases as the other device prompts. **It has not been tested on real hardware.**
  - Any finger enrolled for your user account opens the vault, so anyone who can enroll one (for example by knowing your account password) can too. A fingerprint is weaker than your Bitjang password. Readers that cannot tell enrolled fingers apart accept only one of them.
  - The system shows no dialog. While Obsidian waits (up to 30 seconds), `sudo` and the screen lock cannot use the sensor. Leaving or hiding the window, or quitting, stops the wait; press the button to try again.
  - On a mismatch, timeout, busy sensor, or error the lock screen says so and the password form opens. The password always works.
  - To turn it off, use **Experimental: fingerprint on Linux** in the settings of that computer. If you turned it off in 0.1.4 or earlier, it is on again after updating: turn it off once more.
  - It does not work inside Flatpak or other sandboxes that hide the system programs.

### Hide notes while Obsidian starts

- **Desktop:** nothing to do. The plugin blanks the snapshot of your last screen that Obsidian shows while starting. The first start right after installing a new version may still show the old snapshot once.
- **Android:** when a password is first set (or is already there, or arrives through Sync), the plugin turns on **Hide notes while Obsidian starts** once. If you turn it off in the Bitjang settings it stays off, though if your sync service also syncs appearance settings, another device's first turn-on can turn it on here again. It applies from the next start. With it off, your last note can be visible for a moment before the plugin loads.
  - If `<config folder>/snippets/bitjang-mobile-startup.css` is missing when the plugin loads on Android, the plugin creates it (content below), and creates it again if you delete it. It never overwrites a file that is there, and a file of your own with that name is what gets turned on.
  - The automatic turn-on happens at most once per device and vault, recorded on that device only; using the switch also counts.
  - The switch is the same one as in Settings, Appearance, CSS snippets. It uses an undocumented Obsidian API; where that is missing, the settings show the manual steps instead.
- **Other phones (iOS, not tested):** the plugin does not create the file. Copy [`bitjang-mobile-startup.css`](bitjang-mobile-startup.css) to `<vault>/<config folder>/snippets/` with the same name and turn it on in Settings, Appearance, CSS snippets.
- This depends on undocumented Obsidian behavior. Check it again after updating Obsidian.

```css
/* Bitjang, phones: hide Obsidian's preview of the last note while plugins load.
   On Android the plugin adds this file to <vault>/.obsidian/snippets/ and turns it on once
   when a password is set. Turn it off or on in the Bitjang settings, or under Appearance. */
.app-container.mod-loading .workspace {
	visibility: hidden;
	opacity: 0;
}
```

## Android fingerprint

Obsidian plugins cannot call Android biometrics directly. A small helper app, **Bitjang for Obsidian** (package `io.github.jihoon416.bitjang`, source in `android/`), checks the fingerprint and signs a request. It is optional and set up per phone. **The plugin never downloads anything, and it does not install the app.** You install it yourself.

- The app has one permission, `USE_BIOMETRIC`. It has no internet permission.
- The private key stays in the Android Keystore and signs only after a fingerprint. The plugin keeps only the public key, on that device (not synced).
- Only fingerprints that Android classifies as strong biometrics work. Face unlock only, or a device PIN, will not work with the helper, and there is no fallback to the device PIN. Use the plugin password instead.
- Adding a new fingerprint to the phone invalidates the key (see "After pairing").

### 1. Get the app

- Google Play: not published yet.
- F-Droid: not published yet.
- Aurora Store installs from Google Play or F-Droid, so it works once one of them lists the app.
- APK from the [GitHub releases](https://github.com/jihoon416/obsidian-bitjang/releases). Each release's notes list the signing certificate SHA-256 of that APK.

An app from a different store than before may be signed with a different key and cannot update the one you have; uninstall and pair again in that case. Install from one source and update from the same one.

### 2. Install the APK (only if you do not use a store)

- **Samsung Auto Blocker:** if it is on, it blocks installs from outside the stores and USB commands. Turn it off in Settings, Security and privacy, Auto Blocker, install, then turn it back on. Repeat for every update.
- Move the APK to the phone and open it (Android asks you to allow installs from that source), or install over USB with `adb install -r bitjang-helper.apk` and then turn USB debugging off again. Left on, USB debugging lets a computer drive the Obsidian screen and remove the lock.
- If you use a Secure Folder, install the helper inside it, next to Obsidian.
- Google's developer verification will also apply to directly installed apps (announced for a few countries from 30 September 2026 and worldwide in 2027). This may add steps for APK installs; `adb` installs are not affected.

### 3. Pair it with Obsidian

The helper app sends its public key to Obsidian with a freshly drawn number, and you pick, out of three, the 6-digit code it shows for them. Any app or web page can send such a link, so a key is taken only while the connect window is open and after you pick its code. One pick: a wrong one, or "None of these", ends the attempt, and two different keys connect nothing until you reopen the window.

> If an app chooser appears while pairing or testing, stop: another app handles `bitjang-helper` links. Remove it and restart. The plugin cannot prove that the helper is the real one, so install it only from a source you trust.

1. Register a fingerprint in the phone settings.
2. In Obsidian, set the plugin password first.
3. In Obsidian, open Bitjang settings, find "Unlock with fingerprint (this phone)", type your password in the field there and press "Connect".
4. Open **Bitjang for Obsidian**, with "Open Bitjang for Obsidian" in the window or from the app list ("Create key" the first time), note the 6-digit code and select "Connect with this code".
5. Back in Obsidian, tap the same code among the three. Compare it with the code that your helper app shows; if it is not there, tap "None of these".
6. Touch the fingerprint sensor once. Fingerprint unlock is turned on only if the helper app signs a test message with the private key that matches the key that arrived.

An app imitating the helper could receive the open button's link; if you then pick its code, it can unlock without your fingerprint or face, and the plugin cannot detect this. Defending against such an app is outside what Bitjang is for (the notes are not encrypted either). To avoid it, open the helper from the app list instead of the button.

Both buttons need Android helper app 1.8 or later (an older iOS build ignores the open button's link). With an older app, or if nothing arrives, use "Paste the public key instead": select "Copy public key" in the app, paste it, compare with the app's "Code for pasting by hand" (older apps show one code) and select "They match". The code has only about 20 bits and does not stop a deliberate attack. The window also links to the latest GitHub release, opened only if you select it.

For 2 minutes from when the connect window opens, the vault does not lock while you are away. If you take longer and it locks, the window closes: unlock with the password and start again at step 3 (install the helper first).

Pairing by picking a code has been tried on an Android emulator and one iPhone 16e, the open button on that iPhone; neither on a real Android phone.

### After pairing

- The fingerprint dialog opens once when the app starts, and once when the vault locks again as you return to the app. After auto-lock and Lock now it does not open by itself. If you cancel or it fails, it does not reopen on its own. Use the button or the password.
- **Several wrong fingerprints can lock the phone itself.** This happened on an emulator.
- A new fingerprint added in Android makes the key unusable. Open the helper app, create a new key, unlock with the password, then turn the setting off and pair again. Clearing the helper app's data or reinstalling it has the same effect.
- One key per phone, paired separately for each vault. A link can only ask for a signature or open the helper's screen; it cannot create, replace or send a key.
- If you force-quit Obsidian within a few seconds of pairing, the pairing may not have been saved. Pair again.
- If the phone is lost, Bitjang cannot revoke the key remotely. Rely on the phone's screen lock and remote wipe, and change the plugin password.

## iOS Face ID (experimental)

**Barely tried**: only on one iPhone 16e (see the [platform table](#platform-status)). The app switcher preview showed the open note, as on Android. You need plugin 0.1.5 or later (0.1.6 or later for "Connect with this code"); the helper app is not attached to releases.

A plugin cannot call Face ID on iOS, so, as on Android, a small helper app checks it and signs the request. It is not on the App Store: you build it on a Mac with Xcode and your own Apple ID. With a free Apple ID it stops opening after 7 days and has to be installed again; your backup password keeps working.

1. Build and install the app: [`ios/README.md`](ios/README.md#build-and-install).
2. Set a plugin password, then in the Bitjang settings, "Unlock with Face ID or Touch ID (this device)", type it and press "Connect".
3. Open the helper app, note the 6-digit code, tap "Connect with this code", pick the same code in Obsidian and confirm with Face ID. Pasting the public key also works.

Limits:

- iOS does not tell the helper who called it, and nobody can choose which app receives a link. An app posing as the helper cannot sign, but it can make the check fail or ask for your password. **The real helper never asks for a password.**
- An impostor that gets its own key connected, through the open button or a pasted key, can from then on unlock **without Face ID**. iOS shows no app chooser that would warn you. Open the helper from the home screen and check the code in the app you built.
- The device passcode is not accepted in place of Face ID or Touch ID. Apple documents that the key stops working when a finger is added or removed or Face ID is enrolled again (not checked on a device). **Whether adding a Face ID alternate appearance ends the key is unknown**; if it does not, someone who knows the passcode could add their face and unlock.

The rest, and what is still to check on a device, is in [`ios/README.md`](ios/README.md).

## Obsidian Sync and other devices

What Sync carries is chosen per device, so set it up on **each device** under Settings, Sync.

- **Installed community plugin list:** turn on. It carries the plugin files and the password hash (`data.json`).
- **Active community plugin list:** turning it off is recommended. If it is on, disabling the plugin on one device disables it on the others. Then enable the plugin by hand on each device.

After the files arrive, restart Obsidian (on a phone, close the app completely). A new device is not locked until it has synced and you have turned the plugin on. If you also use another lock plugin, such as Protected Note, the vault is locked twice; turn one off.

Test new versions on a computer before they reach your other devices.

## Recovery

| Situation | What to do |
|---|---|
| The lock screen says "The saved password cannot be read" | `data.json` is damaged or was written by a newer version of this plugin, so there is nothing to compare a password with and **the vault stays locked on purpose**. Unlock with Touch ID, Windows Hello, fingerprint, Face ID, or the experimental Linux fingerprint if set up on this device, then set a new password in the settings. Or update the plugin on this device. Or quit Obsidian and restore a good copy of `<config folder>/plugins/bitjang/data.json`, or delete it (see the warning below). On Android with the vault in the Obsidian app's private storage you cannot edit files, so only the fingerprint (or clearing the app's data, which loses unsynced notes) gets you in. |
| Forgot the password on macOS or Windows | Unlock with Touch ID or Windows Hello and set a new password in the settings, leaving the current password empty. Or delete `<config folder>/plugins/bitjang/data.json` (see the warning below). |
| Forgot the password on Android, fingerprint paired | Unlock with the fingerprint and set a new password in the settings, leaving the current password empty. |
| Forgot the password on Android, no fingerprint | Set a new password on another device where Touch ID, Windows Hello, Face ID, or fingerprint works (or, on a computer, after deleting `data.json` as above). With Sync, it reaches the lock screen (both devices need Installed community plugin list on). |
| Forgot the password on Linux | With the experimental fingerprint set up, unlock with it and set a new password, leaving the current password empty. Otherwise delete `data.json` as above. |
| Forgot the password on iOS | With Face ID or Touch ID connected, unlock with it and set a new password, leaving the current password empty. Otherwise set one on another device as in the Android row above. |
| The iOS helper no longer opens (7 days passed) | Unlock with your password and [install the helper again over the old app](ios/README.md#after-7-days-and-when-you-have-to-pair-again). |
| Face ID, Touch ID or fingerprints changed, or the helper app was reinstalled or its data cleared | If the helper no longer signs, create a new key in it, unlock with your password, turn the unlock off and pair again. |
| None of the above works on Android | If the vault is in shared device storage, delete the plugin folder with a file manager. **If the vault is in the Obsidian app's private storage, the only way is to clear the app's data, and notes that have not been synced are lost.** Set up Sync, or choose a vault in shared storage, before you rely on this. |
| The plugin is broken on a computer | Quit Obsidian and delete the `plugins/bitjang` folder. |

**Warning: deleting `data.json` removes the lock on every device that syncs it.** No device is protected again until you set a new password.

A saved password that cannot be read means a damaged `password` entry, or a file of a newer layout version (`v` above 1) with none this version can read. No password is accepted then, and the plugin never rewrites the entry or saves over a newer file. An absent or `null` password in a current file means none is set. A lock screen already showing keeps the old password if Sync deletes the password data (until Obsidian restarts), and picks up a new one set on another device at once.

**After an error the plugin opens the vault, on purpose,** with a notice, because a lock that cannot be opened would be worse (the maintainer's decision). This happens when `data.json` is not valid JSON, and on an unexpected error while the plugin starts, locks, or locks again (for example, password checking or the lock screen does not work on the device, or reading `data.json` fails).

**If the plugin does not run, there is no lock,** and Bitjang cannot show a notice: Restricted mode, the plugin turned off, or the plugin failing to load (which an Obsidian update could cause). After updating Obsidian or the plugin, check that the lock screen appears.

## Disclosures

This section follows the Obsidian developer policies.

- **Network:** none. The plugin and the helper app make no network requests, and the helper app has no internet permission. No telemetry, no ads, no account, no payment. The connect window on a phone has a link to github.com that your browser opens only if you select it.
- **Files outside the vault:** the plugin code reads the contents of none and writes none. On Linux, unless the experimental fingerprint switch is off, it checks the type, owner, and permissions of `fprintd-verify` and `fprintd-list` at the fixed system paths listed below before running them. On Windows, PowerShell may create temporary files while it compiles the Windows Hello helper code.
- **Files it writes in the config folder:** besides its own `data.json`, on Android only, `snippets/bitjang-mobile-startup.css` when it is missing (bundled in `main.js`, never overwritten). When the plugin turns the snippet on (once) or you use the switch, Obsidian records the change in `appearance.json`.
- **Programs it runs:** on Linux, unless you turn off the experimental fingerprint switch (on by default): `fprintd-list` (with your user name as its only argument, to see whether a finger is enrolled) and `fprintd-verify -f any` (to check it). Both are found only in `/usr/bin`, `/usr/sbin`, `/bin`, `/usr/local/bin`, or `/run/current-system/sw/bin` (never through `PATH`; a file not owned by root, or writable by its group or others, is refused). They are started with `execFile` without a shell, with an environment of only `LC_ALL=C` and `LANG=C` (nothing is inherited from Obsidian, so no `HOME`, `PATH`, or `DBUS_SYSTEM_BUS_ADDRESS`) and a time limit (10 seconds to list, 30 to verify). Success needs exit code 0 and a last result line of exactly `Verify result: verify-match (done)`. On Windows only, `powershell.exe` (Windows PowerShell 5.1) with a fixed script (`src/platform/hello-script.ts`) to show Windows Hello. No user input is placed in the command line. The plugin passes a copy of Obsidian's environment variables to PowerShell, plus the window handle, a mode flag, and the text of the dialog (in the app's language, passed as data and never inserted into the script). It loads Node's `child_process` (on Linux also `fs` and `os`) through `window.require`, on desktop only.
- **Desktop-only code in a mobile-capable plugin:** the manifest has `isDesktopOnly: false` because the Android helper path needs mobile. Desktop-only calls run only after a platform check, so they are not loaded on phones.
- **macOS:** Touch ID is shown through Electron's remote module (`window.electron.remote.systemPreferences.promptTouchID`).
- **Private or undocumented Obsidian behavior** the plugin relies on. Most of it is in `src/platform/internals.ts`, `styles.css`, and `src/title-guard.ts`, is checked for before use, and is restored on unload:
  - `window.electronWindow` / `window.electron.remote.getCurrentWindow().getNativeWindowHandle()`: the owner window of the Windows Hello dialog. `app.setting.close()`: closes settings when the lock engages.
  - `app.customCss` (`enabledSnippets`, `readSnippets()`, `setCssEnabledStatus()`): the Android startup snippet switch (turned on by itself once, afterwards only by you).
  - A wrapper around `window.open` (the original call is never blocked) and the `isRelayed` flag on forwarded input events: to find settings, plugin browser, and pop-out windows.
  - Obsidian's start-up snapshot (an inert copy of the previous screen) is blanked by `styles.css`; the phone snippet uses the `mod-loading` class on `.app-container`.
  - `document.title` is forced to `Obsidian` while locked, and the cover's styles are inline with `!important` because `styles.css` loads only after `onload`.
  - In the Android and iOS apps, the `pause` event that Capacitor fires on the document (on iOS also `resume`), to notice that the helper app opened or was left (`src/phone-helper.ts`).
- **Helper apps:** installed by you (Android) or built by you from `ios/` (iOS), never downloaded by the plugin. No network code; on Android the only permission is `USE_BIOMETRIC` and cloud backup is off. The plugin calls them through `bitjang-helper://` links and they answer through `obsidian://bitjang`; Android addresses the answer to Obsidian only, iOS cannot restrict who receives either link.
- **Obfuscation:** none. `main.js` is minified by the build, the source is in this repository.

### What is stored

| Where | What |
|---|---|
| `<vault>/<config folder>/plugins/bitjang/data.json` (synced if Sync includes it) | The password as a PBKDF2-SHA256 hash with 600,000 iterations and a random salt, the auto-lock minutes, the re-lock seconds, and a layout version. The password itself is never stored. |
| Per vault and per device local storage (not synced) | `bitjang-inflight` (a marker that a biometric dialog was started), `bitjang-helper` (the helper's public key and whether fingerprint unlock is on), `bitjang-helper-pending` (a one-time request code and its timestamp), `bitjang-device-times` (the per-device switch and its two values), `bitjang-linux-fingerprint` (the experimental Linux switch was turned off), `bitjang-startup-css-done` (the Android startup snippet was turned on once, or you used its switch), `bitjang-attempts` (the number of wrong passwords, the time of the last one, and the salt of the password they were tried against). None of it is secret. |
| Helper app on the phone | Android: a private key in the Android Keystore, which cannot be exported. iOS: a Keychain record with the wrapped Secure Enclave key (see [PRIVACY.md](PRIVACY.md)). |

### Uninstall

1. In the Bitjang settings, turn off fingerprint or Face ID unlock (phones) and **Hide notes while Obsidian starts** (Android).
2. Disable the plugin, then delete it (or delete the `plugins/bitjang` folder).
3. Delete `snippets/bitjang-mobile-startup.css` in the config folder, if it is there.
4. Uninstall the helper app.

What is left afterwards:

- `data.json`, if you only disable the plugin; and the local storage keys above, which are harmless.
- The helper app and its key, until you uninstall the app. On Android that should delete the key (standard behavior, not separately checked). On iOS, whether the Keychain record is removed with the app has not been checked.
- `snippets/bitjang-mobile-startup.css`, still on if it was, until you turn it off and delete it. It only hides the workspace while Obsidian loads, and Sync may carry it to other devices.

## Known limitations

Besides the [table above](#what-it-does-not-protect):

- **A broken or empty `data.json` leaves the vault open** (see [Recovery](#recovery)), for example if Sync stopped halfway or the app was killed while writing. The plugin cannot know whether a password was set, and the opposite rule could lock you out for good. If you see the notice, check `data.json` and set the password again.
- On Android without the startup snippet, the last note can be visible before the plugin loads. Setting the core option "Default file to open" to an empty note helps.
- Another app can open a fingerprint dialog or send an `obsidian://` link that dismisses it. Without a valid signature the vault stays locked.
- On Windows the minimize and close buttons are covered while locked. Use Alt+F4 or the taskbar.
- A pop-out window's title in the task switcher can show a note name for a moment.
- Turning the plugin on or reloading it while a password is set closes an open settings window. Plugin or theme browser windows that are already open are covered only from your first mouse move or key press in them (not confirmed on a real device).
- Whether the lock covers Obsidian 1.16's native mobile UI (for example the bottom menu) has not been checked.
- On macOS, if you unlock with the plugin password while the Touch ID dialog is open, the dialog stays. Cancel it by hand.
- Older Obsidian installers (for example 1.8.4) can crash the window when plugin files are swapped repeatedly (a runtime bug, reproduced on Linux only). Reinstall the current installer; updating inside the app does not replace it.
- The wrong-password delay is stored on the device, so developer tools or clearing the app's data reset it.

## Development

Node 26 (the LTS release CI uses) and [pnpm](https://pnpm.io/installation).

```sh
pnpm install --frozen-lockfile
pnpm run lint
pnpm test
pnpm run build
```

`pnpm run build:e2e` makes a test build in `e2e-build/main.js` with the automatic biometric prompt turned off. Do not distribute it.

The Android helper app is in `android/`; see `android/build.sh`. The plugin and the helper app talk through the protocol in `src/helper-companion.ts`.

## Who wrote this

Bitjang (code, documents, and icon) was made with generative AI.

## License

MIT License. See `LICENSE`.

The Windows Hello code is adapted from [Fingerprint Lock](https://github.com/alexpazzy/obsidian-fingerprint) by Alex Paz (MIT). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
