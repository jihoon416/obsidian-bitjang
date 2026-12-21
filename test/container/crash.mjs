// Renderer-crash investigation: swap main.js, reload the renderer, swap back, reload,
// for bitjang and for control plugins. Only the raw-locked-* variants set a password;
// they run the release build without the prelude, which sees Linux, where the container
// has no enrolled finger, so it cannot prompt.
// The variants that keep the A9/A10 history are `CRASH_SWAP=... ONLY=... run.mjs`.
// usage: node crash.mjs <variant...>
import fs from 'node:fs';
import path from 'node:path';
import { BUILD, Obsidian, SCREENS, VAULTS, assertVersions, dataFile, hashPassword, pluginDir, setup, sleep } from './lib.mjs';
import { PRELUDE } from './prelude.mjs';

const tiny = (tag) => `const { Plugin } = require('obsidian'); module.exports = class extends Plugin { onload() { window.__tag = '${tag}'; } };\n`;
const big = (tag) => Array.from({ length: 600 }, (_, i) => `class C${i} { async m(x) { try { return await x?.[${i}] ?? '${tag}'; } finally { this.n = ${i}; } } }`).join('\n') + '\n' + tiny(tag);
const built = (file) => fs.readFileSync(path.join(BUILD, file), 'utf8');
// A plugin unrelated to bitjang, about as large as the release build.
const similar = () => {
	const size = built('main.js').length;
	let body = '';
	for (let i = 0; body.length < size; i++) body += `class S${i}{constructor(){this.k="s${i}";this.m=new Map}async run(a){try{return await a?.[${i}]??\`${'${this.k}'}:${i}\`}catch{return/x${i}/.test(a)}finally{this.m.set(${i},a)}}}\n`;
	return body + tiny('s');
};
const EXTRA = '\n;window.__gateExtra = () => 1;\n';
/** The unminified build with one piece of bitjang switched off. */
const without = (find, put) => {
	const code = built('e2e-main.js');
	if (!code.includes(find)) throw new Error(`ablation target missing: ${find}`);
	return code.replace(find, put);
};
const pbkdf2 = `const { Plugin } = require('obsidian'); module.exports = class extends Plugin { async onload() { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('password'), 'PBKDF2', false, ['deriveBits']); await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('salt'), iterations: 1 }, k, 256); } };\n`;
/** A = code, B = the same code plus one line. */
const aba = (code, options = {}) => [code, code + EXTRA, options];
const variants = {
	// Release build exactly as shipped, no test prelude (on Linux it sees Linux, so it can never prompt).
	'raw-code-change': () => aba(built('main.js')),
	'raw-replug': () => aba(built('main.js'), { replug: true }),
	'raw-same-file': () => [built('main.js'), built('main.js'), {}],
	// The same, with a password set, so the lock screen is up during the swaps.
	'raw-locked-code-change': () => aba(built('main.js'), { locked: true }),
	'raw-locked-replug': () => aba(built('main.js'), { locked: true, replug: true }),
	'prelude-code-change': () => aba(PRELUDE + built('main.js')),
	'similar-code-change': () => aba(similar()),
	'similar-replug': () => aba(similar(), { replug: true }),
	'similar+prelude-code-change': () => aba(PRELUDE + similar()),
	'similar+prelude-replug': () => aba(PRELUDE + similar(), { replug: true }),
	'tiny-replug': () => [tiny('a'), tiny('b'), { replug: true }],
	'raw-e2e-code-change': () => aba(built('e2e-main.js')),
	// The release code is compiled but never run.
	'main-uncalled': () => aba(`function __never(module, exports, require) {\n${built('main.js')}\n}\n${tiny('m')}`),
	'tiny-pbkdf2': () => aba(pbkdf2),
	'ablate-onload': () => aba(without('  onload() {\n', '  onload() {\n return;\n')),
	'ablate-lock': () => aba(without('this.screen.lock();', '')),
	'ablate-selftest': () => aba(without('await selfTest()', 'true')),
	'ablate-features': () => aba(without('this.registerFeatures();', '')),
	'no-plugin': () => [tiny('a'), tiny('b'), { disabled: true }],
	'control-tiny': () => [tiny('a'), tiny('b'), {}],
	'control-big': () => [big('a'), big('b'), {}],
	'control-big+prelude': () => [PRELUDE + big('a'), PRELUDE + big('b'), {}],
	'bitjang-same-file': () => [PRELUDE + built('main.js'), PRELUDE + built('main.js'), {}],
	'bitjang-code-change': () => [PRELUDE + built('main.js'), PRELUDE + built('main.js') + '\n;window.__gateExtra = () => 1;\n', {}],
	// The pair that crashed on the Mac: release build and e2e build.
	'bitjang-e2e-vs-release': () => [PRELUDE + built('e2e-main.js'), PRELUDE + built('main.js'), {}],
	'bitjang-no-prelude': () => [built('e2e-main.js'), built('e2e-main.js') + '\n// b\n', {}],
	'bitjang-replug': () => [PRELUDE + built('e2e-main.js'), PRELUDE + built('main.js'), { replug: true }],
};

const repeat = Number(process.env.REPEAT ?? 1);
const names = process.argv.slice(2);
for (const [name, run] of Array.from({ length: repeat }, (_, i) => names.map((x) => [x, i + 1])).flat()) {
	const [a, b, options] = variants[name]();
	const tag = repeat > 1 ? `${name}#${run}` : name;
	setup();
	const main = path.join(pluginDir('A'), 'main.js');
	fs.writeFileSync(main, a);
	const o = new Obsidian();
	let n = 0;
	let p;
	try {
		p = await o.start();
		const answer = (x) => Promise.race([p.eval(x), sleep(5000).then(() => { throw new Error('renderer does not answer'); })]);
		await answer(`localStorage.setItem('enable-plugin-${VAULTS.A.id}','${!options.disabled}'); true`);
		const reload = async () => {
			await answer(`window.__old=1; setTimeout(()=>location.reload(),0); true`);
			for (let i = 0; i < 100; i++) {
				await sleep(100);
				const ok = await answer(`!window.__old && !!window.app?.workspace?.layoutReady && (${!!options.disabled} || !!app.plugins.plugins['bitjang'])`).catch(() => false);
				if (ok) { n++; return sleep(1200); }
				if (p.crashed) break;
			}
			throw new Error('renderer gone after reload');
		};
		const replug = async () => {
			await answer(`app.plugins.disablePlugin('bitjang').then(()=>app.plugins.enablePlugin('bitjang')).then(()=>true)`);
			await sleep(700);
			await answer('1+1');
			n++;
		};
		const swap = options.replug ? replug : reload;
		await reload();
		await assertVersions(p);
		// After the version check: a locked window hides the title.
		if (options.locked) fs.writeFileSync(dataFile('A'), JSON.stringify({ password: hashPassword('test-pw-1234') }));
		await answer(`app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('sentinel.md')).then(()=>true)`);
		await sleep(3000);
		await reload();
		if (options.locked && !(await answer(`!!document.querySelector('.bitjang')`))) throw new Error('expected a lock screen');
		for (let round = 0; round < 2; round++) {
			fs.writeFileSync(main, b);
			for (let i = 0; i < 8; i++) await swap();
			fs.writeFileSync(main, a);
			for (let i = 0; i < 4; i++) await swap();
		}
		console.log(`RESULT ${tag}: ${n} cycles OK`);
	} catch (e) {
		console.log(`RESULT ${tag}: FAILED after ${n} cycles, targetCrashed=${!!p?.crashed}: ${e.message.slice(0, 100)}`);
	} finally {
		fs.writeFileSync(path.join(SCREENS, `crash-${tag.replace('#', '-')}.log`), o.output.slice(-500_000));
		await o.kill();
	}
}
