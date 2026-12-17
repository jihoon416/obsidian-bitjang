import { Platform } from 'obsidian';
import { t } from './i18n.ts';
import type { NativeResult } from './logic.ts';
import { nativeHandleOf, touchIdPrompt } from './platform/internals.ts';
import { runFprintd, type FileInfo } from './platform/fprintd.ts';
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
	messages?: { waiting: string; denied: string; unavailable: string };
	/** Unfold the password form after any failure, not only after `unavailable`. */
	openPasswordOnFailure?: boolean;
}

export interface NativeOptions {
	/** Linux only: the experimental fingerprint switch of this device. */
	linuxFingerprint: boolean;
}

/**
 * Desktop only (Android: android-helper.ts). Null on mobile, on Linux unless the
 * experimental fingerprint is switched on, or when the needed API is missing.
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
			authenticate: async () => {
				try {
					// Loaded only here, so mobile never touches Node modules.
					const nodeRequire = (id: string) => (window as unknown as { require(id: string): unknown }).require(id);
					const { execFile } = nodeRequire('child_process') as { execFile: ExecFile };
					const fs = nodeRequire('fs') as { statSync(path: string): { isFile(): boolean; mode: number } };
					const inspect = (path: string): FileInfo | null => {
						try {
							const stat = fs.statSync(path);
							return { isFile: stat.isFile(), mode: stat.mode };
						} catch {
							return null;
						}
					};
					pending = new AbortController();
					return await runFprintd(execFile, inspect, pending.signal);
				} catch {
					return 'unavailable';
				}
			},
			cancel: () => pending?.abort(),
			cancelEndsPrompt: true,
			messages: {
				waiting: t('native.fprintdWaiting'),
				denied: t('native.fprintdDenied'),
				unavailable: t('native.fprintdUnavailable'),
			},
			// Experimental: whatever goes wrong, the password is one click away.
			openPasswordOnFailure: true,
		};
	}

	return null;
}
