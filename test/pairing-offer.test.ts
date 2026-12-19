import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeChoices, companion, confirmationCode, KeyOffer, offerCode, PAIRING_URL } from '../src/helper-companion.ts';

const NONCE = '0123456789abcdef'.repeat(2);

async function newKey(): Promise<{ pk: string; code: string }> {
	const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
	const pk = Buffer.from(await crypto.subtle.exportKey('spki', pair.publicKey)).toString('base64url');
	return { pk, code: await offerCode(pk, NONCE) };
}

const offer = (pk: string, r = NONCE) => ({ v: '1', op: 'offer', pk, r });
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

test('an offered key is handed out only for its code, once', async () => {
	const key = await newKey();
	const offers = new KeyOffer();
	assert.equal(offers.pick(key.code), null);
	assert.equal(await offers.receive(offer(key.pk)), 'offer');
	assert.equal(offers.pick(key.code), key.pk);
	assert.equal(offers.pick(key.code), null);
});

test('one pick: a wrong code or "none of these" ends it for this dialog', async () => {
	const [key, other] = [await newKey(), await newKey()];
	for (const choose of [wrong(key.code), null]) {
		const offers = new KeyOffer();
		await offers.receive(offer(key.pk));
		assert.equal(offers.pick(choose), null);
		assert.equal(offers.pick(key.code), null);
		for (const again of [offer(key.pk), offer(key.pk, 'f'.repeat(32)), offer(other.pk), { op: 'offer' }]) {
			assert.equal(await offers.receive(again), 'over');
			assert.deepEqual(offers.choices, []);
		}
	}
});

test('three different codes, the right one in any place; the same offer shows the same three', async () => {
	const key = await newKey();
	const offers = new KeyOffer();
	assert.equal(offers.choices.length, 0);
	await offers.receive(offer(key.pk));
	const shown = offers.choices;
	assert.equal(new Set(shown).size, 3);
	assert.ok(shown.includes(key.code));
	assert.ok(shown.every((code) => /^\d{6}$/.test(code)));
	await offers.receive(offer(key.pk, 'f'.repeat(32)));
	assert.notDeepEqual(offers.choices, shown);
	await offers.receive(offer(key.pk));
	assert.deepEqual(offers.choices, shown);

	const places = [0, 0, 0];
	for (let i = 0; i < 600; i++) places[codeChoices('000000').indexOf('000000')]!++;
	assert.ok(places.every((count) => count > 120), String(places));
});

test('a second, different key ends the pairing for good', async () => {
	const first = await newKey();
	const second = await newKey();
	const offers = new KeyOffer();
	await offers.receive(offer(first.pk));
	assert.equal(await offers.receive(offer(second.pk)), 'conflict');
	assert.deepEqual(offers.choices, []);
	assert.equal(offers.pick(first.code), null);
	assert.equal(offers.pick(second.code), null);
	assert.equal(await offers.receive(offer(first.pk)), 'conflict');
});

test('two different keys arriving together conflict', async () => {
	const [first, second] = [await newKey(), await newKey()];
	const offers = new KeyOffer();
	const results = await Promise.all([offers.receive(offer(first.pk)), offers.receive(offer(second.pk))]);
	assert.ok(results.includes('conflict'));
	assert.equal(offers.pick(first.code), null);
	assert.equal(offers.pick(second.code), null);
});

test('other versions and things that are not keys are not offers', async () => {
	const key = await newKey();
	const offers = new KeyOffer();
	assert.equal(await offers.receive({ op: 'offer', pk: key.pk, r: NONCE }), 'version');
	assert.equal(await offers.receive(offer('AAAA')), 'bad');
	assert.equal(await offers.receive({ v: '1', op: 'offer' }), 'bad');
	// Without its number there is no code to compare.
	assert.equal(await offers.receive({ v: '1', op: 'offer', pk: key.pk }), 'bad');
	assert.equal(await offers.receive(offer(key.pk, 'abc')), 'bad');
	assert.equal(offers.pick(key.code), null);
	assert.ok(await companion.pairedKey(key.pk));
});

test('the code belongs to the key and the number, and only the latest number counts', async () => {
	// The same value as in ios/Tests/main.swift.
	assert.equal(await offerCode('-_8B', NONCE), '663902');
	const key = await newKey();
	const later = 'f'.repeat(32);
	assert.notEqual(await offerCode(key.pk, later), key.code);
	assert.notEqual(await confirmationCode(key.pk), key.code);
	const offers = new KeyOffer();
	await offers.receive(offer(key.pk));
	await offers.receive(offer(key.pk, later));
	assert.equal(offers.pick(key.code), null);
});

test('while an accepted key is tested, offers change nothing', async () => {
	const [first, second] = [await newKey(), await newKey()];
	const offers = new KeyOffer();
	await offers.receive(offer(first.pk));
	assert.equal(offers.pick(first.code), first.pk);
	offers.hold();
	assert.equal(await offers.receive(offer(second.pk)), 'held');
	assert.equal(await offers.receive({ op: 'offer' }), 'held');
	// After a failed test the same key can be offered and accepted again.
	offers.release();
	assert.equal(await offers.receive(offer(first.pk)), 'offer');
	assert.equal(offers.pick(first.code), first.pk);
});

test('a failed test does not make the dialog forget which key came first', async () => {
	const [first, second] = [await newKey(), await newKey()];
	const offers = new KeyOffer();
	await offers.receive(offer(first.pk));
	offers.pick(first.code);
	offers.hold();
	offers.release();
	assert.equal(await offers.receive(offer(second.pk)), 'conflict');
	assert.equal(offers.pick(second.code), null);
	// Only a new dialog (a new KeyOffer) starts over.
	assert.equal(await new KeyOffer().receive(offer(second.pk)), 'offer');
});

test('release without a hold forgets nothing', async () => {
	const [first, second] = [await newKey(), await newKey()];
	const offers = new KeyOffer();
	await offers.receive(offer(first.pk));
	offers.release();
	assert.equal(await offers.receive(offer(second.pk)), 'conflict');
});

test('the link that opens the helper carries nothing', () => {
	assert.equal(PAIRING_URL, 'bitjang-helper://pair');
});
