import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	findFprintd,
	FPRINTD_DIRS,
	fprintdEnv,
	linuxFingerprintFrom,
	linuxFingerprintToStore,
	parseFprintdOutput,
	probeFprintd,
	runFprintd,
	type FileInfo,
} from '../src/platform/fprintd.ts';
import type { ExecFile } from '../src/platform/windows-hello.ts';

const OK_OUTPUT =
	'Using device /net/reactivated/Fprint/Device/0\nListing enrolled fingers:\n - #0: right-index-finger\nVerify started!\nVerifying: right-index-finger\nVerify result: verify-match (done)\n';
const EXEC: FileInfo = { isFile: true, mode: 0o100755, uid: 0 };

test('parseFprintdOutput: only exit 0 plus the final match line is ok', () => {
	assert.equal(parseFprintdOutput(OK_OUTPUT, 0), 'ok');
	assert.equal(parseFprintdOutput(OK_OUTPUT.replace(/\n/g, '\r\n'), 0), 'ok');
	// A retry line before the final one does not matter; the last result does.
	assert.equal(parseFprintdOutput('Verify result: verify-retry-scan (not done)\nVerify result: verify-match (done)\n', 0), 'ok');
	// Success output with a failing exit code is not a success.
	assert.equal(parseFprintdOutput(OK_OUTPUT, 1), 'unavailable');
	assert.equal(parseFprintdOutput(OK_OUTPUT, -1), 'unavailable');
	// Exit 0 without the line, or with a look-alike.
	for (const out of ['', 'ok\n', 'verify-match\n', 'Verify result: verify-match\n', 'Verify result: verify-match (not done)\n', 'xVerify result: verify-match (done)\n', 'Verify result: verify-match (done) but not\n', 'Verify result: verify-matched (done)\n']) {
		assert.notEqual(parseFprintdOutput(out, 0), 'ok', JSON.stringify(out));
	}
	// A later failure after a match line wins: the last result decides.
	assert.equal(parseFprintdOutput('Verify result: verify-match (done)\nVerify result: verify-no-match (done)\n', 0), 'denied');
	assert.equal(parseFprintdOutput('Verify result: verify-no-match (done)\nVerify result: verify-match (done)\n', 0), 'ok');
});

test('parseFprintdOutput: a mismatch is denied, every other failure is unavailable', () => {
	assert.equal(parseFprintdOutput('Verify result: verify-no-match (done)\n', 1), 'denied');
	assert.equal(parseFprintdOutput('Verify result: verify-no-match (done)\n', 0), 'denied');
	assert.equal(parseFprintdOutput('Verify result: verify-unknown-error (done)\n', 1), 'unavailable');
	assert.equal(parseFprintdOutput('Verify result: verify-disconnected (done)\n', 1), 'unavailable');
	assert.equal(parseFprintdOutput('No devices available\n', 1), 'unavailable');
	assert.equal(parseFprintdOutput('Impossible to verify: no fingers enrolled\n', 1), 'unavailable');
	assert.equal(parseFprintdOutput('', 127), 'unavailable');
});

test('findFprintd: fixed folders only, root-owned executables that only root can write', () => {
	assert.deepEqual([...FPRINTD_DIRS], ['/usr/bin', '/usr/sbin', '/bin', '/usr/local/bin', '/run/current-system/sw/bin']);
	const asked: string[] = [];
	const only = (wanted: string, info: FileInfo = EXEC) => (path: string) => {
		asked.push(path);
		return path === wanted ? info : null;
	};
	assert.equal(findFprintd(only('/usr/bin/fprintd-verify')), '/usr/bin/fprintd-verify');
	assert.equal(findFprintd(only('/run/current-system/sw/bin/fprintd-verify')), '/run/current-system/sw/bin/fprintd-verify');
	assert.equal(findFprintd(only('/usr/bin/fprintd-list'), 'fprintd-list'), '/usr/bin/fprintd-list');
	assert.equal(findFprintd(() => null), null);
	// Not looked up by name or through PATH.
	assert.ok(asked.every((path) => FPRINTD_DIRS.some((dir) => path.startsWith(`${dir}/fprintd-`))));
	// A directory, a file that cannot run, group or world writable, not root's: skipped.
	for (const info of [
		{ isFile: false, mode: 0o040755, uid: 0 },
		{ isFile: true, mode: 0o100644, uid: 0 },
		{ isFile: true, mode: 0o100757, uid: 0 },
		{ isFile: true, mode: 0o100775, uid: 0 },
		{ isFile: true, mode: 0o100755, uid: 1000 },
	]) {
		assert.equal(findFprintd(only('/usr/bin/fprintd-verify', info)), null, JSON.stringify(info));
	}
	// A bad first candidate does not stop the search.
	const bad = (path: string) =>
		path === '/usr/bin/fprintd-verify' ? { ...EXEC, uid: 1000 } : path === '/bin/fprintd-verify' ? EXEC : null;
	assert.equal(findFprintd(bad), '/bin/fprintd-verify');
});

test('linuxFingerprintFrom: on by default, off only after it was turned off', () => {
	// Never touched (null), and switched on by an earlier version (true).
	for (const stored of [null, undefined, true]) assert.equal(linuxFingerprintFrom(stored), true, String(stored));
});

test('linux fingerprint switch: survives Obsidian storage, which drops falsy values', () => {
	for (const on of [true, false]) {
		const value = linuxFingerprintToStore(on);
		// As app.saveLocalStorage then app.loadLocalStorage do.
		const loaded: unknown = value ? JSON.parse(JSON.stringify(value)) : null;
		assert.equal(linuxFingerprintFrom(loaded), on);
	}
});

test('fprintdEnv: a fixed language and nothing inherited', () => {
	// The function takes no input: nothing of the app's environment can reach the program.
	assert.deepEqual(fprintdEnv(), { LC_ALL: 'C', LANG: 'C' });
	assert.equal(fprintdEnv.length, 0);
});

type Done = (error: { code?: unknown; killed?: boolean } | null, stdout: string) => void;

/** A fake execFile: calls `behave` with the command and the callback. */
function fake(behave: (file: string, args: string[], done: Done, options: Parameters<ExecFile>[2]) => void) {
	const calls: { file: string; args: string[]; options: Parameters<ExecFile>[2] }[] = [];
	const execFile: ExecFile = (file, args, options, callback) => {
		calls.push({ file, args, options });
		behave(file, args, callback, options);
		return { stdin: { end: () => undefined } };
	};
	return { execFile, calls };
}
const present = (path: string) => (path === '/usr/bin/fprintd-verify' || path === '/usr/bin/fprintd-list' ? EXEC : null);
const run = (execFile: ExecFile, inspect = present, signal = new AbortController().signal, timeout?: number) =>
	runFprintd(execFile, inspect, signal, timeout);

test('runFprintd: match, mismatch, errors, and how the program is started', async () => {
	let f = fake((_file, _args, done) => done(null, OK_OUTPUT));
	assert.equal(await run(f.execFile), 'ok');
	assert.equal(f.calls.length, 1);
	const [call] = f.calls;
	// Absolute path from the fixed list, fixed arguments (no shell, no user input), no PATH.
	assert.equal(call?.file, '/usr/bin/fprintd-verify');
	assert.deepEqual(call?.args, ['-f', 'any']);
	assert.equal(call?.options.env['PATH'], undefined);
	assert.equal(call?.options.env['LC_ALL'], 'C');
	// Whatever the app's own environment holds, the program gets exactly the fixed pair.
	assert.deepEqual(call?.options.env, { LC_ALL: 'C', LANG: 'C' });
	for (const name of ['DBUS_SYSTEM_BUS_ADDRESS', 'HOME', 'XDG_RUNTIME_DIR', 'USER', 'LOGNAME', 'LD_PRELOAD']) {
		assert.equal(name in (call?.options.env ?? {}), false, name);
	}
	assert.ok((call?.options.timeout ?? 0) > 0);

	f = fake((_f, _a, done) => done({ code: 1 }, 'Verify result: verify-no-match (done)\n'));
	assert.equal(await run(f.execFile), 'denied');
	f = fake((_f, _a, done) => done({ code: 1 }, OK_OUTPUT));
	assert.equal(await run(f.execFile), 'unavailable');
	f = fake((_f, _a, done) => done({ code: 'ENOENT' }, ''));
	assert.equal(await run(f.execFile), 'unavailable');
	f = fake((_f, _a, done) => done({ code: 1 }, 'Impossible to verify: no fingers enrolled\n'));
	assert.equal(await run(f.execFile), 'unavailable');
});

test('runFprintd: a missing program never starts anything', async () => {
	const f = fake(() => assert.fail('must not run'));
	assert.equal(await run(f.execFile, () => null), 'unavailable');
	assert.equal(f.calls.length, 0);
	// A candidate that is not an executable regular file is as good as missing.
	assert.equal(await run(f.execFile, () => ({ isFile: true, mode: 0o100666, uid: 0 })), 'unavailable');
	assert.equal(f.calls.length, 0);
});

test('runFprintd: timeout, cancel and a throwing execFile all end without success', async () => {
	// The timeout kills the child: the callback reports `killed`.
	let f = fake((_f, _a, done) => done({ killed: true }, OK_OUTPUT));
	assert.equal(await run(f.execFile), 'denied');
	// Cancel: the signal is aborted before the callback runs.
	const controller = new AbortController();
	f = fake((_f, _a, done) => {
		controller.abort();
		done(null, OK_OUTPUT);
	});
	assert.equal(await run(f.execFile, present, controller.signal), 'denied');
	// execFile throws (for example EACCES synchronously).
	const throwing: ExecFile = () => {
		throw new Error('spawn failed');
	};
	assert.equal(await run(throwing), 'unavailable');
	// The timeout handed to execFile is the one given.
	f = fake((_f, _a, done, options) => done(null, String(options.timeout)));
	assert.equal(await run(f.execFile, present, undefined, 1234), 'unavailable');
	assert.equal(f.calls[0]?.options.timeout, 1234);
});

test('a sensor held by another program is busy, not "nothing enrolled"', () => {
	const busy = 'Using device /x\nfailed to claim device: GDBus.Error:net.reactivated.Fprint.Error.AlreadyInUse: Device was already claimed\n';
	assert.equal(parseFprintdOutput(busy, 1), 'busy');
	assert.equal(parseFprintdOutput(busy, 0), 'busy');
	assert.equal(parseFprintdOutput('failed to claim device: GDBus.Error:net.reactivated.Fprint.Error.PermissionDenied: no\n', 1), 'unavailable');
});

test('probeFprintd: ready only with an enrolled finger in the output', async () => {
	const listed = 'found 1 devices\nDevice at /x\nUsing device /x\nFingerprints for user me on Reader (press):\n - #0: right-index-finger\n';
	let f = fake((_f, _a, done) => done(null, listed));
	assert.equal(await probeFprintd(f.execFile, present, 'me'), 'ready');
	assert.equal(f.calls[0]?.file, '/usr/bin/fprintd-list');
	assert.deepEqual(f.calls[0]?.args, ['me']);
	assert.deepEqual(f.calls[0]?.options.env, { LC_ALL: 'C', LANG: 'C' });
	assert.ok((f.calls[0]?.options.timeout ?? 0) > 0);

	// fprintd-list exits 0 when nothing is enrolled.
	f = fake((_f, _a, done) => done(null, 'Using device /x\nUser me has no fingers enrolled for Reader.\n'));
	assert.equal(await probeFprintd(f.execFile, present, 'me'), 'no-finger');
	f = fake((_f, _a, done) => done({ code: 1 }, 'No devices available\n'));
	assert.equal(await probeFprintd(f.execFile, present, 'me'), 'no-finger');
	f = fake((_f, _a, done) => done({ code: 1 }, listed));
	assert.equal(await probeFprintd(f.execFile, present, 'me'), 'no-finger');

	f = fake(() => assert.fail('must not run'));
	assert.equal(await probeFprintd(f.execFile, () => null, 'me'), 'no-program');
	assert.equal(await probeFprintd(f.execFile, (path) => (path === '/usr/bin/fprintd-verify' ? EXEC : null), 'me'), 'no-program');
	assert.equal(await probeFprintd(f.execFile, present, '-x'), 'no-finger');
	assert.equal(await probeFprintd(f.execFile, present, ''), 'no-finger');
	const throwing: ExecFile = () => {
		throw new Error('spawn failed');
	};
	assert.equal(await probeFprintd(throwing, present, 'me'), 'no-finger');
});
