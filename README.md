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
| Android | Fingerprint through the helper app, Bitjang for Obsidian (optional), plugin password | Tested on a real phone (Samsung, One UI): the password unlocks, and the fingerprint unlocks after the helper app is installed and paired. The startup snippet (see below) and its switch in the settings also work on the same phone. |
| Linux | Plugin password; fingerprint through fprintd (experimental, on by default when a finger is enrolled) | The lock screen and password were exercised in an automated Linux test container, not on a real Linux desktop. **The fingerprint option is not tested on real hardware.** The fingerprint code ran in that container with stand-in programs in place of `fprintd-list` and `fprintd-verify` (no fprintd service, no reader): the switch, no enrolled finger, busy sensor, no match, unexpected output, time limit, and cancelling. The refusal of programs not owned by root or writable by others was checked only by unit tests. |
| iOS and iPadOS | Face ID or Touch ID through a helper app that you build yourself (experimental), plugin password | Tried once, on an iPhone 16e with a development build: creating the key, pairing and unlocking with Face ID worked; going back to Obsidian without answering left it locked; after quitting and reopening Obsidian no note showed first and Face ID unlocked. The app switcher preview showed the open note, as the recent-apps preview does on Android. **Not confirmed**: relock, Face ID changes, the 7-day expiry, iPads and Touch ID, among others. See [iOS](#ios-face-id-experimental). |

The device checks in this table were made on development builds, before release 0.1.1. The 0.1.1 text changes (Korean line wrapping and helper app text) were checked only on an Android emulator.

Not confirmed on a real device on any platform: the re-lock when the app returns from the background (60 seconds by default, and the other choices in the settings), the screen shade while the app is in the background, and the Obsidian 1.16 native mobile UI. If you rely on these, test them yourself first.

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
| Someone at an unlocked vault who wants to change the password or connect a helper app | Partly | The settings ask for the current password or a new Touch ID, Windows Hello, or fingerprint check. Whoever can turn off the plugin, edit `data.json`, or use developer tools is not stopped, and a change spreads to your other devices with Sync. |
| Repeated password guessing at the lock screen | Slowed | After 4 wrong passwords the next tries wait 30 seconds, doubling up to 5 minutes. No permanent lockout. It does not affect guessing against a copied `data.json`. |

The same table, with more detail, is in [docs/threat-model.md](docs/threat-model.md).

## Install

Each vault and each device is set up separately. Try it first in a test vault without Sync.

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/jihoon416/obsidian-bitjang/releases/latest).
2. Copy them to `<vault>/<config folder>/plugins/bitjang/` (the config folder is usually `.obsidian`).
3. In Obsidian, open Settings, Community plugins, turn off Restricted mode, and turn on **Bitjang**.
4. Open the Bitjang settings and set a password. A new password must be at least 8 characters (one of 4 to 7 characters set with an earlier version still opens the vault) and may contain only printable ASCII characters (letters, digits, symbols). The rule is shown next to the password field before you save. The vault is not locked until you set one.

Once the plugin is listed in the community plugin directory, you can install it from Settings, Community plugins, Browse instead.

The password is for devices that have no biometrics, or when biometrics fail. On macOS and Windows the biometric dialog is the main way to unlock and the password is under a "use password" button.

On Android the settings also show a warning next to the password field about vaults kept in the Obsidian app's own storage (see Recovery).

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

### Why ASCII only

The same password has to be typeable on every device you sync, and some devices and keyboards cannot type many non-ASCII characters (the macOS password field is one). Restricting it to ASCII avoids a password you can set on one device but not type on another.

## Using it

- **Unlocking.** On macOS and Windows, a biometric dialog opens once when Obsidian starts (when the plugin loads), as soon as an Obsidian window has focus. If it ends without a result, it does not reopen on its own; use the button on the lock screen. On Windows, if Windows Hello is not available on the device, the password field opens. On a Mac, select **Use password** if Touch ID does not work.
- **Auto-lock.** The vault locks after a period with no keyboard, mouse, scroll, or touch input in Obsidian. The default is 10 minutes. Choose off, 1, 5, 10, 15, 30, or 60 minutes in the settings. Input inside an embedded frame such as a web viewer may not be counted, so the vault can lock while you read there.
- **Changing the password or connecting a helper app.** Once a password is set, the settings ask for the current password, or (with the field left empty) a new Touch ID, Windows Hello, fingerprint, or Face ID check. Having just unlocked is not enough. Connecting a phone's helper app always takes the current password. If the saved password cannot be read, the device check is asked for where there is one, and nothing is asked where there is none.
- **Wrong passwords.** The first 4 have no delay. The 5th starts a wait of 30 seconds, which doubles with each further wrong one up to 5 minutes; there is no permanent lockout. The count is shared by the lock screen and the settings, kept on the device over restarts, and returns to zero after the right password or a password change. Biometric unlock is not delayed and does not reset it. Inputs that cannot be a password (under 4 characters, or not ASCII) are not counted.
- **Lock now.** Click the lock icon in the left ribbon, or run the **Lock now** command from the command palette (you can bind it to a hotkey in Settings, Hotkeys). After auto-lock and Lock now, the biometric dialog does not open by itself; press the button.
- **Phones and tablets.** The vault locks again when the app has been in the background for the chosen time or more: immediately, 15 seconds, 30 seconds, 1 minute (the default), or 5 minutes. There is no "off". While the app is in the background it is covered, and if you come back sooner the cover is removed without asking. While the window that connects a phone's helper app is open and nothing is connected yet, this re-lock and auto-lock are paused for up to 2 minutes from when it was opened, because you have to go to the helper app and back. So for that long, whoever picks up the phone finds the vault open even with re-lock set to "immediately". The pause ends when the window is closed or a key is connected, and going away again does not start it over. After it, a fingerprint check that is waiting for the helper app still pauses the re-lock for an absence of less than a minute; otherwise the vault locks as usual (which closes the window).
- **Different values on one device.** Auto-lock and the re-lock time are saved in `data.json`, so Sync gives them to all your devices. Turn on **Use different values on this device** to keep separate values for the device in your hand. They are saved on that device only (not synced), and so is the switch. The password is always shared.
- **Fingerprint on Linux (experimental).** On by default, and offered only when `fprintd` is installed and a finger is enrolled for your user account on a reader; otherwise you see only the password. This is checked when the plugin loads and when you turn the switch on, so restart Obsidian after enrolling a finger. The lock screen unlocks only when `fprintd-verify` (see Disclosures) reports a match, and asks by itself in the same cases as the other device prompts. **It has not been tested on real hardware.**
  - Any finger enrolled for your user account opens the vault, so anyone who can enrol one (for example by knowing your account password) can open it too. A fingerprint is a weaker method than your Bitjang password. Readers that cannot tell enrolled fingers apart accept only one of them.
  - The system shows no dialog. While Obsidian waits (up to 30 seconds), `sudo` and the screen lock cannot use the sensor. Leaving or hiding the window, or quitting, stops the wait; press the button to try again.
  - On a mismatch, timeout, busy sensor, or error the lock screen says so and the password form opens. The password always works.
  - To turn it off, use **Experimental: fingerprint on Linux** in the settings of that computer. If you had turned it on and then off in an earlier version, it is on again after updating: turn it off once more.
  - It does not work inside Flatpak or other sandboxes that hide the system programs.

### Hide notes while Obsidian starts

- **Desktop:** nothing to do. The plugin blanks the snapshot of your last screen that Obsidian shows while starting. The first start right after installing a new version may still show the old snapshot once.
- **Android:** the plugin turns on **Hide notes while Obsidian starts** once, the first time a password is set (or is already set, or arrives through Sync). You can turn it off in the Bitjang settings, and it then stays off. If your sync service also syncs appearance settings, turning it on once on another Android device can turn it on here again. It takes effect from the next start, so the very first start after installing is not covered. With it off, your last open note can be visible for a moment before the plugin loads.
  - The plugin registry installs only `main.js`, `manifest.json`, and `styles.css`, so when the plugin loads on Android and `<config folder>/snippets/bitjang-mobile-startup.css` is missing, it creates that file (content below). It never overwrites a file that is already there. If you delete the file, it is created again the next time the plugin loads.
  - Turning it on happens at most once on each device and vault. It is recorded on that device only (not synced); using the switch in the Bitjang settings also counts. A file of your own with that name is what gets turned on.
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
- The private key stays in the Android Keystore and signs only after a fingerprint. The plugin keeps only the public key, on that device (it is not synced).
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
- From 2027 Google is extending developer verification to directly installed apps. This may add steps for APK installs. `adb` installs are not affected.

### 3. Pair it with Obsidian

The helper app sends its public key to Obsidian together with a freshly drawn number, and you pick, out of three, the 6-digit code it shows for the two. Any app or web page can send such a link, so a key is only taken while the connect window is open, and only after you have picked its code. There is one pick: a wrong one, or "None of these", ends that window's attempt. If two different keys arrive, nothing is connected, and that window connects no key that arrives by link until you close and reopen it.

> If an app chooser appears at any point while pairing or testing, stop. Another app on the phone handles `bitjang-helper` links as well. Remove that app and restart the pairing. The plugin cannot prove that the helper app is the real one, so install the helper only from a source you trust.

1. Register a fingerprint in the phone settings.
2. In Obsidian, set the plugin password first.
3. In Obsidian, open Bitjang settings, find "Unlock with fingerprint (this phone)", type your password in the field there and press "Connect".
4. Open **Bitjang for Obsidian**, with "Open Bitjang for Obsidian" in the window or from the app list ("Create key" the first time), note the 6-digit code and select "Connect with this code".
5. Back in Obsidian, tap the same code among the three. Compare it with the code that your helper app shows; if it is not there, tap "None of these".
6. Touch the fingerprint sensor once. Fingerprint unlock is turned on only if the helper app signs a test message with the private key that matches the key that arrived.

Another app can register the same `bitjang-helper` links, receive the open button's link and show a screen that looks like the helper; picking its code would pair its key, and it could then unlock without your fingerprint or face. The plugin cannot detect this. Guarding against a malicious app that imitates the helper is outside what Bitjang is for (the notes are not encrypted either); if that concerns you, do not use the open button, and open the helper from the app list.

Both buttons need Android helper app 1.8 or later (1.7 has neither; an older iOS build comes to the front but ignores the open button's link). With an older app, or if nothing arrives, use "Paste the public key instead" in the same window: select "Copy public key" in the app, paste it, compare with the app's "Code for pasting by hand" (with an older app, the one code it shows) and select "They match". The code has only about 20 bits, so it does not stop a deliberate attack.

The connect window also has a link to the latest release on GitHub. It opens in your browser only when you select it.

For 2 minutes from when the pairing window opens, the vault does not lock while you are away, even with re-lock set to "immediately". If you take longer and the vault locks, the pairing window closes: unlock with the password and start again at step 3 (install the helper app first, so that steps 3 to 6 fit in the time).

Pairing with "Connect with this code" and the picked code has been tried on an Android emulator and on one iPhone 16e, not on a real Android phone. The open button has been tried on that iPhone, not on a real Android phone.

### After pairing

- The fingerprint dialog opens once when the app starts, and once when the vault locks again as you return to the app. After auto-lock and Lock now it does not open by itself. If you cancel or it fails, it does not reopen on its own. Use the button or the password.
- **Several wrong fingerprints can lock the phone itself.** This happened on an emulator.
- A new fingerprint added in Android makes the key unusable. Open the helper app, create a new key, unlock with the password, then turn the setting off and pair again. Clearing the helper app's data or reinstalling it has the same effect.
- One key per phone, paired separately for each vault. A link can only ask for a signature; it cannot create or replace a key.
- If you force-quit Obsidian within a few seconds of pairing, the pairing may not have been saved. Pair again.
- If the phone is lost, Bitjang cannot revoke the key remotely. Rely on the phone's screen lock and remote wipe, and change the plugin password.

## iOS Face ID (experimental)

**Barely tried**: on one iPhone 16e, pairing, unlocking with Face ID, going back without answering and a fresh start of Obsidian behaved as intended; the rest of the [checklist](ios/README.md#to-check-on-a-device) is open. The app switcher preview showed the open note, as on Android. The plugin part is in release 0.1.5 and later; the helper app is not attached to releases.

A plugin cannot call Face ID on iOS, so, as on Android, a small helper app checks it and signs the request. It is not on the App Store: you build it on a Mac with Xcode and your own Apple ID. With a free Apple ID it stops opening after 7 days and has to be installed again; your backup password keeps working. Building, pairing, limits (iOS does not let either app check who sent or receives a link) and the list of things still to check on a device are in [`ios/README.md`](ios/README.md).

## Obsidian Sync and other devices

Plugin settings are not synced between devices, so set up Sync on **each device** under Settings, Sync.

- **Installed community plugin list:** turn on. It carries the plugin files and the password hash (`data.json`).
- **Active community plugin list:** turning it off is recommended. If it is on, disabling the plugin on one device disables it on the others. Then enable the plugin by hand on each device.

After the files arrive, restart Obsidian (on a phone, close the app completely). A new device is not locked until it has synced and you have turned the plugin on. If you also use another lock plugin, such as Protected Note, the vault is locked twice; turn one off.

Test new versions on a computer before they reach your other devices.

## Recovery

| Situation | What to do |
|---|---|
| The lock screen says "The saved password cannot be read" | `data.json` is damaged or was written by a newer version of this plugin, so there is nothing to compare a password with and **the vault stays locked on purpose**. Unlock with Touch ID, Windows Hello, fingerprint, or the experimental Linux fingerprint if one is set up on this device, then set a new password in the settings. Or update the plugin on this device. Or quit Obsidian and restore a good copy of `<config folder>/plugins/bitjang/data.json`, or delete it (see the warning below). On Android with the vault in the Obsidian app's private storage you cannot edit files, so only the fingerprint (or clearing the app's data, which loses unsynced notes) gets you in. |
| Forgot the password on macOS or Windows | Unlock with Touch ID or Windows Hello and set a new password in the settings, leaving the current password empty. Or delete `<config folder>/plugins/bitjang/data.json` (see the warning below). |
| Forgot the password on Android, fingerprint paired | Unlock with the fingerprint and set a new password in the settings, leaving the current password empty. |
| Forgot the password on Android, no fingerprint | Set a new password on another device where Touch ID, Windows Hello, or fingerprint works (or, on a computer, after deleting `data.json` as above). With Sync, it reaches the lock screen (both devices need Installed community plugin list on). |
| None of the above works on Android | If the vault is in shared device storage, delete the plugin folder with a file manager. **If the vault is in the Obsidian app's private storage, the only way is to clear the app's data, and notes that have not been synced are lost.** Set up Sync, or choose a vault in shared storage, before you rely on this. |
| The plugin is broken on a computer | Quit Obsidian and delete the `plugins/bitjang` folder. |

**Warning: deleting `data.json` removes the lock on every device that syncs it.** No device is protected again until you set a new password.

A lock screen that is already showing keeps the old password if Sync deletes the password data; the change takes effect when Obsidian restarts. A new password set on another device is picked up immediately, even on a locked screen. If Sync brings a `data.json` whose password cannot be read, the screen stays locked and shows the recovery steps; the old password no longer opens it.

**A saved password that cannot be read keeps the lock on.** If `data.json` has a `password` entry that this version cannot understand (damaged, or a format of a newer version), the plugin does not open the vault. It covers it, accepts no password, and opens only through Touch ID, Windows Hello, or fingerprint where those are set up. The plugin never rewrites that entry, and it never saves over a file written by a newer version. A file with a layout version newer than this plugin knows (a `v` above 1) and no password this version can read is treated the same way, because the newer version may keep the password under another key. A password entry that is absent or `null` in a file of the current layout still means that no password is set, and nothing is locked.

**After an error the plugin opens the vault, on purpose,** with the notice that it was unlocked because of an error, because a lock that cannot be opened would be worse (the maintainer's decision). This happens when `data.json` is not valid JSON (there is no way to tell what it held), and on an unexpected error while the plugin starts, locks, or locks again (for example, password checking or the lock screen does not work on the device, or reading `data.json` fails).

**If the plugin does not run, there is no lock,** and Bitjang cannot show a notice: Restricted mode, the plugin turned off, or the plugin failing to load (which an Obsidian update could cause). After updating Obsidian or the plugin, check that the lock screen appears.

## Disclosures

This section follows the Obsidian developer policies.

- **Network:** none. The plugin and the helper app make no network requests, and the helper app has no internet permission. No telemetry, no ads, no account, no payment. The connect window on a phone has a link to github.com that your browser opens only if you select it.
- **Files outside the vault:** the plugin code reads the contents of none and writes none. On Linux, unless the experimental fingerprint switch is off, it checks the type, owner, and permissions of `fprintd-verify` and `fprintd-list` at the fixed system paths listed below before running them. On Windows, PowerShell may create temporary files while it compiles the Windows Hello helper code.
- **Files it writes in the config folder:** besides its own `data.json`, on Android only, `snippets/bitjang-mobile-startup.css` when it is missing (bundled in `main.js`, never overwritten). When the plugin turns the snippet on (once) or you use the switch, Obsidian records the change in `appearance.json`.
- **Programs it runs:** on Linux, unless you turn off the experimental fingerprint switch (on by default): `fprintd-list` (with your user name as its only argument, to see whether a finger is enrolled) and `fprintd-verify -f any` (to check it). Both are found only in `/usr/bin`, `/usr/sbin`, `/bin`, `/usr/local/bin`, or `/run/current-system/sw/bin` (never through `PATH`; a file not owned by root, or writable by its group or others, is refused). They are started with `execFile` without a shell, with an environment of only `LC_ALL=C` and `LANG=C` (nothing is inherited from Obsidian, so no `HOME`, `PATH`, or `DBUS_SYSTEM_BUS_ADDRESS`) and a time limit (10 seconds to list, 30 to verify). Success needs exit code 0 and a last result line of exactly `Verify result: verify-match (done)`. On Windows only, `powershell.exe` (Windows PowerShell 5.1) with a fixed script (`src/platform/hello-script.ts`) to show Windows Hello. No user input is placed in the command line. The plugin passes a copy of Obsidian's environment variables to PowerShell, plus the window handle, a mode flag, and the text of the dialog (in the app's language, passed as data and never inserted into the script). It loads `child_process` through `window.require` only on desktop.
- **Desktop-only code in a mobile-capable plugin:** the manifest has `isDesktopOnly: false` because the Android helper path needs mobile. Desktop-only calls run only after a platform check, so they are not loaded on phones.
- **macOS:** Touch ID is shown through Electron's remote module (`window.electron.remote.systemPreferences.promptTouchID`).
- **Private or undocumented Obsidian behavior** the plugin relies on. Most of it is in `src/platform/internals.ts`, `styles.css`, and `src/title-guard.ts`, is checked for before use, and is restored on unload:
  - `window.electronWindow` and `window.electron.remote.getCurrentWindow().getNativeWindowHandle()`: the window handle that owns the Windows Hello dialog.
  - `app.setting.close()`: closes the settings window when the lock engages.
  - `app.customCss` (`enabledSnippets`, `readSnippets()`, `setCssEnabledStatus()`): the switch for the Android startup snippet. It changes state once by itself when a password is set, and afterwards only when you use the switch; after adding the file the plugin asks Obsidian to re-read the snippets folder.
  - A wrapper around `window.open`, to find the settings window, the plugin browser, and pop-out windows that Obsidian opens without a workspace event. The original call is never blocked.
  - The `isRelayed` flag on input events that Obsidian forwards from its pop-out windows, to find a pop-out that was already open.
  - Obsidian's start-up snapshot, which is an inert copy of the previous screen; `styles.css` blanks it. The phone snippet uses the `mod-loading` class on `.app-container` for the same purpose.
  - While locked, `document.title` is forced to `Obsidian` so a pop-out title does not show a note name.
  - Styles on the lock cover are set inline with `!important`, because `styles.css` is loaded only after the plugin's `onload`, and the cover must be in place before that.
  - In the Android and iOS apps, the `pause` event that Capacitor fires on the document (on iOS also `resume`), to notice that the helper app opened or was left (`src/phone-helper.ts`).
- **Android helper app:** separate install, never downloaded by the plugin. Permission: `USE_BIOMETRIC` only. Cloud backup is disabled. The plugin calls it through `bitjang-helper://` links, and it answers through `obsidian://bitjang`, addressed only to Obsidian.
- **iOS helper app:** built by you from `ios/`, not downloaded by the plugin. No network code and no third-party code. The plugin calls it through a `bitjang-helper://` link and it answers with `obsidian://bitjang`; iOS cannot restrict who receives either link.
- **Obfuscation:** none. `main.js` is minified by the build, the source is in this repository.

### What is stored

| Where | What |
|---|---|
| `<vault>/<config folder>/plugins/bitjang/data.json` (synced if Sync includes it) | The password as a PBKDF2-SHA256 hash with 600,000 iterations and a random salt, the auto-lock minutes, and the re-lock seconds. The password itself is never stored. |
| Per vault and per device local storage (not synced) | `bitjang-inflight` (a marker that a biometric dialog was started), `bitjang-helper` (the helper's public key and whether fingerprint unlock is on), `bitjang-helper-pending` (a one-time request code and its timestamp), `bitjang-device-times` (the per-device switch and its two values), `bitjang-linux-fingerprint` (the experimental Linux switch was turned off), `bitjang-startup-css-done` (the Android startup snippet was turned on once, or you used its switch), `bitjang-attempts` (the number of wrong passwords, the time of the last one, and the salt of the password they were tried against). None of it is secret. |
| Helper app on the phone | A private key in the Android Keystore, which cannot be exported. |

### Uninstall

1. In the Bitjang settings, turn off fingerprint unlock (Android) and **Hide notes while Obsidian starts** (Android).
2. Disable the plugin, then delete it (or delete the `plugins/bitjang` folder).
3. Delete `snippets/bitjang-mobile-startup.css` in the config folder, if it is there.
4. Uninstall the helper app.

### What is left after you uninstall

- The plugin removes its cover and its listeners when you disable or delete it.
- `data.json` stays if you only disable the plugin. Deleting the plugin folder removes it.
- The local storage keys above stay. They are harmless.
- The helper app and its Keystore key stay until you uninstall the app. Removing the app should delete its key (standard Android behavior, not separately checked here). Turning off fingerprint unlock in the plugin settings first also tells you this.
- `snippets/bitjang-mobile-startup.css` in the config folder stays, and stays on if it was on. It only hides the workspace while Obsidian loads. Turn it off and delete it by hand. Depending on your Sync settings, it can be synced to other devices.

## Known limitations

- Not encryption. See the table above.
- **A broken or empty `data.json` leaves the vault open.** If `data.json` is empty or is not valid JSON (for example, Sync stopped halfway through the file, or the app was killed while writing), the plugin cannot know whether a password had been set. It then opens the vault and shows a notice. This is on purpose, because the opposite rule could lock you out for good, for example on Android with the vault in the app's private storage. It is a known limitation, kept by the maintainer's decision. Someone who can edit your vault files can also simply delete `data.json`, so this does not give them more than they have already. A half-synced file at start-up, however, can leave the vault open once. If you see the notice that the lock was opened because of an error, check `data.json`, and set the password again.
- **On Android, the last note can be visible for a moment before the plugin loads** unless the startup snippet is on. Setting the core option "Default file to open" to an empty note helps. The plugin cannot fix this by itself.
- Android fingerprint is a convenient lock, not encryption. Whoever can turn off the plugin or edit the device's storage can bypass it.
- Another app can open a fingerprint dialog or send an `obsidian://` link that dismisses it. Without a valid signature the vault stays locked.
- While the vault is unlocked on a phone (Android or iOS), the recent-apps preview or app switcher shows the note.
- On Windows the minimize and close buttons are covered while locked. Use Alt+F4 or the taskbar.
- A pop-out window's title in the task switcher can show a note name for a moment.
- If a plugin browser window is open when the plugin reloads, that window is covered only from your first input in it.
- Turning the plugin on or reloading it while a password is set closes an open settings window. Other open plugin or theme browser windows are covered the moment you move the mouse or press a key in them (this was not confirmed on a real device).
- Whether the lock covers Obsidian 1.16's native mobile UI (for example the bottom menu) has not been checked.
- On macOS, the Touch ID dialog also accepts the Mac login password.
- On macOS, if you unlock with the plugin password while the Touch ID dialog is still open, the dialog stays on screen. Cancel it by hand.
- Older Obsidian installers (for example 1.8.4) can crash the window when plugin files are swapped repeatedly. This is a runtime bug and was reproduced on Linux only. Reinstall the current Obsidian installer; updating inside the app does not replace it.
- The password is limited to printable ASCII. The wrong-password delay is stored on the device, so someone who can use developer tools or clear the app's data can reset it.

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
