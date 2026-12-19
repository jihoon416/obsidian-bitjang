import { Modal, Notice, Platform, type App, type Plugin } from 'obsidian';
import {
	HelperRoundTrip,
	parseConfig,
	PROTOCOL_ACTION,
	type Failure,
	type HelperConfig,
	type HelperKind,
} from './helper-auth.ts';
import { HELPER_INSTALL_URL } from './constants.ts';
import { t, type MessageKey } from './i18n.ts';
import { platformText } from './platform-text.ts';
import type { NativeAuth } from './native-auth.ts';
import { snippetSwitch } from './platform/internals.ts';

// `saveLocalStorage` is per vault and per device, and Sync never sees it.
const CONFIG_KEY = 'bitjang-helper';
const PENDING_KEY = 'bitjang-helper-pending';

// iOS puts the whole app in the background to show the helper, which takes a
// while (2 s seen on an iPhone 16e) and may need a tap on "Open".
const IOS_OPEN_TIMEOUT_MS = 5_000;
// On the way back `focus` can come before the answer.
const IOS_RETURN_GRACE_MS = 2_000;

const FAILURE_KEY = {
	cancel: 'helper.err.cancel',
	lockout: 'helper.err.lockout',
	none_enrolled: 'helper.err.none_enrolled',
	no_key: 'helper.err.no_key',
	key_invalidated: 'helper.err.key_invalidated',
	version: 'helper.err.version',
	unsupported: 'helper.err.unsupported',
	bad_answer: 'helper.err.bad_answer',
} as const satisfies Record<Failure, MessageKey>;

/** Not a constant: the language is chosen in `onload`. */
function failureText(failure: Failure): string {
	const key = FAILURE_KEY[failure];
	// Nothing about these two differs on iOS.
	return key === 'helper.err.version' || key === 'helper.err.bad_answer' ? t(key) : platformText(key);
}

/** Where CSS snippets go, as shown to the user. */
export function startupCssFolder(app: App): string {
	return `${app.vault.configDir}/snippets`;
}

/** The helper app of a phone or tablet: ../android or ../ios. */
export class PhoneHelper {
	readonly kind: HelperKind;
	readonly roundTrip: HelperRoundTrip;
	private readonly app: App;
	private setup: HelperSetupModal | null = null;

	constructor(app: App, kind: HelperKind) {
		this.app = app;
		this.kind = kind;
		this.roundTrip = new HelperRoundTrip(kind, {
			loadPending: () => app.loadLocalStorage(PENDING_KEY) as unknown,
			savePending: (pending) => app.saveLocalStorage(PENDING_KEY, pending),
			key: () => this.config()?.key ?? null,
			vault: () => app.vault.getName(),
			// Android and iOS hand an unknown scheme to the app that registered it.
			open: (url) => window.location.assign(url),
			setTimer: (run, ms) => window.setTimeout(run, ms),
			clearTimer: (id) => window.clearTimeout(id),
			now: () => Date.now(),
			...(Platform.isIosApp ? { openTimeoutMs: IOS_OPEN_TIMEOUT_MS, returnGraceMs: IOS_RETURN_GRACE_MS } : {}),
		});
	}

	openSetup(onEnabled: () => void): void {
		this.closeSetup();
		this.setup = new HelperSetupModal(this.app, this, onEnabled);
		this.setup.open();
	}

	/** The connect dialog is open: leaving for the helper app is part of the flow. */
	get setupOpen(): boolean {
		return this.setup !== null;
	}

	/** The dialog went away by itself (closed by the user). */
	setupClosed(modal: HelperSetupModal): void {
		if (this.setup === modal) this.setup = null;
	}

	/** On relock: the dialog must not stay behind the cover, nor its call go on. */
	closeSetup(): void {
		// Now: the mobile app runs `onClose` only after the closing animation, by
		// which time the automatic call of the relock is already waiting.
		this.setup?.abandon();
		this.setup?.close();
		this.setup = null;
	}

	config(): HelperConfig | null {
		return parseConfig(this.app.loadLocalStorage(CONFIG_KEY), this.kind);
	}

	get enabled(): boolean {
		return this.config()?.enabled === true;
	}

	save(config: HelperConfig | null): void {
		this.app.saveLocalStorage(CONFIG_KEY, config);
	}

	native(): NativeAuth {
		const { roundTrip } = this;
		return {
			label: platformText('helper.button'),
			authenticate: () => roundTrip.authenticate(),
			cancel: () => roundTrip.cancel(),
			cancelEndsPrompt: true,
			messages: {
				waiting: platformText('helper.waiting'),
				// Read when the call has failed, so it can tell why.
				get denied() {
					return roundTrip.failure ? failureText(roundTrip.failure) : platformText('helper.unfinished');
				},
				unavailable: platformText('helper.notOpened'),
			},
			// No retry by itself: repeated failures can lock the whole phone.
			openPasswordOnFailure: true,
		};
	}

	/** Must be called from `onload`: the answer can be what started the app. */
	register(plugin: Plugin, onVerified: () => void): void {
		plugin.registerObsidianProtocolHandler(PROTOCOL_ACTION, (params) => {
			void this.roundTrip.accept(params).then((result) => {
				if (result === 'ok') onVerified();
			});
		});
		// Capacitor fires `pause` on the document when another window covers the app
		// and the window gets `focus` when it is gone. `visibilityState` does not change.
		const doc = this.app.workspace.containerEl.doc;
		plugin.registerDomEvent(doc, 'pause', () => this.roundTrip.left());
		plugin.registerDomEvent(window, 'focus', () => this.roundTrip.returned());
		// iOS shows the helper in place of this app, so the app is hidden and shown
		// again. The answer arrives between those events and `resume`, or before all
		// of them after a new start; `returned` only starts a short wait for it.
		if (Platform.isIosApp) {
			plugin.registerDomEvent(doc, 'visibilitychange', () => {
				if (doc.visibilityState === 'hidden') this.roundTrip.left();
				else this.roundTrip.returned();
			});
			plugin.registerDomEvent(doc, 'resume', () => this.roundTrip.returned());
		}
	}
}

class HelperSetupModal extends Modal {
	private readonly helper: PhoneHelper;
	private readonly onEnabled: () => void;
	private closed = false;

	constructor(app: App, helper: PhoneHelper, onEnabled: () => void) {
		super(app);
		this.helper = helper;
		this.onEnabled = onEnabled;
	}

	onOpen(): void {
		this.closed = false;
		this.modalEl.addClass('bitjang-dialog');
		this.setTitle(platformText('helper.modal.title'));
		const el = this.contentEl;
		el.createEl('p', { text: platformText('helper.modal.intro') });
		// The app is not on Google Play or anywhere the plugin may point to until the
		// URL is set in constants.ts; the README is the fallback.
		const install = el.createEl('p');
		// The URL is that of the Android app; the iOS one is built by the user.
		if (HELPER_INSTALL_URL && !Platform.isIosApp) {
			install.appendText(`${t('helper.modal.installFrom')} `);
			install.createEl('a', { text: HELPER_INSTALL_URL, href: HELPER_INSTALL_URL });
		} else {
			install.setText(platformText('helper.modal.installReadme'));
		}
		const steps = el.createEl('ol');
		for (const key of ['helper.modal.step1', 'helper.modal.step2', 'helper.modal.step3', 'helper.modal.step4'] as const) {
			steps.createEl('li', { text: key === 'helper.modal.step3' ? t(key) : platformText(key) });
		}
		el.createEl('p', { text: platformText('helper.modal.chooser') });
		el.createEl('p', { text: platformText('helper.modal.lockoutWarning') });
		el.createEl('p', {
			// Points to the switch in the settings, where there is one (Android).
			text: !Platform.isIosApp && snippetSwitch(this.app)
				? t('startupCss.pointer', { name: t('startupCss.name') })
				: t('startupCss.tip', { folder: startupCssFolder(this.app) }),
			cls: 'bitjang-tip',
		});

		const field = el.createEl('textarea', {
			cls: 'bitjang-key',
			attr: { rows: '4', spellcheck: 'false', autocomplete: 'off', 'aria-label': t('helper.modal.keyLabel'), placeholder: t('helper.modal.keyPlaceholder') },
		});
		const next = el.createEl('button', { text: t('helper.modal.showCode'), cls: 'mod-cta' });
		const status = el.createEl('p', { attr: { role: 'status' } });
		const confirm = el.createDiv();
		// An edited key needs its code to be compared again.
		field.addEventListener('input', () => {
			this.helper.roundTrip.cancel();
			status.setText('');
			confirm.empty();
		});
		next.addEventListener('click', () => {
			void this.helper.kind.pairedKey(field.value).then((paired) => {
				confirm.empty();
				if (!paired) {
					status.setText(t('helper.modal.notAKey'));
					return;
				}
				status.setText(t('helper.modal.codeQuestion', { code: paired.code }));
				const same = confirm.createEl('button', { text: t('helper.modal.same'), cls: 'mod-cta' });
				const different = confirm.createEl('button', { text: t('helper.modal.different') });
				same.addEventListener('click', () => void this.verify(paired.key, same, status));
				different.addEventListener('click', () => {
					field.value = '';
					confirm.empty();
					status.setText(t('helper.modal.notPaired'));
				});
			});
		});
	}

	onClose(): void {
		this.helper.setupClosed(this);
		this.abandon();
		this.contentEl.empty();
	}

	/** Ends the dialog's own call, once. */
	abandon(): void {
		if (this.closed) return;
		this.closed = true;
		this.helper.roundTrip.cancel();
		// A key that never passed the test is not kept.
		if (!this.helper.enabled) this.helper.save(null);
	}

	/** The pasted key becomes the way in only after one signature has checked out against it. */
	private async verify(key: string, button: HTMLButtonElement, status: HTMLElement): Promise<void> {
		button.disabled = true;
		const { roundTrip } = this.helper;
		roundTrip.cancel();
		this.helper.save({ key, enabled: false });
		const waiting = platformText('helper.waiting');
		status.setText(waiting);
		const result = await roundTrip.authenticate();
		button.disabled = false;
		// Closed, or the field was edited meanwhile.
		if (this.closed || status.textContent !== waiting) return;
		if (result !== 'ok') {
			status.setText(
				result === 'unavailable'
					? platformText('helper.notOpenedShort')
					: roundTrip.failure && roundTrip.failure !== 'cancel'
						? failureText(roundTrip.failure)
						: platformText('helper.retryPair'),
			);
			return;
		}
		this.helper.save({ key, enabled: true });
		this.onEnabled();
		new Notice(platformText('notice.fingerprintOn'));
		this.close();
	}
}
