// No `obsidian` import and `execFile` is injected, so `node --test` can load this file.
import { encodePowerShell, parseHelloOutput, type NativeResult } from '../logic.ts';
import { HELLO_PS } from './hello-script.ts';

const TIMEOUT_MS = 90_000;

export type ExecFile = (
	file: string,
	args: string[],
	options: {
		cwd: string;
		env: Record<string, string | undefined>;
		windowsHide: boolean;
		timeout: number;
		maxBuffer: number;
		signal: AbortSignal;
	},
	callback: (error: { code?: unknown; killed?: boolean } | null, stdout: string) => void,
) => { stdin: { end(): void } | null };

/** Shows the Windows Hello dialog through Windows PowerShell 5.1. Never rejects. */
export function runHello(
	execFile: ExecFile,
	baseEnv: Record<string, string | undefined>,
	hwnd: string | null,
	signal: AbortSignal,
	/** Text of the dialog (the language of the app); the script has an English one of its own. */
	message = '',
): Promise<NativeResult> {
	const root = baseEnv['SystemRoot'] ?? 'C:\\Windows';
	const env = {
		...baseEnv,
		BITJANG_MODE: 'verify',
		BITJANG_HWND: hwnd !== null && /^[0-9]+$/.test(hwnd) ? hwnd : '',
		// Data in an environment variable, never inserted into the script.
		BITJANG_MSG: message,
	} as Record<string, string | undefined>;
	// Keeps PowerShell 7 module paths from leaking into 5.1.
	delete env['PSModulePath'];

	return new Promise((resolve) => {
		try {
			const child = execFile(
				`${root}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`,
				['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encodePowerShell(HELLO_PS)],
				{ cwd: `${root}\\System32`, env, windowsHide: true, timeout: TIMEOUT_MS, maxBuffer: 64 * 1024, signal },
				(error, stdout) => {
					// `killed`: timed out or cancelled.
					if (error?.killed || signal.aborted) return resolve('denied');
					const exitCode = !error ? 0 : typeof error.code === 'number' ? error.code : -1;
					resolve(parseHelloOutput(String(stdout), exitCode));
				},
			);
			// Otherwise PowerShell may wait on stdin.
			child.stdin?.end();
		} catch {
			resolve('unavailable');
		}
	});
}
