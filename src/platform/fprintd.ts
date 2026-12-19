// Linux fingerprint through `fprintd-verify` (experimental, on by default, not
// tested on real hardware). No `obsidian` import and `execFile` is injected, so
// `node --test` can load this file.
import type { NativeResult } from '../logic.ts';
import type { ExecFile } from './windows-hello.ts';

/**
 * The only folders the programs are looked for in. Never `PATH`: a program of the
 * same name earlier on the path must not be able to answer "verified". The last
 * one is NixOS.
 */
export const FPRINTD_DIRS: readonly string[] = [
	'/usr/bin',
	'/usr/sbin',
	'/bin',
	'/usr/local/bin',
	'/run/current-system/sw/bin',
];
/** fprintd-verify itself waits until a finger is on the sensor; this ends the wait. */
export const FPRINTD_TIMEOUT_MS = 30_000;
/** fprintd-list only asks the daemon (which may have to be started first). */
export const FPRINTD_LIST_TIMEOUT_MS = 10_000;
/**
 * Any enrolled finger. Without it fprintd-verify asks for the first enrolled one
 * only. On a reader that cannot identify, the daemon still checks a single finger.
 */
export const FPRINTD_VERIFY_ARGS: readonly string[] = ['-f', 'any'];

/**
 * What "off" is stored as. Not `false`: Obsidian's `saveLocalStorage` removes the
 * key for any falsy value, and a missing key means on.
 */
export const LINUX_FINGERPRINT_OFF = 'off';

/** What to store for this device: nothing for on, which is the default. */
export function linuxFingerprintToStore(on: boolean): string | null {
	return on ? null : LINUX_FINGERPRINT_OFF;
}

/** The stored switch of this device: on unless it was turned off. */
export function linuxFingerprintFrom(stored: unknown): boolean {
	return stored !== LINUX_FINGERPRINT_OFF;
}

/** What `fs.statSync` says about a candidate, reduced to what is checked. */
export interface FileInfo {
	isFile: boolean;
	mode: number;
	uid: number;
}

export type FprintdProgram = 'fprintd-verify' | 'fprintd-list';

/** The first candidate that is an executable regular file, owned by root and writable by root only. */
export function findFprintd(
	inspect: (path: string) => FileInfo | null,
	name: FprintdProgram = 'fprintd-verify',
): string | null {
	for (const dir of FPRINTD_DIRS) {
		const path = `${dir}/${name}`;
		const info = inspect(path);
		if (info && info.isFile && info.uid === 0 && (info.mode & 0o111) !== 0 && (info.mode & 0o022) === 0) return path;
	}
	return null;
}

const MATCH = 'Verify result: verify-match (done)';
const NO_MATCH = 'Verify result: verify-no-match (done)';

/**
 * Success needs exit code 0 AND the last `Verify result:` line to be exactly the
 * final match. Anything else is not a success: a recognised mismatch is `denied`,
 * a sensor that another program holds is `busy`, all the rest (errors, no sensor,
 * nothing enrolled, odd output) is `unavailable`.
 */
export function parseFprintdOutput(stdout: string, exitCode: number): NativeResult {
	const results = stdout
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.startsWith('Verify result:'));
	const last = results[results.length - 1];
	if (last === MATCH && exitCode === 0) return 'ok';
	if (last === NO_MATCH) return 'denied';
	if (last === undefined && stdout.includes('net.reactivated.Fprint.Error.AlreadyInUse')) return 'busy';
	return 'unavailable';
}

/**
 * What the program gets: a fixed language (so that the output can be read) and nothing
 * else, whatever the app's own environment holds (zero inherited variables). Not not `DBUS_SYSTEM_BUS_ADDRESS` (a socket of the attacker's choosing could
 * answer "match"), not `HOME`, `PATH`, `LD_*`, `XDG_*`, nor `USER`/`LOGNAME` (which
 * user is checked must not be steerable either). It talks to the system bus at its
 * fixed place and finds the current user itself.
 */
export function fprintdEnv(): Record<string, string> {
	return { LC_ALL: 'C', LANG: 'C' };
}

/** Runs fprintd-verify for the current user. Never rejects. */
export function runFprintd(
	execFile: ExecFile,
	inspect: (path: string) => FileInfo | null,
	signal: AbortSignal,
	timeoutMs: number = FPRINTD_TIMEOUT_MS,
): Promise<NativeResult> {
	return new Promise((resolve) => {
		try {
			const program = findFprintd(inspect);
			if (!program) return resolve('unavailable');
			const child = execFile(
				program,
				[...FPRINTD_VERIFY_ARGS],
				{ cwd: '/', env: fprintdEnv(), windowsHide: false, timeout: timeoutMs, maxBuffer: 64 * 1024, signal },
				(error, stdout) => {
					// `killed`: timed out or cancelled. Either way, no fingerprint was accepted.
					if (error?.killed || signal.aborted) return resolve('denied');
					const exitCode = !error ? 0 : typeof error.code === 'number' ? error.code : -1;
					resolve(parseFprintdOutput(String(stdout), exitCode));
				},
			);
			child.stdin?.end();
		} catch {
			resolve('unavailable');
		}
	});
}

/** What the computer offers: only `ready` shows a fingerprint button. */
export type FprintdState = 'ready' | 'no-program' | 'no-finger';

/**
 * Asks fprintd-list whether this user has a finger enrolled on a reader. The exit
 * code is not enough: it is 0 for "no fingers enrolled" too. Never rejects; any
 * doubt means no button.
 */
export function probeFprintd(
	execFile: ExecFile,
	inspect: (path: string) => FileInfo | null,
	username: string,
): Promise<FprintdState> {
	return new Promise((resolve) => {
		try {
			const list = findFprintd(inspect, 'fprintd-list');
			if (!list || !findFprintd(inspect)) return resolve('no-program');
			if (!username || username.startsWith('-')) return resolve('no-finger');
			const child = execFile(
				list,
				[username],
				{
					cwd: '/',
					env: fprintdEnv(),
					windowsHide: false,
					timeout: FPRINTD_LIST_TIMEOUT_MS,
					maxBuffer: 64 * 1024,
					signal: new AbortController().signal,
				},
				(error, stdout) => {
					resolve(!error && /^\s*- #\d+: \S/m.test(String(stdout)) ? 'ready' : 'no-finger');
				},
			);
			child.stdin?.end();
		} catch {
			resolve('no-finger');
		}
	});
}
