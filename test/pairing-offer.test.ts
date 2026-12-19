import assert from 'node:assert/strict';
import { test } from 'node:test';
import { companion, confirmationCode, KeyOffer, offerCode } from '../src/helper-companion.ts';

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
	assert.equal(await offers.receive({ op: 'offer', pk: key.pk, r: NONCE }), 'version');
	assert.equal(await offers.receive(offer('AAAA')), 'bad');
	assert.equal(await offers.receive({ v: '1', op: 'offer' }), 'bad');
	// Without its number there is no code to compare.
	assert.equal(await offers.receive({ v: '1', op: 'offer', pk: key.pk }), 'bad');
	assert.equal(await offers.receive(offer(key.pk, 'abc')), 'bad');
	assert.equal(offers.take(key.code), null);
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
	assert.equal(offers.take(key.code), null);
});

test('while an accepted key is tested, offers change nothing', async () => {
	const [first, second] = [await newKey(), await newKey()];
	const offers = new KeyOffer();
	await offers.receive(offer(first.pk));
	assert.equal(offers.take(first.code), first.pk);
	offers.hold();
	assert.equal(await offers.receive(offer(second.pk)), 'held');
	assert.equal(await offers.receive({ op: 'offer' }), 'held');
	// After a failed test the same key can be offered and accepted again.
	offers.release();
	assert.equal(await offers.receive(offer(first.pk)), 'offer');
	assert.equal(offers.take(first.code), first.pk);
});

test('a failed test does not make the dialog forget which key came first', async () => {
	const [first, second] = [await newKey(), await newKey()];
	const offers = new KeyOffer();
	await offers.receive(offer(first.pk));
	offers.take(first.code);
	offers.hold();
	offers.release();
	assert.equal(await offers.receive(offer(second.pk)), 'conflict');
	assert.equal(offers.take(second.code), null);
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
