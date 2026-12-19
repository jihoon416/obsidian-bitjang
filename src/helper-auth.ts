// Phones (Android, iOS): a helper app checks the biometrics and answers with an
// `obsidian://` link. This file is the part that does not depend on which helper it is. No
// `obsidian` import, so `node --test` can load it.
import type { NativeResult } from './logic.ts';

/** `obsidian://bitjang?...` */
export const PROTOCOL_ACTION = 'bitjang';

/** Why the helper says it did not sign, plus what the plugin finds wrong itself. */
export const FAILURES = ['cancel', 'lockout', 'none_enrolled', 'no_key', 'key_invalidated', 'version', 'unsupported', 'bad_answer'] as const;
export type Failure = (typeof FAILURES)[number];

export interface Request {
	nonce: string;
	vault: string;
}

export type Answer = { ok: true } | { ok: false; failure: Failure };

/** What a helper app has to provide. The only one so far: helper-companion.ts. */
export interface HelperKind {
	/** Is this stored value a usable key? */
	isKey(text: string): boolean;
	/**
	 * Reads a public key, with the code that the helper app shows for it. The key is
	 * pasted by the user, or comes by link and counts only once the user has picked
	 * the code (`KeyOffer`).
	 */
	pairedKey(pasted: string): Promise<{ key: string; code: string } | null>;
	/** Opening this link makes the helper ask for the fingerprint. */
	launchUrl(request: Request): string;
	/** Checks what came back against the key stored at pairing. */
	read(params: Record<string, string | undefined>, request: Request, key: string | null): Promise<Answer>;
}

/** A signature that comes later than this is refused. */
export const NONCE_TTL_MS = 120_000;
/** The app is back in front but no signature came: the prompt was cancelled or failed. */
export const RETURN_GRACE_MS = 1_000;
/** Nothing came to the front at all. Android ignores a link no app handles, without an error. */
export const OPEN_TIMEOUT_MS = 3_000;
/** After a link that is not the answer pushed the helper away: the longest still waited. */
export const STRAY_TIMEOUT_MS = 10_000;
/** After a cold start: how long to wait for the signature that may have started the app. */
export const COLD_GRACE_MS = 1_500;

/** Device-local (never in `data.json`). */
export interface HelperConfig {
	/** Public key of the helper app on this phone. */
	key: string;
	enabled: boolean;
}

export interface Pending {
	nonce: string;
	at: number;
}

export function parseConfig(raw: unknown, kind: HelperKind): HelperConfig | null {
	if (typeof raw !== 'object' || raw === null) return null;
	const { key, enabled } = raw as Partial<HelperConfig>;
	if (typeof key !== 'string' || !kind.isKey(key)) return null;
	return { key, enabled: enabled === true };
}

function parsePending(raw: unknown, now: number): Pending | null {
	if (typeof raw !== 'object' || raw === null) return null;
	const { nonce, at } = raw as Partial<Pending>;
	if (typeof nonce !== 'string' || typeof at !== 'number') return null;
	// `now < at`: the clock went backwards.
	return now >= at && now - at < NONCE_TTL_MS ? { nonce, at } : null;
}

function newNonce(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export interface HelperDeps {
	/** Survives the app being killed. */
	loadPending(): unknown;
	savePending(pending: Pending | null): void;
	key(): string | null;
	vault(): string;
	open(url: string): void;
	setTimer(run: () => void, ms: number): number;
	clearTimer(id: number): void;
	now(): number;
	/** How long to wait for the helper to come to the front; default `OPEN_TIMEOUT_MS`. */
	openTimeoutMs?: number;
	/** How long to wait for the answer after the return; default `RETURN_GRACE_MS`. */
	returnGraceMs?: number;
}

/** `ignored`: not the answer we are waiting for, nothing is used up. */
export type CallbackResult = 'ok' | 'rejected' | 'ignored';

interface Attempt {
	nonce: string;
	result: Promise<NativeResult>;
	resolve(result: NativeResult): void;
	timer: number | null;
	/** The app has been behind another window since the call. */
	left: boolean;
	/** Started by an earlier run of the app: nothing was opened by this one. */
	resumed: boolean;
	/** The answer is here and being checked: coming and going no longer matter. */
	answered: boolean;
}

/** One call to the helper app at a time. It never calls again by itself. */
export class HelperRoundTrip {
	private readonly kind: HelperKind;
	private readonly deps: HelperDeps;
	private attempt: Attempt | null = null;
	private checking = 0;
	/** Why the last call did not succeed, if the helper said so. */
	failure: Failure | null = null;

	constructor(kind: HelperKind, deps: HelperDeps) {
		this.kind = kind;
		this.deps = deps;
	}

	/** A call that may still be answered. */
	hasPending(): boolean {
		return this.pending() !== null;
	}

	/** An answer has arrived and its signature is being checked. */
	get answering(): boolean {
		return this.checking > 0;
	}

	/** Calls the helper with a new nonce, or joins the call already waiting. */
	authenticate(): Promise<NativeResult> {
		if (this.attempt) return this.attempt.result;
		const nonce = newNonce();
		this.failure = null;
		this.deps.savePending({ nonce, at: this.deps.now() });
		const attempt = this.begin(nonce, false);
		// The nonce stays: should the helper only be slow, its answer still counts.
		this.arm(attempt, this.deps.openTimeoutMs ?? OPEN_TIMEOUT_MS, 'unavailable');
		try {
			this.deps.open(this.kind.launchUrl({ nonce, vault: this.deps.vault() }));
		} catch {
			this.finish(attempt, 'unavailable');
		}
		return attempt.result;
	}

	/** After a cold start: waits for the answer to the earlier call, without making a new one. */
	resume(): void {
		const pending = this.pending();
		if (pending && !this.attempt) this.begin(pending.nonce, true);
	}

	/** The app has finished loading, so an answer that started it arrives now. */
	loaded(): void {
		if (this.attempt?.resumed) this.arm(this.attempt, COLD_GRACE_MS, 'denied');
	}

	/** Another window came to the front (the helper). */
	left(): void {
		const attempt = this.attempt;
		if (!attempt || attempt.resumed || attempt.answered) return;
		attempt.left = true;
		this.disarm(attempt);
	}

	/** The app is in front again. */
	returned(): void {
		const attempt = this.attempt;
		if (!attempt?.left || attempt.answered || attempt.timer !== null) return;
		this.arm(attempt, this.deps.returnGraceMs ?? RETURN_GRACE_MS, 'denied');
	}

	/** An `obsidian://bitjang` link arrived. Any app can send one. */
	async accept(params: Record<string, string | undefined>): Promise<CallbackResult> {
		const pending = this.pending();
		if (!pending || params['n'] !== pending.nonce || params['vault'] !== this.deps.vault()) {
			this.disregardReturn();
			return 'ignored';
		}
		const attempt = this.attempt?.nonce === pending.nonce ? this.attempt : null;
		// Single use, and taken before anything is awaited.
		this.deps.savePending(null);
		if (attempt) {
			attempt.answered = true;
			this.disarm(attempt);
		}
		this.checking++;
		let answer: Answer = { ok: false, failure: 'bad_answer' };
		try {
			const request = { nonce: pending.nonce, vault: this.deps.vault() };
			answer = await this.kind.read(params, request, this.deps.key());
		} catch (error) {
			console.error('Bitjang: could not check the answer', error);
		}
		this.checking--;
		this.failure = answer.ok ? null : answer.failure;
		if (attempt) this.finish(attempt, answer.ok ? 'ok' : 'denied');
		return answer.ok ? 'ok' : 'rejected';
	}

	/** Forgets the call: a later answer is ignored. */
	cancel(): void {
		this.deps.savePending(null);
		if (this.attempt) this.finish(this.attempt, 'denied');
	}

	/**
	 * A link that is not the answer brought the app to the front. That return says
	 * nothing about the fingerprint, so the short grace time does not apply. The
	 * prompt may be gone all the same, hence a longer limit, which keeps the nonce.
	 */
	private disregardReturn(): void {
		const attempt = this.attempt;
		if (!attempt || attempt.resumed || attempt.answered || !attempt.left) return;
		attempt.left = false;
		this.arm(attempt, STRAY_TIMEOUT_MS, 'denied', true);
	}

	private pending(): Pending | null {
		return parsePending(this.deps.loadPending(), this.deps.now());
	}

	private begin(nonce: string, resumed: boolean): Attempt {
		let resolve: (result: NativeResult) => void = () => undefined;
		const result = new Promise<NativeResult>((done) => (resolve = done));
		this.attempt = { nonce, result, resolve, timer: null, left: false, resumed, answered: false };
		return this.attempt;
	}

	/** `keepNonce`: an answer that still comes is accepted. */
	private arm(attempt: Attempt, ms: number, result: 'denied' | 'unavailable', keepNonce = result === 'unavailable'): void {
		this.disarm(attempt);
		attempt.timer = this.deps.setTimer(() => {
			attempt.timer = null;
			if (!keepNonce) this.deps.savePending(null);
			this.finish(attempt, result);
		}, ms);
	}

	private disarm(attempt: Attempt): void {
		if (attempt.timer !== null) this.deps.clearTimer(attempt.timer);
		attempt.timer = null;
	}

	private finish(attempt: Attempt, result: NativeResult): void {
		this.disarm(attempt);
		if (this.attempt === attempt) this.attempt = null;
		attempt.resolve(result);
	}
}
