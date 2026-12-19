import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LOCALES, resolveLocale, setLocale, t } from '../src/i18n.ts';
import { en } from '../src/locales/en.ts';

const placeholders = (text: string) =>
	[...text.matchAll(/\{(\w+)\}/g)]
		.map((match) => match[1])
		.sort()
		.join(',');
const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/;

test('every locale has exactly the English keys', () => {
	const keys = Object.keys(en).sort();
	for (const [code, messages] of Object.entries(LOCALES)) {
		assert.deepEqual(Object.keys(messages).sort(), keys, code);
	}
});

test('no text is empty and placeholders match English', () => {
	for (const [code, messages] of Object.entries(LOCALES)) {
		for (const [key, value] of Object.entries(messages)) {
			assert.notEqual(value.trim(), '', `${code}/${key} is empty`);
			assert.equal(placeholders(value), placeholders(en[key as keyof typeof en]), `${code}/${key}`);
			assert.ok(!/[{}]/.test(value.replace(/\{\w+\}/g, '')), `${code}/${key} has a stray brace`);
		}
	}
});

test('English has no Hangul and Korean has some in every sentence', () => {
	for (const [key, value] of Object.entries(en)) assert.ok(!HANGUL.test(value), key);
	const ko: Record<string, string> = LOCALES['ko'] ?? {};
	for (const [key, value] of Object.entries(ko)) assert.ok(HANGUL.test(value), key);
});

test('resolveLocale', () => {
	assert.equal(resolveLocale('ko'), 'ko');
	assert.equal(resolveLocale('ko-KR'), 'ko');
	assert.equal(resolveLocale('en-GB'), 'en');
	assert.equal(resolveLocale('fr'), 'en');
	assert.equal(resolveLocale(''), 'en');
	assert.equal(resolveLocale(undefined), 'en');
	assert.equal(resolveLocale(42), 'en');
	// Chinese is never shown in another script, even if `zh` existed.
	assert.equal(resolveLocale('zh-TW', ['en', 'zh']), 'en');
	assert.equal(resolveLocale('zh', ['en', 'zh']), 'zh');
});

test('t() follows the language, fills placeholders and never throws', () => {
	try {
		assert.equal(setLocale('ko'), 'ko');
		assert.equal(t('lock.title'), '잠겨 있습니다');
		assert.equal(t('settings.autoLock.minutes', { n: 5 }), '5분');
		assert.equal(setLocale('xx'), 'en');
		assert.equal(t('lock.title'), 'Locked');
		assert.equal(t('settings.autoLock.minutes', { n: 5 }), '5 min');
		// A missing placeholder value stays visible instead of throwing.
		assert.equal((t as (key: string, params: object) => string)('settings.autoLock.minutes', {}), '{n} min');
		// An unknown key (from a stale build) comes back as itself.
		assert.equal((t as (key: string) => string)('no.such.key'), 'no.such.key');
	} finally {
		setLocale('en');
	}
});

test('a key missing or empty in a language falls back to English', () => {
	const ko = LOCALES['ko'] as Record<string, string>;
	const original = ko['lock.title'];
	try {
		setLocale('ko');
		ko['lock.title'] = '';
		assert.equal(t('lock.title'), 'Locked');
		delete ko['lock.title'];
		assert.equal(t('lock.title'), 'Locked');
	} finally {
		ko['lock.title'] = original ?? '';
		setLocale('en');
	}
});

test('no user-visible text is written in the source outside the locale files', () => {
	const files = (dir: string): string[] =>
		readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((entry) =>
			entry.isDirectory() ? files(`${dir}${entry.name}/`) : [`${dir}${entry.name}`],
		);
	for (const file of files('../src/')) {
		if (file.startsWith('../src/locales/')) continue;
		const source = readFileSync(new URL(file, import.meta.url), 'utf8');
		assert.ok(!HANGUL.test(source), `${file} has Hangul outside src/locales`);
	}
});

test('every key is used, and every used key exists', () => {
	const files = (dir: string): string[] =>
		readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((entry) =>
			entry.isDirectory() ? files(`${dir}${entry.name}/`) : [`${dir}${entry.name}`],
		);
	const source = files('../src/')
		.filter((file) => !file.startsWith('../src/locales/'))
		.map((file) => readFileSync(new URL(file, import.meta.url), 'utf8'))
		.join('\n');
	for (const key of Object.keys(en)) {
		// `.ios` texts are reached through platformText() with the key without it.
		const used = key.replace(/\.ios$/, '');
		assert.ok(used in en, `${key} has no text for the other platforms`);
		assert.ok(source.includes(`'${used}'`), `${key} is never used`);
	}
	for (const [, key] of source.matchAll(/\bt\('([^']+)'/g)) assert.ok(key! in en, `${key} is not a key`);
});

test('the password rules are stated before saving and are not tied to one operating system', () => {
	for (const [code, messages] of Object.entries(LOCALES)) {
		for (const key of ['settings.password.rules', 'password.notAscii'] as const) {
			assert.ok(!/\bmac(os)?\b/i.test(messages[key]), `${code}/${key} names a platform`);
			assert.ok(/ASCII/.test(messages[key]), `${code}/${key} does not say ASCII`);
		}
		const warning = messages['settings.password.androidStorage'];
		assert.ok(/Android/.test(warning), `${code} storage warning does not say Android`);
		assert.equal(placeholders(messages['settings.password.rules']), 'min,rec', code);
	}
	// The save-time refusal keeps its opening words, which the container suite looks for in Korean.
	assert.ok((LOCALES['ko'] as Record<string, string>)['password.notAscii']?.startsWith('영문, 숫자, 기호'));
});
