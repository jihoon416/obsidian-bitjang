import { Notice, Platform, PluginSettingTab, type App, type SettingDefinitionItem } from 'obsidian';
import { t } from './i18n.ts';
import {
	AUTO_LOCK_CHOICES,
	checkNewPassword,
	MIN_PASSWORD_LENGTH,
	parseData,
	RECOMMENDED_PASSWORD_LENGTH,
	RELOCK_GRACE_CHOICES,
	type SaveResult,
} from './logic.ts';
import type BitjangPlugin from './main.ts';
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
		// The snippet only has an effect where the app shows the last note while it loads.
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
		return [
			{ name: t('settings.status.name'), desc: this.statusText() },
			...helper,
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
					let first: HTMLInputElement | null = null;
					let second: HTMLInputElement | null = null;
					const input = (placeholder: string, assign: (el: HTMLInputElement) => void) =>
						setting.addText((text) => {
							text.setPlaceholder(placeholder);
							text.inputEl.type = 'password';
							text.inputEl.autocomplete = 'new-password';
							text.inputEl.setAttribute('aria-label', placeholder);
							assign(text.inputEl);
						});
					// Lets styles.css stack the fields on a phone.
					setting.settingEl.addClass('bitjang-password');
					// The rules are shown before anything is typed or saved.
					setting.descEl.createDiv({
						cls: 'bitjang-tip',
						text: t('settings.password.rules', { min: MIN_PASSWORD_LENGTH, rec: RECOMMENDED_PASSWORD_LENGTH }),
					});
					if (Platform.isAndroidApp) {
						setting.descEl.createDiv({ cls: 'bitjang-hint', text: t('settings.password.androidStorage') });
					}
					// Shown while typing, so that the advice comes before the save.
					const hint = setting.descEl.createDiv({ cls: 'bitjang-hint', attr: { role: 'status' } });
					input(t('settings.password.new'), (el) => {
						first = el;
						el.addEventListener('input', () => hint.setText(isShort(el.value) ? shortWarning() : ''));
					});
					input(t('settings.password.confirm'), (el) => (second = el));
					setting.addButton((button) =>
						button.setButtonText(t('settings.save')).onClick(async () => {
							if (!first || !second) return;
							button.setDisabled(true);
							try {
								await this.save(first, second);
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
				setting.addButton((button) =>
					button.setButtonText(enabled ? t('settings.turnOff') : t('settings.connect')).onClick(() => {
						if (enabled) {
							helper.roundTrip.cancel();
							helper.save(null);
							this.plugin.setHelperNative();
							new Notice(platformText('notice.fingerprintOff'));
							this.update();
						} else if (this.plugin.data.password === null) {
							new Notice(t('notice.setPasswordFirst'));
						} else {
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

	private saveFailed(result: SaveResult): void {
		new Notice(t(result === 'newer' ? 'notice.dataNewer' : 'notice.saveFailed'));
		// The status line may be out of date now.
		this.update();
	}

	// The old password is not asked for: an unlocked session can disable the plugin anyway.
	private async save(first: HTMLInputElement, second: HTMLInputElement): Promise<void> {
		const check = checkNewPassword(first.value, second.value);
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
		const short = isShort(first.value);
		const result = await this.plugin.setPassword(first.value).catch((): SaveResult => 'failed');
		if (result !== 'ok') {
			this.saveFailed(result);
			return;
		}
		first.value = '';
		second.value = '';
		new Notice(t('notice.saved'));
		// Not refused: a short password still locks. The user is told how to do better.
		if (short) new Notice(shortWarning());
		this.update();
	}
}

function relockLabel(seconds: number): string {
	if (seconds === 0) return t('settings.relock.now');
	return seconds < 60 ? t('settings.relock.seconds', { n: seconds }) : t('settings.autoLock.minutes', { n: seconds / 60 });
}

/** Long enough to be accepted, but shorter than what is advised. */
function isShort(password: string): boolean {
	return password.length >= MIN_PASSWORD_LENGTH && password.length < RECOMMENDED_PASSWORD_LENGTH;
}

function shortWarning(): string {
	return t('settings.password.short', { n: RECOMMENDED_PASSWORD_LENGTH });
}
