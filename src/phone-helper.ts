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
import { holdsForSetup } from './logic.ts';
import { KeyOffer, PAIRING_URL, type OfferResult } from './helper-companion.ts';
import { t, type MessageKey } from './i18n.ts';
import { platformText } from './platform-text.ts';
import type { NativeAuth } from './native-auth.ts';
import { linkOpener, snippetSwitch } from './platform/internals.ts';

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
	private readonly links = linkOpener(() => this.app.workspace.containerEl.doc);
	private setup: HelperSetupModal | null = null;
	private setupOpenedAt = 0;

	constructor(app: App, kind: HelperKind) {
		this.app = app;
		this.kind = kind;
		this.roundTrip = new HelperRoundTrip(kind, {
			loadPending: () => app.loadLocalStorage(PENDING_KEY) as unknown,
			savePending: (pending) => app.saveLocalStorage(PENDING_KEY, pending),
			key: () => this.config()?.key ?? null,
			vault: () => app.vault.getName(),
			open: (url) => this.openLink(url),
			setTimer: (run, ms) => window.setTimeout(run, ms),
			clearTimer: (id) => window.clearTimeout(id),
			now: () => Date.now(),
			...(Platform.isIosApp ? { openTimeoutMs: IOS_OPEN_TIMEOUT_MS, returnGraceMs: IOS_RETURN_GRACE_MS } : {}),
		});
	}

	/** Android and iOS hand an unknown scheme to the app that registered it. */
	openLink(url: string): void {
		// Not on iOS: nothing there is known to need the other way.
		if (Platform.isIosApp) window.location.assign(url);
		else this.links.open(url);
	}

	openSetup(onEnabled: () => void): void {
		this.closeSetup();
		this.setup = new HelperSetupModal(this.app, this, onEnabled);
		this.setupOpenedAt = Date.now();
		this.setup.open();
	}

	/** The connect dialog is open: leaving for the helper app is part of the flow. */
	get setupOpen(): boolean {
		return this.setup !== null;
	}

	/** No relock and no idle lock for now: see `holdsForSetup`. */
	holdsLock(now: number): boolean {
		return holdsForSetup(this.setup ? this.setupOpenedAt : null, this.enabled, now);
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

	/** `changed`: the helper was disconnected or connected; the caller asks for this anew. */
	native(changed: () => void): NativeAuth {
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
			reconnect: {
				// Also from an unsigned answer, so it only offers: the password is what counts.
				offered: () => roundTrip.failure === 'key_invalidated',
				run: () => {
					// The old key is of no use. Disconnected, the dialog holds off the relock.
					this.save(null);
					changed();
					this.openSetup(changed);
					this.openLink(PAIRING_URL);
				},
			},
		};
	}

	/** Must be called from `onload`: the answer can be what started the app. */
	register(plugin: Plugin, onVerified: () => void): void {
		plugin.register(() => this.links.remove());
		plugin.registerObsidianProtocolHandler(PROTOCOL_ACTION, (params) => {
			// A key on offer is not an answer to a call: only the open dialog takes it.
			if (params['op'] === 'offer') {
				// It may have brought the app forward while a test call is out; tell the
				// call so, giving it nothing of the link.
				void this.roundTrip.accept({});
				if (this.setup) this.setup.offer(params);
				else new Notice(t('helper.modal.noDialog'), 10_000);
				return;
			}
			void this.roundTrip.accept(params).then((result) => {
				if (result === 'ok') onVerified();
			});
		});
		// Capacitor fires `pause` and `resume` on the document with the activity:
		// covered by another window (the helper), and in front again.
		const doc = this.app.workspace.containerEl.doc;
		plugin.registerDomEvent(doc, 'pause', () => this.roundTrip.left());
		plugin.registerDomEvent(doc, 'resume', () => this.roundTrip.returned());
		// Not `focus` on Android: Obsidian also sends one for Capacitor's app state,
		// which at start-up can arrive while the helper is already in front.
		// iOS shows the helper in place of this app, so the app is hidden and shown
		// again. The answer arrives between those events and `resume`, or before all
		// of them after a new start; `returned` only starts a short wait for it.
		if (Platform.isIosApp) {
			plugin.registerDomEvent(window, 'focus', () => this.roundTrip.returned());
			plugin.registerDomEvent(doc, 'visibilitychange', () => {
				if (doc.visibilityState === 'hidden') this.roundTrip.left();
				else this.roundTrip.returned();
			});
		}
	}
}

class HelperSetupModal extends Modal {
	private readonly helper: PhoneHelper;
	private readonly onEnabled: () => void;
	private readonly offers = new KeyOffer();
	private closed = false;
	/** Goes up whenever an earlier test signature no longer matters. */
	private round = 0;
	/** Set in `onOpen`: shows what an offer led to. */
	private showOffer: ((result: OfferResult) => void) | null = null;

	constructor(app: App, helper: PhoneHelper, onEnabled: () => void) {
		super(app);
		this.helper = helper;
		this.onEnabled = onEnabled;
	}

	/** A key arrived by link. */
	offer(params: Record<string, string | undefined>): void {
		void this.offers.receive(params).then((result) => {
			if (!this.closed && result !== 'held' && result !== 'over') this.showOffer?.(result);
		});
	}

	onOpen(): void {
		this.closed = false;
		this.modalEl.addClass('bitjang-dialog');
		this.setTitle(platformText('helper.modal.title'));
		const el = this.contentEl;

		// What has to be seen and touched comes first: on a phone the keyboard covers
		// the lower half of the dialog.
		el.createEl('p', { text: platformText('helper.modal.how') });
		// Only on a tap. Another app may claim the scheme: see docs/threat-model.md.
		el.createEl('button', { text: t('helper.modal.open'), cls: 'mod-cta bitjang-open' }).addEventListener('click', () => {
			this.helper.openLink(PAIRING_URL);
		});
		const status = el.createEl('p', { attr: { role: 'status' } });
		// Filled when a key is there. No keyboard is needed.
		const choices = el.createDiv({ cls: 'bitjang-codes', attr: { role: 'group', 'aria-label': t('helper.modal.codes') } });
		const actions = el.createDiv();
		const link = el.createEl('p');
		link.createSpan({ text: `${t('helper.modal.openHint')} ` });
		link.createEl('a', {
			text: platformText('helper.modal.getApp'),
			href: HELPER_INSTALL_URL[Platform.isIosApp ? 'ios' : 'android'],
		});

		const paste = el.createEl('details');
		paste.createEl('summary', { text: t('helper.modal.paste') });
		paste.createEl('p', { text: t('helper.modal.pasteHow') });
		const field = paste.createEl('textarea', {
			cls: 'bitjang-key',
			attr: { rows: '4', spellcheck: 'false', autocomplete: 'off', 'aria-label': t('helper.modal.keyLabel'), placeholder: t('helper.modal.keyPlaceholder') },
		});
		const next = paste.createEl('button', { text: t('helper.modal.showCode') });
		const pasteStatus = paste.createEl('p', { attr: { role: 'status' } });
		const confirm = paste.createDiv();

		/** Drops whatever either way had got to. */
		const reset = () => {
			this.round++;
			this.offers.release();
			this.helper.roundTrip.cancel();
			choices.empty();
			status.setText('');
			actions.empty();
			pasteStatus.setText('');
			confirm.empty();
		};

		/** `null`: none of the codes shown. */
		const pick = (code: string | null) => {
			const key = this.offers.pick(code);
			reset();
			if (!key) {
				status.setText(t('helper.modal.codeWrong'));
				return;
			}
			const retry = actions.createEl('button', { text: t('helper.modal.retry') });
			const test = () => void this.verify(key, retry, status, platformText('helper.modal.offerRetry'));
			retry.addEventListener('click', test);
			test();
		};

		this.showOffer = (result) => {
			if (result === 'bad') return;
			reset();
			if (result === 'offer') {
				status.setText(t('helper.modal.received'));
				for (const code of this.offers.choices) {
					choices.createEl('button', { text: code, cls: 'bitjang-code' }).addEventListener('click', () => pick(code));
				}
				choices.createEl('button', { text: t('helper.modal.codeNone') }).addEventListener('click', () => pick(null));
			} else if (result === 'version') status.setText(t('helper.err.version'));
			else {
				// A key that was saved for its test must not stay.
				if (!this.helper.enabled) this.helper.save(null);
				status.setText(t('helper.modal.conflict'));
			}
		};

		// An edited key needs its code to be compared again.
		field.addEventListener('input', reset);
		next.addEventListener('click', () => {
			field.blur();
			const round = this.round;
			void this.helper.kind.pairedKey(field.value).then((paired) => {
				if (this.closed || round !== this.round) return;
				reset();
				if (!paired) {
					pasteStatus.setText(t('helper.modal.notAKey'));
					return;
				}
				pasteStatus.setText(t('helper.modal.codeQuestion', { code: paired.code }));
				const same = confirm.createEl('button', { text: t('helper.modal.same'), cls: 'mod-cta' });
				const different = confirm.createEl('button', { text: t('helper.modal.different') });
				same.addEventListener('click', () => void this.verify(paired.key, same, pasteStatus, platformText('helper.retryPair')));
				different.addEventListener('click', () => {
					reset();
					field.value = '';
					pasteStatus.setText(t('helper.modal.notPaired'));
				});
			});
		});

		// Below, for reading.
		el.createEl('p', { text: platformText('helper.modal.intro') });
		el.createEl('p', { text: platformText('helper.modal.chooser') });
		el.createEl('p', { text: platformText('helper.modal.lockoutWarning') });
		el.createEl('p', {
			// Points to the switch in the settings, where there is one (Android).
			text: !Platform.isIosApp && snippetSwitch(this.app)
				? t('startupCss.pointer', { name: t('startupCss.name') })
				: t('startupCss.tip', { folder: startupCssFolder(this.app) }),
			cls: 'bitjang-tip',
		});
	}

	close(): void {
		// Now, not after the closing animation: the hold on the lock ends with it.
		this.helper.setupClosed(this);
		// Too late in `onClose`: it would cancel the call that a relock has started meanwhile.
		this.abandon();
		super.close();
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

	/** A key becomes the way in only after one signature has checked out against it. */
	private async verify(key: string, button: HTMLButtonElement, status: HTMLElement, retryText: string): Promise<void> {
		button.disabled = true;
		const { roundTrip } = this.helper;
		roundTrip.cancel();
		this.helper.save({ key, enabled: false });
		const round = ++this.round;
		// From here an offer changes nothing: the user has said which key is meant.
		this.offers.hold();
		status.setText(platformText('helper.waiting'));
		const result = await roundTrip.authenticate();
		button.disabled = false;
		// Closed, or something else was started meanwhile.
		if (this.closed || round !== this.round) return;
		if (result !== 'ok') {
			this.offers.release();
			status.setText(
				result === 'unavailable'
					? platformText('helper.notOpenedShort')
					: roundTrip.failure && roundTrip.failure !== 'cancel'
						? failureText(roundTrip.failure)
						: retryText,
			);
			return;
		}
		this.helper.save({ key, enabled: true });
		this.onEnabled();
		new Notice(platformText('notice.fingerprintOn'));
		this.close();
	}
}
