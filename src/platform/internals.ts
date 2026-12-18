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
