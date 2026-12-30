import { Platform, Scope, setIcon, type App } from 'obsidian';
import { t } from './i18n.ts';
import { waitSecondsLeft } from './logic.ts';
import { addRevealButton, maskPasswords } from './reveal.ts';
import type { NativeAuth } from './native-auth.ts';
import { platformText } from './platform-text.ts';
import { frameButton, markCoversNativeChrome, watchPopupInput, wrapWindowOpen } from './platform/internals.ts';
import { guardTitle } from './title-guard.ts';

const LOCKED_TITLE = 'Obsidian';
// Phones: how often what the system draws above the cover is closed while locked.
const DISMISS_NATIVE_MS = 250;

// Set from JS because styles.css is loaded only after `onload` has finished.
const ESSENTIAL_STYLES: Record<string, string> = {
	position: 'fixed',
	top: '0',
	right: '0',
	bottom: '0',
	left: '0',
	'z-index': '2147483647',
	// The theme colour lies on top of a solid one (set in `createOverlay`): a theme
	// that makes the variable transparent or invalid cannot open a view of the app.
	'background-image': 'linear-gradient(var(--background-primary), var(--background-primary))',
	display: 'flex',
	visibility: 'visible',
	opacity: '1',
};

// The layout of the first frame, before styles.css: without it the form sits in
// the top left corner for a moment. Not `!important`, and no `display` on the
// form (it would override `hidden`) or `align-items` (see styles.css).
const FIRST_FRAME_PANEL: Record<string, string> = {
	width: '100%',
	'max-width': '20rem',
	margin: 'auto',
	'text-align': 'center',
};

// The field for password managers: there, but not seen.
const UNSEEN_FIELD: Record<string, string> = {
	position: 'absolute',
	width: '1px',
	height: '1px',
	opacity: '0',
	'pointer-events': 'none',
};

// Also not from styles.css: without `no-drag`, the title bar under the cover
// takes the clicks as a drag of the window.
const WINDOW_BUTTONS: Record<string, string> = {
	position: 'fixed',
	top: '0',
	right: '0',
	display: 'flex',
	'-webkit-app-region': 'no-drag',
};

function setStyles(element: HTMLElement, styles: Record<string, string>): void {
	for (const [name, value] of Object.entries(styles)) element.style.setProperty(name, value);
}

/** Minimize and close, in place of Obsidian's own that the cover hides. */
function addWindowButtons(doc: Document, panel: HTMLElement): void {
	if (panel.querySelector('.bitjang-window')) return;
	const kinds = (['minimize', 'close'] as const).filter((kind) => frameButton(doc, kind));
	if (kinds.length === 0) return;
	// Last in the panel: the keyboard reaches them after the ways to unlock.
	const bar = add(panel, 'div', { class: 'bitjang-window' });
	setStyles(bar, WINDOW_BUTTONS);
	for (const kind of kinds) {
		const label = t(kind === 'minimize' ? 'lock.minimizeWindow' : 'lock.closeWindow');
		const button = add(bar, 'button', { type: 'button', class: `bitjang-window-${kind}`, 'aria-label': label });
		setIcon(button, kind === 'minimize' ? 'minus' : 'x');
		button.addEventListener('click', () => frameButton(doc, kind)?.click());
		// Keeps the focus where it was: typing after the window is back goes on.
		button.addEventListener('mousedown', (event) => event.preventDefault());
		// A held Enter must not close the window.
		button.addEventListener('keydown', (event) => {
			if (event.repeat) event.preventDefault();
		});
	}
}

export interface LockScreenDeps {
	app: App;
	/** `waitMs`: no other password is taken for this long. */
	verify(password: string): Promise<{ ok: boolean; waitMs: number }>;
	/** Documents of every open workspace window. */
	documents(): Iterable<Document>;
	/** Called after the right password was entered. */
	passwordAccepted(): void;
	/** The screen was unlocked, in whatever way. */
	unlocked(): void;
	/** A covered window got the focus. */
	windowFocused(win: Window): void;
	/** Vault-relative folder of this plugin, shown in the help for a lost password. */
	pluginFolder(): string;
	/** The saved password cannot be read: no password can open the screen. */
	passwordUnreadable(): boolean;
	/** Phones, while locked: close what is drawn above the page. */
	dismissNative(documents: Iterable<Document>): void;
	/** Phones: keep notices under the cover. Returns how to undo that. */
	holdNativeNotices(): () => void;
}

interface Cover {
	root: HTMLElement;
	panel: HTMLElement;
	form: HTMLFormElement;
	password: HTMLInputElement;
	submit: HTMLButtonElement;
	/** Unlocks with the password and then sets the device's authentication up anew. */
	reconnect: HTMLButtonElement;
	reconnectNote: HTMLElement;
	/** Both null where the device has no authentication of its own. */
	nativeButton: HTMLButtonElement | null;
	passwordToggle: HTMLButtonElement | null;
	status: HTMLElement;
	/** The seconds of a wait, for the eyes only: a screen reader hears `status` once. */
	countdown: HTMLElement;
	/** The usual help for a forgotten password. */
	help: HTMLElement;
	/** The line of the help that says to open with the device's own authentication. */
	deviceHelp: HTMLElement;
	/** Shown instead of the password form while the saved password cannot be read. */
	recovery: HTMLElement;
	disposers: (() => void)[];
}

// The main window's helpers, not the target window's: a window that has just been
// opened may not have its own yet. Appending moves the element into its document.
function add<K extends keyof HTMLElementTagNameMap>(
	parent: HTMLElement,
	tag: K,
	attributes: Record<string, string> = {},
	text = '',
): HTMLElementTagNameMap[K] {
	const element = createEl(tag);
	for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
	element.textContent = text;
	parent.appendChild(element);
	return element;
}

// The theme is read from the main window: a popout that was just opened does not
// have its theme class yet.
function createOverlay(main: Document, cls: string): HTMLElement {
	const element = createDiv();
	element.className = cls;
	const solid = main.body.classList.contains('theme-light') ? '#ffffff' : '#1e1e1e';
	element.style.setProperty('background-color', solid, 'important');
	for (const [name, value] of Object.entries(ESSENTIAL_STYLES)) element.style.setProperty(name, value, 'important');
	return element;
}

export class LockScreen {
	private readonly deps: LockScreenDeps;
	private readonly covers = new Map<Document, Cover>();
	private readonly shades: HTMLElement[] = [];
	private isLocked = false;
	/** Changes on every lock, so that a late result of an earlier lock is ignored. */
	private epoch = 0;
	private verifying = false;
	private nativeBusy = false;
	/** Only matters next to a device button: without one the password form is always shown. */
	private passwordOpen = false;
	/** The last call of this lock failed in a way that setting up anew mends. */
	private reconnectOffered = false;
	private message = '';
	/** Styles the message as an error, not only by colour. */
	private messageIsError = false;
	/** A wait after wrong passwords that is being counted down. */
	private wait: { startedAt: number; ms: number; timer: number } | null = null;
	private native: NativeAuth | null = null;
	private stopWatching: (() => void)[] = [];

	constructor(deps: LockScreenDeps) {
		this.deps = deps;
	}

	private get mainDocument(): Document {
		return this.deps.app.workspace.containerEl.doc;
	}

	get locked(): boolean {
		return this.isLocked;
	}

	/** How many times it has locked: tells whether a relock came in between. */
	get lockCount(): number {
		return this.epoch;
	}

	/** The cover goes up before native authentication is detected; this makes it the primary way in. */
	setNative(native: NativeAuth | null): void {
		this.native = native;
		this.reconnectOffered = false;
		// It may arrive late (Linux): a password being typed stays in view and focused.
		const typing = Array.from(this.covers.values()).some((cover) => cover.password.value !== '');
		if (typing) this.passwordOpen = true;
		if (!native && this.nativeBusy) {
			// Its answer is dropped, so "Checking…" must not stay.
			this.nativeBusy = false;
			this.setMessage('');
		}
		for (const [doc, cover] of this.covers) {
			if (native) this.addNativeButton(doc, cover);
			else this.removeNativeButton(cover);
		}
		this.render();
		if (typing) return;
		for (const cover of this.covers.values()) (cover.nativeButton ?? cover.password).focus();
	}

	/** Synchronous and idempotent. Throws if the main window cannot be covered. */
	lock(): void {
		if (this.isLocked) return;
		this.isLocked = true;
		this.epoch++;
		this.verifying = false;
		this.nativeBusy = false;
		this.passwordOpen = false;
		this.reconnectOffered = false;
		this.setMessage('');
		this.cover(this.mainDocument);
		for (const doc of this.deps.documents()) this.tryCover(doc);
		this.stopWatching = [
			wrapWindowOpen((win) => {
				this.tryCover(win.document);
				// Obsidian on phones writes the new page only after `open` returned,
				// which throws away a cover put there just now.
				window.queueMicrotask(() => {
					this.tryCover(win.document);
					// A new window may be a sheet: not left for the timer.
					if (Platform.isMobile) this.deps.dismissNative(this.covers.keys());
				});
			}),
			watchPopupInput((doc, event) => {
				if (doc === this.mainDocument || this.covers.has(doc)) return;
				this.tryCover(doc);
				event.preventDefault();
				event.stopPropagation();
			}),
		];
		if (!Platform.isMobile) return;
		this.stopWatching.push(this.deps.holdNativeNotices());
		// Menus, dialogs and sheets of the native interface change nothing in the
		// covered pages, so they are looked for on a timer.
		const dismiss = () => this.deps.dismissNative(this.covers.keys());
		const timer = window.setInterval(dismiss, DISMISS_NATIVE_MS);
		this.stopWatching.push(() => window.clearInterval(timer));
		dismiss();
	}

	/** Like `cover`, for secondary windows: a failure there must not open the main one. */
	tryCover(doc: Document): void {
		try {
			this.cover(doc);
		} catch (error) {
			console.error('Bitjang: could not cover a window', error);
		}
	}

	/** No-op when unlocked or already covered. */
	cover(doc: Document): void {
		if (!this.isLocked) return;
		const existing = this.covers.get(doc);
		if (existing?.root.isConnected) return;
		// The page was written anew and the cover went with it: start over.
		if (existing) this.uncover(doc);
		// A password shown in the settings underneath is masked for after the unlock.
		maskPasswords(doc);
		const win = doc.defaultView;
		const body = doc.body;
		const root = createOverlay(this.mainDocument, 'bitjang');
		// Not the shade: that would close an open sidebar each time the app is left.
		markCoversNativeChrome(root);
		// A fullscreen element is drawn above any z-index.
		if (doc.fullscreenElement) void doc.exitFullscreen().catch(() => undefined);

		const panel = add(root, 'div', {
			class: 'bitjang-panel',
			role: 'dialog',
			'aria-modal': 'true',
			'aria-labelledby': 'bitjang-title',
		});
		setStyles(panel, FIRST_FRAME_PANEL);
		add(panel, 'h2', { id: 'bitjang-title' }, t('lock.title'));
		// Above the field: a phone's keyboard covers what is below it.
		const status = add(panel, 'p', { class: 'bitjang-status', role: 'status' });
		const countdown = add(panel, 'p', { class: 'bitjang-countdown', 'aria-hidden': 'true' });
		const form = add(panel, 'form');
		// Lets password managers offer autofill.
		const username = add(form, 'input', {
			type: 'text',
			name: 'username',
			autocomplete: 'username',
			value: this.deps.app.vault.getName(),
			readonly: '',
			tabindex: '-1',
			'aria-hidden': 'true',
			class: 'bitjang-username',
		});
		setStyles(username, UNSEEN_FIELD);
		const password = add(form, 'input', {
			type: 'password',
			name: 'password',
			autocomplete: 'current-password',
			placeholder: t('lock.passwordLabel'),
			'aria-label': t('lock.passwordLabel'),
		});
		addRevealButton(password);
		const submit = add(form, 'button', { type: 'submit', class: 'mod-cta' }, t('lock.unlock'));
		// Not a submit button: Enter always only unlocks.
		const reconnectNote = add(form, 'p', { class: 'bitjang-reconnect-note' }, platformText('lock.reconnectNote'));
		const reconnect = add(form, 'button', { type: 'button', class: 'bitjang-reconnect' }, t('lock.reconnect'));
		const help = add(panel, 'details');
		add(help, 'summary', {}, t('lock.forgotSummary'));
		const deviceHelp = add(help, 'p', {}, platformText('lock.forgot.device'));
		add(help, 'p', {}, t('lock.forgot.otherDevice'));
		add(help, 'p', {}, t('lock.forgot.folder', { path: this.deps.pluginFolder() }));
		add(help, 'p', {}, t('lock.forgot.warning'));
		const recovery = add(panel, 'div', { class: 'bitjang-recovery', role: 'alert', tabindex: '-1' });
		recovery.hidden = true;
		add(recovery, 'p', { class: 'bitjang-recovery-title' }, t('lock.unreadable.title'));
		add(recovery, 'p', {}, t('lock.unreadable.why'));
		add(recovery, 'p', {}, t('lock.unreadable.intro'));
		const steps = add(recovery, 'ul');
		add(steps, 'li', {}, platformText('lock.unreadable.device'));
		add(steps, 'li', {}, t('lock.unreadable.update'));
		add(steps, 'li', {}, t('lock.unreadable.file', { path: this.deps.pluginFolder() }));
		if (Platform.isAndroidApp) add(recovery, 'p', {}, t('lock.unreadable.android'));

		const cover: Cover = {
			root,
			panel,
			form,
			password,
			submit,
			reconnect,
			reconnectNote,
			nativeButton: null,
			passwordToggle: null,
			status,
			countdown,
			help,
			deviceHelp,
			recovery,
			disposers: [],
		};
		this.addNativeButton(doc, cover);
		addWindowButtons(doc, panel);
		// Registered before the DOM is touched, so `unlock` can undo a partial cover.
		this.covers.set(doc, cover);

		form.addEventListener('submit', (event) => {
			event.preventDefault();
			void this.submit(cover);
		});
		reconnect.addEventListener('click', () => void this.submit(cover, this.native?.reconnect));
		// As on the device button: a held Enter must not press it.
		reconnect.addEventListener('keydown', (event) => {
			if (event.repeat) event.preventDefault();
		});

		cover.disposers.push(() => root.remove());
		body.appendChild(root);

		// Everything behind the cover stops being clickable and focusable.
		const inerted = new Set<Element>();
		const makeInert = (node: Node) => {
			if (node === root || node.nodeType !== Node.ELEMENT_NODE) return;
			const element = node as Element;
			if (element.hasAttribute('inert')) return;
			element.setAttribute('inert', '');
			inerted.add(element);
		};
		cover.disposers.push(() => inerted.forEach((element) => element.removeAttribute('inert')));
		Array.from(body.children).forEach(makeInert);

		// An empty scope without a parent swallows every Obsidian hotkey. Obsidian
		// keeps one scope stack per window and can only push to the active one.
		const keymap = this.deps.app.keymap;
		const scope = new Scope();
		const raise = () => {
			if (!this.covers.has(doc) || activeWindow !== win) return;
			keymap.popScope(scope);
			keymap.pushScope(scope);
		};
		// Deferred: Obsidian updates `activeWindow` in its own focus listener.
		const raiseSoon = () => void window.setTimeout(raise, 0);
		cover.disposers.push(() => keymap.popScope(scope));
		raise();
		raiseSoon();

		// Modals, menus and notices added later; the cover itself if something removes it.
		const bodyObserver = new MutationObserver((mutations) => {
			for (const mutation of mutations) mutation.addedNodes.forEach(makeInert);
			// A window covered as it opened gets its title bar afterwards.
			addWindowButtons(doc, panel);
			if (root.parentNode !== body) body.appendChild(root);
			raise();
		});
		bodyObserver.observe(body, { childList: true });
		cover.disposers.push(() => bodyObserver.disconnect());

		// The window title contains the note name (task bar, Mission Control).
		cover.disposers.push(guardTitle(doc, LOCKED_TITLE));

		const preferred = () => cover.nativeButton ?? password;
		if (win) {
			const onFocus = () => {
				raiseSoon();
				if (!root.contains(doc.activeElement)) preferred().focus();
				this.deps.windowFocused(win);
			};
			const onPageHide = () => this.uncover(doc);
			win.addEventListener('focus', onFocus);
			doc.addEventListener('focusin', raiseSoon);
			if (win !== window) win.addEventListener('pagehide', onPageHide);
			cover.disposers.push(() => {
				win.removeEventListener('focus', onFocus);
				doc.removeEventListener('focusin', raiseSoon);
				win.removeEventListener('pagehide', onPageHide);
			});
		}

		this.render();
		preferred().focus();
	}

	private addNativeButton(doc: Document, cover: Cover): void {
		const native = this.native;
		if (!native || cover.nativeButton) return;
		const button = add(cover.panel, 'button', { type: 'button', class: 'mod-cta' }, native.label);
		button.addEventListener('click', () => {
			if (doc.defaultView) void this.runNative(doc.defaultView);
		});
		// A held Enter (e.g. from the command palette) must not press the button.
		button.addEventListener('keydown', (event) => {
			if (event.repeat) event.preventDefault();
		});
		cover.form.id = 'bitjang-form';
		const toggle = add(cover.panel, 'button', {
			type: 'button',
			class: 'bitjang-toggle',
			'aria-controls': cover.form.id,
		});
		toggle.addEventListener('click', () => {
			this.passwordOpen = !this.passwordOpen;
			maskPasswords(doc);
			this.render();
			// Collapsing hides the field that may have the focus.
			(this.passwordOpen ? cover.password : button).focus();
		});
		// Above the password form, which is now the backup and starts collapsed.
		cover.panel.insertBefore(button, cover.status);
		cover.panel.insertBefore(toggle, cover.status);
		cover.submit.classList.remove('mod-cta');
		cover.nativeButton = button;
		cover.passwordToggle = toggle;
	}

	private removeNativeButton(cover: Cover): void {
		if (!cover.nativeButton) return;
		cover.nativeButton.remove();
		cover.passwordToggle?.remove();
		cover.nativeButton = null;
		cover.passwordToggle = null;
		cover.submit.classList.add('mod-cta');
	}

	uncover(doc: Document): void {
		const cover = this.covers.get(doc);
		if (!cover) return;
		this.covers.delete(doc);
		// Reverse order: stop observing before the DOM is restored.
		for (const dispose of cover.disposers.reverse()) {
			try {
				dispose();
			} catch (error) {
				console.error('Bitjang: cleanup failed', error);
			}
		}
	}

	/** Idempotent. Restores everything, including a shade. */
	unlock(): void {
		this.unshade();
		if (!this.isLocked) return;
		this.isLocked = false;
		this.stopWait();
		for (const stop of this.stopWatching.splice(0)) stop();
		for (const doc of Array.from(this.covers.keys())) this.uncover(doc);
		this.native?.cancel();
		this.deps.unlocked();
	}

	/** Hides the screen only (no inert, no key blocking), for the recent-apps preview. */
	shade(): void {
		if (this.isLocked || this.shades.length > 0) return;
		for (const doc of new Set([this.mainDocument, ...this.deps.documents()])) {
			const shade = createOverlay(this.mainDocument, 'bitjang');
			doc.body.appendChild(shade);
			this.shades.push(shade);
		}
	}

	unshade(): void {
		for (const shade of this.shades.splice(0)) shade.remove();
	}

	/** The data changed (read at start, or from Sync): show what applies now. */
	refresh(): void {
		this.render();
		if (!this.isLocked || !this.deps.passwordUnreadable()) return;
		// Nothing to type: the keyboard goes to the device button, else to the message.
		for (const cover of this.covers.values()) (cover.nativeButton ?? cover.recovery).focus();
	}

	/** Opens the device's own authentication dialog. */
	async runNative(win: Window): Promise<void> {
		const native = this.native;
		if (!native || !this.isLocked || this.nativeBusy) return;
		const epoch = this.epoch;
		this.nativeBusy = true;
		this.reconnectOffered = false;
		this.setMessage(native.messages?.waiting ?? t('lock.checking'));
		this.render();
		const result = await native.authenticate(win);
		// Also not from a dialog that has been taken away meanwhile.
		if (!this.isLocked || epoch !== this.epoch || this.native !== native) return;
		this.nativeBusy = false;
		if (result === 'ok') {
			this.unlock();
			return;
		}
		const message =
			result === 'denied'
				? (native.messages?.denied ?? t('lock.nativeDenied'))
				: (native.messages?.unavailable ?? t('lock.nativeUnavailable'));
		this.setMessage(result === 'busy' ? (native.messages?.busy ?? message) : message, true);
		if (result === 'unavailable' || native.openPasswordOnFailure) this.passwordOpen = true;
		this.reconnectOffered = result === 'denied' && native.reconnect?.offered() === true;
		this.render();
		// Disabling the button dropped the keyboard focus. Leave it alone if the
		// user has started on the password meanwhile.
		const cover = this.covers.get(win.document);
		if (cover && win.document.activeElement !== cover.password) {
			(result === 'denied' && cover.nativeButton ? cover.nativeButton : cover.password).focus();
		}
	}

	/** `reconnect`: what the button pressed asks for after unlocking; never kept. */
	private async submit(cover: Cover, reconnect?: NativeAuth['reconnect']): Promise<void> {
		const value = cover.password.value;
		maskPasswords(cover.password.ownerDocument);
		if (!value) {
			// The button was tapped before anything was typed.
			if (reconnect) cover.password.focus();
			return;
		}
		if (this.verifying) return;
		const epoch = this.epoch;
		this.verifying = true;
		this.setMessage(t('lock.checking'));
		this.render();
		let ok = false;
		let waitMs = 0;
		let failed = false;
		try {
			({ ok, waitMs } = await this.deps.verify(value));
		} catch (error) {
			// Stays locked: the self-test at start already proved that hashing works.
			console.error('Bitjang: could not check the password', error);
			failed = true;
		}
		if (!this.isLocked || epoch !== this.epoch) return;
		this.verifying = false;
		if (ok) {
			this.deps.passwordAccepted();
			this.unlock();
			try {
				reconnect?.run();
			} catch (error) {
				console.error('Bitjang: could not start connecting again', error);
			}
			return;
		}
		if (waitMs > 0) this.startWait(waitMs);
		else this.setMessage(failed ? t('lock.checkFailed') : t('lock.wrongPassword'), true);
		if (!failed) cover.password.value = '';
		this.render();
	}

	private startWait(ms: number): void {
		this.setMessage(t('lock.wait', { n: Math.ceil(ms / 1000) }), true);
		const startedAt = Date.now();
		const timer = window.setInterval(() => {
			if (waitSecondsLeft(startedAt, ms, Date.now()) === 0) this.setMessage(t('lock.waitOver'));
			this.render();
		}, 500);
		this.wait = { startedAt, ms, timer };
	}

	private stopWait(): void {
		if (this.wait) window.clearInterval(this.wait.timer);
		this.wait = null;
	}

	/** Any new message ends a countdown. */
	private setMessage(message: string, isError = false): void {
		this.stopWait();
		this.message = message;
		this.messageIsError = isError && message !== '';
	}

	private render(): void {
		for (const cover of this.covers.values()) {
			// Written only when it differs, so that it is not read out again.
			if (cover.status.textContent !== this.message) cover.status.textContent = this.message;
			cover.status.classList.toggle('bitjang-error', this.messageIsError);
			// During a wait the message is for screen readers and the seconds are shown.
			const wait = this.wait;
			cover.status.classList.toggle('bitjang-unseen', wait !== null);
			cover.countdown.hidden = wait === null;
			if (wait) cover.countdown.textContent = t('lock.wait', { n: waitSecondsLeft(wait.startedAt, wait.ms, Date.now()) });
			if (cover.nativeButton) cover.nativeButton.disabled = this.nativeBusy;
			// No saved password to compare with: no form, no toggle, no help for a lost one.
			const blocked = this.deps.passwordUnreadable();
			cover.recovery.hidden = !blocked;
			cover.help.hidden = blocked;
			// Nothing to open with where there is no button for it.
			cover.deviceHelp.hidden = cover.nativeButton === null;
			cover.form.hidden = blocked || (cover.nativeButton !== null && !this.passwordOpen);
			cover.reconnect.hidden = cover.reconnectNote.hidden = !this.reconnectOffered;
			if (!cover.passwordToggle) continue;
			cover.passwordToggle.hidden = blocked;
			cover.passwordToggle.textContent = this.passwordOpen ? t('lock.hidePassword') : t('lock.usePassword');
			cover.passwordToggle.setAttribute('aria-expanded', String(this.passwordOpen));
		}
	}
}
