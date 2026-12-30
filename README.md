# Bitjang

<p align="center"><img src="assets/bitjang-hero.png" width="160" alt="Bitjang icon: a purple Korean gate with a tiled roof, a bar across its two doors and two turtle-shaped bar holders"></p>

Open Obsidian with Touch ID, Windows Hello, or your Android fingerprint. A screen lock, not encryption.

Bitjang (빗장, "door bar") asks for your device's biometrics, or a backup password, when you open an Obsidian vault. It locks the whole vault window, not individual notes.

**It is a screen lock, not encryption.** It covers the Obsidian window so that someone looking at your screen cannot read your notes. It does not encrypt files: anyone who can open the vault folder with another program can read them.

Unofficial software. Not affiliated with, endorsed by, or sponsored by Obsidian.

[Korean / 한국어](README.ko.md) · [Details](docs/details.md) · [Threat model](docs/threat-model.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md)

> Status: an early (0.x) public release, written for one person's vaults. It is listed in the [Obsidian community directory](https://community.obsidian.md/plugins/bitjang).
> Source and releases: <https://github.com/jihoon416/obsidian-bitjang>.

## Platform status

The maintainer checks released versions on real Windows, macOS, iOS and Android devices. **Linux is not checked on a real device.** Of the new helper app screens of 0.1.8, the maintainer has seen the Android key-ready screen, the paste fallback and the discard-key confirmation on a real phone; connecting from the key-ready screen and unlocking with the fingerprint were confirmed there with 0.1.14. The iOS ones have been tried only on a simulator so far.

| Platform | Unlock methods | Real-device checks |
|---|---|---|
| macOS | Touch ID (the dialog also accepts the Mac login password; can be turned off), password | Each release. |
| Windows 11 | Windows Hello (the dialog also accepts the Windows PIN; can be turned off), password | Each release. |
| Android | Fingerprint through a [helper app](#android-fingerprint) (optional), password | Each release. |
| Linux | Password; fingerprint through fprintd (experimental, on by default when a finger is enrolled) | **None.** Automated container tests only; **the fingerprint option has never run on real hardware.** |
| iOS | Face ID or Touch ID through a [helper app you build yourself](#ios-face-id), password | On an iPhone. Not iPads or Touch ID. |

Requires Obsidian 1.13.0 or later; the Android helper app requires Android 11 or later.

## What it protects and what it does not

It protects against a person at your computer or holding your phone while the vault is locked, who tries to read it on the screen or with the keyboard, mouse or touch screen: every Obsidian window is covered, the interface is disabled, and shortcuts do not work.

### What it does not protect

| Case | Protected? | |
|---|---|---|
| Reading the files with another program, or copying the vault or disk | No | Use FileVault, BitLocker, or an encryption plugin. |
| Someone who can turn off or remove the plugin | No | Restricted mode, deleting the plugin folder, developer tools, editing `data.json`. |
| Other plugins, `obsidian://` links, the CLI, widgets, Quick Settings tiles, Local REST API | No | They keep working while locked: a link or a tile can still create a note. The setup screen of Obsidian's Quick capture tile (Android) also lists folder and note names. |
| Obsidian's start-up, before the plugin loads | Partly | See [Hide notes while Obsidian starts](#hide-notes-while-obsidian-starts). |
| Android recent apps, iOS app switcher, while unlocked | No | The note is visible in the preview. |
| Someone with your Sync account or `data.json` | No | The password hash can be attacked offline; short or common passwords are weak. |
| Password guessing at the lock screen | Slowed | A wait after 4 wrong tries, up to 5 minutes. No permanent lockout. |
| The native bars, menus, dialogs and notices of Obsidian 1.16 on phones (on by default) | Partly | They are hidden, closed or kept under the lock screen; checked on an iPhone, an Android phone and an Android emulator. On Android the bars can still appear for a moment while Obsidian starts. This relies on undocumented behaviour, so an Obsidian update can break it. **Update if you have Bitjang 0.1.10 or earlier: it can be bypassed here.** |

More cases, including malicious apps on a phone, are in the [threat model](docs/threat-model.md); smaller gaps are in [Known limitations](docs/details.md#known-limitations).

**Two cases leave the vault open on purpose:** if `data.json` is not valid JSON (for example, half synced), or if the plugin hits an unexpected error, it shows a notice and does not lock, because a lock that cannot be opened would be worse. If the plugin does not run at all, there is no lock and no notice. After updating Obsidian or the plugin, check that the lock screen appears.

## Install

Each vault and each device is set up separately. Try it first in a test vault without Sync.

1. In Obsidian, open Settings → Community plugins and turn off Restricted mode.
2. Select **Browse**, search for **Bitjang**, then install and enable it. A newly listed plugin can take up to 24 hours to show up in the app; until it does, install by hand (below).
3. Open the Bitjang settings and set a password of at least 8 printable ASCII characters. The vault is not locked until you do. (Older passwords of 4 to 7 characters still work.)

**By hand instead:**

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/jihoon416/obsidian-bitjang/releases/latest) ([how to verify them](docs/details.md#verify-a-download)).
2. Copy them to `<vault>/<config folder>/plugins/bitjang/` (the config folder is usually `.obsidian`).
3. In Obsidian, open Settings → Community plugins, turn off Restricted mode, and turn on **Bitjang**. Then set the password as in step 3 above.

On a phone or tablet the config folder is hidden and may be hard to reach: copy the files on a computer and let [Obsidian Sync](#obsidian-sync-and-other-devices) carry the plugin over. Copying them on a phone has not been tried.

**Update:** in Obsidian, open Settings → Community plugins, select **Check for updates** and update Bitjang. To update by hand, replace the three files and keep `data.json`. Either way, then close Obsidian completely, reopen it and check that the lock screen appears. Update the helper app from the source you installed it from.

## Using it

- **Unlock.** On macOS and Windows the biometric dialog opens when Obsidian starts; if it does not finish, use the button on the lock screen. The password is under "Use password". On a computer where you turned Touch ID or Windows Hello off, only the password is asked.
- **Auto-lock** after no input for 10 minutes (changeable, or off). **Lock now** is the lock icon in the left ribbon, or the **Lock now** command.
- **Phones and tablets** also lock again after 1 minute in the background (changeable, from immediately to 5 minutes, or off). While you connect a helper app, locking pauses for [up to 2 minutes](docs/details.md#while-connecting-a-helper-app).
- **Changing the password** needs the current password or a new biometric check.
- **Wrong passwords** cause a wait from the 5th on. Biometric unlock is not delayed.

[Details](docs/details.md) covers per-device values, the Linux fingerprint and more.

### Hide notes while Obsidian starts

- **Desktop:** automatic (the first start after installing a new version may still show the old screen once).
- **Android:** the plugin creates the CSS snippet below and turns it on once when a password is set; turn it off in the Bitjang settings.
- **iOS:** copy [`bitjang-mobile-startup.css`](bitjang-mobile-startup.css) to `<vault>/<config folder>/snippets/` and turn it on in Settings, Appearance, CSS snippets.

This depends on undocumented Obsidian behavior and can break with an update.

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

A plugin cannot call Android biometrics, so a small helper app, **Bitjang for Obsidian** (`io.github.jihoon416.bitjang`, source in `android/`), checks the fingerprint and signs the request. It is optional. **The plugin never downloads or installs it.** It has one permission, `USE_BIOMETRIC`, and no internet access. Only fingerprints that Android classifies as strong biometrics work: not face-only unlock or the device PIN.

### 1. Get the app

Not yet publicly on Google Play (only as a closed test) or on F-Droid. Take the APK from the [GitHub releases](https://github.com/jihoon416/obsidian-bitjang/releases) and [check its signing certificate](docs/details.md#verify-a-download). An app from another source may be signed differently: uninstall, then pair again.

### 2. Install the APK

Open the APK on the phone and allow installs from that source, or run `adb install -r bitjang-helper.apk` and then **turn USB debugging off** (left on, a computer can drive Obsidian and remove the lock). On Samsung, turn Auto Blocker off to install or update, then on again. With a Secure Folder, install it next to Obsidian. The release APK's package name and signing key are registered for Google's [Android developer verification](https://developer.android.com/developer-verification). Google says the install experience of registered apps stays the same, so verification should add no steps.

### 3. Pair it with Obsidian

1. Register a fingerprint on the phone and set the plugin password.
2. In the Bitjang settings, at "Unlock with fingerprint (this phone)", type the password and press "Connect".
3. Open the helper app ("Open Bitjang for Obsidian" or from the app list; "Create key" the first time), note the 6-digit code and select "Connect with this code".
4. In Obsidian, tap the same code among the three, or "None of these" if it is not there. Then touch the sensor once.

Finish within 2 minutes of opening the connect window, or unlock and start again. If nothing arrives, or with a helper older than 1.8, see [pairing by paste](docs/details.md#pairing).

> **If an app chooser appears, stop**: another app handles `bitjang-helper` links. Remove it and pair again. The plugin cannot prove that the helper is genuine or detect an imitation, so install it only from a source you trust. An app imitating it could catch the "Open" button and, if you pick its code, unlock without your fingerprint; to avoid that, open the helper from the app list. ([threat model](docs/threat-model.md))

**Afterwards:** several wrong fingerprints can lock the phone itself. A newly enrolled fingerprint, or clearing or reinstalling the helper, ends the key: see [Recovery](#recovery). After a new fingerprint, the lock screen offers **Unlock and reconnect**. The plugin cannot revoke the key of a lost phone; use the phone's remote wipe and change the password.

## iOS Face ID

The helper app is not on the App Store or attached to releases: you [build it](ios/README.md#build-and-install) on a Mac with Xcode and your Apple ID. With a free Apple ID it stops opening after 7 days and must be installed again; your password keeps working. Needs plugin 0.1.5 or later (0.1.6 to connect by code).

Then connect as on Android: in the Bitjang settings, "Unlock with Face ID or Touch ID (this device)".

**Before using it, know this:** iOS shows no app chooser, so a malicious app that imitates the helper and gets paired can unlock without Face ID, and it is unknown whether adding a Face ID alternate appearance ends the key. The real helper never asks for a password. [More](ios/README.md#security-and-what-ios-does-not-allow).

## Obsidian Sync and other devices

What Sync carries is chosen per device, so set it under Settings, Sync on **each device**.

- **Installed community plugin list:** on. It carries the plugin files and the password hash (`data.json`).
- **Active community plugin list:** off is recommended, or disabling the plugin on one device disables it on all. Enable it by hand on each device.

Then restart Obsidian. A new device is not locked until it has synced and you have turned the plugin on. With a second lock plugin, the vault is locked twice.

## Recovery

| Situation | What to do |
|---|---|
| Forgot the password, and biometric unlock works on this device (including Linux) | Unlock with it, then set a new password, leaving the current one empty. |
| Forgot the password, computer without it (or with it turned off in the settings) | Delete `<config folder>/plugins/bitjang/data.json` (warning below). |
| Forgot the password, phone without it | Set a new one on a device with biometric unlock (or on a computer after deleting `data.json`); Sync carries it to the lock screen. |
| "The saved password cannot be read" | `data.json` is damaged or from a newer version, and **the vault stays locked on purpose**. Unlock with biometrics and set a new password, update the plugin, or quit Obsidian and restore or delete `data.json`. |
| A new fingerprint or Face ID change ended the key | Remove any fingerprint you do not know. On the lock screen, type the password, tap **Unlock and reconnect**, create a new key in the helper app and connect. If the button is not there (for example after closing the connect window), turn the unlock off in the settings, if it is on, and connect again. |
| The helper app was cleared or reinstalled | Create a new key in the helper app, unlock with your password, then turn the unlock off and connect again in the settings. |
| The iOS helper stopped opening (7 days) | Unlock with your password and [install it again over the old app](ios/README.md#after-7-days-and-when-you-have-to-pair-again). |
| Android, none of the above | Vault in shared storage: delete the plugin folder with a file manager. **Vault in the Obsidian app's private storage: only clearing the app's data works, and unsynced notes are lost.** |
| The plugin is broken on a computer | Quit Obsidian and delete the `plugins/bitjang` folder. |

**Warning: deleting `data.json` removes the lock on every device that syncs it**, until you set a new password.

## Disclosures

As required by the Obsidian developer policies.

- **Network:** none, in the plugin and the helper apps. No telemetry, ads, account or payment. The connect window on a phone and the helper apps have links to github.com that open in your browser only if you select them.
- **Files outside the vault:** the plugin reads the contents of none and writes none. On Linux it checks the type, owner and permissions of `fprintd-list` and `fprintd-verify` before running them. On Windows, PowerShell may create temporary files while compiling the Windows Hello code.
- **Files in the config folder:** its `data.json`; on Android also `snippets/bitjang-mobile-startup.css` (never overwritten), whose turning on Obsidian records in `appearance.json`.
- **Programs it runs:** on Windows, `powershell.exe` with a fixed script (`src/platform/hello-script.ts`) for Windows Hello, passing a copy of Obsidian's environment variables, the window handle and the dialog text; no user input goes on the command line. On Linux, unless the fingerprint switch is off, `fprintd-list` (with your user name as its argument) and `fprintd-verify -f any`, from fixed system paths, without a shell ([details](docs/threat-model.md)).
- **Desktop-only code:** `isDesktopOnly` is `false` because the phone helpers need mobile. Node and Electron calls (`child_process`, `fs`, `os`, and Touch ID through `window.electron.remote`) run only after a desktop platform check.
- **Undocumented Obsidian behavior:** used for the window handle, closing settings, finding new windows, the start-up screen, the window title and the snippet switch ([list](docs/details.md#undocumented-obsidian-behavior)).
- **Stored data:** a salted PBKDF2 hash of the password and settings in `data.json`, device-only values in local storage, and a private key in the helper app ([PRIVACY.md](PRIVACY.md)).
- **Helper apps:** separate, installed by you, never downloaded by the plugin.
- **Obfuscation:** none; `main.js` is minified by the build.

## Uninstall

1. In the Bitjang settings, turn off fingerprint or Face ID unlock and **Hide notes while Obsidian starts**.
2. Disable and delete the plugin (or delete `plugins/bitjang`).
3. Delete `snippets/bitjang-mobile-startup.css` in the config folder, if there; Sync may have carried it to other devices.
4. Uninstall the helper app.

Harmless local storage values remain. Uninstalling the Android helper should delete its key (standard behavior, not separately checked); whether iOS removes the helper's Keychain record with the app has not been checked.

## Development

Node 26 (the LTS release CI uses) and [pnpm](https://pnpm.io/installation); see [CONTRIBUTING.md](CONTRIBUTING.md).

```sh
pnpm install --frozen-lockfile
pnpm run lint
pnpm test
pnpm run build
```

The Android helper is built with `android/build.sh`. Protocol: `src/helper-companion.ts`.

## Who wrote this

Bitjang (code, documents, and icon) was made with generative AI.

## License

MIT, see `LICENSE`. The Windows Hello code is adapted from [Fingerprint Lock](https://github.com/alexpazzy/obsidian-fingerprint) by Alex Paz (MIT); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
