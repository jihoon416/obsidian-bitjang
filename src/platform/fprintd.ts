// Linux fingerprint through `fprintd-verify` (experimental, off by default, not
// tested on real hardware). No `obsidian` import and `execFile` is injected, so
// `node --test` can load this file.
import type { NativeResult } from '../logic.ts';
import type { ExecFile } from './windows-hello.ts';

/**
 * The only places the program is looked for. Never `PATH`: a program of the same
 * name earlier on the path must not be able to answer "verified".
 */
export const FPRINTD_PATHS: readonly string[] = [
	'/usr/bin/fprintd-verify',
	'/usr/sbin/fprintd-verify',
	'/bin/fprintd-verify',
	'/usr/local/bin/fprintd-verify',
];
/** fprintd-verify itself waits until a finger is on the sensor; this ends the wait. */
export const FPRINTD_TIMEOUT_MS = 30_000;

/** What `fs.statSync` says about a candidate, reduced to what is checked. */
export interface FileInfo {
	isFile: boolean;
	mode: number;
}

/** The first candidate that is a regular, executable file that others cannot write. */
export function findFprintd(inspect: (path: string) => FileInfo | null): string | null {
	for (const path of FPRINTD_PATHS) {
		const info = inspect(path);
		if (info && info.isFile && (info.mode & 0o111) !== 0 && (info.mode & 0o002) === 0) return path;
	}
	return null;
}

const MATCH = 'Verify result: verify-match (done)';
const NO_MATCH = 'Verify result: verify-no-match (done)';

/**
 * Success needs exit code 0 AND the last `Verify result:` line to be exactly the
 * final match. Anything else is not a success: a recognised mismatch is `denied`,
 * all the rest (errors, no sensor, nothing enrolled, odd output) is `unavailable`.
 */
export function parseFprintdOutput(stdout: string, exitCode: number): NativeResult {
	const results = stdout
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.startsWith('Verify result:'));
	const last = results[results.length - 1];
	if (last === MATCH && exitCode === 0) return 'ok';
	if (last === NO_MATCH) return 'denied';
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
				[],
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
