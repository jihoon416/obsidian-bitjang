import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { signedMessage } from '../src/helper-companion.ts';

// The helper app signs a message and the plugin verifies it. If the two builders differ, every
// unlock fails (or, worse, the domain prefix stops separating this key from other uses).
// This reads the Java source only; it builds and runs nothing.

const HERE = dirname(fileURLToPath(import.meta.url));
const JAVA = 'android/src/io/github/jihoon416/bitjang/GateActivity.java';
// Two layouts are tried: test -> ../android (repository root), and test -> ../../android (one level deeper).
const CANDIDATES = [join(HERE, '..', '..', JAVA), join(HERE, '..', JAVA)];

const VAULT = '\u0001vault\u0001';
const NONCE = '\u0002nonce\u0002';

function javaLiteral(body: string): string {
	let out = '';
	for (let i = 0; i < body.length; i++) {
		const c = body[i]!;
		if (c !== '\\') {
			out += c;
			continue;
		}
		const next = body[++i];
		if (next === 'n') out += '\n';
		else if (next === 't') out += '\t';
		else if (next === 'r') out += '\r';
		else if (next === '\\') out += '\\';
		else if (next === '"') out += '"';
		else if (next === 'u') {
			out += String.fromCharCode(parseInt(body.slice(i + 1, i + 5), 16));
			i += 4;
		} else assert.fail(`unsupported escape \\${next} in the Java message`);
	}
	return out;
}

/** Evaluates the `String message = "..." + vault + "..." + nonce;` expression of GateActivity. */
function javaSignedMessage(source: string): string {
	const match = /String\s+message\s*=\s*([^;]+);/.exec(source);
	assert.ok(match, 'no "String message = ...;" in GateActivity.java');
	const expression = match[1]!.trim();
	const piece = /^\s*(?:"((?:[^"\\]|\\.)*)"|(vault|nonce))\s*(?:\+|$)/;
	let rest = expression;
	let message = '';
	let pieces = 0;
	while (rest.trim() !== '') {
		const m = piece.exec(rest);
		assert.ok(m, `cannot parse the message expression near: ${rest.slice(0, 40)}`);
		if (m[1] !== undefined) message += javaLiteral(m[1]);
		else message += m[2] === 'vault' ? VAULT : NONCE;
		rest = rest.slice(m[0].length);
		pieces++;
	}
	assert.ok(pieces >= 4, 'message expression has fewer pieces than expected');
	return message;
}

test('the app and the plugin build the same signed message', () => {
	const path = CANDIDATES.find((p) => existsSync(p));
	assert.ok(path, `GateActivity.java not found (looked in ${CANDIDATES.join(', ')})`);
	const fromJava = javaSignedMessage(readFileSync(path, 'utf8'));
	const fromPlugin = signedMessage({ vault: VAULT, nonce: NONCE });
	assert.equal(fromJava, fromPlugin);
	assert.deepEqual(Buffer.from(fromJava, 'utf8'), Buffer.from(fromPlugin, 'utf8'));
	assert.ok(fromJava.startsWith('bitjang:v1\n'), 'domain prefix bitjang:v1 is missing');
});

test('the parity check itself notices a changed prefix or order', () => {
	const base = 'String message = "bitjang:v1\\nunlock\\n" + vault + "\\n" + nonce;';
	assert.equal(javaSignedMessage(base), signedMessage({ vault: VAULT, nonce: NONCE }));
	assert.notEqual(javaSignedMessage(base.replace('bitjang:v1', 'bitjang:v2')), signedMessage({ vault: VAULT, nonce: NONCE }));
	assert.notEqual(javaSignedMessage(base.replace('vault + "\\n" + nonce', 'nonce + "\\n" + vault')), signedMessage({ vault: VAULT, nonce: NONCE }));
});
