import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { HELPER_SCHEME } from '../src/constants.ts';
import { companion, confirmationCode } from '../src/helper-companion.ts';

const file = (path: string) => fileURLToPath(new URL(`../ios/${path}`, import.meta.url));
const read = (path: string) => readFileSync(file(path), 'utf8');

test('iOS project: no team is committed and the link scheme matches the plugin', () => {
	for (const path of ['BitjangHelper.xcodeproj/project.pbxproj', 'Config/Bitjang.xcconfig']) {
		assert.ok(!/DEVELOPMENT_TEAM[ \t]*=[ \t]*"?[A-Za-z0-9]/.test(read(path)), `${path} names a team`);
	}
	assert.ok(read('Info.plist').includes(`<string>${HELPER_SCHEME}</string>`));
});

test('iOS key: biometrics of the current set only, never the passcode', () => {
	const source = read('Sources/DeviceKey.swift');
	assert.match(source, /\[\.privateKeyUsage, \.biometryCurrentSet\]/);
	assert.ok(!/\.devicePasscode|\.userPresence|\.biometryAny/.test(source));
	assert.ok(!/\.deviceOwnerAuthentication\b(?!WithBiometrics)/.test(source + read('Sources/Gate.swift')));
});

test('iOS app icon is 1024 square without an alpha channel', () => {
	const png = readFileSync(file('Resources/Assets.xcassets/AppIcon.appiconset/AppIcon.png'));
	assert.equal(png.readUInt32BE(16), 1024);
	assert.equal(png.readUInt32BE(20), 1024);
	assert.equal(png[25], 2, 'colour type must be RGB');
});

const hasSwift = process.platform === 'darwin' && existsSync('/usr/bin/xcrun');

test('iOS protocol: the answers of the Swift code pass the plugin checks', { skip: !hasSwift }, async (context) => {
	const dir = mkdtempSync(join(tmpdir(), 'bitjang-ios-'));
	try {
		const program = join(dir, 'protocol-test');
		try {
			execFileSync('sh', [file('test.sh'), program], { stdio: 'pipe' });
		} catch (error) {
			const text = String((error as { stderr?: unknown }).stderr);
			// A Mac without the developer tools.
			if (/xcode-select|invalid active developer path|license/i.test(text)) return context.skip('no Swift compiler');
			throw error;
		}
		assert.equal(execFileSync(program, { encoding: 'utf8' }).trim(), 'ok');

		for (const vault of ['Notes', '내 보관함 & 100% +1 #?=', "a'b(c)!*"]) {
			const request = { nonce: '0123456789abcdef'.repeat(2), vault };
			const out = JSON.parse(execFileSync(program, [companion.launchUrl(request)], { encoding: 'utf8' })) as Record<
				'key' | 'code' | 'signed' | 'failed',
				string
			>;
			const paired = await companion.pairedKey(out.key);
			assert.equal(paired?.code, out.code);
			assert.equal(await confirmationCode(out.key), out.code);
			// What Obsidian hands to the protocol handler.
			const params = (link: string) => {
				const url = new URL(link);
				assert.equal(`${url.protocol}//${url.host}`, 'obsidian://bitjang');
				return Object.fromEntries(
					url.search
						.slice(1)
						.split('&')
						.map((pair) => pair.split('=').map(decodeURIComponent) as [string, string]),
				);
			};
			const signed = params(out.signed);
			assert.equal(signed['vault'], vault);
			assert.equal(signed['n'], request.nonce);
			assert.deepEqual(await companion.read(signed, request, out.key), { ok: true });
			assert.deepEqual(await companion.read(signed, { ...request, nonce: 'f'.repeat(32) }, out.key), {
				ok: false,
				failure: 'bad_answer',
			});
			assert.deepEqual(await companion.read(params(out.failed), request, out.key), {
				ok: false,
				failure: 'none_enrolled',
			});
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
