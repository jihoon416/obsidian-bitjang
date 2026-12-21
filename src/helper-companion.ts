// Protocol v1 of the companion apps in ../android and ../ios. No `obsidian` import, so
// `node --test` can load this file.
import { HELPER_SCHEME } from './constants.ts';
import { FAILURES, type Answer, type HelperKind, type Request } from './helper-auth.ts';

export const PROTOCOL_VERSION = '1';

/**
 * Opens the helper app's own screen, for pairing. It carries nothing and asks for
 * nothing: the key is sent only by a tap there. Older helpers (Android before 1.8)
 * ignore it.
 */
export const PAIRING_URL = `${HELPER_SCHEME}://pair`;

const encoder = new TextEncoder();

/** base64url without padding, or null. */
function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
	if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
	try {
		return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
	} catch {
		return null;
	}
}

/** Both helpers sign in DER; Web Crypto wants r and s as 32 bytes each. */
export function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> | null {
	// SEQUENCE { INTEGER r, INTEGER s }, never longer than 127 bytes for P-256.
	if (der[0] !== 0x30 || der[1] !== der.length - 2) return null;
	const raw = new Uint8Array(64);
	let at = 2;
	for (let part = 0; part < 2; part++) {
		const length = der[at + 1] ?? 0;
		if (der[at] !== 0x02 || length < 1 || at + 2 + length > der.length) return null;
		let value = der.subarray(at + 2, at + 2 + length);
		while (value.length > 32 && value[0] === 0) value = value.subarray(1);
		if (value.length > 32) return null;
		raw.set(value, part * 32 + 32 - value.length);
		at += 2 + length;
	}
	return at === der.length ? raw : null;
}

/** What the helper signs. The fixed prefix keeps the key from signing anything else. */
export function signedMessage({ nonce, vault }: Request): string {
	return ['bitjang:v1', 'unlock', vault, nonce].join('\n');
}

async function sixDigits(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
	const hash = new DataView(await crypto.subtle.digest('SHA-256', bytes));
	return String(hash.getUint32(0) % 1_000_000).padStart(6, '0');
}

/** The code for pasting by hand: six digits of the key alone, as helper 1.7 shows. */
export async function confirmationCode(key: string): Promise<string> {
	const bytes = fromBase64Url(key);
	if (!bytes) throw new Error('Not a key');
	return sixDigits(bytes);
}

async function signatureMatches(key: string, message: string, signature: string): Promise<boolean> {
	const spki = fromBase64Url(key);
	const der = fromBase64Url(signature);
	const raw = der && derToRaw(der);
	if (!spki || !raw) return false;
	const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
	const publicKey = await crypto.subtle.importKey('spki', spki, algorithm, false, ['verify']);
	return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, raw, encoder.encode(message));
}

/**
 * `offer`: let the user pick the code. `conflict`: two different keys arrived, connect
 * nothing. `held`: a key has been picked already, `over`: a wrong one or none has; either
 * way nothing changes.
 */
export type OfferResult = 'offer' | 'conflict' | 'version' | 'bad' | 'held' | 'over';

/** Uniform below `n`: draws above the last full multiple of `n` are thrown away. */
function randomBelow(n: number): number {
	const limit = 2 ** 32 - (2 ** 32 % n);
	const draw = new Uint32Array(1);
	do crypto.getRandomValues(draw);
	while ((draw[0] ?? 0) >= limit);
	return (draw[0] ?? 0) % n;
}

/** `code` among two made-up ones, all different, in a random place. */
export function codeChoices(code: string): string[] {
	const decoys = new Set<string>();
	while (decoys.size < 2) {
		const decoy = String(randomBelow(1_000_000)).padStart(6, '0');
		if (decoy !== code) decoys.add(decoy);
	}
	const choices = [...decoys];
	choices.splice(randomBelow(3), 0, code);
	return choices;
}

/**
 * The code of an offer: of the key and the number (`r`) that the helper drew for it.
 * Who knows the public key alone cannot prepare a second key with the same code. Who
 * sees the current offer still can.
 */
export async function offerCode(key: string, nonce: string): Promise<string> {
	return sixDigits(encoder.encode(['bitjang:pair', key, nonce].join('\n')));
}

/**
 * Keys that arrive by link (`op=offer`, sent by the button in the helper app). Any app
 * or web page can send one, so a key counts only after the user has picked, out of three,
 * the code that the helper app shows for it. There is one pick: a wrong one, or none of
 * them, ends it. One of these per open connect dialog.
 */
export class KeyOffer {
	private first: string | null = null;
	private offered: { key: string; code: string; choices: string[] } | null = null;
	/** The choices of each offer seen: drawn anew, two sets would share only the right code. */
	private readonly drawn = new Map<string, string[]>();
	private conflicted = false;
	private over = false;
	private held = false;

	async receive(params: Record<string, string | undefined>): Promise<OfferResult> {
		if (params['v'] !== PROTOCOL_VERSION) return this.over ? 'over' : this.held ? 'held' : 'version';
		const nonce = params['r'] ?? '';
		const paired = await companion.pairedKey(params['pk'] ?? '');
		const offered = paired && /^[0-9a-f]{32}$/.test(nonce) ? { key: paired.key, code: await offerCode(paired.key, nonce) } : null;
		// Looked at after the awaits: offers can arrive while one is being checked.
		if (this.over) return 'over';
		if (this.held) return 'held';
		if (this.conflicted) return 'conflict';
		if (!offered) return 'bad';
		if (this.first !== null && this.first !== offered.key) {
			this.conflicted = true;
			this.offered = null;
			return 'conflict';
		}
		this.first = offered.key;
		const id = `${offered.key} ${nonce}`;
		const choices = this.drawn.get(id) ?? codeChoices(offered.code);
		this.drawn.set(id, choices);
		// Only the latest number counts.
		this.offered = { ...offered, choices };
		return 'offer';
	}

	/** The codes to pick from; empty when nothing is on offer. */
	get choices(): readonly string[] {
		return this.offered?.choices ?? [];
	}

	/** The offered key if `code` is its code. Anything else (`null`: none of them) ends it. */
	pick(code: string | null): string | null {
		const offered = this.offered;
		if (!offered) return null;
		this.offered = null;
		if (offered.code === code) return offered.key;
		this.over = true;
		return null;
	}

	/** An accepted key is being tested: offers change nothing until `release`. */
	hold(): void {
		this.held = true;
	}

	/**
	 * The test is over without success: the same key may be offered again. Another
	 * one is still a conflict for as long as this dialog is open.
	 */
	release(): void {
		if (!this.held) return;
		this.held = false;
		this.offered = null;
	}
}

export const companion: HelperKind = {
	// An X.509 P-256 public key is 91 bytes.
	isKey: (text) => fromBase64Url(text)?.length === 91,

	async pairedKey(pasted) {
		// Pasting may bring line breaks or spaces along.
		const key = pasted.replace(/\s+/g, '');
		const bytes = fromBase64Url(key);
		if (!bytes || bytes.length !== 91) return null;
		try {
			await crypto.subtle.importKey('spki', bytes, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
		} catch {
			return null;
		}
		return { key, code: await confirmationCode(key) };
	},

	// Contains no secret.
	launchUrl: ({ nonce, vault }) =>
		`${HELPER_SCHEME}://unlock?v=${PROTOCOL_VERSION}&n=${nonce}&vault=${encodeURIComponent(vault)}`,

	async read(params, request, key): Promise<Answer> {
		if (params['v'] !== PROTOCOL_VERSION) return { ok: false, failure: 'version' };
		// Unsigned: the worst a forged one can do is to cancel the call.
		if (params['op'] === 'fail') {
			const failure = FAILURES.find((known) => known === params['reason']) ?? 'unsupported';
			return { ok: false, failure };
		}
		const ok =
			params['op'] === 'unlock' &&
			key !== null &&
			(await signatureMatches(key, signedMessage(request), params['sig'] ?? ''));
		return ok ? { ok: true } : { ok: false, failure: 'bad_answer' };
	},
};
