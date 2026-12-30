// The reference language and the fallback. Sentence case; only proper nouns are
// capitalised. A new language is a new file in this folder plus one line in
// ../i18n.ts: it must have every key of this file (the compiler checks).
//
// Glossary shared with the helper app's strings.xml (android/res): "helper app",
// "public key", "confirmation code", "backup password", "vault".
export const en = {
	'cmd.lockNow': 'Lock now',
	'ribbon.lockNow': 'Lock now',

	'lock.checking': 'Checking…',
	'lock.title': 'Locked',
	'lock.minimizeWindow': 'Minimize window',
	'lock.closeWindow': 'Close window',
	'lock.passwordLabel': 'Password',
	'lock.unlock': 'Unlock',
	'lock.reconnect': 'Unlock and reconnect',
	'lock.reconnectNote':
		'If you did not add the fingerprint yourself, first remove it in the phone settings and change your screen lock (PIN). Type your password and tap “Unlock and reconnect”: the connect window and the helper app open. Create a new key in the helper app, tap “Connect with this code”, then tap the same code in the connect window.',
	'lock.forgotSummary': 'Forgot your password?',
	'lock.forgot.device':
		'If Touch ID, Windows Hello, or your fingerprint still works, unlock with it and set a new backup password in the plugin settings, leaving the current password empty.',
	'lock.forgot.otherDevice':
		'You can also set a new one on another device where Touch ID, Windows Hello, or fingerprint unlock works: an unlocked vault alone is not enough there. Sync brings it here.',
	'lock.waitOver': 'You can try again now.',
	'lock.wait': 'Too many wrong passwords. Wait {n} s, then try again.',
	'lock.forgot.folder': 'On a computer, quit Obsidian first, then delete the plugin folder ({path}).',
	'lock.forgot.warning': 'Warning: deleting that folder or its data.json also removes the lock on every device that syncs it.',
	'lock.unreadable.title': 'The saved password cannot be read, so the vault stays locked.',
	'lock.unreadable.why':
		'The plugin data (data.json) is damaged, or it was written by a newer version of Bitjang. There is no password to compare with.',
	'lock.unreadable.intro': 'Ways back in:',
	'lock.unreadable.device':
		'Unlock with Touch ID, Windows Hello, or fingerprint if it is set up on this device, then set a new backup password in the plugin settings.',
	'lock.unreadable.update': 'Update Bitjang on this device to the newest version.',
	'lock.unreadable.file':
		'Quit Obsidian, then restore a good copy of data.json in the plugin folder ({path}), or delete it. Deleting it turns the lock off on every device that syncs it.',
	'lock.unreadable.android':
		"On Android, if the vault is in the Obsidian app's own storage, you cannot edit those files, so fingerprint is the only way in.",
	'lock.nativeDenied': 'Verification did not finish. Try again or use your password.',
	'lock.nativeUnavailable': 'Not available on this device. Enter your password.',
	'lock.checkFailed': 'Something went wrong while checking. Try again.',
	'lock.wrongPassword': 'Incorrect password.',
	'lock.hidePassword': 'Hide password',
	'reveal.show': 'Show typed password',
	'reveal.hide': 'Hide typed password',
	'lock.usePassword': 'Use password',

	'native.touchIdReason': 'Unlock vault',
	'native.helloReason': 'Unlock Obsidian',
	'native.touchIdButton': 'Unlock with Touch ID or Mac password',
	'native.helloButton': 'Unlock with Windows Hello',
	'native.fprintdButton': 'Unlock with fingerprint',
	'native.fprintdWaiting': 'Touch the fingerprint sensor…',
	'native.fprintdDenied': 'The fingerprint was not recognised, or the check timed out or was stopped. Try again or use your password.',
	'native.fprintdBusy':
		'Another program (such as sudo or the screen lock) is using the fingerprint sensor. Try again or use your password.',
	'native.fprintdUnavailable':
		'Fingerprint check (fprintd) is not available on this device, or no fingerprint is enrolled. Enter your password.',

	'notice.setPasswordFirst': 'Bitjang: set a backup password first.',
	'notice.failedOpen': 'Bitjang: unlocked because of an error.',
	'notice.noPasswordYet': 'Bitjang: the lock turns on once you set a backup password in settings.',
	'notice.dataNewer':
		'Bitjang: data.json was written by a newer version of this plugin. Update the plugin. Changes cannot be saved until then.',
	'notice.passwordUnreadable':
		'Bitjang: the saved password cannot be read, so the vault stays locked. The lock screen shows what to do.',
	'notice.saveFailed': 'Could not save. Try again.',
	'notice.saved': 'Saved. The lock is on.',
	'notice.fingerprintOff': 'Bitjang: fingerprint unlock is off. You can uninstall the helper app yourself.',
	'notice.fingerprintOn': 'Bitjang: fingerprint unlock is on for this phone.',

	'settings.status.name': 'Lock status',
	'settings.status.on': 'On. Obsidian asks for authentication when it opens.',
	'settings.status.off': 'Off. The lock turns on once you set a backup password below.',
	'settings.status.newer':
		'Settings cannot be changed: data.json was written by a newer version of Bitjang. Update the plugin.',
	'settings.status.unreadable':
		'On, but the saved password cannot be read (damaged, or written by a newer version). Set a new backup password below, or update the plugin.',
	'settings.autoLock.name': 'Auto lock',
	'settings.autoLock.desc':
		'Locks after Obsidian has had no input for this long. Synced to all devices, unless this device uses its own values (switch above).',
	'settings.autoLock.off': 'Off',
	'settings.autoLock.minutes': '{n} min',
	'settings.relock.name': 'Lock again after leaving the app (phone and tablet)',
	'settings.relock.desc':
		'On a phone or tablet, the vault locks again if you come back after being away from Obsidian for this long. With Off, coming back does not lock it, but auto lock still counts the time away. With both off, it locks only when Obsidian starts again or with Lock now. Does nothing on a computer. Synced to all devices, unless this device uses its own values (switch above). While you connect the fingerprint helper app, this and auto-lock are paused for up to 2 minutes after the connect window opens.',
	'settings.relock.now': 'Immediately',
	'settings.relock.off': 'Off',
	'settings.relock.seconds': '{n} sec',
	'settings.device.name': 'Use different values on this device',
	'settings.device.desc':
		'Auto lock and the lock-again time are synced to all your devices by default (they are saved in data.json). Turn this on to use separate values on this device only. This switch and the values below are saved on this device and are not synced. The password is always shared.',
	'settings.linuxFp.name': 'Experimental: fingerprint on Linux',
	'settings.linuxFp.noProgram': 'Not in use on this computer: fprintd was not found.',
	'settings.linuxFp.noFinger':
		'Not in use on this computer: no fingerprint reader with a finger enrolled for your account was found. Restart Obsidian after enrolling one.',
	'settings.linuxFp.desc':
		'Offers your fingerprint on the lock screen when fprintd is installed and a finger is enrolled. Any finger enrolled for your user account can open the vault, and a fingerprint is a weaker method than your password. While Obsidian waits (up to 30 seconds), sudo and the screen lock cannot use the sensor; leaving the window stops the wait. Untested on real hardware, and not available inside Flatpak. On by default; turn it off if it causes problems. The password always works. This switch is for this device only and is not synced.',
	'settings.touchId.name': 'Unlock with Touch ID (this computer)',
	'settings.touchId.desc':
		'The Touch ID dialog also accepts the Mac login password, so whoever knows that can open the vault. Turn this off to open it with the backup password only. Then a forgotten password cannot be replaced with Touch ID on this computer. To change this, set a backup password and type it first. Saved on this device, not synced.',
	'settings.hello.name': 'Unlock with Windows Hello (this computer)',
	'settings.hello.desc':
		'Windows Hello also accepts the Windows PIN, so whoever knows that can open the vault. Turn this off to open it with the backup password only. Then a forgotten password cannot be replaced with Windows Hello on this computer. To change this, set a backup password and type it first. Saved on this device, not synced.',
	'settings.password.name': 'Backup password',
	'settings.password.desc':
		'Used when Touch ID, Windows Hello, or fingerprint (Android) is not available. The lock turns on only after you set one. With Sync, it also applies to devices that receive the plugin data and have Bitjang turned on. Files are not encrypted.',
	'settings.password.current': 'Current backup password',
	'settings.password.proof':
		'To change it, type the current password, or leave that field empty and confirm with Touch ID, Windows Hello, or fingerprint.',
	'settings.password.new': 'New backup password',
	'settings.password.confirm': 'Confirm new backup password',
	'settings.password.rules':
		'At least {min} characters. Only English letters, numbers, and symbols (ASCII) are allowed, because the same password has to be typeable on every device you sync.',
	'settings.password.androidStorage':
		'Android: if this vault is kept in the Obsidian app\'s own storage, you cannot reset a forgotten password by deleting the plugin folder, and clearing the app\'s data deletes notes that are not synced. Keep the password safe, and set up Sync first.',
	'settings.save': 'Save',
	'settings.fingerprint.name': 'Unlock with fingerprint (this phone)',
	'settings.fingerprint.desc':
		'The fingerprint helper app checks your fingerprint. Set up each phone separately; this is not synced.',
	'settings.connect': 'Connect',
	'settings.turnOff': 'Turn off',
	'startupCss.name': 'Hide notes while Obsidian starts',
	'startupCss.desc':
		'Keeps your last note from showing for a moment while Obsidian starts, with the CSS snippet bitjang-mobile-startup.css. It is turned on once when a password is set, and you can turn it off. Takes effect from the next start.',
	'startupCss.pointer':
		'"{name}" in the Bitjang settings keeps your last note from showing while Obsidian starts.',
	'startupCss.tip':
		'To keep your last note from showing for a moment while Obsidian starts, save the CSS snippet from the README as bitjang-mobile-startup.css in {folder}, then turn it on in Settings > Appearance > CSS snippets.',

	'password.notAscii': 'Use only English letters, numbers, and symbols (ASCII). Other characters may not be typeable on every device.',
	'password.tooShort': 'Enter at least {min} characters.',
	'password.mismatch': 'The two entries do not match.',
	'password.notConfirmed':
		'The check did not finish, so nothing was changed. Try again, or type the current backup password.',
	'password.typeCurrent': 'Type the current backup password first.',
	'password.changedElsewhere': 'The password was changed elsewhere in the meantime, so nothing was saved. Try again.',

	'helper.button': 'Unlock with fingerprint',
	'helper.waiting': 'Waiting for fingerprint…',
	'helper.unfinished': 'Fingerprint check did not finish. Press the button again or enter your password.',
	'helper.notOpened': 'The helper app did not open. Check that it is installed, or enter your password.',
	'helper.notOpenedShort': 'The helper app did not open. Check that it is installed.',
	'helper.retryPair': 'Fingerprint check did not finish. Select "They match" to try again.',
	'helper.err.cancel': 'Fingerprint check cancelled. Press the button again or enter your password.',
	'helper.err.lockout': 'Too many wrong fingerprints, so fingerprint is unavailable for a while. Enter your password.',
	'helper.err.none_enrolled': 'No fingerprint is enrolled on this phone. Enter your password.',
	'helper.err.no_key':
		'The helper app has no key. Open the app and create one, then unlock with your password and turn fingerprint off and on again in settings.',
	'helper.err.key_invalidated':
		'A new fingerprint was added, so the key can no longer be used. Use “Unlock and reconnect” on the lock screen, or turn fingerprint unlock off in settings and connect again. Create a new key in the helper app.',
	'helper.err.version': 'The helper app and the plugin versions do not match. Update both, then enter your password.',
	'helper.err.unsupported': 'The helper app could not sign. Enter your password.',
	'helper.err.bad_answer':
		"The helper app's signature is not valid. Unlock with your password and turn fingerprint off and on again in settings.",
	'helper.modal.title': 'Set up fingerprint unlock',
	'helper.modal.intro':
		'The helper app is a separate Android app that checks your fingerprint and signs the result. This plugin does not download or install it.',
	'helper.modal.how': 'Open the helper app, with the button below or from your home screen, note the 6-digit code it shows and tap "Connect with this code". Then tap the same code here.',
	'helper.modal.codes': 'Codes to choose from',
	'helper.modal.open': 'Open Bitjang for Obsidian',
	'helper.modal.openHint': 'If the button opens nothing, open the app from your home screen (the button needs helper app 1.8 or later).',
	'helper.modal.received': 'A key arrived. Tap the code that the helper app shows. If it is not here, tap "None of these".',
	'helper.modal.codeNone': 'None of these',
	'helper.modal.codeWrong': 'Nothing was connected. To try again, close this dialog and open it again.',
	'helper.modal.conflict': 'Two different keys arrived, so nothing was connected. Close this dialog and open it again to start over. If it happens again, remove other apps that may send these links.',
	'helper.modal.noDialog': 'Bitjang: nothing was connected. Open "Connect" in Bitjang settings, then tap "Connect with this code" in the helper app again.',
	'helper.modal.retry': 'Try again',
	'helper.modal.offerRetry': 'Fingerprint check did not finish. Select "Try again".',
	'helper.modal.getApp': 'Get the helper app (GitHub releases)',
	'helper.modal.paste': 'Paste the public key instead',
	'helper.modal.pasteHow': 'If the app has no "Connect with this code" button or nothing happens here: select "Copy public key" in the app (in newer versions, under "When the connect button doesn\'t work"), paste it below and check that the code matches.',
	'helper.modal.chooser':
		'If an app chooser appears while setting up or testing, stop and remove the other app that handles bitjang-helper links.',
	'helper.modal.lockoutWarning': 'Too many wrong fingerprints can lock the phone itself.',
	'helper.modal.keyLabel': 'Public key',
	'helper.modal.keyPlaceholder': 'Paste the public key',
	'helper.modal.showCode': 'Show confirmation code',
	'helper.modal.notAKey': 'That is not a public key. Copy it again from the helper app and paste it.',
	'helper.modal.codeQuestion': 'Confirmation code {code}. Is it the same as the code in the helper app?',
	'helper.modal.same': 'They match',
	'helper.modal.different': 'They differ',
	'helper.modal.notPaired': 'Not connected. Copy the public key again from the helper app.',

	// The same texts on iOS (platform-text.ts).
	'lock.reconnectNote.ios':
		'If you did not change Face ID or Touch ID yourself, first check them in iOS Settings and change your passcode. Type your password and tap “Unlock and reconnect”: the connect window and the helper app open. Create a new key in the helper app, tap “Connect with this code”, then tap the same code in the connect window.',
	'lock.forgot.device.ios': 'If Face ID or Touch ID still works, unlock with it and set a new backup password in the plugin settings, leaving the current password empty.',
	'settings.password.proof.ios': 'To change it, type the current password, or leave that field empty and confirm with Face ID or Touch ID.',
	'lock.unreadable.device.ios': 'Unlock with Face ID or Touch ID if it is set up on this device, then set a new backup password in the plugin settings.',
	'notice.fingerprintOff.ios': 'Bitjang: Face ID unlock is off. You can delete the helper app yourself.',
	'notice.fingerprintOn.ios': 'Bitjang: Face ID unlock is on for this device.',
	'settings.relock.desc.ios': 'On a phone or tablet, the vault locks again if you come back after being away from Obsidian for this long. With Off, coming back does not lock it, but auto lock still counts the time away. With both off, it locks only when Obsidian starts again or with Lock now. Does nothing on a computer. Synced to all devices, unless this device uses its own values (switch above). While you connect the helper app, this and auto-lock are paused for up to 2 minutes after the connect window opens.',
	'settings.password.desc.ios': 'Used when Face ID, Touch ID, Windows Hello, or fingerprint is not available. The lock turns on only after you set one. With Sync, it also applies to devices that receive the plugin data and have Bitjang turned on. Files are not encrypted.',
	'settings.fingerprint.name.ios': 'Unlock with Face ID or Touch ID (this device)',
	'settings.fingerprint.desc.ios': 'A helper app that you build yourself checks your face or fingerprint. Set up each device separately; this is not synced.',
	'helper.button.ios': 'Unlock with Face ID',
	'helper.waiting.ios': 'Waiting for Face ID…',
	'helper.unfinished.ios': 'Face ID check did not finish. Press the button again or enter your password.',
	'helper.notOpened.ios': 'The helper app did not open. Check that it is installed and still opens (a build signed with a free Apple ID stops after 7 days), or enter your password.',
	'helper.notOpenedShort.ios': 'The helper app did not open. Check that it is installed and opens.',
	'helper.retryPair.ios': 'Face ID check did not finish. Select "They match" to try again.',
	'helper.err.cancel.ios': 'Face ID check cancelled. Press the button again or enter your password.',
	'helper.err.lockout.ios': 'Face ID or Touch ID is turned off after too many attempts. Lock the device and enter its passcode, or enter your password here.',
	'helper.err.none_enrolled.ios': 'Face ID or Touch ID is not set up on this device. Enter your password.',
	'helper.err.no_key.ios': 'The helper app has no key. Open the app and create one, then unlock with your password and turn Face ID unlock off and on again in settings.',
	'helper.err.key_invalidated.ios': 'Face ID or Touch ID was set up again or changed, so the key can no longer be used. Use “Unlock and reconnect” on the lock screen, or turn Face ID unlock off in settings and connect again. Create a new key in the helper app.',
	'helper.err.unsupported.ios': 'The helper app could not sign. Check that it may use Face ID, or enter your password.',
	'helper.modal.title.ios': 'Set up Face ID unlock',
	'helper.modal.intro.ios': 'The helper app is a separate iOS app that checks your face or fingerprint and signs the result. It is not on the App Store: you build it on a Mac with Xcode. This plugin does not download or install it.',
	'helper.modal.offerRetry.ios': 'Face ID check did not finish. Select "Try again".',
	'helper.modal.how.ios': 'Open the helper app, with the button below or from your home screen, note the 6-digit code it shows and tap "Connect with this code". Then tap the same code here.',
	'helper.modal.getApp.ios': 'How to build and install the helper app (needs a Mac)',
	'helper.modal.chooser.ios': 'iOS does not say which app receives a link and cannot ask you. Install no other app that handles bitjang-helper links, and never type your password into the helper app.',
	'helper.modal.lockoutWarning.ios': 'After several failed attempts iOS turns Face ID or Touch ID off until you enter the device passcode.',
} as const;

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;
