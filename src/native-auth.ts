import { Platform } from 'obsidian';
import { t } from './i18n.ts';
import type { NativeResult } from './logic.ts';
import { nativeHandleOf, touchIdPrompt } from './platform/internals.ts';
import { probeFprintd, runFprintd, type FileInfo, type FprintdState } from './platform/fprintd.ts';
import { runHello, type ExecFile } from './platform/windows-hello.ts';

export interface NativeAuth {
	/** Button text. */
	label: string;
	/** Never rejects. `win` is the window the dialog belongs to. */
	authenticate(win: Window): Promise<NativeResult>;
	/** Kills a pending helper process. */
	cancel(): void;
	/** False if the dialog stays open after `cancel` and can still succeed. */
	cancelEndsPrompt: boolean;
	/** Status texts of the lock screen, where the desktop wording does not fit. */
	messages?: { waiting: string; denied: string; unavailable: string; busy?: string };
	/** Unfold the password form after any failure, not only after `unavailable`. */
	openPasswordOnFailure?: boolean;
	/** A way to set this up anew, offered on the lock screen next to the password. */
	reconnect?: {
		/** Asked right after a failed call: was it one that only a new setup mends? */
		offered(): boolean;
		/** Only after the right password has just unlocked the screen. */
		run(): void;
	};
}

/** Node modules, loaded only on demand so that mobile never touches them. */
function nodeRequire(id: string): unknown {
	return (window as unknown as { require(id: string): unknown }).require(id);
}

/** Null for anything that cannot be looked at. */
function inspectFile(path: string): FileInfo | null {
	try {
		const fs = nodeRequire('fs') as { statSync(path: string): { isFile(): boolean; mode: number; uid: number } };
		const stat = fs.statSync(path);
		return { isFile: stat.isFile(), mode: stat.mode, uid: stat.uid };
	} catch {
		return null;
	}
}

/** Linux desktop: is there a program, a reader and an enrolled finger? Never rejects. */
export async function probeLinuxFingerprint(): Promise<FprintdState> {
	try {
		const { execFile } = nodeRequire('child_process') as { execFile: ExecFile };
		const os = nodeRequire('os') as { userInfo(): { username: string } };
		return await probeFprintd(execFile, inspectFile, os.userInfo().username);
	} catch {
		return 'no-finger';
	}
}

/**
 * The system shows no dialog, so the user cannot see that the sensor is being
 * listened to: stop when the window is left, hidden or closed. That also frees
 * the sensor for sudo and the screen lock, and leaves no program behind.
 */
function abortWhenLeft(win: Window, controller: AbortController): () => void {
	const stop = () => controller.abort();
	const hidden = () => {
		if (win.document.visibilityState === 'hidden') stop();
	};
	const listeners: [Window, string][] = [[win, 'blur']];
	for (const target of new Set([win, window])) listeners.push([target, 'pagehide'], [target, 'beforeunload']);
	for (const [target, type] of listeners) target.addEventListener(type, stop);
	win.document.addEventListener('visibilitychange', hidden);
	return () => {
		for (const [target, type] of listeners) target.removeEventListener(type, stop);
		win.document.removeEventListener('visibilitychange', hidden);
	};
}

export interface NativeOptions {
	/** Linux only: the switch of this device is on and `probeLinuxFingerprint` said `ready`. */
	linuxFingerprint: boolean;
}

/**
 * Desktop only (phones: phone-helper.ts). Null on mobile, on Linux unless
 * asked for, or when the needed API is missing.
 */
export function getNativeAuth({ linuxFingerprint }: NativeOptions = { linuxFingerprint: false }): NativeAuth | null {
	if (!Platform.isDesktopApp) return null;

	if (Platform.isMacOS) {
		const prompt = touchIdPrompt();
		if (!prompt) return null;
		return {
			label: t('native.touchIdButton'),
			authenticate: () =>
				prompt(t('native.touchIdReason')).then(
					(): NativeResult => 'ok',
					(): NativeResult => 'denied',
				),
			// Electron offers no way to close the dialog; a late result is ignored.
			cancel: () => undefined,
			cancelEndsPrompt: false,
		};
	}

	if (Platform.isWin) {
		let pending: AbortController | null = null;
		return {
			label: t('native.helloButton'),
			authenticate: async (win) => {
				try {
					// Loaded only here, so mobile never touches Node modules.
					const childProcess = (window as unknown as { require(id: 'child_process'): { execFile: ExecFile } })
						.require('child_process');
					pending = new AbortController();
					return await runHello(childProcess.execFile, process.env, nativeHandleOf(win), pending.signal, t('native.helloReason'));
				} catch {
					return 'unavailable';
				}
			},
			cancel: () => pending?.abort(),
			cancelEndsPrompt: true,
		};
	}

	if (Platform.isLinux && linuxFingerprint) {
		let pending: AbortController | null = null;
		return {
			label: t('native.fprintdButton'),
			authenticate: async (win) => {
				const controller = new AbortController();
				pending = controller;
				let stopWatching: (() => void) | null = null;
				try {
					const { execFile } = nodeRequire('child_process') as { execFile: ExecFile };
					stopWatching = abortWhenLeft(win, controller);
					return await runFprintd(execFile, inspectFile, controller.signal);
				} catch {
					return 'unavailable';
				} finally {
					stopWatching?.();
				}
			},
			cancel: () => pending?.abort(),
			cancelEndsPrompt: true,
			messages: {
				waiting: t('native.fprintdWaiting'),
				denied: t('native.fprintdDenied'),
				unavailable: t('native.fprintdUnavailable'),
				busy: t('native.fprintdBusy'),
			},
			// Experimental: whatever goes wrong, the password is one click away.
			openPasswordOnFailure: true,
		};
	}

	return null;
}
