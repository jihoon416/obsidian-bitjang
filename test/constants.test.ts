import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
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

// The helper app lives in ../android; skipped where that folder is not part of the checkout.
const manifestPath = new URL('../../android/AndroidManifest.xml', import.meta.url);
test('the Android manifest names the same package and scheme', { skip: !existsSync(manifestPath) }, () => {
	const manifest = readFileSync(manifestPath, 'utf8');
	assert.match(manifest, new RegExp(`package="${HELPER_PACKAGE.replace(/\./g, '\\.')}"`));
	assert.match(manifest, new RegExp(`android:scheme="${HELPER_SCHEME}"`));
});
