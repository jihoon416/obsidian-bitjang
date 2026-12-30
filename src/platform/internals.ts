// Every use of an undocumented API lives in this file. Each one checks that the
// API exists and, where it patches something, returns a function that undoes it.
import type { App } from 'obsidian';

interface NativeHandleSource {
	getNativeWindowHandle(): Uint8Array;
}

interface InternalWindow {
	electron?: {
		remote?: {
			systemPreferences?: { promptTouchID?: unknown };
			getCurrentWindow?(): NativeHandleSource;
		};
	};
	electronWindow?: NativeHandleSource;
}

function internals(win: Window): InternalWindow {
	return win as unknown as InternalWindow;
}

/** Returns a caller for the macOS Touch ID dialog, or null if this build has none. */
export function touchIdPrompt(): ((reason: string) => Promise<void>) | null {
	// Looked up again on every call, so a test can replace `electron.remote` at any time.
	const find = () => {
		const preferences = internals(window).electron?.remote?.systemPreferences;
		return typeof preferences?.promptTouchID === 'function'
			? (preferences as { promptTouchID(reason: string): Promise<void> })
			: null;
	};
	if (!find()) return null;
	// `reason` must never be empty: Electron 33 crashes on an empty string.
	return async (reason) => {
		const preferences = find();
		if (!preferences) throw new Error('Touch ID is not available');
		await preferences.promptTouchID(reason);
	};
}

/** Decimal HWND of the Electron window behind `win`, used as the owner of the Hello dialog. */
export function nativeHandleOf(win: Window): string | null {
	try {
		const source = internals(win).electronWindow ?? internals(window).electron?.remote?.getCurrentWindow?.();
		const handle = source?.getNativeWindowHandle();
		if (!handle || handle.byteLength < 4) return null;
		const view = new DataView(handle.buffer, handle.byteOffset, handle.byteLength);
		return String(handle.byteLength >= 8 ? view.getBigUint64(0, true) : view.getUint32(0, true));
	} catch {
		return null;
	}
}

/**
 * The minimize or close button that Obsidian draws itself (Windows and Linux,
 * unless the window uses the system's frame), or null. A cover hides it; clicking
 * it from code still works while it is inert.
 */
export function frameButton(doc: Document, kind: 'minimize' | 'close'): HTMLElement | null {
	// The whole path from the body: a note can render an element with these classes.
	return doc.querySelector<HTMLElement>(`body > .titlebar .titlebar-button-container.mod-right > .titlebar-button.mod-${kind}`);
}

type OpenWindow = (this: void, ...args: Parameters<Window['open']>) => Window | null;

/**
 * Obsidian 1.13+ opens settings and the plugin browser in new windows that emit
 * no workspace event. All of them go through `window.open`. The original call is
 * never blocked: returning null would break Obsidian's layout restore.
 */
export function wrapWindowOpen(onWindow: (win: Window) => void): () => void {
	// Typed as a plain function property: the exact reference is needed to restore it.
	const host = window as unknown as { open: OpenWindow };
	const original = host.open;
	if (typeof original !== 'function') return () => undefined;
	let active = true;
	const wrapped: OpenWindow = (...args) => {
		const opened = Reflect.apply(original, window, args) as Window | null;
		if (opened && active) {
			try {
				onWindow(opened);
			} catch (error) {
				console.error('Bitjang: could not cover a new window', error);
			}
		}
		return opened;
	};
	host.open = wrapped;
	return () => {
		active = false;
		if (host.open === wrapped) host.open = original;
	};
}

/** Closes the settings window or modal. Does nothing if it is not open. */
export function closeSettings(app: App): void {
	try {
		const setting = (app as unknown as { setting?: { close?: unknown } }).setting;
		if (typeof setting?.close === 'function') (setting as { close(): void }).close();
	} catch (error) {
		console.error('Bitjang: could not close settings', error);
	}
}

/**
 * Obsidian re-dispatches input events of its popup windows on the main window,
 * marked `isRelayed`. This is the only way to find a popup (e.g. the plugin
 * browser) that was already open before the lock. Cancelling the relayed event
 * cancels the original one.
 */
export function watchPopupInput(onInput: (doc: Document, event: Event) => void): () => void {
	const types = ['mousemove', 'mousedown', 'click', 'keydown'];
	const listener = (event: Event) => {
		if (!(event as { isRelayed?: boolean }).isRelayed) return;
		const node = event.target as Partial<Node> | null;
		const doc = node?.ownerDocument ?? (node as Document | null);
		if (doc?.body) onInput(doc, event);
	};
	for (const type of types) window.addEventListener(type, listener, true);
	return () => {
		for (const type of types) window.removeEventListener(type, listener, true);
	};
}

interface CustomCss {
	enabledSnippets?: { has?(name: string): boolean };
	readSnippets?(): unknown;
	setCssEnabledStatus?(name: string, enabled: boolean): unknown;
}

export interface SnippetSwitch {
	isOn(name: string): boolean;
	/** Makes Obsidian look into the snippets folder again, then turns the snippet on or off. */
	set(name: string, on: boolean): Promise<void>;
	/**
	 * Makes a file written just now show up under Appearance > CSS snippets. That
	 * page redraws only on `css-change`, which reading the folder does not send.
	 */
	reload(): Promise<void>;
}

/** Obsidian's own switches under Appearance > CSS snippets, or null if this build has none. */
export function snippetSwitch(app: App): SnippetSwitch | null {
	const css = (app as unknown as { customCss?: CustomCss }).customCss;
	if (
		typeof css?.enabledSnippets?.has !== 'function' ||
		typeof css.readSnippets !== 'function' ||
		typeof css.setCssEnabledStatus !== 'function'
	) {
		return null;
	}
	const reload = async () => {
		await css.readSnippets?.();
	};
	return {
		isOn: (name) => css.enabledSnippets?.has?.(name) === true,
		reload: async () => {
			await reload();
			app.workspace.trigger('css-change');
		},
		set: async (name, on) => {
			await reload();
			await css.setCssEnabledStatus?.(name, on);
		},
	};
}

/**
 * Obsidian 1.16+ on phones draws its bars and buttons outside the web view, above
 * any z-index. It hides them, and closes an open sidebar, while an element with
 * this attribute is a child of the main window's body. Ignored everywhere else.
 */
export function markCoversNativeChrome(element: HTMLElement): void {
	element.setAttribute('data-covers-native-chrome', 'true');
}

interface NativeChrome {
	menus?: {
		/** Menus shown by the system, not in the page. */
		menus?: Map<number, { menu?: { hide?(): void } }>;
		/** Confirmation dialogs shown by the system. */
		alerts?: Map<number, unknown>;
		handler?: { postMessage?(message: unknown): void };
	} | null;
	/** Notices shown by the system, above the page. */
	notices?: {
		present?: (...args: unknown[]) => unknown;
		/** Moves the ones on screen back into the page. */
		restore?(): void;
	} | null;
	/** iPhone: the search field and result rows of switchers and palettes. */
	searchField?: {
		searches?: unknown[];
		/** Moves them back into the page. */
		restore?(): void;
	} | null;
}

function nativeChrome(app: App): NativeChrome | null | undefined {
	return (app as unknown as { nativeChrome?: NativeChrome | null }).nativeChrome;
}

/**
 * Keeps new notices in the page, where a cover hides them: a system notice can be
 * read and tapped above the lock screen. Returns how to let them go again. Does
 * nothing without the native interface. Those already shown are moved back by
 * `dismissNativeSurfaces`.
 */
export function holdNativeNotices(app: App): () => void {
	const nothing = () => undefined;
	try {
		const notices = nativeChrome(app)?.notices;
		const original = notices?.present;
		if (!notices || typeof original !== 'function') return nothing;
		const own = Object.prototype.hasOwnProperty.call(notices, 'present');
		let active = true;
		// Null is Obsidian's own answer for "show it in the page".
		const held = (...args: unknown[]): unknown => (active ? null : Reflect.apply(original, notices, args));
		notices.present = held;
		return () => {
			active = false;
			if (notices.present !== held) return;
			if (own) notices.present = original;
			else delete notices.present;
		};
	} catch (error) {
		console.error('Bitjang: could not keep notices in the page', error);
		return nothing;
	}
}

/**
 * Closes what Obsidian 1.16+ shows outside the page and a cover therefore cannot
 * hide: notices, the iPhone search field, menus, confirmation dialogs and sheets
 * (settings, the plugin browser, ...). `documents` are searched for the page side of a dialog. Does nothing without
 * the native interface's object (desktop, Obsidian before 1.16). Never throws.
 */
export function dismissNativeSurfaces(app: App, documents: Iterable<Document>): void {
	const chrome = nativeChrome(app);
	if (!chrome) return;
	const attempt = (step: () => void) => {
		try {
			step();
		} catch (error) {
			console.error('Bitjang: could not close a part of the native interface', error);
		}
	};
	attempt(() => chrome.notices?.restore?.());
	// Only with a search open: restoring also tells the system to remove the field.
	attempt(() => {
		if (chrome.searchField?.searches?.length) chrome.searchField.restore?.();
	});
	attempt(() => {
		for (const { menu } of Array.from(chrome.menus?.menus?.values() ?? [])) attempt(() => menu?.hide?.());
	});
	// Cancel in the page first, so that Obsidian ends the dialog as the user would.
	attempt(() => {
		for (const doc of documents) {
			for (const dialog of Array.from(doc.querySelectorAll('.modal-container.mod-native-alert'))) {
				const cancel = dialog.querySelector<HTMLElement>('.mod-cancel') ?? dialog.querySelector<HTMLElement>('.modal-close-button');
				attempt(() => cancel?.click());
			}
		}
	});
	// A dialog without such a button: take it off the screen.
	attempt(() => {
		const { alerts, handler } = chrome.menus ?? {};
		for (const id of Array.from(alerts?.keys() ?? [])) {
			handler?.postMessage?.({ dismissAlert: id });
			alerts?.delete(id);
		}
	});
	// The event the native side sends when the user swipes a sheet away. Index 0 is
	// the lowest sheet: closing it closes the ones above. No listener without one.
	attempt(() => {
		window.dispatchEvent(new CustomEvent('native-sheet-dismissed', { detail: { index: 0 } }));
	});
	closeSettings(app);
}

/**
 * Opens a link of another app (Android) without navigating the page. On phones
 * Obsidian 1.16 closes a native sheet (settings, and a dialog opened from there)
 * on the window's `beforeunload`, which `location.assign` fires although the page
 * stays. A frame's navigation does not fire it, and Android hands its link to the
 * same handler. The frame is left in place until the next link or `remove`.
 */
export function linkOpener(doc: () => Document): { open(url: string): void; remove(): void } {
	let frame: HTMLIFrameElement | null = null;
	const remove = () => {
		frame?.remove();
		frame = null;
	};
	return {
		open: (url) => {
			// A new one each time: the same address set again loads nothing.
			remove();
			const page = doc();
			frame = page.createElement('iframe');
			frame.hidden = true;
			frame.src = url;
			// Not in the body: the lock screen makes what is added there inert.
			page.documentElement.appendChild(frame);
		},
		remove,
	};
}
