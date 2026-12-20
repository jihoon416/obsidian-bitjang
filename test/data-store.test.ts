import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataStore, type DataIO } from '../src/data-store.ts';
import { hashPassword, parseData } from '../src/logic.ts';

/** A data.json in memory. `loadGate` and `saveGate` hold a call until released. */
function disk(initial: unknown) {
	const state = { file: initial as unknown, writes: [] as Record<string, unknown>[], dropWrites: false };
	const gates: { load: (() => Promise<void>) | null; save: (() => Promise<void>) | null } = { load: null, save: null };
	const io: DataIO = {
		async load() {
			await gates.load?.();
			return state.file === undefined ? undefined : structuredClone(state.file);
		},
		async save(data) {
			await gates.save?.();
			state.writes.push(structuredClone(data));
			if (!state.dropWrites) state.file = structuredClone(data);
		},
	};
	return { state, gates, io };
}

/** Returns a gate that stays shut until `open()`. */
function gate() {
	let open!: () => void;
	const shut = new Promise<void>((resolve) => (open = resolve));
	return { wait: () => shut, open };
}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

test('a time change keeps the password the file has now, not the one in memory (delayed Sync)', async () => {
	const mine = await hashPassword('mine-1');
	const theirs = await hashPassword('theirs-2');
	// This device remembers `mine`; another device has changed it, and the Sync event
	// that would update this device's memory has not been handled yet.
	const d = disk({ v: 1, password: theirs, autoLockMinutes: 10, relockGraceSeconds: 60 });
	const store = new DataStore(d.io, () => true);
	const outcome = await store.update({ autoLockMinutes: 5 });
	assert.equal(outcome.result, 'ok');
	assert.equal((d.state.file as { password: string }).password, theirs);
	assert.notEqual((d.state.file as { password: string }).password, mine);
	assert.equal(outcome.data?.password, theirs);
	assert.equal(outcome.data?.autoLockMinutes, 5);
});

test('overlapping saves run one after the other and neither undoes the other', async () => {
	const old = await hashPassword('old-1');
	const fresh = await hashPassword('fresh-2');
	const d = disk({ v: 1, password: old, autoLockMinutes: 10, relockGraceSeconds: 60 });
	const hold = gate();
	d.gates.load = hold.wait;
	const store = new DataStore(d.io, () => true);
	// The password save starts first and is slow; the time saves are issued while it waits.
	const first = store.update({ password: fresh });
	const second = store.update({ autoLockMinutes: 30 });
	const third = store.update({ relockGraceSeconds: 15 });
	await tick();
	assert.equal(d.state.writes.length, 0);
	d.gates.load = null;
	hold.open();
	const results = await Promise.all([first, second, third]);
	assert.deepEqual(results.map((r) => r.result), ['ok', 'ok', 'ok']);
	const final = d.state.file as Record<string, unknown>;
	assert.equal(final['password'], fresh);
	assert.equal(final['autoLockMinutes'], 30);
	assert.equal(final['relockGraceSeconds'], 15);
	// Three writes, in order of the calls; each one built on the one before.
	assert.equal(d.state.writes.length, 3);
	assert.equal(d.state.writes[0]?.['password'], fresh);
	assert.equal(d.state.writes[1]?.['password'], fresh);
});

test('a slow write does not let the next save start before it is finished and read back', async () => {
	const pw = await hashPassword('pw-1234');
	const d = disk({ v: 1, password: pw, autoLockMinutes: 10, relockGraceSeconds: 60 });
	const hold = gate();
	d.gates.save = hold.wait;
	let loads = 0;
	const io: DataIO = { load: () => (loads++, d.io.load()), save: d.io.save };
	const store = new DataStore(io, () => true);
	const a = store.update({ autoLockMinutes: 1 });
	const b = store.update({ autoLockMinutes: 60 });
	await tick();
	// First is stuck in its write: it has loaded once; the second has not even loaded.
	assert.equal(loads, 1);
	d.gates.save = null;
	hold.open();
	await Promise.all([a, b]);
	assert.equal((d.state.file as { autoLockMinutes: number }).autoLockMinutes, 60);
	// Each save: one read before the write and one read back.
	assert.equal(loads, 4);
});

test('another device\'s password that arrives while a save waits is not overwritten', async () => {
	const old = await hashPassword('old-1');
	const theirs = await hashPassword('theirs-2');
	const d = disk({ v: 1, password: old, autoLockMinutes: 10, relockGraceSeconds: 60 });
	const hold = gate();
	d.gates.load = hold.wait;
	const store = new DataStore(d.io, () => true);
	const pending = store.update({ relockGraceSeconds: 30 });
	await tick();
	// Sync delivers the other device's file while this save is waiting to read.
	d.state.file = { v: 1, password: theirs, autoLockMinutes: 10, relockGraceSeconds: 60 };
	d.gates.load = null;
	hold.open();
	assert.equal((await pending).result, 'ok');
	assert.equal((d.state.file as { password: string }).password, theirs);
});

test('only a change with a password writes one, and unknown keys survive every save', async () => {
	const pw = await hashPassword('pw-1234');
	const fresh = await hashPassword('fresh-5678');
	const d = disk({ v: 1, password: pw, autoLockMinutes: 10, relockGraceSeconds: 60, future: { a: [1, 2] } });
	const store = new DataStore(d.io, () => true);
	await store.update({ autoLockMinutes: 0 });
	await store.update({ relockGraceSeconds: 300 });
	assert.equal((d.state.file as { password: string }).password, pw);
	await store.update({ password: fresh });
	const final = d.state.file as Record<string, unknown>;
	assert.equal(final['password'], fresh);
	assert.deepEqual(final['future'], { a: [1, 2] });
	assert.equal(final['autoLockMinutes'], 0);
	assert.equal(final['relockGraceSeconds'], 300);
});

test('a file of a newer version is never written, also when it arrives meanwhile', async () => {
	const pw = await hashPassword('pw-1234');
	const d = disk({ v: 1, password: pw });
	const store = new DataStore(d.io, () => true);
	d.state.file = { v: 2, auth: { h: 'x' } };
	const outcome = await store.update({ autoLockMinutes: 5 });
	assert.deepEqual({ result: outcome.result, newer: outcome.newer, data: outcome.data }, { result: 'newer', newer: true, data: null });
	assert.equal(d.state.writes.length, 0);
	assert.deepEqual(d.state.file, { v: 2, auth: { h: 'x' } });
	// A new password is refused too.
	assert.equal((await store.update({ password: pw })).result, 'newer');
	assert.equal(d.state.writes.length, 0);
});

test('a write that did not arrive is reported as failed', async () => {
	const pw = await hashPassword('pw-1234');
	const d = disk({ v: 1, password: pw, autoLockMinutes: 10, relockGraceSeconds: 60 });
	d.state.dropWrites = true;
	const outcome = await new DataStore(d.io, () => true).update({ autoLockMinutes: 5 });
	assert.equal(outcome.result, 'failed');
	assert.equal(outcome.data, null);
});

test('a file that is not JSON while a lock is on: settings saves refuse, a new password replaces it', async () => {
	const fresh = await hashPassword('fresh-5678');
	const d = disk(undefined);
	const store = new DataStore(d.io, () => true);
	assert.equal((await store.update({ autoLockMinutes: 5 })).result, 'failed');
	assert.equal(d.state.writes.length, 0);
	assert.equal((await store.update({ password: fresh })).result, 'ok');
	assert.equal(parseData(d.state.file).password, fresh);
	// Without a lock there is nothing to protect: the file is simply written.
	const free = disk(undefined);
	assert.equal((await new DataStore(free.io, () => false).update({ autoLockMinutes: 5 })).result, 'ok');
});

test('a failing call does not stop the saves behind it', async () => {
	const pw = await hashPassword('pw-1234');
	const d = disk({ v: 1, password: pw, autoLockMinutes: 10, relockGraceSeconds: 60 });
	let fail = true;
	const io: DataIO = {
		load: () => {
			if (fail) {
				fail = false;
				return Promise.reject(new Error('disk'));
			}
			return d.io.load();
		},
		save: d.io.save,
	};
	const store = new DataStore(io, () => true);
	const bad = store.update({ autoLockMinutes: 1 });
	const good = store.update({ autoLockMinutes: 60 });
	await assert.rejects(bad, /disk/);
	assert.equal((await good).result, 'ok');
	assert.equal((d.state.file as { autoLockMinutes: number }).autoLockMinutes, 60);
});

test('a new password is not saved over one that was not proven (Sync in between)', async () => {
	const mine = await hashPassword('mine-pass-1');
	const theirs = await hashPassword('theirs-pass-2');
	const d = disk({ v: 1, password: theirs });
	const store = new DataStore(d.io, () => true);
	const replaces = { password: mine, passwordUnreadable: false };
	const outcome = await store.update({ password: await hashPassword('next-pass-3'), replaces });
	assert.equal(outcome.result, 'changed');
	assert.equal(d.state.writes.length, 0);
	d.state.file = { v: 1, password: mine };
	assert.equal((await store.update({ password: theirs, replaces })).result, 'ok');
	assert.ok(!('replaces' in (d.state.file as object)));
});
