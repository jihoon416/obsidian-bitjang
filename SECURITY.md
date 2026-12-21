# Security policy

## What Bitjang is

A screen lock for an Obsidian vault. It is **not encryption**: notes stay plain files, and anyone who can read the vault folder, disable the plugin, or open developer tools can get past it. Reports that rely only on those facts are known limitations, not vulnerabilities. See "What it does not protect" in the [README](README.md).

## Reporting a vulnerability

Please report privately and do not open a public issue.

- Use GitHub private vulnerability reporting: <https://github.com/jihoon416/obsidian-bitjang/security/advisories/new> (Security tab, Report a vulnerability).

Include the platform and version of Obsidian, the plugin version, the unlock method, and the steps to reproduce. Do not attach real notes.

This is a one-person project. Reports are handled on a best-effort basis; no response time is promised.

## Supported versions

Only the latest release.

## In scope

- A way to open the vault, without the password or a valid biometric result, while the lock screen is showing.
- A way to make the Android or iOS helper app sign without the user's biometrics or, on Android, sign a request for another app; or to pair a key other than the one whose code the user picked, or that the user pasted.
- A way, using only the Obsidian interface of an unlocked vault, to change the password or connect a helper key without the current password or a new device authentication (where the README says one is asked).
- A way past the wrong-password delay that needs neither developer tools nor access to the files or app data.
- A flaw in how the password is hashed or stored (`data.json`).
- Anything that makes the plugin send data off the device. It is meant to use no network.

## Out of scope (known limitations)

- Reading the notes as files, copying the vault or disk, or any attack that needs the files to be encrypted.
- Disabling the plugin by Restricted mode, deleting the plugin folder, developer tools, or editing `data.json`.
- Other plugins, `obsidian://` links, the CLI, widgets, and Local REST API working while the vault is locked.
- Notes visible during Obsidian's start-up before the plugin loads, or in the Android recent-apps preview or iOS app switcher while unlocked.
- Offline guessing of a short or common password from a copied `data.json`, and resetting the wrong-password delay with developer tools, by clearing app data, or by changing the clock (all known).
- Another app that handles `bitjang-helper://` links on the same phone (the README tells users to stop pairing if an app chooser appears). This includes an app that takes the link of the "Open Bitjang for Obsidian" button, poses as the helper and gets its own key paired, after which it can unlock without biometrics. A malicious app imitating the helper is not something a screen lock over unencrypted files sets out to stop.
- On iOS, that any app can open the helper app and that an app can claim the `bitjang-helper` or `obsidian` scheme (see [ios/README.md](ios/README.md)).
- Compromised devices, malware with the user's privileges, and lost or stolen unlocked devices.

The full table is in [docs/threat-model.md](docs/threat-model.md).
