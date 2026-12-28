import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { test } from 'node:test';
import {
	checkNewPassword,
	countAttempt,
	delayLeftMs,
	MAX_DELAY_MS,
	passwordChangedSince,
	proofNeeded,
	readAttempts,
	rebaseAttempts,
	DATA_VERSION,
	dataVersion,
	isNewerData,
	mergeData,
	encodePowerShell,
	hashPassword,
	parseData,
	parseHelloOutput,
	RELOCK_AFTER_MS,
	DEFAULT_AUTO_LOCK_MINUTES,
	DEFAULT_RELOCK_GRACE_SECONDS,
	RELOCK_GRACE_CHOICES,
	RELOCK_OFF,
	effectiveTimes,
	isLockOn,
	parseDeviceTimes,
	isIdleExpired,
	selfTest,
	shouldRelock,
	SETUP_AWAY_MAX_MS,
	SETUP_HOLD_MS,
	holdsForSetup,
	suspendsRelock,
	verifyPassword,
	needsSettingsWording,
	waitSecondsLeft,
} from '../src/logic.ts';

const DEFAULTS = {
	password: null,
	passwordUnreadable: false,
	autoLockMinutes: DEFAULT_AUTO_LOCK_MINUTES,
	relockGraceSeconds: DEFAULT_RELOCK_GRACE_SECONDS,
};

test('parseData: no password at all means no lock (absent, null, not an object)', () => {
	for (const raw of [null, undefined, 7, 'x', {}, { password: null }, { v: 1, autoLockMinutes: 5 }]) {
		const data = parseData(raw);
		assert.equal(data.password, null, JSON.stringify(raw));
		assert.equal(data.passwordUnreadable, false, JSON.stringify(raw));
		assert.equal(isLockOn(data), false, JSON.stringify(raw));
	}
	assert.deepEqual(parseData({}), DEFAULTS);
});

// A password that is there but cannot be read keeps the lock on: reading any of
// these as "no password" would open the vault.
test('parseData: a password that cannot be read is reported, and the lock stays on', () => {
	const bad = [
		{ password: 1 },
		{ password: true },
		{ password: '' },
		{ password: {} },
		{ password: [] },
		{ password: 'pbkdf2-sha256$600000$AAAA' },
		{ password: 'pbkdf2-sha256$-1$AAAA$AAAA' },
		{ password: 'pbkdf2-sha256$0$AAAA$AAAA' },
		{ password: 'pbkdf2-sha256$600000$A$AAAA' },
		{ password: 'md5$600000$AAAA$AAAA' },
		// A format a newer version might write.
		{ v: 2, password: 'argon2id$19$AAAA$AAAA' },
		{ v: 2, password: { alg: 'argon2id', salt: 'AAAA', hash: 'AAAA' } },
	];
	for (const raw of bad) {
		const data = parseData(raw);
		assert.equal(data.password, null, JSON.stringify(raw));
		assert.equal(data.passwordUnreadable, true, JSON.stringify(raw));
		assert.equal(isLockOn(data), true, JSON.stringify(raw));
	}
});

test('parseData: a password that parsed before still parses, with the same value', async () => {
	// A file as an earlier build wrote it (no v, no relockGraceSeconds).
	const password = await hashPassword('secret-1');
	assert.deepEqual(parseData({ password, autoLockMinutes: 5 }), { ...DEFAULTS, password, autoLockMinutes: 5 });
	// Also the shorter and the longer iteration counts the format allows.
	for (const iterations of ['1', '600000', '9999999']) {
		const old = `pbkdf2-sha256$${iterations}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`;
		assert.equal(parseData({ password: old }).password, old, iterations);
	}
});

test('an unreadable password cannot be verified, and is never rewritten', async () => {
	assert.equal(await verifyPassword('anything', 'argon2id$19$AAAA$AAAA'), false);
	assert.equal(await verifyPassword('', ''), false);
	const raw = { v: 1, password: 'future-format', autoLockMinutes: 5, extra: 1 };
	const data = parseData(raw);
	// Changing another setting must leave the stored password exactly as it is.
	assert.equal(data.passwordUnreadable, true);
	const written = mergeData(raw, { autoLockMinutes: 15 });
	assert.equal(written['password'], 'future-format');
	assert.equal(written['autoLockMinutes'], 15);
	assert.equal(written['extra'], 1);
	// A new password replaces it (the plugin then clears the flag).
	const fresh = mergeData(raw, { password: 'new' });
	assert.equal(fresh['password'], 'new');
});

test('hash and verify round trip, random salt, format', async () => {
	const a = await hashPassword('correct horse');
	const b = await hashPassword('correct horse');
	assert.match(a, /^pbkdf2-sha256\$600000\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=$/);
	assert.notEqual(a, b);
	assert.deepEqual(parseData({ password: a }), { ...DEFAULTS, password: a });
	assert.equal(await verifyPassword('correct horse', a), true);
	assert.equal(await verifyPassword('correct horse ', a), false);
	assert.equal(await verifyPassword('', a), false);
	assert.equal(await verifyPassword('correct horse', 'garbage'), false);
});

test('Hangul passwords match across NFC and NFD', async () => {
	const nfc = '비밀번호'.normalize('NFC');
	const nfd = nfc.normalize('NFD');
	assert.notEqual(nfc, nfd);
	assert.equal(await verifyPassword(nfc, await hashPassword(nfd)), true);
});

test('selfTest uses a correct known vector and fails when hashing is broken', async (t) => {
	const expected = pbkdf2Sync('password', 'salt', 1, 32, 'sha256');
	assert.equal(await selfTest(), true);
	const broken = t.mock.method(crypto.subtle, 'deriveBits', async () => new ArrayBuffer(32));
	assert.equal(await selfTest(), false);
	broken.mock.mockImplementation(async () => Promise.reject(new Error('unsupported')));
	assert.equal(await selfTest(), false);
	broken.mock.mockImplementation(async () => new Uint8Array(expected).buffer);
	assert.equal(await selfTest(), true);
});

test('checkNewPassword', () => {
	assert.equal(checkNewPassword('abcdefg', 'abcdefg'), 'too-short');
	for (const bad of ['비밀번호', 'abcdé', 'abc\td', 'abcd\u007f', 'ａｂｃｄ']) {
		assert.equal(checkNewPassword(bad, bad), 'not-ascii', JSON.stringify(bad));
	}
	assert.equal(checkNewPassword(' ~!  ~! ', ' ~!  ~! '), 'ok');
	assert.equal(checkNewPassword('abcdefgh', 'abcdefgi'), 'mismatch');
	assert.equal(checkNewPassword('abcdefgh', 'abcdefgh'), 'ok');
});

test('relock grace: choices, default, and files that predate the key', () => {
	assert.deepEqual([...RELOCK_GRACE_CHOICES], [0, 15, 30, 60, 300, -1]);
	assert.equal(DEFAULT_RELOCK_GRACE_SECONDS, 60);
	assert.equal(DEFAULT_RELOCK_GRACE_SECONDS * 1000, RELOCK_AFTER_MS);
	for (const seconds of RELOCK_GRACE_CHOICES) assert.equal(parseData({ relockGraceSeconds: seconds }).relockGraceSeconds, seconds);
	// Absent, or anything that is not offered: the default 60 s.
	for (const bad of [undefined, null, 1, 59, 61, -2, '30', Number.NaN, Infinity, 3600]) {
		assert.equal(parseData({ relockGraceSeconds: bad }).relockGraceSeconds, 60, String(bad));
	}
	assert.equal(parseData({ password: null }).relockGraceSeconds, 60);
});

test('shouldRelock follows the grace time; 0 is at once; suspended never', () => {
	assert.equal(shouldRelock(1000, 1000, 0), true);
	assert.equal(shouldRelock(1000, 1001, 0), true);
	assert.equal(shouldRelock(1000, 1000 + 14_999, 15), false);
	assert.equal(shouldRelock(1000, 1000 + 15_000, 15), true);
	assert.equal(shouldRelock(1000, 1000 + 299_999, 300), false);
	assert.equal(shouldRelock(1000, 1000 + 300_000, 300), true);
	// The clock going back counts as expired, whatever the grace time.
	assert.equal(shouldRelock(1000, 999, 300), true);
	// Never in the foreground, and never while the helper app is being connected.
	assert.equal(shouldRelock(null, 10 ** 12, 0), false);
	assert.equal(shouldRelock(1000, 10 ** 12, 0, true), false);
	assert.equal(shouldRelock(1000, 999, 0, true), false);
	assert.equal(shouldRelock(1000, 1000 + 60_000, undefined, false), true);
});

test('device times: off and defaults unless valid, and they replace the synced values only when on', () => {
	assert.deepEqual(parseDeviceTimes(undefined), { enabled: false, autoLockMinutes: 10, relockGraceSeconds: 60 });
	for (const raw of [null, 7, 'x', [], { enabled: 'yes' }, { enabled: 1 }]) assert.equal(parseDeviceTimes(raw).enabled, false, JSON.stringify(raw));
	assert.deepEqual(parseDeviceTimes({ enabled: true, autoLockMinutes: 3, relockGraceSeconds: 7 }), { enabled: true, autoLockMinutes: 10, relockGraceSeconds: 60 });
	assert.deepEqual(parseDeviceTimes({ enabled: true, autoLockMinutes: 0, relockGraceSeconds: 0 }), { enabled: true, autoLockMinutes: 0, relockGraceSeconds: 0 });
	const synced = { autoLockMinutes: 30, relockGraceSeconds: 15 };
	assert.deepEqual(effectiveTimes(synced, parseDeviceTimes({ enabled: false, autoLockMinutes: 5, relockGraceSeconds: 300 })), synced);
	assert.deepEqual(effectiveTimes(synced, parseDeviceTimes({ enabled: true, autoLockMinutes: 5, relockGraceSeconds: 300 })), { autoLockMinutes: 5, relockGraceSeconds: 300 });
	assert.deepEqual(effectiveTimes(synced, parseDeviceTimes(null)), synced);
});

test('re-lock off: never on return, also after a clock step back; saved and read per device', () => {
	assert.equal(shouldRelock(1000, 1000, RELOCK_OFF), false);
	assert.equal(shouldRelock(1000, 10 ** 12, RELOCK_OFF), false);
	assert.equal(shouldRelock(1000, 999, RELOCK_OFF), false);
	assert.equal(mergeData({}, { relockGraceSeconds: RELOCK_OFF })['relockGraceSeconds'], -1);
	assert.equal(parseDeviceTimes({ enabled: true, relockGraceSeconds: RELOCK_OFF }).relockGraceSeconds, -1);
});

test('shouldRelock', () => {
	assert.equal(shouldRelock(null, 1_000_000), false);
	assert.equal(shouldRelock(1000, 1000 + RELOCK_AFTER_MS - 1), false);
	assert.equal(shouldRelock(1000, 1000 + RELOCK_AFTER_MS), true);
	assert.equal(shouldRelock(1000, 1000), false);
	assert.equal(shouldRelock(1000, 999), true);
});

test('parseHelloOutput', () => {
	assert.equal(parseHelloOutput('BITJANG:VERIFIED\r\n', 0), 'ok');
	assert.equal(parseHelloOutput('noise\r\nBITJANG:VERIFIED\r\nmore', 0), 'ok');
	assert.equal(parseHelloOutput('BITJANG:VERIFIED', 1), 'unavailable');
	assert.equal(parseHelloOutput('xBITJANG:VERIFIED', 0), 'unavailable');
	assert.equal(parseHelloOutput('BITJANG:VERIFIED but not', 0), 'unavailable');
	assert.equal(parseHelloOutput('', 0), 'unavailable');
	assert.equal(parseHelloOutput('BITJANG:CANCELED', 1), 'denied');
	assert.equal(parseHelloOutput('BITJANG:FAILED', 1), 'denied');
	assert.equal(parseHelloOutput('BITJANG:UNAVAILABLE', 2), 'unavailable');
	assert.equal(parseHelloOutput('BITJANG:ERROR', 3), 'unavailable');
});

test('encodePowerShell is base64 of UTF-16LE', () => {
	const script = "Write-Output '보관함' # 🔒";
	assert.equal(Buffer.from(encodePowerShell(script), 'base64').toString('utf16le'), script);
});

test('parseData keeps only offered auto lock times', () => {
	for (const minutes of [0, 1, 60]) assert.equal(parseData({ autoLockMinutes: minutes }).autoLockMinutes, minutes);
	for (const bad of [2, -1, '5', null, Number.NaN]) {
		assert.equal(parseData({ autoLockMinutes: bad }).autoLockMinutes, DEFAULT_AUTO_LOCK_MINUTES, String(bad));
	}
});

test('isIdleExpired: off, limit, clock set back', () => {
	assert.equal(isIdleExpired(0, 10 ** 12, 0), false);
	assert.equal(isIdleExpired(1000, 1000 + 599_999, 10), false);
	assert.equal(isIdleExpired(1000, 1000 + 600_000, 10), true);
	assert.equal(isIdleExpired(1000, 999, 10), true);
});

test('a file without v is version 1; a higher or unreadable v is newer', () => {
	assert.equal(DATA_VERSION, 1);
	for (const raw of [undefined, null, 7, 'x', [], {}, { password: null }, { v: 1 }]) {
		assert.equal(dataVersion(raw), 1, JSON.stringify(raw));
		assert.equal(isNewerData(raw), false, JSON.stringify(raw));
	}
	for (const raw of [{ v: 2 }, { v: 99 }, { v: 0 }, { v: -1 }, { v: 1.5 }, { v: '1' }, { v: null }, { v: true }]) {
		assert.equal(isNewerData(raw), true, JSON.stringify(raw));
	}
});

test('a file of a newer version is still read by the known keys', async () => {
	const password = await hashPassword('secret-1');
	const raw = { v: 2, password, autoLockMinutes: 5, theme: 'x' };
	assert.deepEqual(parseData(raw), { ...DEFAULTS, password, autoLockMinutes: 5 });
});

test('mergeData adds v, keeps unknown keys, and leaves the password format alone', async () => {
	const password = await hashPassword('secret-1');
	const plain = { v: 1, password, autoLockMinutes: 15, relockGraceSeconds: 60 };
	const data = { ...DEFAULTS, password, autoLockMinutes: 15 };
	// The file written before versions existed; only the changed key comes from the change.
	assert.deepEqual(mergeData({ password, autoLockMinutes: 5 }, { autoLockMinutes: 15 }), plain);
	// Keys this version does not know survive, wherever they came from.
	const merged = mergeData({ password, autoLockMinutes: 5, future: { a: [1, 2] }, other: 'x' }, { autoLockMinutes: 15 });
	assert.deepEqual(merged, { ...plain, future: { a: [1, 2] }, other: 'x' });
	// No file, a broken file, an array: nothing to keep. No password key: null, as before.
	for (const raw of [undefined, null, 7, 'x', []]) {
		assert.deepEqual(mergeData(raw, { password, autoLockMinutes: 15 }), plain);
		assert.deepEqual(mergeData(raw, { autoLockMinutes: 15 }), { ...plain, password: null });
	}
	// Every older file is readable as before: a saved file parses back to what was saved.
	assert.deepEqual(parseData(JSON.parse(JSON.stringify(merged))), data);
	// Key names and the password string are exactly what versions without `v` expect.
	assert.deepEqual(Object.keys(mergeData({}, { password })).sort(), ['autoLockMinutes', 'password', 'relockGraceSeconds', 'v']);
	// A flag that is not stored never leaks into the file.
	assert.ok(!('passwordUnreadable' in mergeData({}, { password })));
	assert.match(String(merged['password']), /^pbkdf2-sha256\$600000\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=$/);
});

// The password comes from the change or from the file, never from memory.
test('mergeData: only a change with a password writes one; the other keys come from the file', async () => {
	const stored = await hashPassword('on-disk');
	const fresh = await hashPassword('new-one');
	const raw = { v: 1, password: stored, autoLockMinutes: 30, relockGraceSeconds: 300 };
	// A time change keeps the file's password and the file's other time.
	assert.deepEqual(mergeData(raw, { autoLockMinutes: 5 }), { ...raw, autoLockMinutes: 5 });
	assert.deepEqual(mergeData(raw, { relockGraceSeconds: 15 }), { ...raw, relockGraceSeconds: 15 });
	// A new password leaves the times as the file has them.
	assert.deepEqual(mergeData(raw, { password: fresh }), { ...raw, password: fresh });
	// An explicit null in the file stays null; an unreadable password stays as it is.
	assert.equal(mergeData({ password: null }, { autoLockMinutes: 5 })['password'], null);
	assert.equal(mergeData({ password: 'future' }, { autoLockMinutes: 5 })['password'], 'future');
	// Values in the file that are not offered are normalised, as `parseData` reads them.
	assert.equal(mergeData({ password: stored, autoLockMinutes: 3 }, { relockGraceSeconds: 15 })['autoLockMinutes'], 10);
});

// A newer file with no password this version can read must not open the vault.
test('parseData: a newer file without a readable password keeps the lock on', async () => {
	for (const raw of [{ v: 2 }, { v: 2, auth: {} }, { v: 2, auth: { h: 'x' } }, { v: 2, password: null }, { v: 99, autoLockMinutes: 5 }, { v: 'x' }, { v: 1.5 }, { v: 0 }, { v: null }]) {
		const data = parseData(raw);
		assert.equal(data.password, null, JSON.stringify(raw));
		assert.equal(data.passwordUnreadable, true, JSON.stringify(raw));
		assert.equal(isLockOn(data), true, JSON.stringify(raw));
		assert.equal(isNewerData(raw), true, JSON.stringify(raw));
	}
	// A newer file whose password this version reads is checked as before.
	const password = await hashPassword('secret-1');
	assert.deepEqual(parseData({ v: 2, password }), { ...DEFAULTS, password });
	// The normal cases: no v, v 1, nothing, an unreadable password.
	for (const raw of [undefined, null, {}, { v: 1 }, { v: 1, password: null }, { password: null }, [], 7]) {
		assert.equal(parseData(raw).passwordUnreadable, false, JSON.stringify(raw));
		assert.equal(isLockOn(parseData(raw)), false, JSON.stringify(raw));
	}
	assert.deepEqual(parseData({ v: 1, password }), { ...DEFAULTS, password });
	assert.equal(parseData({ v: 1, password: 'garbage' }).passwordUnreadable, true);
});

// The helper dialog may hold the relock back only for one call, and only briefly.
test('suspendsRelock: dialog open, call pending, short absence; nothing else', () => {
	const t0 = 1_000_000;
	assert.equal(suspendsRelock(true, true, t0, t0 + 5_000), true);
	assert.equal(suspendsRelock(true, true, t0, t0 + SETUP_AWAY_MAX_MS - 1), true);
	// Too long: relocks as usual, however long the dialog has been open.
	assert.equal(suspendsRelock(true, true, t0, t0 + SETUP_AWAY_MAX_MS), false);
	assert.equal(suspendsRelock(true, true, t0, t0 + 10 * 60_000), false);
	// No call pending, no dialog, never left.
	assert.equal(suspendsRelock(true, false, t0, t0 + 1000), false);
	assert.equal(suspendsRelock(false, true, t0, t0 + 1000), false);
	assert.equal(suspendsRelock(true, true, null, t0), false);
	// A clock that went backwards proves nothing.
	assert.equal(suspendsRelock(true, true, t0, t0 - 1), false);
	// Combined with the relock policy (grace 0): a long absence relocks, a short call trip does not.
	assert.equal(shouldRelock(t0, t0 + 10 * 60_000, 0, suspendsRelock(true, true, t0, t0 + 10 * 60_000)), true);
	assert.equal(shouldRelock(t0, t0 + 5_000, 0, suspendsRelock(true, true, t0, t0 + 5_000)), false);
});

// The user goes to the helper app for the key with no call pending.
test('holdsForSetup: an open dialog with nothing connected, for a bounded time from its opening', () => {
	const opened = 1_000_000;
	assert.equal(holdsForSetup(opened, false, opened), true);
	assert.equal(holdsForSetup(opened, false, opened + SETUP_HOLD_MS - 1), true);
	assert.equal(holdsForSetup(opened, false, opened + SETUP_HOLD_MS), false);
	assert.equal(holdsForSetup(null, false, opened), false);
	assert.equal(holdsForSetup(opened, true, opened + 1), false);
	assert.equal(holdsForSetup(opened, false, opened - 1), false);
});

test('holdsForSetup with re-lock "immediately": no relock on the way back in time, relock after', () => {
	const opened = 1_000_000;
	const relock = (hiddenAt: number, now: number, openedAt: number | null) =>
		shouldRelock(hiddenAt, now, 0, holdsForSetup(openedAt, false, now));
	assert.equal(relock(opened + 5_000, opened + 40_000, opened), false);
	assert.equal(relock(opened + 5_000, opened + SETUP_HOLD_MS, opened), true);
	// Leaving again does not start the time over.
	assert.equal(relock(opened + SETUP_HOLD_MS - 1_000, opened + SETUP_HOLD_MS + 1, opened), true);
	// Closed: as usual.
	assert.equal(relock(opened + 5_000, opened + 5_001, null), true);
});

const RECORD = 'pbkdf2-sha256$600000$c2FsdA==$aGFzaA==';
const OTHER = 'pbkdf2-sha256$600000$b3RoZXI=$aGFzaA==';

test('delay: none for 4 wrong passwords, then 30 s doubling up to 5 min', () => {
	let attempts = readAttempts(null, RECORD);
	const delays = [];
	for (let i = 0; i < 12; i++) {
		attempts = countAttempt(attempts, 'wrong-one', 1000);
		delays.push(delayLeftMs(attempts, 1000) / 1000);
	}
	assert.deepEqual(delays, [0, 0, 0, 0, 30, 60, 120, 240, 300, 300, 300, 300]);
	assert.equal(delayLeftMs(attempts, 1000 + MAX_DELAY_MS - 1), 1);
	assert.equal(delayLeftMs(attempts, 1000 + MAX_DELAY_MS), 0);
	// A clock set back never makes the wait longer than its step.
	assert.equal(delayLeftMs(attempts, -1e12), MAX_DELAY_MS);
});

test('delay: what cannot be a password is not counted', () => {
	const none = readAttempts(null, RECORD);
	for (const input of ['', 'abc', '비밀번호1234', 'pässword']) assert.equal(countAttempt(none, input, 1), none, input);
	assert.equal(countAttempt(none, 'abcd', 1).failures, 1);
	// Not ASCII as typed, but hashed as ASCII: a real guess, so it counts.
	for (const input of ['\u212Aelvin-12', 'semi\u037Ecolon', 'back\u1FEFtick']) {
		assert.match(input.normalize('NFC'), /^[\x20-\x7e]+$/);
		assert.equal(countAttempt(none, input, 1).failures, 1, JSON.stringify(input));
	}
});

test('delay: a stored count is kept only for the same password, and a broken one is zero', () => {
	const stored = JSON.parse(JSON.stringify(countAttempt(readAttempts(null, RECORD), 'wrong-one', 5))) as unknown;
	assert.equal(readAttempts(stored, RECORD).failures, 1);
	assert.equal(readAttempts(stored, OTHER).failures, 0);
	const salt = 'c2FsdA==';
	for (const bad of [7, 'x', {}, { salt }, { salt, failures: -1, at: 0 }, { salt, failures: 1.5, at: 0 }, { salt, failures: 9, at: 'x' }]) {
		assert.equal(readAttempts(bad, RECORD).failures, 0, JSON.stringify(bad));
	}
});

test('proofNeeded', () => {
	const set = { password: RECORD, passwordUnreadable: false };
	const none = { password: null, passwordUnreadable: false };
	const unreadable = { password: null, passwordUnreadable: true };
	assert.equal(proofNeeded(none, '', true), 'none');
	assert.equal(proofNeeded(set, 'typed', true), 'password');
	assert.equal(proofNeeded(set, '', true), 'device');
	assert.equal(proofNeeded(set, '', false), 'type-password');
	assert.equal(proofNeeded(unreadable, '', true), 'device');
	assert.equal(proofNeeded(unreadable, '', false), 'none');
});

test('passwordChangedSince: another password in the file stops the save', () => {
	const proven = { password: RECORD, passwordUnreadable: false };
	const none = { password: null, passwordUnreadable: false };
	assert.equal(passwordChangedSince({ password: RECORD }, proven), false);
	assert.equal(passwordChangedSince({ password: OTHER }, proven), true);
	assert.equal(passwordChangedSince({ password: 'argon2id$x' }, proven), true);
	assert.equal(passwordChangedSince({ password: RECORD }, none), true);
	assert.equal(passwordChangedSince({ password: 'argon2id$x' }, { password: null, passwordUnreadable: true }), false);
	// No password in the file (or a file that cannot be read): nothing to protect.
	for (const raw of [undefined, null, {}]) assert.equal(passwordChangedSince(raw, proven), false);
});

test('delay: after the clock went back, waiting the delay allows a try', () => {
	const stored = { salt: 'c2FsdA==', failures: 5, at: 1_000_000_000 };
	const now = 1_000;
	const rebased = rebaseAttempts(stored, now);
	assert.equal(rebased.at, now);
	assert.equal(delayLeftMs(rebased, now), 30_000);
	// Stored with the new time, so a later look does not start the wait over.
	assert.equal(rebaseAttempts(rebased, now + 30_000), rebased);
	assert.equal(delayLeftMs(rebased, now + 30_000), 0);
});

test('waitSecondsLeft counts down to zero, also if the clock went back', () => {
	assert.equal(waitSecondsLeft(1000, 30_000, 1000), 30);
	assert.equal(waitSecondsLeft(1000, 30_000, 1500), 30);
	assert.equal(waitSecondsLeft(1000, 30_000, 30_999), 1);
	assert.equal(waitSecondsLeft(1000, 30_000, 31_000), 0);
	assert.equal(waitSecondsLeft(1000, 30_000, 999), 0);
});

test('needsSettingsWording: only the helper app texts that name the lock screen button', () => {
	assert.equal(needsSettingsWording('denied', { failure: 'cancel' }), true);
	assert.equal(needsSettingsWording('denied', { failure: null }), true);
	assert.equal(needsSettingsWording('denied', { failure: 'lockout' }), false);
	assert.equal(needsSettingsWording('unavailable', { failure: null }), false);
	assert.equal(needsSettingsWording('denied', null), false);
});
