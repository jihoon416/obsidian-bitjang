import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign as signDer, type KeyObject } from 'node:crypto';
import { test } from 'node:test';
import {
	COLD_GRACE_MS,
	HelperRoundTrip,
	NONCE_TTL_MS,
	OPEN_TIMEOUT_MS,
	parseConfig,
	RETURN_GRACE_MS,
	STRAY_TIMEOUT_MS,
	type Pending,
} from '../src/helper-auth.ts';
import { companion, confirmationCode, derToRaw, signedMessage } from '../src/helper-companion.ts';

const VAULT = '내 보관함';
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** Stands in for the Keystore key of the companion app: DER signatures, SPKI public key. */
function helperKey() {
	const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const pk = publicKey.export({ type: 'spki', format: 'der' }).toString('base64url');
	const sign = (message: string, key: KeyObject = privateKey) =>
		signDer('sha256', Buffer.from(message), key).toString('base64url');
	return { pk, sign };
}
const HELPER = helperKey();

/** One phone: stored nonce, clock and timers. `load()` is a fresh app process. */
function phone(storedKey: string | null = HELPER.pk, timings: { openTimeoutMs?: number; returnGraceMs?: number } = {}, kind = companion) {
	let stored: unknown = null;
	let now = 1_000_000;
	let nextId = 1;
	const timers = new Map<number, { at: number; run: () => void }>();
	const opened: string[] = [];
	const load = () =>
		new HelperRoundTrip(kind, {
			...timings,
			loadPending: () => stored,
			savePending: (pending) => (stored = pending),
			key: () => storedKey,
			vault: () => VAULT,
			open: (url) => opened.push(url),
			setTimer: (run, ms) => {
				timers.set(nextId, { at: now + ms, run });
				return nextId++;
			},
			clearTimer: (id) => void timers.delete(id),
			now: () => now,
		});
	const advance = (ms: number) => {
		now += ms;
		for (const [id, timer] of timers) {
			if (timer.at > now) continue;
			timers.delete(id);
			timer.run();
		}
	};
	const pending = () => stored as Pending | null;
	/** What the companion app sends back for the latest call. */
	const answer = (helper = HELPER) => {
		const nonce = pending()?.nonce ?? '';
		const sig = helper.sign(signedMessage({ nonce, vault: VAULT }));
		return { action: 'bitjang', v: '1', op: 'unlock', vault: VAULT, n: nonce, sig } as Record<string, string>;
	};
	return { load, advance, pending, answer, opened, timers };
}

/** 'waiting' until the promise has settled. */
function watch(promise: Promise<unknown>) {
	const state: { value: unknown } = { value: 'waiting' };
	void promise.then((value) => (state.value = value));
	return state;
}

test('DER signatures of every shape convert to r and s of 32 bytes', async () => {
	const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const key = await crypto.subtle.importKey(
		'spki',
		new Uint8Array(publicKey.export({ type: 'spki', format: 'der' })),
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['verify'],
	);
	const lengths = new Set<number>();
	// Enough tries to meet leading zeros and short integers.
	for (let i = 0; i < 600; i++) {
		const message = Buffer.from(`m${i}`);
		const der = new Uint8Array(signDer('sha256', message, privateKey));
		lengths.add(der.length);
		const raw = derToRaw(der);
		assert.ok(raw);
		assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, raw, message), true);
	}
	assert.ok(lengths.size >= 3);
	const der = new Uint8Array(signDer('sha256', Buffer.from('x'), privateKey));
	for (const bad of [new Uint8Array(0), der.subarray(1), der.subarray(0, -1), new Uint8Array([...der, 0])]) {
		assert.equal(derToRaw(bad), null);
	}
});

test('confirmation code and message format are what the Java app computes', async () => {
	const hash = createHash('sha256').update(Buffer.from(HELPER.pk, 'base64url')).digest();
	assert.equal(await confirmationCode(HELPER.pk), String(hash.readUInt32BE(0) % 1_000_000).padStart(6, '0'));
	assert.equal(signedMessage({ nonce: 'n', vault: 'v' }), 'bitjang:v1\nunlock\nv\nn');
});

test('a pasted key is read with its code; anything else is refused', async () => {
	const code = await confirmationCode(HELPER.pk);
	const wrapped = ` ${HELPER.pk.slice(0, 40)}\n${HELPER.pk.slice(40)} \n`;
	assert.deepEqual(await companion.pairedKey(wrapped), { key: HELPER.pk, code });
	const notAPoint = Buffer.alloc(91, 1).toString('base64url');
	for (const bad of ['', 'hello', HELPER.pk.slice(4), notAPoint, `${HELPER.pk}=`]) {
		assert.equal(await companion.pairedKey(bad), null, bad);
	}
});

test('stored configuration: only a P-256 public key', () => {
	const key = HELPER.pk;
	assert.deepEqual(parseConfig({ key, enabled: true }, companion), { key, enabled: true });
	assert.deepEqual(parseConfig({ key, enabled: 'yes' }, companion), { key, enabled: false });
	for (const bad of [null, 'x', {}, { key: 'a'.repeat(64), enabled: true }, { key: '!!', enabled: true }]) {
		assert.equal(parseConfig(bad, companion), null);
	}
});

test('round trip: a signed answer is accepted once', async () => {
	const p = phone();
	const trip = p.load();
	const result = watch(trip.authenticate());
	const nonce = p.pending()?.nonce ?? '';
	assert.match(nonce, /^[0-9a-f]{32}$/);
	assert.equal(p.opened[0], `bitjang-helper://unlock?v=1&n=${nonce}&vault=${encodeURIComponent(VAULT)}`);
	const answer = p.answer();
	trip.left();
	p.advance(10_000);
	trip.returned();
	assert.equal(await trip.accept(answer), 'ok');
	await settle();
	assert.equal(result.value, 'ok');
	assert.equal(p.pending(), null);
	assert.equal(p.timers.size, 0);
	assert.equal(await trip.accept(answer), 'ignored');
});

test('wrong nonce or vault changes nothing; a bad signature uses the nonce up', async () => {
	for (const forge of [
		(a: Record<string, string>) => ({ ...a, sig: helperKey().sign('x') }),
		// Signed by another key, which it also tries to bring along.
		() => null,
		(a: Record<string, string>) => ({ ...a, op: 'pair' }),
	]) {
		const p = phone();
		const trip = p.load();
		const result = watch(trip.authenticate());
		const answer = p.answer();
		assert.equal(await trip.accept({ ...answer, n: 'f'.repeat(32) }), 'ignored');
		assert.equal(await trip.accept({ ...answer, vault: 'other' }), 'ignored');
		assert.equal(await trip.accept({}), 'ignored');
		assert.notEqual(p.pending(), null);
		const other = helperKey();
		assert.equal(await trip.accept(forge(answer) ?? { ...p.answer(other), pk: other.pk }), 'rejected');
		await settle();
		assert.equal(result.value, 'denied');
		assert.equal(trip.failure, 'bad_answer');
		assert.equal(await trip.accept(answer), 'ignored');
	}
});

test('an answer of another protocol version is refused with its own reason', async () => {
	const p = phone();
	const trip = p.load();
	void trip.authenticate();
	assert.equal(await trip.accept({ ...p.answer(), v: '2' }), 'rejected');
	assert.equal(trip.failure, 'version');
});

test('the helper reports cancel or failure: denied at once, with the reason', async () => {
	for (const [reason, failure] of [['cancel', 'cancel'], ['key_invalidated', 'key_invalidated'], ['nonsense', 'unsupported']]) {
		const p = phone();
		const trip = p.load();
		const result = watch(trip.authenticate());
		const nonce = p.pending()?.nonce ?? '';
		assert.equal(await trip.accept({ v: '1', op: 'fail', vault: VAULT, n: nonce, reason }), 'rejected');
		await settle();
		assert.equal(result.value, 'denied');
		assert.equal(trip.failure, failure);
		assert.equal(p.pending(), null);
		assert.equal(p.opened.length, 1);
	}
});

test('no link can bring in a key', async () => {
	for (const stored of [HELPER.pk, null]) {
		const p = phone(stored);
		const trip = p.load();
		void trip.authenticate();
		const other = helperKey();
		assert.equal(await trip.accept({ ...p.answer(other), op: 'pair', pk: other.pk }), 'rejected');
	}
});

test('an unlock answer before pairing is refused', async () => {
	const p = phone(null);
	const trip = p.load();
	void trip.authenticate();
	assert.equal(await trip.accept(p.answer()), 'rejected');
});

test('a link with another nonce is no answer: no grace time, the call stays open', async () => {
	// The focus it causes can come before or after the link is handled.
	for (const focusFirst of [true, false]) {
		const p = phone();
		const trip = p.load();
		const result = watch(trip.authenticate());
		const answer = p.answer();
		trip.left();
		if (focusFirst) trip.returned();
		assert.equal(await trip.accept({ ...answer, n: 'f'.repeat(32) }), 'ignored');
		trip.returned();
		p.advance(RETURN_GRACE_MS * 3);
		await settle();
		assert.equal(result.value, 'waiting');
		assert.equal(await trip.accept(answer), 'ok');
		await settle();
		assert.equal(result.value, 'ok');
	}
});

test('if the stray link closed the prompt, the wait ends later and keeps the nonce', async () => {
	const p = phone();
	const trip = p.load();
	const result = watch(trip.authenticate());
	const answer = p.answer();
	trip.left();
	trip.returned();
	await trip.accept({});
	p.advance(STRAY_TIMEOUT_MS);
	await settle();
	assert.equal(result.value, 'denied');
	assert.equal(await trip.accept(answer), 'ok');
});

test('a stray link before the helper opened does not stretch the open timeout', async () => {
	const p = phone();
	const trip = p.load();
	const result = watch(trip.authenticate());
	await trip.accept({});
	p.advance(OPEN_TIMEOUT_MS);
	await settle();
	assert.equal(result.value, 'unavailable');
});

test('an expired nonce, or one from the future, is refused', async () => {
	const p = phone();
	const trip = p.load();
	void trip.authenticate();
	const answer = p.answer();
	trip.left();
	p.advance(NONCE_TTL_MS);
	assert.equal(await trip.accept(answer), 'ignored');
	p.advance(-NONCE_TTL_MS - 1);
	assert.equal(await trip.accept(answer), 'ignored');
});

test('back in front without an answer: denied after the grace time, nonce dropped, no new call', async () => {
	const p = phone();
	const trip = p.load();
	const result = watch(trip.authenticate());
	trip.returned(); // focus before the helper opened counts for nothing
	p.advance(100);
	trip.left();
	p.advance(60_000);
	assert.equal(result.value, 'waiting');
	trip.returned();
	trip.returned();
	p.advance(RETURN_GRACE_MS - 1);
	await settle();
	assert.equal(result.value, 'waiting');
	p.advance(1);
	await settle();
	assert.equal(result.value, 'denied');
	assert.equal(p.pending(), null);
	assert.equal(p.opened.length, 1);
});

test('covered again within the grace time: keeps waiting', async () => {
	const p = phone();
	const trip = p.load();
	const result = watch(trip.authenticate());
	trip.left();
	trip.returned();
	trip.left();
	p.advance(30_000);
	await settle();
	assert.equal(result.value, 'waiting');
});

test('no helper: unavailable after the timeout, a late answer still counts', async () => {
	const p = phone();
	const trip = p.load();
	const result = watch(trip.authenticate());
	const answer = p.answer();
	p.advance(OPEN_TIMEOUT_MS);
	await settle();
	assert.equal(result.value, 'unavailable');
	assert.equal(await trip.accept(answer), 'ok');
});

test('a second call while one is waiting opens nothing and keeps the nonce', () => {
	const p = phone();
	const trip = p.load();
	void trip.authenticate();
	const nonce = p.pending()?.nonce;
	void trip.authenticate();
	assert.equal(p.pending()?.nonce, nonce);
	assert.equal(p.opened.length, 1);
});

test('cold start: waits for the answer to the earlier call instead of calling again', async () => {
	const p = phone();
	void p.load().authenticate();
	const answer = p.answer();
	p.timers.clear(); // the process died
	const trip = p.load();
	assert.equal(trip.hasPending(), true);
	trip.resume();
	const result = watch(trip.authenticate());
	trip.left(); // focus and pause events of the start change nothing
	trip.returned();
	p.advance(30_000);
	assert.equal(result.value, 'waiting');
	trip.loaded();
	assert.equal(await trip.accept(answer), 'ok');
	await settle();
	assert.equal(result.value, 'ok');
	assert.equal(p.opened.length, 1);
});

test('cold start without an answer: denied once loaded, then only a new call', async () => {
	const p = phone();
	void p.load().authenticate();
	p.timers.clear();
	const trip = p.load();
	trip.resume();
	const result = watch(trip.authenticate());
	trip.loaded();
	p.advance(COLD_GRACE_MS);
	await settle();
	assert.equal(result.value, 'denied');
	assert.equal(trip.hasPending(), false);
	assert.equal(p.opened.length, 1);
});

test('cancel (password entered) makes a later answer worthless', async () => {
	const p = phone();
	const trip = p.load();
	const result = watch(trip.authenticate());
	const answer = p.answer();
	trip.cancel();
	await settle();
	assert.equal(result.value, 'denied');
	assert.equal(await trip.accept(answer), 'ignored');
	assert.equal(p.timers.size, 0);
});

// iOS: the order seen on an iPhone 16e. The app is hidden, `focus` can come
// before the answer, and the answer comes before `resume`.
const IOS = { openTimeoutMs: 5_000, returnGraceMs: 2_000 };

test('iOS order: focus and visible before the answer, resume after it', async () => {
	const device = phone(HELPER.pk, IOS);
	const trip = device.load();
	const state = watch(trip.authenticate());
	device.advance(2_000);
	trip.left(); // pause
	trip.left(); // visibilitychange: hidden
	device.advance(1_000);
	trip.returned(); // focus
	trip.returned(); // visibilitychange: visible
	const result = trip.accept(device.answer());
	assert.equal(trip.answering, true);
	trip.returned(); // resume
	assert.equal(await result, 'ok');
	await settle();
	assert.equal(state.value, 'ok');
	assert.equal(trip.answering, false);
	assert.equal(device.pending(), null);
	assert.equal(device.timers.size, 0);
});

test('events while the signature is being checked cannot fail the call', async () => {
	let release = () => {};
	const gate = new Promise<void>((done) => (release = done));
	const slow = {
		...companion,
		read: async (...args: Parameters<typeof companion.read>) => {
			await gate;
			return companion.read(...args);
		},
	};
	const device = phone(HELPER.pk, IOS, slow);
	const trip = device.load();
	const state = watch(trip.authenticate());
	trip.left();
	const result = trip.accept(device.answer());
	trip.returned();
	trip.left();
	trip.returned();
	device.advance(60_000);
	release();
	assert.equal(await result, 'ok');
	await settle();
	assert.equal(state.value, 'ok');
});

test('iOS: back without an answer is a cancel after the longer grace, and the nonce is gone', async () => {
	const device = phone(HELPER.pk, IOS);
	const trip = device.load();
	const state = watch(trip.authenticate());
	trip.left();
	const late = device.answer();
	trip.returned();
	device.advance(1_999);
	await settle();
	assert.equal(state.value, 'waiting');
	device.advance(1);
	await settle();
	assert.equal(state.value, 'denied');
	assert.equal(await trip.accept(late), 'ignored');
});

test('iOS: the longer open timeout applies, and a late answer still counts', async () => {
	const device = phone(HELPER.pk, IOS);
	const trip = device.load();
	const state = watch(trip.authenticate());
	device.advance(OPEN_TIMEOUT_MS);
	await settle();
	assert.equal(state.value, 'waiting');
	device.advance(IOS.openTimeoutMs - OPEN_TIMEOUT_MS);
	await settle();
	assert.equal(state.value, 'unavailable');
	assert.equal(await trip.accept(device.answer()), 'ok');
});

test('iOS cold start: the new process checks the answer to the earlier call, once', async () => {
	const device = phone(HELPER.pk, IOS);
	const first = device.load();
	void first.authenticate();
	first.left();
	const answer = device.answer();
	// Obsidian is killed; the answer starts it again, before any `resume`.
	const second = device.load();
	second.resume();
	const state = watch(second.authenticate());
	second.returned(); // focus
	second.loaded();
	assert.equal(await second.accept(answer), 'ok');
	await settle();
	assert.equal(state.value, 'ok');
	assert.equal(device.opened.length, 1);
	assert.equal(await second.accept(answer), 'ignored');
});
