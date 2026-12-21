import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HELPER_PACKAGE, HELPER_SCHEME } from '../src/constants.ts';
import { companion } from '../src/helper-companion.ts';

test('the helper package is a valid reverse-domain name under the GitHub namespace', () => {
	assert.match(HELPER_PACKAGE, /^io\.github\.[a-z0-9]+\.[a-z0-9]+$/);
	assert.equal(HELPER_PACKAGE, 'io.github.jihoon416.bitjang');
});

test('the start link uses the scheme constant', () => {
	assert.equal(companion.launchUrl({ nonce: 'n', vault: 'v' }), `${HELPER_SCHEME}://unlock?v=1&n=n&vault=v`);
});

test('the Android manifest names the same package and scheme', () => {
	const manifest = readFileSync(new URL('../android/AndroidManifest.xml', import.meta.url), 'utf8');
	assert.ok(manifest.includes(`package="${HELPER_PACKAGE}"`));
	assert.match(manifest, new RegExp(`android:scheme="${HELPER_SCHEME}"`));
});
