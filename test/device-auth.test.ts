import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DeviceAuth } from '../src/device-auth.ts';
import type { NativeResult } from '../src/logic.ts';
import type { NativeAuth } from '../src/native-auth.ts';

const MAIN = { name: 'main' } as unknown as Window;
const POP = { name: 'popout' } as unknown as Window;
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** One renderer window: its global object, its device-local mark and the dialogs on screen. */
function renderer(cancelEndsPrompt = false) {
	const host = {};
	let marked = false;
	const dialogs: ((result: NativeResult) => void)[] = [];
	const native: NativeAuth = {
		label: 'x',
		authenticate: () => new Promise((resolve) => dialogs.push(resolve)),
		cancel: () => undefined,
		cancelEndsPrompt,
	};
	/** A new plugin instance. */
	const load = () => {
		const auth = new DeviceAuth(host, { isSet: () => marked, set: (on) => (marked = on) });
		const wrapped = auth.wrap(native);
		const results: NativeResult[] = [];
		const run = (win: Window) => void wrapped.authenticate(win).then((r) => results.push(r));
		return { auth, wrapped, results, run };
	};
	return { load, dialogs, marked: () => marked, leaveMark: () => (marked = true) };
}

test('focused start opens one dialog at once; later focus opens nothing', async () => {
	const r = renderer();
	const a = r.load();
	a.auth.start(MAIN, MAIN, true, a.run);
	a.auth.focused(MAIN, a.run);
	assert.equal(r.dialogs.length, 1);
	r.dialogs[0]!('denied');
	await settle();
	a.auth.focused(MAIN, a.run);
	assert.equal(r.dialogs.length, 1);
	assert.equal(r.marked(), false);
});

test('unfocused start opens the dialog on the first focus only', async () => {
	const r = renderer();
	const a = r.load();
	const wins: Window[] = [];
	const run = (win: Window) => (wins.push(win), a.run(win));
	a.auth.start(undefined, MAIN, true, run);
	assert.equal(r.dialogs.length, 0);
	a.auth.focused(POP, run);
	assert.deepEqual(wins, [POP]);
	r.dialogs[0]!('denied');
	await settle();
	a.auth.focused(MAIN, run);
	assert.equal(r.dialogs.length, 1);
});

test('no dialog by itself after the button was used, with a leftover mark, or in the e2e build', async () => {
	const r = renderer();
	const a = r.load();
	a.auth.start(undefined, MAIN, true, a.run);
	a.run(MAIN);
	r.dialogs[0]!('denied');
	await settle();
	a.auth.focused(MAIN, a.run);
	assert.equal(r.dialogs.length, 1);

	const b = r.load();
	b.auth.start(undefined, MAIN, false, b.run);
	b.auth.focused(MAIN, b.run);
	r.leaveMark();
	b.auth.start(MAIN, MAIN, true, b.run);
	b.auth.start(undefined, MAIN, true, b.run);
	b.auth.focused(MAIN, b.run);
	assert.equal(r.dialogs.length, 1);
});

test('password while the dialog is open keeps the mark until the dialog returns', async () => {
	const r = renderer();
	const a = r.load();
	a.run(MAIN);
	a.auth.passwordAccepted();
	assert.equal(r.marked(), true);
	r.dialogs[0]!('ok');
	await settle();
	assert.equal(r.marked(), false);
	r.leaveMark();
	a.auth.passwordAccepted();
	assert.equal(r.marked(), false);
});

test('a reload takes over the open dialog instead of opening a second one', async () => {
	const r = renderer();
	const old = r.load();
	old.run(MAIN);
	old.wrapped.cancel();
	const next = r.load();
	// Also without focus and with the mark still set.
	next.auth.start(undefined, MAIN, true, next.run);
	next.run(MAIN);
	assert.equal(r.dialogs.length, 1);
	r.dialogs[0]!('ok');
	await settle();
	assert.deepEqual(next.results, ['ok', 'ok']);
	assert.equal(r.marked(), false);
	next.run(MAIN);
	assert.equal(r.dialogs.length, 2);
});

test('a prompt that cancel kills is not taken over, and its late end keeps the new mark', async () => {
	const r = renderer(true);
	const old = r.load();
	old.run(MAIN);
	old.wrapped.cancel();
	const next = r.load();
	next.run(MAIN);
	assert.equal(r.dialogs.length, 2);
	r.dialogs[0]!('unavailable');
	await settle();
	assert.equal(r.marked(), true);
	r.dialogs[1]!('ok');
	await settle();
	assert.equal(r.marked(), false);
});
