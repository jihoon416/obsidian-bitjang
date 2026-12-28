// Pure functions only: no `obsidian` import, so `node --test` can load this file.

export interface PluginData {
	/** `pbkdf2-sha256$600000$<saltB64>$<hashB64>`, one string so a Sync merge cannot split it. */
	password: string | null;
	/**
	 * True if data.json has a `password` that this version cannot read (damaged, or
	 * a format of a newer version). Never written: the lock stays on, and the stored
	 * value is left exactly as it is.
	 */
	passwordUnreadable: boolean;
	/** Lock after this many minutes without input in Obsidian; 0 is off. */
	autoLockMinutes: number;
	/** Mobile: lock again if the app was away for this many seconds; 0 is at once, `RELOCK_OFF` never. */
	relockGraceSeconds: number;
}

/** `changed`: the file holds another password than the one the user proved to know. */
export type SaveResult = 'ok' | 'failed' | 'newer' | 'changed';

/** `busy`: Linux only, another program holds the fingerprint sensor. */
export type NativeResult = 'ok' | 'denied' | 'unavailable' | 'busy';

export const PBKDF2_ITERATIONS = 600_000;
/** For a new password. Older, shorter ones still open. */
export const MIN_PASSWORD_LENGTH = 8;
/** The smallest minimum there has been: nothing shorter can be a password. */
const MIN_COUNTED_LENGTH = 4;
/** Wrong passwords with no delay; the next one starts it. */
const FREE_ATTEMPTS = 4;
const FIRST_DELAY_MS = 30_000;
export const MAX_DELAY_MS = 300_000;
/** Version of the file layout this build writes as `v` in data.json. */
export const DATA_VERSION = 1;
export const AUTO_LOCK_CHOICES: readonly number[] = [0, 1, 5, 10, 15, 30, 60];
export const DEFAULT_AUTO_LOCK_MINUTES = 10;
/**
 * No relock on return. Negative, so that versions without it read the default and
 * relock. 0 is taken: it means at once.
 */
export const RELOCK_OFF = -1;
/** Immediately, 15 s, 30 s, 1 min, 5 min, off. */
export const RELOCK_GRACE_CHOICES: readonly number[] = [0, 15, 30, 60, 300, RELOCK_OFF];
export const DEFAULT_RELOCK_GRACE_SECONDS = 60;
export const RELOCK_AFTER_MS = DEFAULT_RELOCK_GRACE_SECONDS * 1000;

/**
 * Relock policy (mobile only): lock again if the app stayed in the background for
 * the grace time or more, or if the clock went backwards in the meantime.
 * `suspended`: a trip to the helper app that is part of a flow (`suspendsRelock`,
 * `holdsForSetup`).
 */
export function shouldRelock(
	hiddenAt: number | null,
	now: number,
	graceSeconds: number = DEFAULT_RELOCK_GRACE_SECONDS,
	suspended = false,
): boolean {
	if (suspended || hiddenAt === null || graceSeconds === RELOCK_OFF) return false;
	return now - hiddenAt >= graceSeconds * 1000 || now < hiddenAt;
}

/** How long a call that is part of a flow may keep this app from relocking while it is in the background. */
export const SETUP_AWAY_MAX_MS = 60_000;

/**
 * Suspends the relock only for the short trip of one helper call: `setupOpen` (the
 * connect dialog is open, or the settings are asking for proof), a call still pending
 * or its answer under check, and less than `SETUP_AWAY_MAX_MS` away (a clock that
 * went backwards does not count). Anything else relocks as usual.
 */
export function suspendsRelock(
	setupOpen: boolean,
	callPending: boolean,
	hiddenAt: number | null,
	now: number,
): boolean {
	if (!setupOpen || !callPending || hiddenAt === null) return false;
	return now >= hiddenAt && now - hiddenAt < SETUP_AWAY_MAX_MS;
}

/**
 * How long an open connect dialog holds off the relock and the idle lock, counted
 * from when it was opened: long enough to get the code from the helper app.
 */
export const SETUP_HOLD_MS = 120_000;

/**
 * The key is carried from the helper app by hand, so the user leaves this app with
 * no call pending. `openedAt` is null when the dialog is closed, `connected` true
 * once a key has passed its test. Nothing that arrives from outside, and no trip
 * away, moves the end. A clock that went backwards counts as expired.
 */
export function holdsForSetup(openedAt: number | null, connected: boolean, now: number): boolean {
	if (openedAt === null || connected) return false;
	return now >= openedAt && now - openedAt < SETUP_HOLD_MS;
}

/** Values that can be kept for one device only (never in data.json, so Sync cannot touch them). */
export interface DeviceTimes {
	enabled: boolean;
	autoLockMinutes: number;
	relockGraceSeconds: number;
}

/** Anything malformed: off, with the defaults. */
export function parseDeviceTimes(raw: unknown): DeviceTimes {
	const { enabled, autoLockMinutes, relockGraceSeconds } =
		typeof raw === 'object' && raw !== null ? (raw as Partial<DeviceTimes>) : ({} as Partial<DeviceTimes>);
	return {
		enabled: enabled === true,
		autoLockMinutes:
			typeof autoLockMinutes === 'number' && AUTO_LOCK_CHOICES.includes(autoLockMinutes)
				? autoLockMinutes
				: DEFAULT_AUTO_LOCK_MINUTES,
		relockGraceSeconds:
			typeof relockGraceSeconds === 'number' && RELOCK_GRACE_CHOICES.includes(relockGraceSeconds)
				? relockGraceSeconds
				: DEFAULT_RELOCK_GRACE_SECONDS,
	};
}

/** What applies on this device: its own values if it has them turned on, else the synced ones. */
export function effectiveTimes(
	data: Pick<PluginData, 'autoLockMinutes' | 'relockGraceSeconds'>,
	device: DeviceTimes,
): { autoLockMinutes: number; relockGraceSeconds: number } {
	return device.enabled
		? { autoLockMinutes: device.autoLockMinutes, relockGraceSeconds: device.relockGraceSeconds }
		: { autoLockMinutes: data.autoLockMinutes, relockGraceSeconds: data.relockGraceSeconds };
}

/** A clock that went backwards counts as expired. */
export function isIdleExpired(lastInput: number, now: number, minutes: number): boolean {
	return minutes > 0 && (now - lastInput >= minutes * 60_000 || now < lastInput);
}

// Printable ASCII only: macOS password fields cannot type e.g. Hangul.
const NOT_ASCII = /[^\x20-\x7e]/;

/** The form of a password that is hashed. NFC: macOS and Windows may compose Hangul differently. */
function normalizePassword(password: string): string {
	return password.normalize('NFC');
}

/** Passwords tried on this device since the last right one. */
export interface Attempts {
	/** Salt of the password they were tried against: another password starts at zero. */
	salt: string;
	failures: number;
	/** When the last one was tried. */
	at: number;
}

/** Anything malformed, or counted against another password: none yet. */
export function readAttempts(raw: unknown, encoded: string): Attempts {
	const salt = encoded.split('$')[2] ?? '';
	const stored = typeof raw === 'object' && raw !== null ? (raw as Partial<Attempts>) : {};
	const { failures, at } = stored;
	return stored.salt === salt &&
		typeof failures === 'number' &&
		Number.isInteger(failures) &&
		failures > 0 &&
		typeof at === 'number' &&
		Number.isFinite(at)
		? { salt, failures, at }
		: { salt, failures: 0, at: 0 };
}

/**
 * Counted before the password is checked, so that quitting during the check does
 * not undo it. What cannot be a password (too short, not ASCII) is not counted.
 */
export function countAttempt(attempts: Attempts, password: string, now: number): Attempts {
	// Judged as it is hashed: e.g. U+212A (Kelvin sign) is hashed as the ASCII K.
	const hashed = normalizePassword(password);
	if (hashed.length < MIN_COUNTED_LENGTH || NOT_ASCII.test(hashed)) return attempts;
	return { salt: attempts.salt, failures: attempts.failures + 1, at: now };
}

/**
 * A time in the future (the clock went back since) becomes `now`, to be stored: the
 * wait then runs out after its own length, not when the clock catches up.
 */
export function rebaseAttempts(attempts: Attempts, now: number): Attempts {
	return attempts.at > now ? { ...attempts, at: now } : attempts;
}

/**
 * How long until the next try: nothing for the first 4 wrong ones, then 30 s,
 * doubling up to 5 min. Never longer than that step, also if the clock went
 * backwards. There is no lockout.
 */
export function delayLeftMs({ failures, at }: Attempts, now: number): number {
	if (failures <= FREE_ATTEMPTS) return 0;
	const delay = Math.min(FIRST_DELAY_MS * 2 ** (failures - FREE_ATTEMPTS - 1), MAX_DELAY_MS);
	return Math.min(delay, Math.max(0, at + delay - now));
}

/**
 * Seconds of a wait still to show, 0 when it is over. A clock that went back since
 * the start ends the countdown too: the next try decides.
 */
export function waitSecondsLeft(startedAt: number, waitMs: number, now: number): number {
	const left = startedAt + waitMs - now;
	return now < startedAt || left <= 0 ? 0 : Math.ceil(left / 1000);
}

/**
 * The helper app's texts for a cancelled or unfinished check tell the user to press
 * the lock screen's button, which the settings do not have. `helper` is null on a
 * computer, whose texts fit both places.
 */
export function needsSettingsWording(result: NativeResult, helper: { failure: string | null } | null): boolean {
	return result === 'denied' && helper !== null && (helper.failure === null || helper.failure === 'cancel');
}

/** macOS and Windows, this device only: what is stored while the system's dialog is turned off. */
const DEVICE_AUTH_OFF = 'off';

export function deviceAuthSwitchToStore(on: boolean): string | null {
	return on ? null : DEVICE_AUTH_OFF;
}

/** On unless it was turned off. */
export function deviceAuthSwitchFrom(stored: unknown): boolean {
	return stored !== DEVICE_AUTH_OFF;
}

/**
 * Whether Touch ID or Windows Hello is offered. A saved password that cannot be
 * read overrides the switch: without the dialog nothing could open the screen.
 */
export function deviceAuthAllowed(switchOn: boolean, passwordUnreadable: boolean): boolean {
	return switchOn || passwordUnreadable;
}

/**
 * What it takes to change that switch, in either direction: the typed password,
 * never the device's own dialog. On: an unlocked vault must not let whoever knows
 * the computer's password or PIN add their way in. Off: shows that the owner knows
 * the password that is then the only way in. `blocked`: there is a password that
 * cannot be read, or off is asked for while there is none: a password that Sync
 * brings later may be one the person at this computer does not know.
 */
export function deviceSwitchProof(
	data: ProvenPassword,
	on: boolean,
	typed: string,
): 'none' | 'password' | 'type-password' | 'blocked' {
	if (data.passwordUnreadable) return 'blocked';
	if (data.password === null) return on ? 'none' : 'blocked';
	return typed === '' ? 'type-password' : 'password';
}

/** The stored password at the moment the user showed that they may replace it. */
export type ProvenPassword = Pick<PluginData, 'password' | 'passwordUnreadable'>;

/**
 * What it takes to replace the password or connect a helper app: the current
 * password if one is typed, else a new device authentication. `none`: there is no
 * password, or an unreadable one on a device that has no authentication of its own
 * (asking would trap the user). `type-password`: nothing to check yet.
 */
export function proofNeeded(data: ProvenPassword, typed: string, hasDevice: boolean): 'none' | 'password' | 'device' | 'type-password' {
	if (!isLockOn(data)) return 'none';
	if (data.password !== null && typed !== '') return 'password';
	if (hasDevice) return 'device';
	return data.password !== null ? 'type-password' : 'none';
}

/** True if the file holds a password that is not the proven one (e.g. from Sync). */
export function passwordChangedSince(raw: unknown, proven: ProvenPassword): boolean {
	const file = parseData(raw);
	if (file.password !== null) return file.password !== proven.password;
	return file.passwordUnreadable && !proven.passwordUnreadable;
}

interface PasswordRecord {
	iterations: number;
	salt: Uint8Array<ArrayBuffer>;
	hash: Uint8Array<ArrayBuffer>;
}

function toBase64(bytes: Uint8Array): string {
	return btoa(String.fromCharCode(...bytes));
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
	return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

function decodeRecord(encoded: string): PasswordRecord | null {
	const match = /^pbkdf2-sha256\$([1-9]\d{0,6})\$([A-Za-z0-9+/]+={0,2})\$([A-Za-z0-9+/]+={0,2})$/.exec(encoded);
	if (!match) return null;
	const [, iterations = '', salt = '', hash = ''] = match;
	try {
		return { iterations: Number(iterations), salt: fromBase64(salt), hash: fromBase64(hash) };
	} catch {
		return null;
	}
}

/**
 * Layout version of a stored file. A file without `v` (everything written before
 * versions existed) is version 1. A `v` that is not a whole number cannot be told
 * from a future one, so it counts as newer: such a file is never overwritten.
 */
export function dataVersion(raw: unknown): number {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || !('v' in raw)) return 1;
	const { v } = raw;
	return typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : Number.POSITIVE_INFINITY;
}

/** True if a newer version of the plugin wrote the file: this one must not save over it. */
export function isNewerData(raw: unknown): boolean {
	return dataVersion(raw) > DATA_VERSION;
}

/** What one save changes. A key that is absent is left as the file has it. */
export interface DataChange {
	/** Only `setPassword` sets this: no other save writes the password. */
	password?: string;
	/** With `password`: what it may replace. Never written. */
	replaces?: ProvenPassword;
	autoLockMinutes?: number;
	relockGraceSeconds?: number;
}

/**
 * What to write: everything already in the file (unknown keys too), then `v`. The
 * three known keys come from the change or else from the file, never from memory,
 * which may be older. So only a change that brings a password rewrites it;
 * otherwise even an unreadable one stays, and a missing key becomes `null`.
 */
export function mergeData(raw: unknown, change: DataChange): Record<string, unknown> {
	const rest: Record<string, unknown> =
		typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
	const stored = parseData(raw);
	return {
		...rest,
		v: DATA_VERSION,
		...(change.password !== undefined ? { password: change.password } : 'password' in rest ? {} : { password: null }),
		autoLockMinutes: change.autoLockMinutes ?? stored.autoLockMinutes,
		relockGraceSeconds: change.relockGraceSeconds ?? stored.relockGraceSeconds,
	};
}

/**
 * Anything malformed becomes the default. An absent or null `password` means none
 * is set, except in a file of a newer layout version (`v`). One that is there but
 * cannot be read (damaged, or a newer format) is not "none" either: both are
 * reported as `passwordUnreadable`, and the lock must stay on.
 */
export function parseData(raw: unknown): PluginData {
	const data = typeof raw === 'object' && raw !== null ? (raw as Partial<PluginData>) : {};
	const { password, autoLockMinutes, relockGraceSeconds } = data;
	const readable = typeof password === 'string' && decodeRecord(password) !== null;
	return {
		password: readable ? password : null,
		// A file of a newer version without a password this version can read is not
		// "no password": the newer version may keep it under another key.
		passwordUnreadable: !readable && ((password !== undefined && password !== null) || isNewerData(raw)),
		autoLockMinutes:
			typeof autoLockMinutes === 'number' && AUTO_LOCK_CHOICES.includes(autoLockMinutes)
				? autoLockMinutes
				: DEFAULT_AUTO_LOCK_MINUTES,
		relockGraceSeconds:
			typeof relockGraceSeconds === 'number' && RELOCK_GRACE_CHOICES.includes(relockGraceSeconds)
				? relockGraceSeconds
				: DEFAULT_RELOCK_GRACE_SECONDS,
	};
}

/** Whether the lock is on: a password can be checked, or one is there that cannot be read. */
export function isLockOn(data: Pick<PluginData, 'password' | 'passwordUnreadable'>): boolean {
	return data.password !== null || data.passwordUnreadable;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
	const bytes = new TextEncoder().encode(normalizePassword(password));
	const key = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveBits']);
	const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
	return new Uint8Array(bits);
}

// PBKDF2-HMAC-SHA256 of "password" with salt "salt", 1 iteration, 32 bytes.
const KNOWN_HASH = 'Eg+2z/z4syxD5yJSVsT4N6hlSMkszDVICAWYfLcL4Xs=';

/** False if this device cannot derive a correct hash, so no password could ever match. */
export async function selfTest(): Promise<boolean> {
	try {
		const salt = new TextEncoder().encode('salt');
		return toBase64(await derive('password', salt, 1)) === KNOWN_HASH;
	} catch {
		return false;
	}
}

export async function hashPassword(password: string): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const hash = await derive(password, salt, PBKDF2_ITERATIONS);
	return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
	const record = decodeRecord(encoded);
	if (!record) return false;
	const hash = await derive(password, record.salt, record.iterations);
	return hash.length === record.hash.length && hash.every((byte, i) => byte === record.hash[i]);
}

export function checkNewPassword(a: string, b: string): 'ok' | 'not-ascii' | 'too-short' | 'mismatch' {
	if (NOT_ASCII.test(a)) return 'not-ascii';
	if (a.length < MIN_PASSWORD_LENGTH) return 'too-short';
	return a === b ? 'ok' : 'mismatch';
}

/** Success needs exit code 0 AND a line that is exactly `BITJANG:VERIFIED`. */
export function parseHelloOutput(stdout: string, exitCode: number): NativeResult {
	const lines = stdout.split(/\r?\n/);
	if (exitCode === 0 && lines.includes('BITJANG:VERIFIED')) return 'ok';
	if (lines.includes('BITJANG:CANCELED') || lines.includes('BITJANG:FAILED')) return 'denied';
	return 'unavailable';
}

/** Base64 of UTF-16LE, the format of `powershell.exe -EncodedCommand`. */
export function encodePowerShell(script: string): string {
	let binary = '';
	for (let i = 0; i < script.length; i++) {
		const code = script.charCodeAt(i);
		binary += String.fromCharCode(code & 0xff, code >> 8);
	}
	return btoa(binary);
}
