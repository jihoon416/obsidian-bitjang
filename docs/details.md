# Details

Behavior and limits beyond the [README](../README.md). Attacks and security design are in the [threat model](threat-model.md). [한국어](details.ko.md)

## Verify a download

The three plugin files of a release are built by GitHub Actions and have a build provenance attestation. With the [GitHub CLI](https://cli.github.com/):

```sh
gh attestation verify main.js -R jihoon416/obsidian-bitjang
gh attestation verify manifest.json -R jihoon416/obsidian-bitjang
gh attestation verify styles.css -R jihoon416/obsidian-bitjang
```

This shows which repository and workflow built a file. It is not a security audit.

A helper APK that the release workflow built is also attested (`gh attestation verify bitjang-helper.apk -R jihoon416/obsidian-bitjang`). The APKs of 0.1.7 and earlier were built and signed on the maintainer's computer and have no attestation, also where a later release attaches the same file again. For any APK, check its package name and signing certificate SHA-256 (also listed in each release's notes):

```
io.github.jihoon416.bitjang
66:69:40:79:90:8E:34:5F:B9:EE:A3:7C:29:07:8E:67:8A:38:C9:DA:50:E4:F6:56:FA:90:C9:FD:26:49:7F:C7
```

`apksigner verify --print-certs bitjang-helper.apk` (Android SDK build tools) prints the digest in lowercase without colons. The certificate name reads "Auth gate helper", the project's earlier working name.

A new helper version can also go from the same release workflow to the Play closed test, after the maintainer's approval ([how](../CONTRIBUTING.md#google-play)). Google Play signs what it distributes with its own key, so the certificate of an app installed from Play differs from the one above.

## Unlocking and locking

- A biometric dialog opens once when the plugin loads, as soon as an Obsidian window has focus, and on a phone once more on each re-lock. It does not reopen by itself after a cancel or failure, and not at all after auto-lock or Lock now.
- If Windows Hello is not available, the password field opens.
- Auto-lock counts keyboard, mouse, scroll and touch input in Obsidian: off, 1, 5, 10 (default), 15, 30 or 60 minutes. Input inside an embedded frame such as a web viewer may not be counted, so the vault can lock while you read there.
- Re-lock on phones: immediately, 15 s, 30 s, 1 min (default), 5 min or off. The app is covered while in the background; if you come back sooner, or re-lock is off, the cover is removed without asking. Auto-lock is separate and counts the time away too. **With both off, a phone stays unlocked until Obsidian starts again or you use Lock now.** A version up to 0.1.11 does not know "off": it reads it as 1 minute, and writes 1 minute back if it saves the settings or the password.
- Auto-lock and re-lock times are saved in `data.json`, so Sync shares them. **Use different values on this device** keeps separate, unsynced values. The password is always shared.

### While connecting a helper app

While the connect window is open and nothing is connected yet, both re-lock and auto-lock pause for up to 2 minutes from when it opened, so that you can go to the helper app and back. **For that long, whoever picks up the phone finds the vault open, even with re-lock set to "immediately".** Closing the window or connecting a key ends the pause; leaving again does not restart it.

While a fingerprint or Face ID check, from that window or from the settings before a password change, is waiting on the helper app, an absence of less than a minute does not re-lock.

## Password

- At least 8 printable ASCII characters, so that it can be typed on every synced device (some keyboards, and macOS password fields, cannot type many non-ASCII characters). Passwords of 4 to 7 characters set with an earlier version still work. Every password field can show what you typed.
- Once set, changing it needs the current password or (with that field left empty) a new Touch ID, Windows Hello, fingerprint or Face ID check; having just unlocked is not enough. Connecting a helper app always needs the current password. If the saved password cannot be read, the device check is asked for where there is one.
- Wrong passwords: the first 4 have no delay; then 30 seconds, doubling up to 5 minutes. The count is shared by the lock screen and settings, survives restarts, and returns to zero after the right password or a password change. Inputs under 4 characters or not ASCII are not counted. Biometric unlock is not delayed and does not reset it. Developer tools or clearing app data reset it.
- On a computer, Touch ID or Windows Hello can be turned off in the settings, per vault and device. A new backup password set on another synced device, with that device's authentication, still arrives here through Sync. Their dialogs also accept the Mac login password or the Windows PIN. Turning it off needs a backup password to be set, and changing the switch, either way, needs that password typed (with no password, turning it back on asks nothing). With it off, a forgotten password cannot be replaced with them on that computer. While the saved password cannot be read they are offered anyway. A version up to 0.1.11 does not know the switch and offers them; the switch is on again if Obsidian's local storage is cleared.

## Linux fingerprint (experimental)

**Not tested on real hardware.** On by default, and offered only when `fprintd` is installed and a finger is enrolled for your user account. This is checked when the plugin loads and when you turn the switch on, so restart Obsidian after enrolling. It unlocks only when `fprintd-verify` reports a match. Both programs are looked for only in `/usr/bin`, `/usr/sbin`, `/bin`, `/usr/local/bin` and `/run/current-system/sw/bin`; how they are run is in the [threat model](threat-model.md).

- **Any finger enrolled for your user account opens the vault**, so anyone who can enroll one (for example by knowing your account password) can too. A fingerprint is weaker than your Bitjang password. Readers that cannot tell enrolled fingers apart accept only one of them.
- There is no system dialog. While Obsidian waits (up to 30 seconds), `sudo` and the screen lock cannot use the sensor. Leaving or hiding the window stops the wait.
- On a mismatch, timeout, busy sensor or error, the password form opens.
- Turn it off under **Experimental: fingerprint on Linux** on that computer. If you turned it off in 0.1.4 or earlier, it is on again after updating.
- It does not work in Flatpak or other sandboxes that hide the system programs.

## Startup snippet on Android

The snippet is turned on once per device and vault, when a password is first set or arrives through Sync (using the switch also counts). If you turn it off it stays off, unless your sync service also syncs appearance settings and another device's first turn-on brings it back. It applies from the next start. A missing file is created again when the plugin loads; an existing file with that name is never overwritten, and is what gets turned on.

## Pairing

The helper sends its public key with a freshly drawn number; you pick, out of three, the 6-digit code it shows for them. A key is taken only while the connect window is open and after you pick its code. There is one pick per window, and two different keys connect nothing until you reopen it. Fingerprint or Face ID unlock is turned on only after the helper signs a test message with the matching private key.

**By paste** (a helper older than 1.8, or nothing arrives): use "Paste the public key instead", select "Copy public key" in the app (from 1.9, under "When the connect button doesn't work"), paste it, compare with the app's "Code for pasting by hand" (older apps show one code) and select "They match". The code has only about 20 bits and does not stop a deliberate attack. An older iOS build ignores the "Open" button.

One key per phone, paired separately for each vault. A link can only ask for a signature or open the helper's screen; it cannot create, replace or send a key. If you force-quit Obsidian within a few seconds of pairing, pair again.

## A password that cannot be read, and errors

The last rows of the [threat model](threat-model.md) say when the vault stays locked (a damaged or newer password entry) and when it opens on purpose (a `data.json` that is not valid JSON, or an unexpected error). If you see the notice for the latter, check `data.json` and set the password again. A lock screen already showing keeps the old password if Sync deletes the password data (until Obsidian restarts), and picks up a new one set on another device at once. If Sync brings a password that cannot be read, the screen stays locked, shows the recovery steps and no longer accepts the old password.

## Undocumented Obsidian behavior

Mostly in `src/platform/internals.ts`, `styles.css` and `src/title-guard.ts`; checked for before use and restored on unload.

- `window.electronWindow` / `window.electron.remote.getCurrentWindow().getNativeWindowHandle()`: the owner window of the Windows Hello dialog.
- `app.setting.close()`: closes settings when the lock engages.
- `app.customCss` (`enabledSnippets`, `readSnippets()`, `setCssEnabledStatus()`): the Android snippet switch.
- A wrapper around `window.open` (never blocks the call) and the `isRelayed` flag on forwarded input events: to find settings, plugin browser and pop-out windows.
- Obsidian's start-up snapshot, blanked by `styles.css`; the `mod-loading` class used by the phone snippet.
- `document.title` is forced to `Obsidian` while locked. The cover's styles are inline with `!important` because `styles.css` loads only after `onload`.
- On Android and iOS, the `pause` and `resume` events that Capacitor fires, to notice that the helper app opened or was left.
- On Android the helper's link is opened in a hidden frame: Obsidian 1.16 closes settings on a phone when the page itself starts to navigate.

## Known limitations

- On Android without the startup snippet, the last note can be visible before the plugin loads. Setting "Default file to open" to an empty note helps.
- Putting the computer to sleep or locking its screen does not lock the vault by itself. It locks once the auto-lock time has passed since your last input in Obsidian, and not at all with auto lock off. When you step away, use **Lock now** or lock the computer's screen.
- Another app can open a fingerprint dialog or send an `obsidian://` link that dismisses it. Without a valid signature the vault stays locked.
- On Windows and Linux, where Obsidian draws the window buttons itself, the lock screen has its own minimize and close buttons (tried on Linux, not yet on Windows). Maximize stays covered while locked.
- A pop-out window's title in the task switcher can show a note name for a moment.
- Turning the plugin on or reloading it while a password is set closes an open settings window. Already open plugin or theme browser windows are covered only from your first mouse move or key press in them.
- On macOS, unlocking with the password while the Touch ID dialog is open leaves the dialog; cancel it by hand.
- Older Obsidian installers (for example 1.8.4) can crash the window when plugin files are swapped repeatedly (a runtime bug, reproduced on Linux only). Reinstall the current installer; updating inside the app does not replace it.
