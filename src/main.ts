import { getLanguage, Notice, Platform, Plugin } from 'obsidian';
import startupCss from '../bitjang-mobile-startup.css';
import { DataStore } from './data-store.ts';
import { DeviceAuth } from './device-auth.ts';
import { companion } from './helper-companion.ts';
import { setLocale, t } from './i18n.ts';
import { LockScreen } from './lock-screen.ts';
import {
	countAttempt,
	DEFAULT_AUTO_LOCK_MINUTES,
	DEFAULT_RELOCK_GRACE_SECONDS,
	delayLeftMs,
	deviceAuthAllowed,
	deviceAuthSwitchFrom,
	deviceAuthSwitchToStore,
	deviceSwitchProof,
	effectiveTimes,
	hashPassword,
	isIdleExpired,
	isLockOn,
	isNewerData,
	needsSettingsWording,
	parseData,
	parseDeviceTimes,
	proofNeeded,
	readAttempts,
	rebaseAttempts,
	selfTest,
	shouldRelock,
	suspendsRelock,
	verifyPassword,
	type DataChange,
	type DeviceTimes,
	type PluginData,
	type ProvenPassword,
	type SaveResult,
} from './logic.ts';
import { getNativeAuth, probeLinuxFingerprint, type NativeAuth } from './native-auth.ts';
import { PhoneHelper } from './phone-helper.ts';
import { linuxFingerprintFrom, linuxFingerprintToStore, type FprintdState } from './platform/fprintd.ts';
import { closeSettings, dismissNativeSurfaces, holdNativeNotices, snippetSwitch, wrapWindowOpen } from './platform/internals.ts';
import { BitjangSettingTab } from './settings.ts';
import { createStartupSnippet, StartupSnippet } from './startup-snippet.ts';

const INFLIGHT_KEY = 'bitjang-inflight';
// `saveLocalStorage` keys: per vault and per device, never synced, kept over restarts.
const DEVICE_TIMES_KEY = 'bitjang-device-times';
const LINUX_FINGERPRINT_KEY = 'bitjang-linux-fingerprint';
const STARTUP_DECIDED_KEY = 'bitjang-startup-css-done';
const ATTEMPTS_KEY = 'bitjang-attempts';
const DEVICE_AUTH_KEY = 'bitjang-device-auth';
// styles.css blanks Obsidian's start-up snapshot while this class is on the body.
const PRIVATE_CLASS = 'bitjang-private';
const IDLE_CHECK_MS = 5_000;
// Capacitor opens another app only while this one is active, which on iOS comes a
// little after the page is visible again; a call made too early is dropped.
const IOS_AUTO_CALL_DELAY_MS = 600;
const INPUT_EVENTS = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart'] as const;

/** The outcome of `proveOwner`; `relocked`: the answer came too late and is dropped. */
export type Ownership =
	| { proof: ProvenPassword }
	| { error: 'wrong' | 'type-password' | 'relocked' | 'failed' }
	| { error: 'wait'; waitMs: number }
	| { error: 'device'; message: string };

export default class BitjangPlugin extends Plugin {
	data: PluginData = {
		password: null,
		passwordUnreadable: false,
		autoLockMinutes: DEFAULT_AUTO_LOCK_MINUTES,
		relockGraceSeconds: DEFAULT_RELOCK_GRACE_SECONDS,
	};
	/** Values of this device only; used when `enabled`. */
	deviceTimes: DeviceTimes = parseDeviceTimes(null);
	/** macOS and Windows, this device only: Touch ID or Windows Hello. On unless turned off here. */
	deviceAuthSwitch = true;
	/** Experimental, Linux only, this device only. On unless turned off here. */
	linuxFingerprint = true;
	/** Linux: what the last look found; null before it, and while the switch is off. */
	fingerprintState: FprintdState | null = null;
	/** Linux: the latest look for a reader and a finger; never rejects. */
	private fingerprintProbe: Promise<void> | null = null;
	private probeCount = 0;
	/** After this, a late answer about the fingerprint no longer prompts by itself. */
	private unlockedOnce = false;
	private lastInput = Date.now();
	/** True once the password can be checked on this device. */
	private armed = false;
	private readonly watched = new WeakMap<Document, (event: Event) => void>();
	private screen!: LockScreen;
	private native: NativeAuth | null = null;
	private deviceAuth!: DeviceAuth;
	/** Null except in the Android and iOS apps. */
	helper: PhoneHelper | null = null;
	private ready: Promise<void> = Promise.resolve();
	private hiddenAt: number | null = null;
	private disposed = false;
	/** The settings are asking for the current password or the device's dialog. */
	private proving = false;
	/** data.json was written by a newer version: this one reads it but never writes it. */
	private newerData = false;
	/** Kept so its status line can be redrawn once data.json has been read. */
	private settingTab: BitjangSettingTab | null = null;
	/** The phone start-up snippet; used in the Android app only. */
	readonly startupSnippet = new StartupSnippet({
		create: async () => {
			const { adapter, configDir } = this.app.vault;
			if (await createStartupSnippet(adapter, configDir, startupCss)) await snippetSwitch(this.app)?.reload();
		},
		snippets: () => snippetSwitch(this.app),
		isDecided: () => this.app.loadLocalStorage(STARTUP_DECIDED_KEY) === true,
		setDecided: () => this.app.saveLocalStorage(STARTUP_DECIDED_KEY, true),
	});
	/** The latest automatic turning on of the snippet; never rejects. */
	private snippetTurnedOn: Promise<void> = Promise.resolve();
	/** Every write of data.json goes through here, one at a time. */
	private readonly store = new DataStore(
		{ load: () => this.loadData() as Promise<unknown>, save: (data) => this.saveData(data) },
		() => this.lockOn,
	);

	// Not async: nothing may be awaited before the cover is up, and Obsidian
	// offers to disable a plugin whose `onload` takes more than 3 seconds.
	onload(): void {
		// First, so that every text of the cover is in the right language. Never
		// throws: whatever goes wrong here leaves English, and the lock unaffected.
		try {
			setLocale(getLanguage());
		} catch (error) {
			console.error('Bitjang: could not read the app language', error);
		}
		try {
			this.deviceTimes = parseDeviceTimes(this.app.loadLocalStorage(DEVICE_TIMES_KEY));
			this.linuxFingerprint = linuxFingerprintFrom(this.app.loadLocalStorage(LINUX_FINGERPRINT_KEY));
			this.deviceAuthSwitch = deviceAuthSwitchFrom(this.app.loadLocalStorage(DEVICE_AUTH_KEY));
		} catch (error) {
			console.error('Bitjang: could not read the settings of this device', error);
		}
		this.deviceAuth = new DeviceAuth(window, {
			isSet: () => this.app.loadLocalStorage(INFLIGHT_KEY) !== null,
			set: (on) => this.app.saveLocalStorage(INFLIGHT_KEY, on ? { at: Date.now() } : null),
		});
		this.screen = new LockScreen({
			app: this.app,
			verify: (password) => this.tryPassword(password),
			documents: () => this.workspaceDocuments(),
			passwordAccepted: () => this.deviceAuth.passwordAccepted(),
			unlocked: () => {
				this.unlockedOnce = true;
				this.lastInput = Date.now();
			},
			windowFocused: (win) => this.deviceAuth.focused(win, (target) => void this.screen.runNative(target)),
			pluginFolder: () => this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`,
			passwordUnreadable: () => this.data.passwordUnreadable,
			dismissNative: (documents) => this.closeNative(documents),
			holdNativeNotices: () => holdNativeNotices(this.app),
		});
		this.disposed = false;
		this.native = null;
		this.unlockedOnce = false;
		// Settings and the plugin browser emit no window-open event. Wrapped before
		// the lock screen wraps the same function, so that each can undo its own.
		this.register(
			wrapWindowOpen((win) => {
				this.watchInput(win.document);
				// Obsidian on phones writes the new page only after `open` returned,
				// which removes the listeners just added.
				window.queueMicrotask(() => this.watchInput(win.document));
			}),
		);
		// On until `boot` finds that there is no password.
		this.app.workspace.containerEl.doc.body.classList.add(PRIVATE_CLASS);
		this.register(() => this.app.workspace.containerEl.doc.body.classList.remove(PRIVATE_CLASS));
		this.register(() => {
			this.disposed = true;
			this.fingerprintProbe = null;
			this.native?.cancel();
			this.screen.unlock();
		});

		try {
			this.screen.lock();
		} catch (error) {
			this.failOpen(error);
		}
		// Right after the cover: whatever fails below, the password keeps working.
		this.ready = this.boot();

		try {
			if (Platform.isAndroidApp || Platform.isIosApp) {
				this.helper = new PhoneHelper(this.app, companion);
				this.helper.register(this, () => {
					// Before the test of a new key has passed, a signature opens nothing.
					if (this.helper?.enabled) this.screen.unlock();
				});
				if (this.helper.enabled) this.setHelperNative();
			} else {
				this.setDesktopNative();
			}
		} catch (error) {
			console.error('Bitjang: device authentication is not available', error);
		}
		// Added in the Android app only. By its code Obsidian 1.16.2 draws the last
		// note on the iPhone too (not checked on a device); there the README gives
		// the steps to add the snippet by hand. Not awaited.
		if (Platform.isAndroidApp) {
			this.startupSnippet.create().catch((error: unknown) => {
				console.error('Bitjang: could not add the start-up snippet', error);
			});
		}
		try {
			this.registerFeatures();
		} catch (error) {
			console.error('Bitjang: could not finish loading', error);
		}
	}

	private registerFeatures(): void {
		this.settingTab = new BitjangSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);
		// Obsidian does not promise `onunload` when it quits: end a waiting program.
		if (Platform.isLinux && Platform.isDesktopApp) {
			this.registerEvent(this.app.workspace.on('quit', () => this.native?.cancel()));
		}
		this.addCommand({ id: 'lock-now', name: t('cmd.lockNow'), callback: () => this.lockNow(true) });
		this.addRibbonIcon('lock', t('ribbon.lockNow'), () => this.lockNow(true));
		this.lastInput = Date.now();
		this.watchInput(this.app.workspace.containerEl.doc);
		// Timers stop during sleep: check as soon as the app is back.
		this.registerDomEvent(window, 'focus', () => void this.checkIdle());
		this.registerDomEvent(this.app.workspace.containerEl.doc, 'visibilitychange', () => void this.checkIdle());
		this.registerInterval(window.setInterval(() => this.checkIdle(), IDLE_CHECK_MS));
		this.registerEvent(
			this.app.workspace.on('window-open', (_, win) => {
				this.screen.tryCover(win.document);
				this.watchInput(win.document);
			}),
		);
		this.registerEvent(this.app.workspace.on('window-close', (_, win) => this.screen.uncover(win.document)));
		this.app.workspace.onLayoutReady(() => {
			if (this.disposed) return;
			for (const doc of this.workspaceDocuments()) {
				this.screen.tryCover(doc);
				this.watchInput(doc);
			}
		});
		if (Platform.isMobile) {
			const doc = this.app.workspace.containerEl.doc;
			this.registerDomEvent(doc, 'visibilitychange', () => {
				if (doc.visibilityState === 'hidden') this.onBackground();
				else this.onForeground();
			});
			this.registerDomEvent(window, 'pagehide', () => this.onBackground());
			this.registerDomEvent(window, 'pageshow', () => this.onForeground());
		}
	}

	/**
	 * Phones, while locked. Not before the password is known to be set: without one,
	 * the user needs the settings (and may be turning the plugin on in them right now).
	 */
	private closeNative(documents: Iterable<Document>): void {
		if (this.armed && this.lockOn) dismissNativeSurfaces(this.app, documents);
	}

	private watchInput(doc: Document): void {
		const watching = this.watched.get(doc);
		if (watching) {
			// A page written anew has lost its listeners. Adding one that is still
			// there does nothing.
			for (const type of INPUT_EVENTS) doc.addEventListener(type, watching, { capture: true });
			doc.defaultView?.addEventListener('keydown', watching, { capture: true });
			return;
		}
		const onInput = (event: Event) => {
			// Checked before the clock is reset: the first input after a sleep must not
			// keep the screen open, and must not reach the note either.
			if (this.checkIdle()) {
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			this.lastInput = Date.now();
		};
		this.watched.set(doc, onInput);
		for (const type of INPUT_EVENTS) this.registerDomEvent(doc, type, onInput, { capture: true });
		// Obsidian's hotkeys stop at the window, before the document listener above.
		if (doc.defaultView) this.registerDomEvent(doc.defaultView, 'keydown', onInput, { capture: true });
	}

	/** True if this call locked the screen. */
	private checkIdle(): boolean {
		// In the background on a phone the relock on return decides, which also asks
		// for the fingerprint; locking here first would suppress that.
		if (this.hiddenAt !== null) return false;
		// The connect dialog: the key is being brought over from the helper app.
		if (this.helper?.holdsLock(Date.now())) return false;
		if (!isIdleExpired(this.lastInput, Date.now(), this.times.autoLockMinutes)) return false;
		return this.lockNow(false);
	}

	/** Locks without opening the device's dialog: that waits for its button. */
	private lockNow(byCommand: boolean): boolean {
		if (this.disposed || !this.armed || this.screen.locked) return false;
		if (!this.lockOn) {
			if (byCommand) new Notice(t('notice.setPasswordFirst'));
			return false;
		}
		try {
			this.deviceAuth.stopWaiting();
			this.screen.lock();
			closeSettings(this.app);
			this.helper?.closeSetup();
			return true;
		} catch (error) {
			this.failOpen(error);
			return false;
		}
	}

	/** Desktop: the device's own dialog, if there is one. */
	private setDesktopNative(): void {
		if (Platform.isLinux && Platform.isDesktopApp) {
			this.fingerprintProbe = this.lookForFingerprint();
			return;
		}
		this.applyDesktopNative();
	}

	private applyDesktopNative(): void {
		const native = getNativeAuth({ linuxFingerprint: this.linuxFingerprint && this.fingerprintState === 'ready' });
		// Linux has its own switch, which `getNativeAuth` already heard of.
		const allowed = Platform.isLinux || deviceAuthAllowed(this.deviceAuthSwitch, this.data.passwordUnreadable);
		this.native = native && allowed ? this.deviceAuth.wrap(native) : null;
		this.screen.setNative(this.native);
	}

	/** macOS and Windows with a dialog to offer: where the switch is shown. */
	get hasDeviceSwitch(): boolean {
		return Platform.isDesktopApp && !Platform.isLinux && getNativeAuth() !== null;
	}

	/** Settings: Touch ID or Windows Hello on this device. `typed` is the current password. */
	async setDeviceAuthSwitch(on: boolean, typed: string): Promise<Ownership> {
		await this.ready;
		// Without the data read, "no password" would only be a guess.
		if (!this.armed) return { error: 'failed' };
		const { password, passwordUnreadable } = this.data;
		const proof = { password, passwordUnreadable };
		const needed = deviceSwitchProof(proof, on, typed);
		if (needed === 'blocked') return { error: 'failed' };
		if (needed === 'type-password') return { error: 'type-password' };
		const lockCount = this.screen.lockCount;
		const relocked = () => this.disposed || this.screen.locked || this.screen.lockCount !== lockCount;
		if (needed === 'password') {
			const { ok, waitMs } = await this.tryPassword(typed);
			if (relocked()) return { error: 'relocked' };
			if (!ok) return waitMs > 0 ? { error: 'wait', waitMs } : { error: 'wrong' };
		}
		// Sync may have brought another password during the check.
		if (relocked()) return { error: 'relocked' };
		if (this.data.password !== password || this.data.passwordUnreadable) return { error: 'failed' };
		this.app.saveLocalStorage(DEVICE_AUTH_KEY, deviceAuthSwitchToStore(on));
		this.deviceAuthSwitch = on;
		this.native?.cancel();
		this.applyDesktopNative();
		return { proof };
	}

	/** Linux: the button appears only once a reader with an enrolled finger is found. */
	private async lookForFingerprint(): Promise<void> {
		const count = ++this.probeCount;
		this.fingerprintState = null;
		this.native = null;
		this.screen.setNative(null);
		if (!this.linuxFingerprint) return;
		const state = await probeLinuxFingerprint();
		if (this.disposed || count !== this.probeCount) return;
		this.fingerprintState = state;
		try {
			this.applyDesktopNative();
		} catch (error) {
			console.error('Bitjang: device authentication is not available', error);
		}
		// The settings only change their text when it cannot be used.
		if (state !== 'ready') this.refreshSettingTab();
	}

	/** Settings: the experimental Linux fingerprint, for this device. */
	setLinuxFingerprint(on: boolean): void {
		this.linuxFingerprint = on;
		this.app.saveLocalStorage(LINUX_FINGERPRINT_KEY, linuxFingerprintToStore(on));
		if (Platform.isAndroidApp) return;
		this.native?.cancel();
		this.setDesktopNative();
	}

	/** After pairing, or after it was turned off. */
	setHelperNative(): void {
		this.native = this.helper?.enabled ? this.helper.native(() => this.setHelperNative()) : null;
		this.screen.setNative(this.native);
	}

	async onExternalSettingsChange(): Promise<void> {
		const raw: unknown = await this.loadData();
		// Obsidian returns undefined for a file it cannot parse (e.g. half synced).
		if (raw === undefined) return;
		const next = parseData(raw);
		// A synced file never opens a locked screen; removal applies at the next start.
		// An unreadable password counts as a lock that is on: it is applied, and
		// neither unlocks a locked screen nor lets an unlocked session skip the lock.
		if (this.screen.locked && !isLockOn(next)) return;
		this.newerData = isNewerData(raw);
		this.apply(next);
		await this.snippetTurnedOn;
		this.refreshSettingTab();
	}

	/**
	 * Obsidian keeps the status line the tab worked out before data.json was read, so
	 * redraw when data arrives from outside (start-up, Sync). Not from apply(): the
	 * tab redraws after its own saves, and a redraw mid-typing would lose the input.
	 */
	private refreshSettingTab(): void {
		try {
			this.settingTab?.update();
		} catch (error) {
			// Only the display is affected; the lock must not depend on it.
			console.error('Bitjang: could not refresh the settings tab', error);
		}
	}

	/** Whether the lock is on: a password can be checked on this device. */
	get lockOn(): boolean {
		return isLockOn(this.data);
	}

	/** Auto lock and relock time that apply on this device. */
	get times(): { autoLockMinutes: number; relockGraceSeconds: number } {
		return effectiveTimes(this.data, this.deviceTimes);
	}

	/** True while data.json is from a newer version; saving is refused then. */
	get dataIsNewer(): boolean {
		return this.newerData;
	}

	/** Whether the device's own authentication can be asked for right now. */
	get hasDeviceAuth(): boolean {
		return this.native !== null;
	}

	/**
	 * Before the password is replaced or a helper app connected: an unlocked session
	 * is not enough. `typed` is the current password field; empty asks the device.
	 */
	async proveOwner(typed: string, win: Window): Promise<Ownership> {
		const { password, passwordUnreadable } = this.data;
		const proof = { password, passwordUnreadable };
		const native = this.native;
		const needed = proofNeeded(proof, typed, native !== null);
		if (needed === 'none') return { proof };
		if (needed === 'type-password') return { error: 'type-password' };
		const lockCount = this.screen.lockCount;
		const relocked = () => this.disposed || this.screen.locked || this.screen.lockCount !== lockCount;
		this.proving = true;
		try {
			if (needed === 'password') {
				const { ok, waitMs } = await this.tryPassword(typed);
				if (relocked()) return { error: 'relocked' };
				if (ok) return { proof };
				return waitMs > 0 ? { error: 'wait', waitMs } : { error: 'wrong' };
			}
			const result = await native?.authenticate(win);
			if (relocked()) return { error: 'relocked' };
			if (result === 'ok') return { proof };
			if (needsSettingsWording(result ?? 'unavailable', this.helper?.roundTrip ?? null)) {
				return { error: 'device', message: t('password.notConfirmed') };
			}
			const own =
				result === 'unavailable' ? native?.messages?.unavailable : result === 'busy' ? native?.messages?.busy : native?.messages?.denied;
			return { error: 'device', message: own ?? t(result === 'unavailable' ? 'lock.nativeUnavailable' : 'lock.nativeDenied') };
		} catch (error) {
			console.error('Bitjang: could not check who is changing the password', error);
			return { error: 'failed' };
		} finally {
			this.proving = false;
		}
	}

	async setPassword(password: string, replaces: ProvenPassword): Promise<SaveResult> {
		const hash = await hashPassword(password);
		const result = await this.save({ password: hash, replaces });
		if (result === 'ok') this.saveAttempts(null);
		// Show what the file holds now, so that the next try is about that password.
		if (result === 'changed') await this.onExternalSettingsChange();
		// So that the switch in the settings is right when the tab is redrawn.
		await this.snippetTurnedOn;
		return result;
	}

	/** Synced value (data.json). */
	async setAutoLockMinutes(autoLockMinutes: number): Promise<SaveResult> {
		return this.save({ autoLockMinutes });
	}

	/** Synced value (data.json). */
	async setRelockGraceSeconds(relockGraceSeconds: number): Promise<SaveResult> {
		return this.save({ relockGraceSeconds });
	}

	/** Values of this device only: stored here, so there is nothing to merge or to refuse. */
	setDeviceTimes(next: DeviceTimes): void {
		this.deviceTimes = parseDeviceTimes(next);
		this.app.saveLocalStorage(DEVICE_TIMES_KEY, this.deviceTimes);
	}

	/**
	 * One change at a time, on top of what the file holds at that moment. Only
	 * `setPassword` brings a password; the others leave the file's one alone.
	 */
	private async save(change: DataChange): Promise<SaveResult> {
		const outcome = await this.store.update(change);
		this.newerData = outcome.newer;
		if (outcome.result === 'ok' && outcome.data) this.apply(outcome.data);
		return outcome.result;
	}

	private apply(data: PluginData): void {
		this.data = data;
		this.app.workspace.containerEl.doc.body.classList.toggle(PRIVATE_CLASS, isLockOn(data));
		// With the switch off, the dialog comes and goes with a password that cannot be read.
		if (!this.deviceAuthSwitch && Platform.isDesktopApp && !Platform.isLinux) {
			if ((this.native !== null) !== data.passwordUnreadable) {
				// Ends a Windows Hello dialog that is still open.
				this.native?.cancel();
				this.applyDesktopNative();
			}
		}
		// The lock screen shows the password form, or what to do without one.
		this.screen.refresh();
		// Every way a password shows up comes through here: load, settings, sync.
		if (Platform.isAndroidApp && isLockOn(data)) {
			this.snippetTurnedOn = this.startupSnippet.turnOnOnce().catch((error: unknown) => {
				console.error('Bitjang: could not turn on the start-up snippet', error);
			});
		}
	}

	private async boot(): Promise<void> {
		try {
			if (!(await selfTest())) throw new Error('PBKDF2 does not work on this device');
			const raw: unknown = await this.loadData();
			if (this.disposed) return;
			this.armed = true;
			this.newerData = isNewerData(raw);
			this.apply(parseData(raw));
			this.refreshSettingTab();
			if (!this.lockOn) {
				this.screen.unlock();
				// undefined: the file exists but cannot be read as JSON.
				new Notice(raw === undefined ? t('notice.failedOpen') : t('notice.noPasswordYet'));
				return;
			}
			// A password that is there but cannot be read keeps the lock on.
			if (this.data.passwordUnreadable) new Notice(t('notice.passwordUnreadable'));
			if (this.newerData) new Notice(t('notice.dataNewer'));
			// An open settings window could switch the plugin off. Not done before
			// this point: without a password the user needs it to set one.
			closeSettings(this.app);
			if (this.fingerprintProbe) {
				// Not awaited: the password must not wait for the fingerprint daemon.
				void this.fingerprintProbe.then(() => {
					if (!this.disposed && !this.unlockedOnce && this.screen.locked && this.native) this.autoPrompt();
				});
				return;
			}
			if (!this.native) return;
			if (this.helper) this.autoCallHelper(true);
			else this.autoPrompt();
		} catch (error) {
			this.failOpen(error);
		}
	}

	/** At start-up only: in a focused window, or else when one first gets the focus. */
	private autoPrompt(): void {
		const main = this.app.workspace.containerEl.doc;
		const focused = [main, ...this.workspaceDocuments()].find((doc) => doc.hasFocus());
		this.deviceAuth.start(focused?.defaultView ?? undefined, window, !__NO_AUTOPROMPT__, (win) => {
			void this.screen.runNative(win);
		});
	}

	/** Phones: once after a cold start and once per relock on return. */
	private autoCallHelper(coldStart: boolean): void {
		const roundTrip = this.helper?.roundTrip;
		if (!roundTrip || !this.native || __NO_AUTOPROMPT__) return;
		// The app was closed during a call: its answer may be on the way, and a new
		// nonce would make it worthless. `runNative` then only waits.
		if (coldStart && roundTrip.hasPending()) {
			roundTrip.resume();
			this.app.workspace.onLayoutReady(() => roundTrip.loaded());
		} else if (Platform.isIosApp) {
			this.app.workspace.onLayoutReady(() => {
				window.setTimeout(() => {
					// Not if the app was left again, or an answer is being checked.
					const doc = this.app.workspace.containerEl.doc;
					if (this.disposed || roundTrip.answering || doc.visibilityState === 'hidden') return;
					void this.screen.runNative(window);
				}, IOS_AUTO_CALL_DELAY_MS);
			});
			return;
		}
		void this.screen.runNative(window);
	}

	/** The lock screen and the settings share one count of wrong passwords. */
	private async tryPassword(password: string): Promise<{ ok: boolean; waitMs: number }> {
		await this.ready;
		const encoded = this.data.password;
		if (encoded === null) return { ok: false, waitMs: 0 };
		let attempts = readAttempts(this.app.loadLocalStorage(ATTEMPTS_KEY), encoded);
		const rebased = rebaseAttempts(attempts, Date.now());
		if (rebased !== attempts) this.saveAttempts(rebased);
		attempts = rebased;
		const left = delayLeftMs(attempts, Date.now());
		if (left > 0) return { ok: false, waitMs: left };
		attempts = countAttempt(attempts, password, Date.now());
		if (attempts.failures > 0) this.saveAttempts(attempts);
		const ok = await verifyPassword(password, encoded);
		if (ok) this.saveAttempts(null);
		return { ok, waitMs: ok ? 0 : delayLeftMs(attempts, Date.now()) };
	}

	private saveAttempts(attempts: object | null): void {
		try {
			this.app.saveLocalStorage(ATTEMPTS_KEY, attempts);
		} catch (error) {
			// Only the delay is lost; the password must keep working.
			console.error('Bitjang: could not store the number of wrong passwords', error);
		}
	}

	private onBackground(): void {
		if (this.screen.locked || !this.lockOn) return;
		this.hiddenAt ??= Date.now();
		this.screen.shade();
	}

	private onForeground(): void {
		const hiddenAt = this.hiddenAt;
		this.hiddenAt = null;
		try {
			// An already locked screen is not relocked, so it does not call again.
			// A short trip for a pending call of the connect dialog or the settings is
			// part of that flow: no relock (it would close the dialog), and the idle
			// clock starts anew. See `suspendsRelock`.
			const now = Date.now();
			const suspended = suspendsRelock(
				// Also while the settings ask the helper who is changing the password.
				this.helper?.setupOpen === true || this.proving,
				// The answer may already be in and under check. This applies to every
				// phone; it matters on iOS, where the app comes back from the helper.
				this.helper?.roundTrip.hasPending() === true || this.helper?.roundTrip.answering === true,
				hiddenAt,
				now,
			);
			if (suspended) this.lastInput = now;
			// The hold of an open connect dialog leaves the idle clock alone, so the
			// idle lock still applies the moment the hold is over.
			const held = this.helper?.holdsLock(now) === true;
			const relock =
				!this.screen.locked &&
				this.lockOn &&
				shouldRelock(hiddenAt, now, this.times.relockGraceSeconds, suspended || held);
			if (relock) {
				this.screen.lock();
				closeSettings(this.app);
				// Before the automatic call: closing also ends the dialog's own call.
				this.helper?.closeSetup();
			}
			if (!relock) this.checkIdle();
			this.screen.unshade();
			if (relock && this.helper) this.autoCallHelper(false);
		} catch (error) {
			this.failOpen(error);
		}
	}

	private workspaceDocuments(): Set<Document> {
		const documents = new Set<Document>();
		this.app.workspace.iterateAllLeaves((leaf) => {
			documents.add(leaf.view.containerEl.doc);
		});
		return documents;
	}

	/** Only for failures that leave no working password path. */
	private failOpen(error: unknown): void {
		console.error('Bitjang: unlocked after an error', error);
		this.screen.unlock();
		new Notice(t('notice.failedOpen'));
	}
}
