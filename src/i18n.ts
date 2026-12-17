// No `obsidian` import, so `node --test` can load this file.
import { en, type MessageKey, type Messages } from './locales/en.ts';
import { ko } from './locales/ko.ts';

export type { MessageKey, Messages };

/** A new language is added here and in locales/. Each must have every key of `en`. */
export const LOCALES: Readonly<Record<string, Messages>> = { en, ko };

// The names between braces in a message, taken from its literal type.
type Names<S extends string> = S extends `${string}{${infer P}}${infer R}` ? P | Names<R> : never;
type Args<K extends MessageKey> = [Names<(typeof en)[K]>] extends [never]
	? []
	: [params: Record<Names<(typeof en)[K]>, string | number>];

let active: Messages = en;
let activeCode = 'en';

/**
 * Maps the code Obsidian gives (`en`, `en-GB`, `ko`, `zh-TW`, `pt-BR` ...) to one of
 * ours: an exact match, else the part before the dash (`ko-KR` to `ko`), else `en`.
 * Chinese never falls back to another script: `zh-TW` is not shown in `zh`.
 */
export function resolveLocale(code: unknown, available: readonly string[] = Object.keys(LOCALES)): string {
	if (typeof code !== 'string') return 'en';
	if (available.includes(code)) return code;
	const base = code.split('-')[0] ?? '';
	return base !== 'zh' && available.includes(base) ? base : 'en';
}

/** Never throws; returns the language in use. */
export function setLocale(code: unknown): string {
	activeCode = resolveLocale(code);
	active = LOCALES[activeCode] ?? en;
	return activeCode;
}

export function currentLocale(): string {
	return activeCode;
}

function fill(template: string, params?: Record<string, string | number>): string {
	if (!params) return template;
	return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

/**
 * Never throws: a key that is missing or empty in the current language falls back
 * to English, and then to the key itself. Call it when the text is needed, not at
 * module level: the language is chosen in `onload`.
 */
export function t<K extends MessageKey>(key: K, ...args: Args<K>): string {
	const params = args[0] as Record<string, string | number> | undefined;
	return fill(active[key] || en[key] || key, params);
}
