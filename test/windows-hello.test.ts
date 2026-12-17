import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HELLO_PS } from '../src/platform/hello-script.ts';
import { runHello, type ExecFile } from '../src/platform/windows-hello.ts';

type Callback = Parameters<ExecFile>[3];
interface Call {
	file: string;
	args: string[];
	options: Parameters<ExecFile>[2];
	stdinEnded: boolean;
}

function fake(reply: (callback: Callback) => void) {
	const calls: Call[] = [];
	const execFile: ExecFile = (file, args, options, callback) => {
		const call = { file, args, options, stdinEnded: false };
		calls.push(call);
		queueMicrotask(() => reply(callback));
		return { stdin: { end: () => (call.stdinEnded = true) } };
	};
	return { execFile, calls };
}

const env = { SystemRoot: 'D:\\Win', PSModulePath: 'C:\\pwsh7', PATH: 'p' };
const signal = () => new AbortController().signal;

test('arguments, environment and stdin', async () => {
	const { execFile, calls } = fake((done) => done(null, 'BITJANG:VERIFIED\r\n'));
	assert.equal(await runHello(execFile, env, '132456', signal()), 'ok');
	const [call] = calls;
	assert.ok(call);
	assert.equal(call.file, 'D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
	assert.deepEqual(call.args.slice(0, 4), ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand']);
	assert.equal(call.args.length, 5);
	assert.equal(Buffer.from(call.args[4] ?? '', 'base64').toString('utf16le'), HELLO_PS);
	assert.equal(call.options.cwd, 'D:\\Win\\System32');
	assert.equal(call.options.env['BITJANG_MODE'], 'verify');
	assert.equal(call.options.env['BITJANG_HWND'], '132456');
	assert.equal(call.options.env['PATH'], 'p');
	assert.equal('PSModulePath' in call.options.env, false);
	assert.equal(env.PSModulePath, 'C:\\pwsh7');
	assert.equal(call.options.windowsHide, true);
	assert.equal(call.options.timeout, 90_000);
	assert.equal(call.stdinEnded, true);
});

test('the dialog text is data in BITJANG_MSG, never part of the script', async () => {
	const { execFile, calls } = fake((done) => done(null, 'BITJANG:VERIFIED'));
	const message = "Obsidian 잠금 해제'; calc; '";
	await runHello(execFile, env, '1', signal(), message);
	assert.equal(calls[0]?.options.env['BITJANG_MSG'], message);
	assert.equal(Buffer.from(calls[0]?.args[4] ?? '', 'base64').toString('utf16le'), HELLO_PS);
	assert.ok(!HELLO_PS.includes('calc'));
	// Without a text, the script falls back to its own English one.
	assert.equal(calls[0] && (await runHello(execFile, env, '1', signal())), 'ok');
	assert.equal(calls[1]?.options.env['BITJANG_MSG'], '');
	assert.ok(HELLO_PS.includes("if ($env:BITJANG_MSG) { $msg = $env:BITJANG_MSG }"));
	assert.ok(HELLO_PS.includes("$msg = 'Unlock Obsidian'"));
});

test('a non-numeric window handle is not passed on', async () => {
	for (const hwnd of [null, '', '12; calc', '0x1f', '-1']) {
		const { execFile, calls } = fake((done) => done(null, ''));
		await runHello(execFile, {}, hwnd, signal());
		assert.equal(calls[0]?.options.env['BITJANG_HWND'], '');
		assert.ok(calls[0]?.file.startsWith('C:\\Windows\\'));
	}
});

test('results', async () => {
	const run = (reply: (callback: Callback) => void) => runHello(fake(reply).execFile, env, '1', signal());
	assert.equal(await run((done) => done(null, 'WARNING: x\nBITJANG:VERIFIED\n')), 'ok');
	assert.equal(await run((done) => done(null, 'Verified')), 'unavailable');
	assert.equal(await run((done) => done({ code: 1 }, 'BITJANG:VERIFIED')), 'unavailable');
	assert.equal(await run((done) => done({ code: 1 }, 'BITJANG:CANCELED')), 'denied');
	assert.equal(await run((done) => done({ code: 2 }, 'BITJANG:UNAVAILABLE')), 'unavailable');
	assert.equal(await run((done) => done({ code: 'ENOENT' }, '')), 'unavailable');
	assert.equal(await run((done) => done({ killed: true }, 'BITJANG:VERIFIED')), 'denied');
});

test('cancel and a throwing execFile never reject', async () => {
	const controller = new AbortController();
	controller.abort();
	const { execFile } = fake((done) => done(null, 'BITJANG:VERIFIED'));
	assert.equal(await runHello(execFile, env, '1', controller.signal), 'denied');
	const throwing: ExecFile = () => {
		throw new Error('blocked');
	};
	assert.equal(await runHello(throwing, env, '1', signal()), 'unavailable');
});

test('the script keeps the pieces the caller depends on', () => {
	assert.ok(HELLO_PS.includes("Done 'VERIFIED' 0"));
	assert.ok(HELLO_PS.includes('BITJANG:$token'));
	assert.ok(HELLO_PS.includes('IAsyncOperation`1'));
});
