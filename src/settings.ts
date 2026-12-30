import { Notice, Platform, PluginSettingTab, type App, type Setting, type SettingDefinitionItem } from 'obsidian';
import { addRevealButton, maskPasswords } from './reveal.ts';
import { t } from './i18n.ts';
import {
	AUTO_LOCK_CHOICES,
	checkNewPassword,
	MIN_PASSWORD_LENGTH,
	parseData,
	RELOCK_GRACE_CHOICES,
	RELOCK_OFF,
	type SaveResult,
} from './logic.ts';
import type BitjangPlugin from './main.ts';
import type { Ownership } from './main.ts';
import { startupCssFolder } from './phone-helper.ts';
import { platformText } from './platform-text.ts';
import { snippetSwitch } from './platform/internals.ts';
import { STARTUP_SNIPPET } from './startup-snippet.ts';

export class BitjangSettingTab extends PluginSettingTab {
	private readonly plugin: BitjangPlugin;

	constructor(app: App, plugin: BitjangPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/** The description, and why it is not in use on this computer. */
	private linuxFpText(): string {
		const desc = t('settings.linuxFp.desc');
		if (this.plugin.fingerprintState === 'no-program') return `${t('settings.linuxFp.noProgram')} ${desc}`;
		if (this.plugin.fingerprintState === 'no-finger') return `${t('settings.linuxFp.noFinger')} ${desc}`;
		return desc;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const helper: SettingDefinitionItem[] = this.plugin.helper ? [this.helperSetting()] : [];
		// The switch is offered on Android only; on the iPhone the snippet is added by hand (README).
		const startupCss: SettingDefinitionItem[] = Platform.isAndroidApp ? [this.startupCssSetting()] : [];
		// Experimental: Linux desktop only, with a way to turn it off.
		const linuxFingerprint: SettingDefinitionItem[] =
			Platform.isLinux && Platform.isDesktopApp
				? [
						{
							name: t('settings.linuxFp.name'),
							desc: this.linuxFpText(),
							render: (setting) => {
								// Never shown as on where it cannot work.
								const state = this.plugin.fingerprintState;
								const unusable = state !== null && state !== 'ready';
								setting.addToggle((toggle) =>
									toggle
										.setValue(this.plugin.linuxFingerprint && !unusable)
										.setDisabled(unusable)
										.onChange((on) => this.plugin.setLinuxFingerprint(on)),
								);
							},
						},
					]
				: [];
		const deviceSwitch: SettingDefinitionItem[] = this.plugin.hasDeviceSwitch ? [this.deviceSwitchSetting()] : [];
		return [
			{ name: t('settings.status.name'), desc: this.statusText() },
			...helper,
			...deviceSwitch,
			...linuxFingerprint,
			{
				name: t('settings.device.name'),
				desc: t('settings.device.desc'),
				render: (setting) => {
					setting.addToggle((toggle) =>
						toggle.setValue(this.plugin.deviceTimes.enabled).onChange((enabled) => {
							// Starts from what applies now, so that nothing changes by itself.
							const { autoLockMinutes, relockGraceSeconds } = this.plugin.times;
							this.plugin.setDeviceTimes({
								enabled,
								autoLockMinutes: enabled ? autoLockMinutes : this.plugin.deviceTimes.autoLockMinutes,
								relockGraceSeconds: enabled ? relockGraceSeconds : this.plugin.deviceTimes.relockGraceSeconds,
							});
							this.update();
						}),
					);
				},
			},
			{
				name: t('settings.autoLock.name'),
				desc: t('settings.autoLock.desc'),
				render: (setting) => {
					setting.addDropdown((dropdown) => {
						for (const minutes of AUTO_LOCK_CHOICES) {
							dropdown.addOption(
								String(minutes),
								minutes === 0 ? t('settings.autoLock.off') : t('settings.autoLock.minutes', { n: minutes }),
							);
						}
						dropdown.setValue(String(this.plugin.times.autoLockMinutes)).onChange(async (value) => {
							const { autoLockMinutes } = parseData({ autoLockMinutes: Number(value) });
							if (this.plugin.deviceTimes.enabled) {
								this.plugin.setDeviceTimes({ ...this.plugin.deviceTimes, autoLockMinutes });
								return;
							}
							const result = await this.plugin.setAutoLockMinutes(autoLockMinutes).catch((): SaveResult => 'failed');
							if (result !== 'ok') this.saveFailed(result);
						});
					});
				},
			},
			{
				name: t('settings.relock.name'),
				desc: platformText('settings.relock.desc'),
				render: (setting) => {
					setting.addDropdown((dropdown) => {
						for (const seconds of RELOCK_GRACE_CHOICES) {
							dropdown.addOption(String(seconds), relockLabel(seconds));
						}
						dropdown.setValue(String(this.plugin.times.relockGraceSeconds)).onChange(async (value) => {
							const { relockGraceSeconds } = parseData({ relockGraceSeconds: Number(value) });
							if (this.plugin.deviceTimes.enabled) {
								this.plugin.setDeviceTimes({ ...this.plugin.deviceTimes, relockGraceSeconds });
								return;
							}
							const result = await this.plugin.setRelockGraceSeconds(relockGraceSeconds).catch((): SaveResult => 'failed');
							if (result !== 'ok') this.saveFailed(result);
						});
					});
				},
			},
			{
				name: t('settings.password.name'),
				desc: platformText('settings.password.desc'),
				render: (setting) => {
					let current: HTMLInputElement | null = null;
					let first: HTMLInputElement | null = null;
					let second: HTMLInputElement | null = null;
					// Lets styles.css stack the fields on a phone.
					setting.settingEl.addClass('bitjang-password');
					// The rules are shown before anything is typed or saved.
					setting.descEl.createDiv({
						cls: 'bitjang-tip',
						text: t('settings.password.rules', { min: MIN_PASSWORD_LENGTH }),
					});
					if (this.plugin.data.password !== null && this.plugin.hasDeviceAuth) {
						setting.descEl.createDiv({ cls: 'bitjang-tip', text: platformText('settings.password.proof') });
					}
					if (Platform.isAndroidApp) {
						setting.descEl.createDiv({ cls: 'bitjang-hint', text: t('settings.password.androidStorage') });
					}
					if (this.plugin.data.password !== null) {
						passwordInput(setting, t('settings.password.current'), 'current-password', (el) => (current = el));
					}
					passwordInput(setting, t('settings.password.new'), 'new-password', (el) => (first = el));
					passwordInput(setting, t('settings.password.confirm'), 'new-password', (el) => (second = el));
					setting.addButton((button) =>
						button.setButtonText(t('settings.save')).onClick(async () => {
							if (!first || !second) return;
							button.setDisabled(true);
							try {
								await this.save(current, first, second, button.buttonEl.win);
							} finally {
								button.setDisabled(false);
							}
						}),
					);
				},
			},
			...startupCss,
		];
	}

	/** A switch for the snippet, or the manual steps where Obsidian's switch cannot be reached. */
	private startupCssSetting(): SettingDefinitionItem {
		const name = t('startupCss.name');
		const snippets = snippetSwitch(this.app);
		if (!snippets) return { name, desc: t('startupCss.tip', { folder: startupCssFolder(this.app) }) };
		return {
			name,
			desc: t('startupCss.desc'),
			render: (setting) => {
				setting.addToggle((toggle) =>
					toggle.setValue(snippets.isOn(STARTUP_SNIPPET)).onChange(async (on) => {
						try {
							await this.plugin.startupSnippet.choose(on);
						} catch (error) {
							console.error('Bitjang: could not switch the start-up snippet', error);
							new Notice(t('notice.saveFailed'));
							this.update();
						}
					}),
				);
			},
		};
	}

	private statusText(): string {
		const text = t(
			this.plugin.data.passwordUnreadable
				? 'settings.status.unreadable'
				: this.plugin.lockOn
					? 'settings.status.on'
					: 'settings.status.off',
		);
		return this.plugin.dataIsNewer ? `${text} ${t('settings.status.newer')}` : text;
	}

	private helperSetting(): SettingDefinitionItem {
		return {
			name: platformText('settings.fingerprint.name'),
			desc: platformText('settings.fingerprint.desc'),
			render: (setting) => {
				const helper = this.plugin.helper;
				if (!helper) return;
				const enabled = helper.enabled;
				// A new key is a new way in: the current password is asked for first.
				let current: HTMLInputElement | null = null;
				if (!enabled && this.plugin.data.password !== null) {
					setting.settingEl.addClass('bitjang-password');
					passwordInput(setting, t('settings.password.current'), 'current-password', (el) => (current = el));
				}
				setting.addButton((button) =>
					button.setButtonText(enabled ? t('settings.turnOff') : t('settings.connect')).onClick(async () => {
						if (enabled) {
							helper.roundTrip.cancel();
							helper.save(null);
							this.plugin.setHelperNative();
							new Notice(platformText('notice.fingerprintOff'));
							this.update();
						} else if (this.plugin.data.password === null) {
							new Notice(t('notice.setPasswordFirst'));
						} else {
							button.setDisabled(true);
							const owner = await this.plugin.proveOwner(current?.value ?? '', button.buttonEl.win);
							button.setDisabled(false);
							if ('error' in owner) return proofFailed(owner);
							if (current) current.value = '';
							maskPasswords(button.buttonEl.doc);
							helper.openSetup(() => {
								this.plugin.setHelperNative();
								this.update();
							});
						}
					}),
				);
			},
		};
	}

	/** macOS and Windows: Touch ID or Windows Hello, changed only with the typed password. */
	private deviceSwitchSetting(): SettingDefinitionItem {
		return {
			name: t(Platform.isMacOS ? 'settings.touchId.name' : 'settings.hello.name'),
			desc: t(Platform.isMacOS ? 'settings.touchId.desc' : 'settings.hello.desc'),
			render: (setting) => {
				const { password, passwordUnreadable } = this.plugin.data;
				let current: HTMLInputElement | null = null;
				if (password !== null) {
					setting.settingEl.addClass('bitjang-password');
					passwordInput(setting, t('settings.password.current'), 'current-password', (el) => (current = el));
				}
				setting.addToggle((toggle) =>
					toggle
						// While the password cannot be read the dialog is offered whatever was chosen.
						.setValue(this.plugin.deviceAuthSwitch || passwordUnreadable)
						// Off needs a password to be set first.
						.setDisabled(passwordUnreadable || (password === null && this.plugin.deviceAuthSwitch))
						.onChange(async (on) => {
							const owner = await this.plugin.setDeviceAuthSwitch(on, current?.value ?? '');
							if ('error' in owner) proofFailed(owner);
							// Puts the switch back where nothing was changed.
							this.update();
						}),
				);
			},
		};
	}

	private saveFailed(result: SaveResult): void {
		const key =
			result === 'newer' ? 'notice.dataNewer' : result === 'changed' ? 'password.changedElsewhere' : 'notice.saveFailed';
		new Notice(t(key));
		// The status line may be out of date now.
		this.update();
	}

	private async save(
		current: HTMLInputElement | null,
		first: HTMLInputElement,
		second: HTMLInputElement,
		win: Window,
	): Promise<void> {
		// Taken now: what is saved is what was there when Save was selected.
		const password = first.value;
		const check = checkNewPassword(password, second.value);
		if (check !== 'ok') {
			new Notice(
				{
					'not-ascii': t('password.notAscii'),
					'too-short': t('password.tooShort', { min: MIN_PASSWORD_LENGTH }),
					mismatch: t('password.mismatch'),
				}[check],
			);
			return;
		}
		const owner = await this.plugin.proveOwner(current?.value ?? '', win);
		if ('error' in owner) return proofFailed(owner);
		const result = await this.plugin.setPassword(password, owner.proof).catch((): SaveResult => 'failed');
		if (result !== 'ok') {
			this.saveFailed(result);
			return;
		}
		if (current) current.value = '';
		first.value = '';
		second.value = '';
		maskPasswords(win.document);
		new Notice(t('notice.saved'));
		this.update();
	}
}

function passwordInput(
	setting: Setting,
	label: string,
	autocomplete: 'current-password' | 'new-password',
	assign: (el: HTMLInputElement) => void,
): void {
	setting.addText((text) => {
		text.setPlaceholder(label);
		text.inputEl.autocomplete = autocomplete;
		text.inputEl.setAttribute('aria-label', label);
		addRevealButton(text.inputEl);
		assign(text.inputEl);
	});
}

/** Says why nothing was changed. A relock needs no words: the lock screen is up. */
function proofFailed(owner: Exclude<Ownership, { proof: unknown }>): void {
	if (owner.error === 'relocked') return;
	if (owner.error === 'device') new Notice(owner.message);
	else if (owner.error === 'wait') new Notice(t('lock.wait', { n: Math.ceil(owner.waitMs / 1000) }));
	else if (owner.error === 'wrong') new Notice(t('lock.wrongPassword'));
	else if (owner.error === 'type-password') new Notice(t('password.typeCurrent'));
	else new Notice(t('lock.checkFailed'));
}

function relockLabel(seconds: number): string {
	if (seconds === RELOCK_OFF) return t('settings.relock.off');
	if (seconds === 0) return t('settings.relock.now');
	return seconds < 60 ? t('settings.relock.seconds', { n: seconds }) : t('settings.autoLock.minutes', { n: seconds / 60 });
}

