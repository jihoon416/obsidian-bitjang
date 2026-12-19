import assert from 'node:assert/strict';
import { test } from 'node:test';
import { companion, confirmationCode, KeyOffer } from '../src/helper-companion.ts';

async function newKey(): Promise<{ pk: string; code: string }> {
	const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
	const pk = Buffer.from(await crypto.subtle.exportKey('spki', pair.publicKey)).toString('base64url');
	return { pk, code: await confirmationCode(pk) };
}

const offer = (pk: string) => ({ v: '1', op: 'offer', pk });
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

test('an offered key is handed out only for its code, once', async () => {
	const key = await newKey();
	const offers = new KeyOffer();
	assert.equal(offers.take(key.code), null);
	assert.equal(await offers.receive(offer(key.pk)), 'offer');
	assert.equal(offers.take(key.code), key.pk);
	assert.equal(offers.take(key.code), null);
});

test('a wrong code drops the offer; the same key can be offered again', async () => {
	const key = await newKey();
	const offers = new KeyOffer();
	await offers.receive(offer(key.pk));
	assert.equal(offers.take(wrong(key.code)), null);
	assert.equal(offers.take(key.code), null);
	assert.equal(await offers.receive(offer(key.pk)), 'offer');
	assert.equal(offers.take(key.code), key.pk);
});

test('a second, different key ends the pairing for good, even after a wrong code', async () => {
	const first = await newKey();
	const second = await newKey();
	const offers = new KeyOffer();
	await offers.receive(offer(first.pk));
	offers.take(wrong(first.code));
	assert.equal(await offers.receive(offer(second.pk)), 'conflict');
	assert.equal(offers.take(first.code), null);
	assert.equal(offers.take(second.code), null);
	assert.equal(await offers.receive(offer(first.pk)), 'conflict');
});

test('two different keys arriving together conflict', async () => {
	const [first, second] = [await newKey(), await newKey()];
	const offers = new KeyOffer();
	const results = await Promise.all([offers.receive(offer(first.pk)), offers.receive(offer(second.pk))]);
	assert.ok(results.includes('conflict'));
	assert.equal(offers.take(first.code), null);
	assert.equal(offers.take(second.code), null);
});

test('other versions and things that are not keys are not offers', async () => {
	const key = await newKey();
	const offers = new KeyOffer();
	assert.equal(await offers.receive({ op: 'offer', pk: key.pk }), 'version');
	assert.equal(await offers.receive(offer('AAAA')), 'bad');
	assert.equal(await offers.receive({ v: '1', op: 'offer' }), 'bad');
	assert.equal(offers.take(key.code), null);
	assert.ok(await companion.pairedKey(key.pk));
});
