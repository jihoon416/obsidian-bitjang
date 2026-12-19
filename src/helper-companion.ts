// Protocol v1 of the companion apps in ../android and ../ios. No `obsidian` import, so
// `node --test` can load this file.
import { HELPER_SCHEME } from './constants.ts';
import { FAILURES, type Answer, type HelperKind, type Request } from './helper-auth.ts';

export const PROTOCOL_VERSION = '1';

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

/** Six digits that both apps show for the same key. */
export async function confirmationCode(key: string): Promise<string> {
	const bytes = fromBase64Url(key);
	if (!bytes) throw new Error('Not a key');
	const hash = new DataView(await crypto.subtle.digest('SHA-256', bytes));
	return String(hash.getUint32(0) % 1_000_000).padStart(6, '0');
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

/** `offer`: ask for the code. `conflict`: two different keys arrived, connect nothing. */
export type OfferResult = 'offer' | 'conflict' | 'version' | 'bad';

/**
 * Keys that arrive by link (`op=offer`, sent by the button in the helper app). Any app
 * or web page can send one, so a key counts only after the user has typed the code
 * that the helper app shows for it. One of these per open connect dialog.
 */
export class KeyOffer {
	private first: string | null = null;
	private offered: { key: string; code: string } | null = null;
	private conflicted = false;

	async receive(params: Record<string, string | undefined>): Promise<OfferResult> {
		if (params['v'] !== PROTOCOL_VERSION) return 'version';
		const paired = await companion.pairedKey(params['pk'] ?? '');
		// Looked at after the await: offers can arrive while one is being checked.
		if (this.conflicted) return 'conflict';
		if (!paired) return 'bad';
		if (this.first !== null && this.first !== paired.key) {
			this.conflicted = true;
			this.offered = null;
			return 'conflict';
		}
		this.first = paired.key;
		this.offered = paired;
		return 'offer';
	}

	/** The offered key if `code` is its code. Either way the offer is used up. */
	take(code: string): string | null {
		const offered = this.offered;
		this.offered = null;
		return offered && offered.code === code ? offered.key : null;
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
