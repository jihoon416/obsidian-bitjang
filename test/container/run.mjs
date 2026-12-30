// E2E scenarios. Runs only inside the
// test container (see lib.mjs). ONLY=A2,UI006 runs a subset; CRASH_SWAP see crash.mjs.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { decodePng } from './png.mjs';
import { PRELUDE } from './prelude.mjs';
import { Obsidian, ROOT, SCREENS, SENTINEL, VAULTS, assertVersions, dataFile, hashPassword, installBuild, setup, sleep } from './lib.mjs';

const PW = 'test-pw-1234';
const KO = '잠금암호1'.normalize('NFC');
// The expectations quote the Korean texts, so the run pins the app language to Korean
// (AG_LANG=ko, the default); a changed text shows up as a failure. The I18N section
// switches to English and back on its own. With AG_LANG=en the quoted texts fail by
// design: use ONLY=I18N,DATA.
const LANG = process.env.AG_LANG ?? 'ko';
const results = [];
const check = (id, name, ok, detail) => {
	results.push({ id, name, ok });
	console.log(`${ok === true ? 'PASS' : ok === false ? 'FAIL' : 'INFO'} [${id}] ${name}${detail === undefined ? '' : ' :: ' + JSON.stringify(detail)}`);
};

const o = new Obsidian();
let p;

const STATE = (doc = 'document') => `(()=>{const d=${doc}; const b=d.body; const c=[...b.children].filter(e=>e.classList.contains('bitjang'));
 const others=[...b.children].filter(e=>!e.classList.contains('bitjang'));
 return {covers:c.length, forms:d.querySelectorAll('.bitjang form').length, opaque:!!window.__agMon?.coverOf(d), inert:others.filter(e=>e.hasAttribute('inert')).length, others:others.length, title:d.querySelector('title')?.textContent??'',
 status:d.querySelector('.bitjang-status')?.textContent??null, buttons:[...d.querySelectorAll('.bitjang button')].map(e=>e.textContent+(e.disabled?'(disabled)':''))}})()`;
const state = (page = p) => page.eval(STATE());
const locked = (s) => s.covers === 1 && s.forms === 1 && s.opaque && s.inert === s.others && s.title === 'Obsidian';
const open = (s) => s.covers === 0 && s.inert === 0 && s.title !== 'Obsidian';
const calls = () => p.eval(`(window.__agCalls||[])`);
const notices = () => p.eval(`[...document.querySelectorAll('.notice')].map(n=>n.textContent)`);
const PW_INPUT = `document.querySelector('.bitjang input[type=password]')`;
const NATIVE = `document.querySelector('.bitjang button.mod-cta[type=button]')`;
const TOGGLE = `document.querySelector('.bitjang button.bitjang-toggle')`;
const FORM_HIDDEN = `!!document.querySelector('.bitjang form')?.hidden`;
/** With device authentication the password form starts collapsed. */
const reveal = async (page = p) => {
	if (await page.eval(FORM_HIDDEN)) {
		await page.click(TOGGLE);
		await sleep(150);
	}
};
const readData = (v = 'A') => fs.readFileSync(dataFile(v), 'utf8');
const writeData = async (pw, v = 'A') => fs.writeFileSync(dataFile(v), JSON.stringify({ password: pw === null ? null : hashPassword(pw) }));
/** As if the current password had just been proven (the settings are tested in SETTINGS). */
const setPw = (value) => `app.plugins.plugins['bitjang'].setPassword('${value}', (({password, passwordUnreadable}) => ({password, passwordUnreadable}))(app.plugins.plugins['bitjang'].data))`;
const READY = `!window.__old && !!window.app?.plugins?.plugins?.['bitjang'] && app.workspace.layoutReady`;

/** Renderer reload = the whole app start-up again, including plugin load. */
async function reload(page = p, ready = READY) {
	await page.eval(`window.__old=1; setTimeout(()=>location.reload(),0); true`);
	await page.waitFor(ready, 30_000);
	await sleep(1500);
}

async function submit(page, pw, { insert = false } = {}) {
	await reveal(page);
	await page.click(PW_INPUT);
	await page.eval(`${PW_INPUT}.value=''`);
	if (insert) await page.send('Input.insertText', { text: pw });
	else await page.type(pw);
	await page.key('Enter');
	await page.waitFor(`!document.querySelector('.bitjang') || !['', '확인 중…', 'Checking…'].includes(document.querySelector('.bitjang-status').textContent)`);
	await sleep(200);
}
const unlock = async (page = p) => {
	if ((await page.eval(`!!document.querySelector('.bitjang')`))) await submit(page, PW);
};
const relockByReload = async () => {
	await reload();
	const s = await state();
	if (!locked(s)) throw new Error('not locked after reload: ' + JSON.stringify(s));
};
/** disable + enable = what a plugin update does. */
const replug = async () => {
	await p.eval(`(async()=>{await app.plugins.disablePlugin('bitjang'); await app.plugins.enablePlugin('bitjang')})()`);
	await sleep(800);
};

async function setFocus(on) {
	await p.send('Emulation.setFocusEmulationEnabled', { enabled: on });
}

async function section(id, fn) {
	if (process.env.ONLY && !process.env.ONLY.split(',').includes(id)) return;
	console.log(`\n=== ${id}`);
	try {
		await fn();
	} catch (e) {
		check(id, 'scenario crashed', false, { rendererCrashed: !!p?.crashed, error: String(e.stack ?? e).slice(0, 600) });
		if (process.env.DIAG) await diag();
	}
}

/** Why does the renderer not answer? CPU per own child process, and the JS stack if it is looping. */
async function diag() {
	const { execFileSync } = await import('node:child_process');
	console.log(execFileSync('ps', ['-axo', 'pid,ppid,%cpu,stat,command']).toString().split('\n').filter((l) => l.trim().split(/\s+/)[1] === String(o.child.pid)).map((l) => l.slice(0, 120)).join('\n'));
	console.log((await o.targets()).map((t) => t.url + ' | ' + t.title));
	console.log('APP OUTPUT:', o.output.slice(-2000));
	const pause = new Promise((r) => p.ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.method === 'Debugger.paused') r(m.params.callFrames.slice(0, 12).map((f) => `${f.functionName} ${f.url}:${f.location.lineNumber}`)); }));
	for (const method of ['Debugger.enable', 'Debugger.pause']) await p.send(method).catch((e) => console.log(e.message));
	console.log('stack', await Promise.race([pause, sleep(5000).then(() => 'no JS running')]));
	await p.send('Debugger.disable').catch(() => {});
}

/** After the A9/A10 history: replace main.js, reload, and see whether the renderer survives. */
async function crashSwap() {
	const tiny = `const { Plugin } = require('obsidian'); module.exports = class extends Plugin { onload() {} };\n`;
	const target = path.join(VAULTS.A.dir, '.obsidian/plugins/bitjang/main.js');
	const current = fs.readFileSync(target, 'utf8');
	const next = {
		'bitjang-same': current,
		// The swap that crashed on the Mac: release build (A9/A10) back to the e2e build.
		'bitjang-e2e': PRELUDE + '\n' + fs.readFileSync('/work/in/build/e2e-main.js', 'utf8'),
		'bitjang-changed': current + '\n;window.__gateExtra = () => 1;\n',
		'bitjang-no-prelude': fs.readFileSync('/work/in/build/main.js', 'utf8'),
		'control-tiny': tiny,
	}[process.env.CRASH_SWAP];
	if (next === undefined) throw new Error('unknown CRASH_SWAP');
	await unlock();
	fs.writeFileSync(target, next);
	const gone = process.env.CRASH_SWAP === 'control-tiny';
	for (let i = 0; i < 8; i++) {
		try {
			await reload(p, gone ? `!window.__old && !!window.app?.workspace?.layoutReady` : READY);
			check('CRASH', `${process.env.CRASH_SWAP}: reload ${i + 1} survived`, true);
		} catch (e) {
			check('CRASH', `${process.env.CRASH_SWAP}: reload ${i + 1} failed`, false, { crashed: !!p.crashed, error: e.message.slice(0, 200) });
			break;
		}
	}
}

async function main() {
	setup();
	p = await o.start();
	console.log('basePath', await p.eval(`app.vault.adapter.getBasePath()`));
	await p.eval(`localStorage.setItem('enable-plugin-${VAULTS.A.id}','true'); localStorage.setItem('enable-plugin-${VAULTS.B.id}','true'); localStorage.removeItem('ag-platform'); localStorage.removeItem('ag-fake-mode'); localStorage.setItem('language', ${JSON.stringify(LANG)}); true`);
	await reload();
	if ((await p.eval(`window.electron.remote.systemPreferences.__fake`)) !== true) throw new Error('fake missing, abort');
	console.log('fake systemPreferences verified; release build, plugin sees macOS:', await p.eval(`!!window.__agFakeMac`));
	await assertVersions(p);
	console.log('userAgent', await p.eval(`navigator.userAgent`), process.env.MAC_ORDER ? '(MAC_ORDER)' : '');

	if (process.env.ONLY) {
		await writeData(PW);
		await p.eval(`(async()=>{await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('sentinel.md'))})()`);
		await sleep(3000);
		await relockByReload();
		await unlock();
	}

	await section('A1', async () => {
		const s = await state();
		const n = await notices();
		check('A1', 'no password: no cover, notice shown', open(s) && n.some((t) => t.includes('비밀번호를 정하면')), { s, n });
		check('A1', 'no data.json written', !fs.existsSync(dataFile('A')));
		await p.eval(`(async()=>{await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('sentinel.md'))})()`);
	});

	await section('SETTINGS', async () => {
		await p.eval(`app.setting.open(); app.setting.openTabById('bitjang'); true`);
		await sleep(1500);
		const [win] = await o.extras();
		check('SET', 'settings opens in a separate window', !!win);
		const sp = win ?? p;
		const d = sp === p ? 'document' : 'document';
		const inp = (label) => `${d}.querySelector('input[aria-label="${label}"]')`;
		const save = `[...document.querySelectorAll('button')].find(b=>b.textContent==='저장')`;
		const enter = async (a, b) => {
			await p.eval(`document.querySelectorAll('.notice').forEach(n=>n.remove())`);
			await sp.eval(`document.querySelectorAll('.notice').forEach(n=>n.remove()); ${inp('새 예비 비밀번호')}.value=''; ${inp('새 예비 비밀번호 확인')}.value=''`);
			await sp.click(inp('새 예비 비밀번호'));
			await sp.type(a);
			await sp.click(inp('새 예비 비밀번호 확인'));
			await sp.type(b);
			await sp.click(save);
			await sleep(1500);
			return [...(await notices()), ...(await sp.eval(`[...document.querySelectorAll('.notice')].map(n=>n.textContent)`))];
		};
		const pageText = () => sp.eval(`document.body.innerText`);
		check('UX', 'settings: status line says the lock is off (no password yet)', (await pageText()).includes('꺼짐. 아래에서 예비 비밀번호를'), (await pageText()).slice(0, 300));
		check('UX', 'settings: the password rules are shown before anything is typed, and no Android storage warning on desktop', (await pageText()).includes('영문, 숫자, 기호(ASCII)만 쓸 수 있습니다. 동기화하는') && !(await pageText()).includes('앱 전용 저장소'), (await pageText()).slice(0, 400));
		check('UX', 'settings: no current-password field while there is no password', !(await sp.eval(`!!${inp('현재 예비 비밀번호')}`)));
		let n = await enter('abcdefg', 'abcdefg');
		check('SET', '7 chars rejected', n.some((t) => t.includes('8자 이상')) && !fs.existsSync(dataFile('A')), n);
		n = await enter('abcdefgh', 'abcdefgi');
		check('SET', 'mismatch rejected', n.some((t) => t.includes('두 값이 다릅니다')) && !fs.existsSync(dataFile('A')), n);
		for (const value of ['한글비밀번호1', 'pässword12', 'pass😀word']) {
			await p.eval(`document.querySelectorAll('.notice').forEach(n=>n.remove())`);
			await sp.eval(`document.querySelectorAll('.notice').forEach(n=>n.remove())`);
			for (const label of ['새 예비 비밀번호', '새 예비 비밀번호 확인']) {
				await sp.eval(`${inp(label)}.value=''`);
				await sp.click(inp(label));
				await sp.send('Input.insertText', { text: value });
			}
			await sp.click(save);
			await sleep(1500);
			n = [...(await notices()), ...(await sp.eval(`[...document.querySelectorAll('.notice')].map(n=>n.textContent)`))];
			check('SET', `non-ASCII password rejected: ${value}`, n.some((t) => t.includes('영문, 숫자, 기호(ASCII)만') && !t.includes('Mac')) && !fs.existsSync(dataFile('A')), n);
		}
		n = await enter(PW, PW);
		const raw = fs.existsSync(dataFile('A')) ? readData() : '';
		check('SET', 'valid password saved via real typing + click, with the file version', /^\{\s*"v": 1,\s*"password": "pbkdf2-sha256\$600000\$[^"]+",\s*"autoLockMinutes": 10,\s*"relockGraceSeconds": 60\s*\}$/.test(raw) && !raw.includes(PW), { n, raw: raw.slice(0, 60) });
		check('SET', 'saving does not lock the current session', open(await state()));
		check('UX', 'settings: status line turns to on after the save', (await pageText()).includes('켜짐. Obsidian을 열 때'), (await pageText()).slice(0, 300));
		check('SET', 'after the save the current password is asked for', await sp.eval(`!!${inp('현재 예비 비밀번호')}`));
		n = await enter('next-pass-99', 'next-pass-99');
		check('SET', 'an empty current field asks the device; refused (fake), nothing saved', readData() === raw, n);
		await sp.screenshot('settings-window.png');
		await p.eval(`app.setting.close(); true`);
		await sleep(3000); // let workspace.json be written
	});

	// Regression: with a password already set, the status line must say "On" after a
	// restart, although the tab first works it out before data.json is read.
	await section('SETD1', async () => {
		const statusAfter = async (how) => {
			await p.eval(`app.setting.open(); app.setting.openTabById('bitjang'); true`);
			await sleep(1500);
			const [win] = await o.extras();
			const sp = win ?? p;
			const text = await sp.eval(`document.body.innerText`);
			check('SETD1', `settings status says on after ${how}`, text.includes('켜짐. Obsidian을 열 때') && !text.includes('꺼짐. 아래에서'), text.slice(0, 300));
			await p.eval(`app.setting.close(); true`);
			await sleep(500);
		};
		await reload();
		await unlock();
		await statusAfter('a restart');
		await replug();
		await unlock();
		await statusAfter('a plugin reload');
	});

	await section('A2', async () => {
		await reload();
		const s = await state();
		const mon = await p.eval(`({samples:__agMon.samples, withNote:__agMon.withNote, covered:__agMon.covered, leaks:__agMon.leaks, noteAtPrelude:__agMon.noteAtPreludeTime})`);
		check('A2', 'locked after restart, one opaque cover, rest inert, title hidden', locked(s), s);
		check('A2', 'start-up leak monitor: note rendered and never uncovered', mon.withNote > 0 && mon.leaks.length === 0, mon);
		check('A2', 'simulated macOS: exactly one automatic (fake) prompt', (await calls()).length === 1, await calls());
		check('A2', 'native title hides note name', (await p.eval(`electron.remote.getCurrentWindow().getTitle()`)) === 'Obsidian', await p.eval(`electron.remote.getCurrentWindow().getTitle()`));
		const focus = await p.eval(`({tag:document.activeElement.tagName, text:document.activeElement.textContent, inCover:!!document.activeElement.closest('.bitjang'), hasFocus:document.hasFocus()})`);
		check('A2', 'keyboard focus is inside the cover', focus.inCover, focus);
		const vis = await p.eval(`(()=>{const hit=[]; for(const fx of [0.02,0.5,0.98]) for(const fy of [0.02,0.5,0.98]) hit.push(!!document.elementFromPoint(innerWidth*fx, innerHeight*fy)?.closest('.bitjang')); return hit})()`);
		check('A2', '9-point hit test lands on the cover', vis.every(Boolean), vis);
		console.log('screenshot', await p.screenshot('lock-desktop.png'));
	});

	await section('A3', async () => {
		const n0 = (await calls()).length;
		await p.key('Enter');
		await sleep(600);
		check('A3', 'Enter on the initially focused device button calls the (fake) prompt', (await calls()).length === n0 + 1 && locked(await state()), (await calls()).length - n0);
		await submit(p, 'wrong-password');
		let s = await state();
		check('A3', 'wrong password (real keys + Enter) keeps lock, shows message, clears field', locked(s) && s.status.includes('맞지 않습니다') && (await p.eval(`${PW_INPUT}.value`)) === '', s);
		await submit(p, PW);
		s = await state();
		check('A3', 'right password unlocks and restores inert/title', open(s) && s.title.includes('sentinel'), s);
		await p.key('p', { ctrl: true });
		await sleep(500);
		check('A3', 'hotkeys work after unlock (Ctrl+P opens palette)', await p.eval(`!!document.querySelector('.prompt')`));
		await p.key('Escape');
		await sleep(300);
		await writeData(KO);
		await relockByReload();
		await submit(p, KO.normalize('NFD'), { insert: true });
		check('A3', 'Korean password typed in NFD unlocks (NFC stored)', open(await state()));
		await writeData(PW);
	});

	await section('A4', async () => {
		await reload();
		await unlock();
		const count = async () => ({
			modals: await p.eval(`document.querySelectorAll('.modal-container, .prompt, .menu').length`),
			windows: (await o.extras()).length,
			files: await p.eval(`app.vault.getFiles().length`),
			leaves: await p.eval(`(()=>{let n=0; app.workspace.iterateAllLeaves(()=>n++); return n})()`),
			view: await p.eval(`app.workspace.getMostRecentLeaf()?.view.getViewType()+':'+app.workspace.getMostRecentLeaf()?.view.getState().mode`),
		});
		// Positive controls, so that "nothing happened" below is meaningful.
		for (const k of ['p', 'o']) {
			await p.key(k, { ctrl: true });
			await sleep(500);
			check('A4', `control: unlocked Ctrl+${k.toUpperCase()} opens a modal`, (await count()).modals > 0);
			await p.key('Escape');
			await sleep(300);
		}
		await p.key(',', { ctrl: true });
		await sleep(1500);
		check('A4', 'control: unlocked Ctrl+, opens settings', (await o.extras()).length === 1 || (await p.eval(`!!document.querySelector('.modal.mod-settings')`)));
		await p.eval(`app.setting.close(); true`);
		await sleep(800);

		await relockByReload();
		const before = await count();
		for (const [k, m] of [['p', { ctrl: true }], ['o', { ctrl: true }], [',', { ctrl: true }], ['n', { ctrl: true }], ['e', { ctrl: true }], ['w', { ctrl: true }], ['t', { ctrl: true }], ['p', { ctrl: true, shift: true }], ['f', { ctrl: true, shift: true }], ['Escape'], ['Escape']]) {
			await p.key(k, m);
			await sleep(250);
		}
		await sleep(800);
		const after = await count();
		check('A4', 'locked: Ctrl+P/O/,/N/E/W/T/Shift+P/Shift+F/Esc do nothing', JSON.stringify(before) === JSON.stringify(after) && locked(await state()), { before, after });
		const seen = [];
		for (let i = 0; i < 12; i++) {
			await p.key('Tab', { shift: i > 7 });
			seen.push(await p.eval(`document.activeElement.closest('.bitjang') ? document.activeElement.tagName : 'OUTSIDE:'+document.activeElement.tagName+'.'+document.activeElement.className`));
		}
		check('A4', 'Tab / Shift+Tab never leaves the cover for app content', seen.every((t) => !t.startsWith('OUTSIDE') || t === 'OUTSIDE:BODY.' || /^OUTSIDE:BODY/.test(t)), seen);

		// Commands reachable without the keymap (menu bar, other plugins).
		for (const command of ['command-palette:open', 'switcher:open']) {
			await p.eval(`app.commands.executeCommandById('${command}'); true`);
			await sleep(600);
			const m = await p.eval(`(()=>{const e=document.querySelector('.modal-container'); return e&&{inert:!!e.closest('[inert]'), coverOnTop:!!document.elementFromPoint(innerWidth/2,innerHeight*0.15)?.closest('.bitjang'), focusIn:!!document.activeElement.closest('.modal-container')}})()`);
			check('A4', `modal opened by ${command} while locked is inert, under the cover`, !!m && m.inert && m.coverOnTop && !m.focusIn, m);
			const b = await count();
			await p.key('Enter');
			await sleep(500);
			await p.key('Escape');
			await sleep(500);
			const a = await count();
			check('A4', `Enter/Escape do not act on that ${command} modal`, a.files === b.files && a.modals === b.modals && a.view === b.view && locked(await state()), { b, a });
		}
		await p.eval(`document.querySelector('.bitjang').remove()`);
		await sleep(300);
		check('A4', 'removed cover is re-attached', locked(await state()), await state());
		await submit(p, PW);
		check('A4', 'password still typable after all of the above', open(await state()));
		// Close them the normal way, so that their key scopes are popped too.
		for (let i = 0; i < 4 && (await p.eval(`!!document.querySelector('.modal-container')`)); i++) {
			await p.key('Escape');
			await sleep(400);
		}
		await p.key('p', { ctrl: true });
		await sleep(500);
		check('A4', 'no leftover key scope after unlock', await p.eval(`!!document.querySelector('.prompt')`));
		await p.key('Escape');
		await sleep(300);
	});

	const popDoc = `app.workspace.floatingSplit.children[0].win.document`;
	await section('A5', async () => {
		await unlock();
		await p.eval(`(async()=>{const l=app.workspace.openPopoutLeaf(); await l.openFile(app.vault.getAbstractFileByPath('sentinel.md'))})()`);
		await sleep(3500);
		check('A5', 'control: popout open with note', (await o.extras()).length === 1 && (await p.eval(`${popDoc}.body.textContent.includes('${SENTINEL}')`)));
		await reload(p, READY + ` && app.workspace.floatingSplit.children.length>0`);
		await sleep(1500);
		const ex = await o.extras();
		const main = await state();
		const pop = await p.eval(STATE(popDoc));
		check('A5', 'restart with saved popout: both windows locked', locked(main) && locked(pop) && ex.length === 1, { main, pop, targets: ex.length });
		const mon = await p.eval(`({docs:__agMon.docs.size, withNote:__agMon.withNote, leaks:__agMon.leaks})`);
		check('A5', 'popout restore leak monitor: content never uncovered', mon.docs === 2 && mon.leaks.every((l) => l.covered), mon);
		check('A5', 'info: title showed the note name for one tick under the cover', null, mon.leaks.length);
		const titles = await p.eval(`electron.remote.BrowserWindow.getAllWindows().filter(w=>w.isVisible()).map(w=>w.getTitle())`);
		check('A5', 'no native window title shows the note name', titles.every((t) => !/sentinel/i.test(t)), titles);
		const [pp] = ex;
		await pp.screenshot('lock-popout.png');
		await p.eval(`app.workspace.floatingSplit.children[0].win.electronWindow.focus()`);
		await pp.send('Page.bringToFront');
		await sleep(800);
		const aw = await p.eval(`activeWindow!==window`);
		check('A5', 'info: activeWindow is the popout for the keyboard test', null, aw);
		for (const k of ['p', 'o', ',']) await pp.key(k, { ctrl: true });
		await sleep(1200);
		const acted = await p.eval(`document.querySelectorAll('.modal-container,.prompt').length + ${popDoc}.querySelectorAll('.modal-container,.prompt').length`);
		check('A5', 'locked popout: real Ctrl+P/O/, do nothing', acted === 0 && (await o.extras()).length === 1, { acted, windows: (await o.extras()).length });
		await reveal(pp);
		await pp.click(PW_INPUT);
		await pp.type(PW);
		await pp.key('Enter');
		await sleep(2000);
		const m2 = await state();
		const p2 = await p.eval(STATE(popDoc));
		check('A5', 'unlocking from the popout unlocks all windows', open(m2) && open(p2), { m2, p2 });
		await p.eval(`app.workspace.floatingSplit.children[0].win.electronWindow.focus()`);
		await sleep(500);
		await pp.key('p', { ctrl: true });
		await sleep(700);
		check('A5', 'control: popout hotkeys work after unlock', (await p.eval(`document.querySelectorAll('.prompt').length + ${popDoc}.querySelectorAll('.prompt').length`)) > 0);
		await pp.key('Escape');
		await sleep(400);
		await p.eval(`app.workspace.floatingSplit.children[0].win.close(); electron.remote.getCurrentWindow().focus()`);
		await sleep(1500);

		await relockByReload();
		await p.eval(`(async()=>{const l=app.workspace.openPopoutLeaf(); await l.openFile(app.vault.getAbstractFileByPath('sentinel.md'))})()`);
		await sleep(2500);
		const p3 = await p.eval(STATE(popDoc));
		check('A5', 'popout created while locked is covered', locked(p3), p3);
		const l3 = await p.eval(`__agMon.leaks`);
		check('A5', 'leak monitor during creation of that popout: content never uncovered', l3.every((l) => l.covered), l3);
		// Does the transient title reach the native window (task switcher, Mission Control)?
		await p.eval(`app.workspace.floatingSplit.children[0].win.close(); true`);
		await sleep(800);
		await p.eval(`window.__titles=[]; const {app:ea}=electron.remote; window.__onWin=(e,w)=>w.on('page-title-updated',(ev,t)=>__titles.push(t)); ea.on('browser-window-created', __onWin); true`);
		await p.eval(`(async()=>{const l=app.workspace.openPopoutLeaf(); await l.openFile(app.vault.getAbstractFileByPath('sentinel.md'))})()`);
		await sleep(2500);
		const native = await p.eval(`(()=>{electron.remote.app.removeListener('browser-window-created', __onWin); return __titles})()`);
		check('A5', 'native popout title never receives the note name while locked', native.every((t) => !/sentinel/i.test(t)), native);
		await p.eval(`app.workspace.floatingSplit.children[0].win.close(); true`);
		await sleep(1000);
		check('A5', 'closing a covered popout leaves main locked and clean', locked(await state()));
		await unlock();
		await sleep(3000);
	});

	await section('A6', async () => {
		await relockByReload();
		await p.eval(`app.setting.open(); app.setting.openTabById('community-plugins'); true`);
		await sleep(1800);
		const [w] = await o.extras();
		const inModal = await p.eval(`!!document.querySelector('.modal.mod-settings')`);
		if (w) {
			const s = await state(w);
			check('A6', 'settings window opened while locked is covered', s.covers === 1 && s.forms === 1 && s.inert === s.others, s);
			const vis = await w.eval(`(()=>{const e=document.querySelector('.bitjang'); if(!e) return null; const s=getComputedStyle(e), r=e.getBoundingClientRect(); return {bg:s.backgroundColor, pos:s.position, w:r.width, h:r.height, iw:innerWidth, ih:innerHeight, hit:!!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('.bitjang')}})()`);
			check('A6', 'that cover is opaque and on top', !!vis && vis.hit && vis.bg !== 'rgba(0, 0, 0, 0)', vis);
			await w.screenshot('lock-settings-window.png');
			const enabledBefore = await p.eval(`!!app.plugins.plugins['bitjang']`);
			for (let i = 0; i < 6; i++) await w.key('Tab');
			await w.key(' ');
			await w.key('Enter');
			await sleep(800);
			check('A6', 'keyboard in that window cannot toggle the plugin', enabledBefore && (await p.eval(`!!app.plugins.plugins['bitjang']`)));
			if (s.covers === 1) {
				await submit(w, PW);
				check('A6', 'unlock from the settings window unlocks everything', open(await state()) && (await w.eval(`!document.querySelector('.bitjang') && !document.querySelector('[inert]')`)), await state(w));
			}
		} else {
			check('A6', 'settings (in-window modal) is under the cover', inModal && locked(await state()), { inModal });
		}
		await p.eval(`app.setting.close(); true`);
		await sleep(800);
		await unlock();

		await relockByReload();
		const direct = await p.eval(`(()=>{const w=window.open('about:blank'); const r=w?{cover:!!w.document.querySelector('.bitjang')}:null; w?.close(); return r})()`);
		check('A6', 'info: plain window.open(about:blank) while locked', null, direct);
		await p.eval(`app.vault.setConfig('settingsPopoutWindow', false); app.setting.open(); app.setting.openTabById('community-plugins'); true`);
		await sleep(1500);
		const m = await p.eval(`(()=>{const e=document.querySelector('.modal.mod-settings')?.closest('.modal-container'); return e&&{inert:e.hasAttribute('inert'), coverOnTop:!!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('.bitjang')}})()`);
		check('A6', 'settings-as-modal option: modal is inert and under the cover', !!m && m.inert && m.coverOnTop, m);
		await p.eval(`app.setting.close(); app.vault.setConfig('settingsPopoutWindow', true); true`);
		await sleep(4000); // config writes are debounced; a reload right away would keep `false`
		await submit(p, PW);
		check('A6', 'unlock afterwards', open(await state()));

		// 1.13 protocol handler, the other way into settings.
		await relockByReload();
		await p.eval(`window.OBS_ACT({action:'show-plugin', id:'bitjang'}); true`);
		await sleep(2000);
		const extra = await o.extras();
		const states = [];
		for (const x of extra) states.push(await state(x));
		const mm = await p.eval(`[...document.querySelectorAll('body>.modal-container')].map(e=>e.hasAttribute('inert'))`);
		check('A6', 'show-plugin handler while locked: every resulting surface covered/inert', states.length + mm.length > 0 && states.every((s) => s.covers === 1) && mm.every(Boolean), { states, mm });
		await p.eval(`app.setting.close(); true`);
		await sleep(800);
		await unlock();
		await p.key('Escape');
		await sleep(500);

		// Settings requested while a popout is the active window.
		await reload();
		await unlock();
		await p.eval(`(async()=>{const l=app.workspace.openPopoutLeaf(); await l.openFile(app.vault.getAbstractFileByPath('sentinel.md'))})()`);
		await sleep(2000);
		await replug();
		await p.eval(`app.workspace.floatingSplit.children[0].win.electronWindow.focus()`);
		await (await o.extras())[0].send('Page.bringToFront');
		await sleep(800);
		const active = await p.eval(`activeWindow!==window`);
		await p.eval(`app.setting.open(); true`);
		await sleep(1800);
		const all = [];
		for (const x of await o.extras()) all.push(await state(x));
		check('A6', 'settings opened while a popout is active: every window covered', all.length === 2 && all.every((s) => s.covers === 1), { active, all: all.map((s) => [s.title, s.covers]) });
		await p.eval(`app.setting.close(); electron.remote.getCurrentWindow().focus(); true`);
		await sleep(800);
		await unlock();
		await p.eval(`app.workspace.floatingSplit.children[0]?.win.close(); true`);
		await sleep(1000);
	});

	await section('A7', async () => {
		await reload();
		await unlock();
		await p.eval(`app.setting.open(); app.setting.openTabById('community-plugins'); true`);
		await sleep(1500);
		check('A7', 'control: settings window exists before locking', (await o.extras()).length === 1);
		await replug(); // lock while the settings window is already open
		const main = await state();
		const ex = await o.extras();
		const s = ex[0] ? await state(ex[0]) : null;
		check('A7', 'settings window already open at lock time is covered or closed', locked(main) && (!s || s.covers === 1), { windows: ex.length, settings: s });
		check('A7', 'info: it was closed (B1 fix)', null, ex.length === 0);
		if (ex[0] && s.covers === 0) {
			await ex[0].screenshot('a7-settings-uncovered.png');
			const toggle = `[...document.querySelectorAll('.setting-item')].find(e=>e.querySelector('.setting-item-name')?.textContent.startsWith('Bitjang'))?.querySelector('.checkbox-container')`;
			await ex[0].click(toggle);
			await sleep(1500);
			const loaded = await p.eval(`!!app.plugins.plugins['bitjang']`);
			const after = await state();
			check('A7', 'the plugin cannot be switched off from that window while locked', loaded && locked(after), { loaded, mainCovers: after.covers });
			if (!loaded) await p.eval(`app.plugins.enablePluginAndSave('bitjang')`);
			await sleep(1000);
		}
		await p.eval(`app.setting.close(); true`);
		await sleep(800);
		await unlock();
		// Popout already open at lock time.
		await p.eval(`(async()=>{const l=app.workspace.openPopoutLeaf(); await l.openFile(app.vault.getAbstractFileByPath('sentinel.md'))})()`);
		await sleep(2000);
		await replug();
		const pop = await p.eval(STATE(popDoc));
		check('A7', 'popout already open at lock time is covered', locked(pop), pop);
		await unlock();
		await p.eval(`app.workspace.floatingSplit.children[0]?.win.close(); true`);
		await sleep(2000);
	});

	await section('N1', async () => {
		await unlock();
		await writeData(null);
		await sleep(2500);
		for (const [name, popout] of [['window', true], ['modal', false]]) {
			await p.eval(`app.vault.setConfig('settingsPopoutWindow', ${popout}); true`);
			await p.eval(`app.plugins.disablePlugin('bitjang')`);
			await sleep(800);
			await p.eval(`document.querySelectorAll('.notice').forEach(n=>n.remove()); app.setting.open(); app.setting.openTabById('community-plugins'); true`);
			await sleep(1500);
			const isOpen = async () => (popout ? (await o.extras()).length === 1 : await p.eval(`!!document.querySelector('.modal.mod-settings')`));
			check('N1', `control: settings ${name} open before enabling`, await isOpen());
			await p.eval(`app.plugins.enablePlugin('bitjang')`);
			await sleep(1500);
			check('N1', `no password: enabling keeps the settings ${name} open`, await isOpen());
			check('N1', `no password: nothing stays covered or inert (${name})`, open(await state()) && (!popout || (await (await o.extras())[0]?.eval(`!document.querySelector('.bitjang') && !document.querySelector('[inert]')`))), await state());
			check('N1', `no password: notice shown (${name})`, (await notices()).concat(popout ? await (await o.extras())[0].eval(`[...document.querySelectorAll('.notice')].map(n=>n.textContent)`) : []).some((t) => t.includes('비밀번호를 정하면')));
			await p.eval(`app.setting.close(); true`);
			await sleep(800);
		}
		await writeData(PW);
		await sleep(2500);
		await p.eval(`app.setting.open(); true`);
		await sleep(1500);
		await replug();
		check('N1', 'with a password: the settings modal open at lock time is closed', locked(await state()) && !(await p.eval(`!!document.querySelector('.modal.mod-settings')`)));
		await unlock();
		await p.eval(`app.vault.setConfig('settingsPopoutWindow', true); true`);
		await sleep(4000); // config writes are debounced
	});

	await section('N4', async () => {
		await unlock();
		const native = () => p.eval(`electron.remote.getCurrentWindow().getTitle()`);
		await p.eval(`document.title='control-title'; true`);
		await sleep(500);
		check('N4', 'control: unlocked, a title write reaches the native window', (await native()) === 'control-title', await native());
		await relockByReload();
		await p.eval(`window.__titles=[]; window.__onTitle=(e,t)=>__titles.push(t); electron.remote.getCurrentWindow().on('page-title-updated', __onTitle); true`);
		await p.eval(`document.title='sentinel written while locked'; true`);
		await sleep(500);
		check('N4', 'title write while locked: element, getter and native title unchanged', (await native()) === 'Obsidian' && (await p.eval(`document.title`)) === 'Obsidian' && (await state()).title === 'Obsidian', await native());
		const events = await p.eval(`__titles.slice()`);
		check('N4', 'no page-title-updated with the note name', events.every((t) => !/sentinel/i.test(t)), events);
		await p.eval(`electron.remote.getCurrentWindow().removeListener('page-title-updated', __onTitle); true`);
		await unlock();
		await sleep(300);
		check('N4', 'unlock restores the last written title and the native accessor', (await p.eval(`document.title`)) === 'sentinel written while locked' && (await native()) === 'sentinel written while locked' && (await p.eval(`Object.getOwnPropertyDescriptor(document,'title')===undefined`)), await native());
		await relockByReload();
		await p.eval(`document.querySelector('title').textContent='element edit'; true`);
		await sleep(300);
		check('N4', 'direct edit of the title element is reverted', (await state()).title === 'Obsidian' && (await native()) === 'Obsidian', await native());
		await unlock();
		check('N4', 'and remembered for unlock', (await p.eval(`document.title`)) === 'element edit', await p.eval(`document.title`));
		await reload();
		await unlock();
	});

	await section('UI006', async () => {
		const ui = () => p.eval(`(()=>{const r=document.querySelector('.bitjang'); const n=r?.querySelector('button.mod-cta[type=button]'); const t=r?.querySelector('.bitjang-toggle'); const f=r?.querySelector('form'); const a=document.activeElement;
 return {native:n?.textContent??null, toggle:t?.textContent??null, expanded:t?.getAttribute('aria-expanded')??null, formHidden:f?.hidden??null, formShown:!!f&&getComputedStyle(f).display!=='none', submitCta:!!f?.querySelector('button.mod-cta'),
 nativeFirst:!!n&&!!(n.compareDocumentPosition(f)&Node.DOCUMENT_POSITION_FOLLOWING), focus:a===n?'native':a?.type==='password'?'password':a===t?'toggle':r?.contains(a)?'cover':'outside'}})()`);
		await unlock();
		await writeData(PW);
		await p.eval(`localStorage.setItem('ag-fake-mode','reject')`);
		await relockByReload();
		let u = await ui();
		check('UI006', 'device auth is primary: button first and cta, form collapsed, focus on it', u.native?.includes('Touch ID') && u.nativeFirst && u.formHidden && !u.formShown && !u.submitCta && u.expanded === 'false' && u.focus === 'native', u);
		await p.screenshot('ui006-mac-collapsed.png');
		await p.click(TOGGLE);
		await sleep(200);
		u = await ui();
		check('UI006', 'toggle opens the password form and focuses it', !u.formHidden && u.formShown && u.expanded === 'true' && u.focus === 'password', u);
		check('UI006', 'N6: open toggle says hide and names the form it controls', u.toggle === '비밀번호 숨기기' && (await p.eval(`document.getElementById(${TOGGLE}.getAttribute('aria-controls'))===document.querySelector('.bitjang form')`)), u.toggle);
		await p.screenshot('ui006-mac-expanded.png');
		await p.click(TOGGLE);
		await sleep(200);
		u = await ui();
		check('UI006', 'toggle collapses again', u.formHidden && u.expanded === 'false' && u.focus !== 'outside', u);
		check('UI006', 'N6: collapsing moves focus to the device button', u.focus === 'native' && u.toggle === '비밀번호 사용', u);
		await p.click(TOGGLE);
		await submit(p, PW);
		check('UI006', 'backup password unlocks', open(await state()));
		await replug();
		u = await ui();
		check('UI006', 'next lock starts collapsed again', u.formHidden && u.expanded === 'false', u);

		// Focus restore: window focus with focus lost outside the cover.
		await p.eval(`document.activeElement.blur(); window.dispatchEvent(new Event('focus')); true`);
		await sleep(300);
		u = await ui();
		check('UI006', 'window focus returns keyboard focus to the device button', u.focus === 'native', u);

		// Popout: shared state, and focus restore in the window the dialog belongs to.
		await unlock();
		await p.eval(`(async()=>{const l=app.workspace.openPopoutLeaf(); await l.openFile(app.vault.getAbstractFileByPath('sentinel.md'))})()`);
		await sleep(2000);
		await replug();
		const [pp] = await o.extras();
		await p.eval(`app.workspace.floatingSplit.children[0].win.electronWindow.focus()`);
		await pp.send('Page.bringToFront');
		await sleep(600);
		const n0 = (await calls()).length;
		await pp.click(NATIVE);
		await sleep(700);
		const f = await pp.eval(`({onNative:document.activeElement===${NATIVE}, inCover:!!document.activeElement.closest('.bitjang')})`);
		check('UI006', 'popout: rejected device auth keeps focus on that window\'s button', (await calls()).length === n0 + 1 && f.onNative, f);
		await pp.click(TOGGLE);
		await sleep(200);
		check('UI006', 'popout: toggle opens the form in every window', !(await pp.eval(FORM_HIDDEN)) && !(await p.eval(FORM_HIDDEN)));
		await pp.screenshot('ui006-popout.png');
		await p.eval(`localStorage.setItem('ag-fake-mode','success')`);
		await pp.click(NATIVE);
		await sleep(900);
		check('UI006', 'device auth from the popout unlocks all windows', open(await state()) && open(await p.eval(STATE(popDoc))));
		await p.eval(`app.workspace.floatingSplit.children[0]?.win.close(); localStorage.setItem('ag-fake-mode','reject'); true`);
		await sleep(1500);

		// Without the simulation: real Linux, no device authentication (same UI path as Android).
		await p.eval(`localStorage.setItem('ag-platform','linux')`);
		await relockByReload();
		u = await ui();
		check('UI006', 'real Linux: password only, shown and focused, no device button, no prompt', !(await p.eval(`!!window.__agFakeMac`)) && u.native === null && u.toggle === null && !u.formHidden && u.submitCta && u.focus === 'password' && (await calls()).length === 0, u);
		await p.screenshot('ui006-linux.png');
		await submit(p, PW);
		check('UI006', 'real Linux: password unlocks', open(await state()));
		await p.eval(`localStorage.removeItem('ag-platform')`);
		await reload();
		await unlock();
	});

	await section('BG', async () => {
		await unlock();
		const snippet = path.join(VAULTS.A.dir, '.obsidian/snippets/gate-test.css');
		fs.mkdirSync(path.dirname(snippet), { recursive: true });
		// Uniform solid colour on the left fifth of the window = nothing behind shows through.
		const solidShare = async (page, rgb) => {
			const shot = await page.send('Page.captureScreenshot', { format: 'png' });
			const png = decodePng(Buffer.from(shot.data, 'base64'));
			let ok = 0, all = 0;
			for (let y = 0; y < png.height; y += 4) for (let x = 0; x < png.width / 5; x += 4) {
				all++;
				if (png.pixel(x, y).every((v, i) => Math.abs(v - rgb[i]) <= 3)) ok++;
			}
			return ok / all;
		};
		const styles = (page) => page.eval(`(()=>{const e=document.querySelector('body>.bitjang'); const s=getComputedStyle(e); return {variable:getComputedStyle(document.body).getPropertyValue('--background-primary'), color:s.backgroundColor, image:s.backgroundImage.slice(0,60)}})()`);
		let first = true;
		for (const [name, value, theme] of [['transparent', 'transparent', 'obsidian'], ['undefined variable', 'var(--does-not-exist)', 'obsidian'], ['not a colour', 'not-a-colour', 'obsidian'], ['transparent, light theme', 'transparent', 'moonstone']]) {
			fs.writeFileSync(snippet, `body, .theme-dark, .theme-light { --background-primary: ${value} !important; }`);
			await p.eval(`(async()=>{app.changeTheme('${theme}'); await app.customCss.requestLoadSnippets(); app.customCss.setCssEnabledStatus('gate-test', true)})()`);
			await sleep(4000);
			await relockByReload();
			const rgb = theme === 'moonstone' ? [255, 255, 255] : [30, 30, 30];
			const st = await styles(p);
			const share = await solidShare(p, rgb);
			check('BG', `--background-primary ${name}: cover still opaque at start-up (pixels)`, share === 1 && (await p.eval(`__agMon.leaks.length`)) === 0, { share, st });
			if (first) {
				first = false;
				await p.screenshot('lock-transparent-theme.png');
				// Control for the pixel check: without the solid layer the app must show through.
				await p.eval(`document.querySelector('body>.bitjang').style.setProperty('background-color','transparent','important')`);
				const broken = await solidShare(p, rgb);
				check('BG', 'control: pixel check detects a see-through cover', broken < 1, broken);
				await p.eval(`document.querySelector('body>.bitjang').style.setProperty('background-color','#1e1e1e','important')`);
			}
			await p.eval(`(async()=>{const l=app.workspace.openPopoutLeaf(); await l.openFile(app.vault.getAbstractFileByPath('sentinel.md'))})()`);
			await sleep(2500);
			const [pop] = await o.extras();
			const popStyle = await styles(pop);
			const popRgb = popStyle.color.match(/\d+/g).slice(0, 3).map(Number);
			const popShare = await solidShare(pop, popRgb);
			check('BG', `--background-primary ${name}: popout cover opaque (pixels)`, popShare === 1 && /^rgb\(/.test(popStyle.color), { popShare, st: popStyle });
			if (theme === 'moonstone') {
				check('BG', 'solid colour of a popout opened while locked in the light theme is the light one', popStyle.color === 'rgb(255, 255, 255)', popStyle.color);
				await pop.screenshot('lock-popout-light-transparent.png');
			}
			await p.eval(`app.workspace.floatingSplit.children[0].win.close(); true`);
			await sleep(800);
			await unlock();
			await sleep(1000);
		}
		await p.eval(`app.customCss.setCssEnabledStatus('gate-test', false); app.changeTheme('obsidian'); true`);
		await sleep(4000);
		fs.rmSync(snippet);
	});

	await section('BROWSER', async () => {
		await reload();
		await unlock();
		const BROWSER_STATE = `({covers:document.querySelectorAll('body>.bitjang').length, inert:[...document.body.children].filter(e=>e.hasAttribute('inert')).length, title:document.title, search:document.querySelector('input[type=search]')?.value ?? null, selected:document.querySelector('.community-modal-details h1, .community-modal-details .community-modal-info-name')?.textContent ?? null, items:document.querySelectorAll('.community-item').length, text:document.body.innerText.replace(/\\s+/g,' ').slice(0,160)})`;
		await p.eval(`window.OBS_ACT({action:'show-plugin', id:'dataview'}); true`);
		await sleep(6000);
		const [w] = await o.extras();
		check('BROWSER', 'control: plugin browser is open in its own window (INFO = not testable offline)', w ? true : null, w ? await w.eval(BROWSER_STATE) : null);
		if (!w) return;
		const firstInput = {
			mousemove: () => w.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 200, y: 300 }),
			click: () => w.click(`[...document.querySelectorAll('.community-item')][3] ?? document.querySelector('input[type=search]')`),
			keydown: () => w.key('z'),
		};
		for (const [name, act] of Object.entries(firstInput)) {
			if (name === 'keydown') await w.eval(`document.querySelector('input[type=search]')?.focus()`);
			await replug(); // the plugin reload locks while the window is already open
			const before = await w.eval(BROWSER_STATE);
			check('BROWSER', `info: before any input (${name} run)`, null, { main: (await state()).covers, ...before });
			if (name === 'mousemove') await w.screenshot('browser-window-before-input.png');
			await act();
			await sleep(700);
			const after = await w.eval(BROWSER_STATE);
			check('BROWSER', `first input ${name} covers the window`, after.covers === 1, after);
			check('BROWSER', `first input ${name} itself has no effect`, after.search === before.search && after.selected === before.selected, { before: [before.search, before.selected], after: [after.search, after.selected] });
			await unlock();
			await sleep(500);
			// Control: the same input does act when nothing is locked.
			// Offline there are no list items, so only the key has a visible effect.
			if (name === 'keydown') {
				if (name === 'keydown') await w.eval(`document.querySelector('input[type=search]')?.focus()`);
				const was = await w.eval(BROWSER_STATE);
				await act();
				await sleep(1000);
				const now = await w.eval(BROWSER_STATE);
				check('BROWSER', `control: unlocked ${name} has an effect`, was.search !== now.search || was.selected !== now.selected, { before: [was.search, was.selected], after: [now.search, now.selected] });
			}
		}
		await w.eval(`setTimeout(()=>window.close(),0); true`);
		await sleep(1000);
	});

	// The eye button of every password field: on the main lock screen, on the lock screen of a
	// popout opened while locked, and in the settings.
	await section('REVEAL', async () => {
		const popDoc = `app.workspace.floatingSplit.children[0].win.document`;
		const eyes = async (page, where, inputs, expected) => {
			const read = () => page.eval(`(${inputs}).map(i=>{const w=i.parentElement, b=w?.querySelector('button.bitjang-eye');
 return {type:i.type, wrap:!!w?.classList.contains('bitjang-reveal'), button:b?.type??null, own:[w,b,i].every(e=>e?.ownerDocument===document), style:w&&b?[getComputedStyle(w).display, getComputedStyle(w).position, getComputedStyle(b).position].join(' '):null, icon:!!b?.querySelector('svg'), label:b?.getAttribute('aria-label')??null}})`);
			const before = await read();
			check('REVEAL', `${where}: every password field is masked and has a styled eye button of that window's document`, before.length === expected && before.every((f) => f.type === 'password' && f.wrap && f.button === 'button' && f.own && f.style === 'flex relative absolute' && f.icon && !!f.label), before);
			if (before.length !== expected || !before.every((f) => f.button)) return;
			for (let i = 0; i < expected; i++) {
				const eye = `(${inputs})[${i}].parentElement.querySelector('button.bitjang-eye')`;
				await page.click(eye);
				await sleep(200);
				const shown = (await read())[i];
				await page.click(eye);
				await sleep(200);
				const masked = (await read())[i];
				check('REVEAL', `${where}: eye button ${i + 1} switches password to text and back`, shown.type === 'text' && shown.icon && shown.label !== before[i].label && masked.type === 'password' && masked.label === before[i].label, { shown, masked });
			}
		};
		const errors = (lines) => lines.filter((l) => /^(console\.error|exception)/.test(l));
		const LOCK_INPUTS = `[...document.querySelectorAll('.bitjang input[name=password]')]`;
		await unlock();
		await writeData(PW);
		await p.eval(`localStorage.setItem('ag-fake-mode','reject')`);
		await relockByReload();
		const from = p.logs.length;
		await reveal(p);
		await eyes(p, 'main lock screen', LOCK_INPUTS, 1);

		await p.eval(`(async()=>{const l=app.workspace.openPopoutLeaf(); await l.openFile(app.vault.getAbstractFileByPath('sentinel.md'))})()`);
		await sleep(2500);
		const [pp] = await o.extras();
		await p.eval(`app.workspace.floatingSplit.children[0].win.electronWindow.focus()`);
		await pp.send('Page.bringToFront');
		await sleep(600);
		const popState = await p.eval(STATE(popDoc));
		const own = await p.eval(`(()=>{const d=${popDoc}; const all=[...d.querySelectorAll('.bitjang, .bitjang *')]; return {elements:all.length, foreign:all.filter(e=>e.ownerDocument!==d).map(e=>e.tagName), mainCovers:document.querySelectorAll('body>.bitjang').length}})()`);
		check('REVEAL', 'popout opened while locked: covered, every lock screen element belongs to its document', locked(popState) && own.elements > 10 && own.foreign.length === 0 && own.mainCovers === 1, { popState, own });
		// Which window's helpers made the elements. Differs between builds, so it is not judged.
		check('REVEAL', 'info: popout lock screen elements made by the popout realm / all', null, await pp.eval(`(()=>{const all=[...document.querySelectorAll('.bitjang, .bitjang *')].filter(e=>!e.closest('svg')); const other=all.filter(e=>!(e instanceof HTMLElement)); return {popoutRealm:(all.length-other.length)+'/'+all.length, otherRealm:other.map(e=>e.tagName.toLowerCase()+(e.className?'.'+e.className.split(' ')[0]:''))}})()`));
		await reveal(pp);
		await eyes(pp, 'popout lock screen', LOCK_INPUTS, 1);
		// The plugin runs in the main window, so its errors show up there.
		const popErrors = errors([...p.logs.slice(from), ...pp.logs]);
		check('REVEAL', 'lock screens: no console error or exception', popErrors.length === 0, popErrors);
		await p.eval(`app.workspace.floatingSplit.children[0].win.close(); electron.remote.getCurrentWindow().focus(); true`);
		await sleep(1000);
		await unlock();

		const fromSettings = p.logs.length;
		await p.eval(`app.setting.open(); app.setting.openTabById('bitjang'); true`);
		await sleep(1500);
		const [win] = await o.extras();
		const sp = win ?? p;
		// Three for the password, one by the Touch ID switch.
		await eyes(sp, 'settings', `[...document.querySelectorAll('input[autocomplete$="-password"]')]`, 4);
		const setErrors = errors([...p.logs.slice(fromSettings), ...(win ? win.logs : [])]);
		check('REVEAL', 'settings: no console error or exception', setErrors.length === 0, setErrors);
		await p.eval(`app.setting.close(); true`);
		await sleep(1000);
	});

	// Touch ID turned off on this computer: the settings row as a user works it, and a
	// lock screen whose button comes and goes with a password that cannot be read.
	await section('SWITCH', async () => {
		const plugin = `app.plugins.plugins['bitjang']`;
		const stored = () => p.eval(`app.loadLocalStorage('bitjang-device-auth')`);
		try {
			await unlock();
			await writeData(null);
			await reload();
			let sp = p;
			const openTab = async () => {
				await p.eval(`app.setting.open(); app.setting.openTabById('bitjang'); true`);
				await sleep(1500);
				const [win] = await o.extras();
				sp = win ?? p;
			};
			const closeTab = async () => {
				await p.eval(`app.setting.close(); true`);
				await sleep(1000);
			};
			const ROW = `[...document.querySelectorAll('.setting-item')].find(e=>e.querySelector('.setting-item-name')?.textContent.startsWith('Touch ID'))`;
			const row = () => sp.eval(`(()=>{const r=${ROW}; const t=r?.querySelector('.checkbox-container'); return r ? {on:t.classList.contains('is-enabled'), disabled:t.classList.contains('is-disabled'), field:!!r.querySelector('input[autocomplete="current-password"]')} : null})()`);
			await openTab();
			let r = await row();
			check('SWITCH', 'no password: the switch is on, cannot be changed, and asks for none', !!r && r.on && r.disabled && !r.field, r);
			await closeTab();
			await writeData(PW);
			await reload();
			await unlock();
			await openTab();
			const flip = async (typed) => {
				await sp.eval(`(${ROW}).querySelector('input').value=${JSON.stringify(typed)}; true`);
				await sp.click(`(${ROW}).querySelector('.checkbox-container')`);
				await sleep(2000);
			};
			for (const [typed, what] of [['', 'nothing typed'], ['wrong-password', 'a wrong password']]) {
				await flip(typed);
				r = await row();
				check('SWITCH', `${what}: nothing changes and the switch goes back`, r.on && !r.disabled && r.field && (await stored()) === null, { r, stored: await stored() });
			}
			const before = readData();
			await flip(PW);
			r = await row();
			check('SWITCH', 'the right password turns it off, and only on this device', !r.on && (await stored()) === 'off' && readData() === before, { r, stored: await stored() });

			// Every password row stays inside its card (the rows wrap).
			const overflow = () => sp.eval(`[...document.querySelectorAll('.setting-item.bitjang-password')].map(e=>{const c=e.querySelector('.setting-item-control'); const i=e.querySelector('.setting-item-info'); return {over:Math.max(c.getBoundingClientRect().right-e.getBoundingClientRect().right, e.scrollWidth-e.clientWidth), info:i.getBoundingClientRect().width}})`);
			const rows = await overflow();
			check('SWITCH', 'the password rows do not overflow and keep their name and description', rows.length === 2 && rows.every((x) => x.over <= 1 && x.info > 50), rows);

			const RELOCK = `[...document.querySelectorAll('.setting-item')].find(e=>e.querySelector('.setting-item-name')?.textContent.startsWith('${LANG === 'ko' ? '앱을 떠났다 돌아오면' : 'Lock again after leaving'}'))?.querySelector('select')`;
			await sp.eval(`(()=>{const s=${RELOCK}; s.value='-1'; s.dispatchEvent(new Event('change',{bubbles:true})); return true})()`);
			await sleep(1200);
			check('SWITCH', 'choosing Off for the relock saves Off, not "immediately"', JSON.parse(readData()).relockGraceSeconds === -1, JSON.parse(readData()).relockGraceSeconds);
			await closeTab();
			const away = async (ms) => {
				await p.eval(`(()=>{const pl=${plugin}; pl.lastInput=Date.now()-${ms}; pl.hiddenAt=Date.now()-${ms}; pl.onForeground(); return true})()`);
				await sleep(500);
			};
			await away(120_000);
			check('SWITCH', 'relock off with auto lock on: two minutes away stays open', open(await state()), await state());
			const prompts = (await calls()).length;
			await away(3_600_000);
			check('SWITCH', 'relock off with auto lock on: an hour away locks, without a prompt', locked(await state()) && (await calls()).length === prompts, await state());

			// The password cannot be read: the dialog comes back; readable again: it goes,
			// also while it is waiting, and its late yes opens nothing.
			const good = readData();
			const cover = () => p.eval(`(()=>{const r=document.querySelector('.bitjang'); return r && {native:!!r.querySelector('button.mod-cta[type=button]'), form:!r.querySelector('form').hidden, status:r.querySelector('.bitjang-status').textContent}})()`);
			check('SWITCH', 'off: the locked screen has only the password', (await cover()).native === false, await cover());
			await p.eval(`localStorage.setItem('ag-fake-mode','pending'); window.__agPending=[]; true`);
			fs.writeFileSync(dataFile('A'), JSON.stringify({ password: 'damaged' }));
			await p.eval(`${plugin}.onExternalSettingsChange()`);
			let c = await cover();
			check('SWITCH', 'unreadable password: the Touch ID button is offered although it is off', c.native, c);
			await p.click(NATIVE);
			await sleep(500);
			c = await cover();
			const waiting = c.status;
			check('SWITCH', 'its dialog is waiting', waiting !== '' && (await p.eval(`window.__agPending.length`)) === 1, c);
			fs.writeFileSync(dataFile('A'), good);
			await p.eval(`${plugin}.onExternalSettingsChange()`);
			c = await cover();
			check('SWITCH', 'readable again: the button goes, the password form shows, no waiting message stays', !c.native && c.form && c.status === '', c);
			await p.eval(`window.__agPending.forEach(x=>x.resolve()); true`);
			await sleep(800);
			check('SWITCH', 'a late yes from the dialog that was taken away opens nothing', locked(await state()), await state());
			await p.eval(`localStorage.setItem('ag-fake-mode','reject')`);
		} finally {
			// The sections after this one expect the switch on, a readable password and an open vault.
			await p.eval(`localStorage.setItem('ag-fake-mode','reject'); app.saveLocalStorage('bitjang-device-auth', null); app.setting.close(); true`);
			await writeData(PW);
			await reload();
			await unlock();
		}
	});

	await section('A13/A14', async () => {
		await relockByReload();
		const hooked = `window.open.toString().includes('Reflect.apply')`;
		check('A13', 'window.open is wrapped while locked', await p.eval(hooked));
		await replug();
		let s = await state();
		check('A13', 'plugin reload while locked: still locked, exactly one cover', locked(s), s);
		await replug();
		await unlock();
		check('A13', 'after two reloads one unlock restores everything, window.open still watched by the plugin only', open(await state()) && (await p.eval(hooked)), await state());
		await replug();
		s = await state();
		check('A13', 'plugin reload while unlocked locks again (E1 behaviour; no session memory)', locked(s), s);
		await p.eval(`app.plugins.disablePlugin('bitjang')`);
		await sleep(800);
		s = await state();
		check('A14', 'disable while locked: no cover, no inert, title restored, window.open restored', open(s) && !(await p.eval(hooked)), s);
		await p.key('p', { ctrl: true });
		await sleep(500);
		check('A14', 'app usable after disable (Ctrl+P)', await p.eval(`!!document.querySelector('.prompt')`));
		await p.key('Escape');
		await p.eval(`app.plugins.enablePlugin('bitjang')`);
		await sleep(800);
		await unlock();
	});

	await section('A11', async () => {
		await relockByReload();
		await sleep(1200);
		await writeData('new-password-9');
		await sleep(3000);
		await submit(p, PW);
		check('A11', 'external password change while locked: old rejected', locked(await state()));
		await submit(p, 'new-password-9');
		check('A11', 'external password change while locked: new accepted', open(await state()));
		await writeData(PW);
		await sleep(1500);
		await relockByReload();
		await sleep(1200);
		await writeData(null);
		await sleep(3000);
		check('A11', 'password emptied externally while locked: stays locked', locked(await state()), await state());
		await submit(p, PW);
		check('A11', 'emptied while locked: the previously known password still opens', open(await state()));
		await reload();
		check('A11', 'the removal applies at the next start, with a notice', open(await state()) && (await notices()).some((t) => t.startsWith('Bitjang')), await notices());
		await writeData(PW);
		await sleep(2500);
		check('A11', 'password arriving while unlocked does not lock mid-session', open(await state()));
	});

	await section('A12', async () => {
		// A readable file that holds a password this version cannot read is not here: it keeps
		// the lock on, see the D1 section (unreadable password).
		for (const [name, content] of [['garbage', '{"password": "pbkdf2-sha256$6000'], ['empty file', ''], ['deleted', null]]) {
			await writeData(PW);
			await relockByReload();
			await sleep(1200);
			if (content === null) fs.rmSync(dataFile('A'));
			else fs.writeFileSync(dataFile('A'), content);
			await sleep(3000);
			const s = await state();
			check('A12', `live ${name} while locked: stays locked`, locked(s), { locked: locked(s), open: open(s) });
			if (locked(s)) {
				await submit(p, PW);
				check('A12', `live ${name}: previously known password still works`, open(await state()));
			}
			await reload();
			const s2 = await state();
			const n = await notices();
			check('A12', `start with ${name} data.json: opens with a notice (design: fail-open)`, open(s2) && n.some((t) => t.startsWith('Bitjang')), { n });
		}
		await writeData(PW);
	});

	await section('A9/A10', async () => {
		if (process.env.MAC_ORDER) installBuild('A', 'main.js');
		await setFocus(false);
		await p.eval(`localStorage.setItem('ag-fake-mode','reject')`);
		await relockByReload();
		check('A9', 'release build is loaded with the fake verified', await p.eval(`window.electron.remote.systemPreferences.__fake===true`));
		const unfocused = { calls: await calls(), hasFocus: await p.eval(`document.hasFocus()`) };
		check('A9', 'unfocused start: no automatic prompt', unfocused.hasFocus ? null : unfocused.calls.length === 0, unfocused);
		await unlock();

		// N2: really unfocused (another window has the focus), then focused.
		await p.eval(`(()=>{const w=new electron.remote.BrowserWindow({width:300,height:200}); localStorage.setItem('ag-helper', String(w.id)); w.focus()})()`);
		await sleep(800);
		// Not a renderer reload: that gives the window the focus back. A plugin reload locks as a start does.
		const k0 = (await calls()).length;
		const since = async () => (await calls()).slice(k0);
		await replug();
		const away = { calls: (await since()).length, hasFocus: await p.eval(`document.hasFocus()`) };
		check('N2', 'control: the app window is really unfocused at start', !away.hasFocus, away);
		check('N2', 'unfocused start: locked, no automatic prompt', locked(await state()) && away.calls === 0, away);
		await p.eval(`electron.remote.getCurrentWindow().focus()`);
		await sleep(1000);
		check('N2', 'first focus: exactly one automatic prompt, from the focused window', (await since()).length === 1 && (await since())[0].focused, await since());
		await p.eval(`electron.remote.BrowserWindow.fromId(Number(localStorage.getItem('ag-helper'))).focus()`);
		await sleep(600);
		const lost = await p.eval(`document.hasFocus()`);
		await p.eval(`electron.remote.getCurrentWindow().focus()`);
		await sleep(800);
		check('N2', 'focus lost and regained: no second prompt', !lost && (await since()).length === 1, { hadFocusWhileAway: lost, calls: (await since()).length });
		await p.eval(`electron.remote.BrowserWindow.fromId(Number(localStorage.getItem('ag-helper'))).destroy(); localStorage.removeItem('ag-helper')`);
		await sleep(500);
		await unlock();
		await setFocus(true);
		await relockByReload();
		let c = await calls();
		let s = await state();
		check('A9', 'focused start: exactly one automatic prompt with non-empty reason', c.length === 1 && c[0].reason.length > 0, c);
		check('A9', 'rejected: stays locked, message, button enabled', locked(s) && s.status.includes('인증이 완료되지') && !s.buttons.some((b) => b.includes('disabled')), s);
		const where = () => p.eval(`document.activeElement.tagName+' '+(document.activeElement.closest('.bitjang')?document.activeElement.textContent:'(outside cover)')`);
		const at = await where();
		check('A9', 'after a rejected automatic prompt, keyboard focus is still in the cover', !at.includes('outside'), at);
		await p.eval(`window.dispatchEvent(new Event('focus'))`);
		await sleep(800);
		check('A9', 'no re-prompt on focus', (await calls()).length === 1);
		check('A9', 'inflight mark cleared after settle', (await p.eval(`app.loadLocalStorage('bitjang-inflight')`)) === null);
		await submit(p, PW);
		check('A9', 'password works after reject', open(await state()));

		await p.eval(`localStorage.setItem('ag-fake-mode','success')`);
		await reload();
		s = await state();
		check('A9', 'auto prompt success unlocks', open(s) && (await calls()).length === 1, s);

		await p.eval(`localStorage.setItem('ag-fake-mode','reject')`);
		await relockByReload();
		await p.eval(`localStorage.setItem('ag-fake-mode','success')`);
		const beforeEnter = await where();
		await p.key('Enter'); // focus is expected on the native button
		await sleep(800);
		check('A9', 'Enter on the focused native button authenticates (real key)', open(await state()), { calls: (await calls()).length, focusBefore: beforeEnter });

		await p.eval(`localStorage.setItem('ag-fake-mode','reject')`);
		await relockByReload();
		await p.eval(`localStorage.setItem('ag-fake-mode','success')`);
		await p.click(NATIVE);
		await sleep(800);
		check('A9', 'click on native button + success unlocks', open(await state()));

		await p.eval(`localStorage.setItem('ag-fake-mode','pending')`);
		await reload();
		s = await state();
		check('A9', 'pending: button disabled, password form alive', locked(s) && s.buttons.some((b) => b.includes('disabled')), s);
		check('A10', 'inflight mark exists while pending', (await p.eval(`app.loadLocalStorage('bitjang-inflight')`)) !== null);
		const mark = () => p.eval(`app.loadLocalStorage('bitjang-inflight')`);
		const pendingCalls = (await calls()).length;
		await submit(p, PW);
		check('A9', 'password unlocks while dialog pending', open(await state()));
		check('N3', 'password while the dialog is open keeps the inflight mark', (await mark()) !== null);
		await replug();
		s = await state();
		check('N3', 'reload with the dialog open: locked, checking, device button disabled', locked(s) && s.status === '확인 중…' && s.buttons.some((b) => b.includes('disabled')), s);
		check('N3', 'reload opens no second dialog', (await calls()).length === pendingCalls, (await calls()).length - pendingCalls);
		await p.eval(`window.__agPending.splice(0).forEach(x=>x.resolve())`);
		await sleep(600);
		check('N3', 'success of the taken-over dialog unlocks and clears the mark', open(await state()) && (await mark()) === null, await state());

		// Reload twice with no password entered, then the dialog is cancelled.
		await reload();
		const c0 = (await calls()).length;
		await replug();
		await replug();
		check('N3', 'two reloads while pending: still one dialog, one cover', (await calls()).length === c0 && locked(await state()), (await calls()).length - c0);
		await p.eval(`window.__agPending.splice(0).forEach(x=>x.reject(new Error('fake cancel')))`);
		await sleep(600);
		s = await state();
		check('N3', 'cancel of the taken-over dialog: locked, message, button enabled, mark cleared', locked(s) && s.status.includes('인증이 완료되지') && !s.buttons.some((b) => b.includes('disabled')) && (await mark()) === null, s);
		await p.click(NATIVE);
		await sleep(600);
		check('N3', 'after that the button opens a new dialog', (await calls()).length === c0 + 1 && (await p.eval(`window.__agPending.length`)) === 1, (await calls()).length - c0);
		await submit(p, PW);
		await p.eval(`window.__agPending.splice(0).forEach(x=>x.resolve())`);
		await sleep(600);
		check('N3', 'late success after password unlock: stays open, mark cleared', open(await state()) && (await mark()) === null);

		// The user starts on the password while the dialog is still open.
		await p.eval(`window.__agPending.splice(0); localStorage.setItem('ag-fake-mode','pending')`);
		await reload();
		await reveal();
		await p.click(PW_INPUT);
		await p.type('te');
		await p.eval(`window.__agPending.splice(0).forEach(x=>x.reject(new Error('fake cancel')))`);
		await sleep(500);
		const kept = await p.eval(`({type:document.activeElement.type, value:document.activeElement.value})`);
		check('A9', 'rejected while typing: focus and typed text stay in the password field', kept.type === 'password' && kept.value === 'te', kept);
		await unlock();
		await p.eval(`localStorage.setItem('ag-fake-mode','reject')`);
		await relockByReload();
		await p.click(NATIVE);
		await sleep(600);
		const afterClick = await p.eval(`document.activeElement.textContent`);
		await p.key('Enter');
		await sleep(600);
		check('A9', 'after a rejected click, focus is on the button and Enter asks again', afterClick.includes('Touch ID') && (await calls()).length === 3, { afterClick, calls: (await calls()).length });
		await unlock();

		// Simulate dying while the dialog is open.
		await p.eval(`app.saveLocalStorage('bitjang-inflight',{at:Date.now()}); localStorage.setItem('ag-fake-mode','reject'); true`);
		await relockByReload();
		check('A10', 'leftover inflight mark: zero automatic prompts', (await calls()).length === 0, await calls());
		await p.eval(`localStorage.setItem('ag-fake-mode','success')`);
		await p.click(NATIVE);
		await sleep(800);
		check('A10', 'button still works and clears the mark', open(await state()) && (await p.eval(`app.loadLocalStorage('bitjang-inflight')`)) === null);
		await p.eval(`localStorage.setItem('ag-fake-mode','reject')`);
		await relockByReload();
		check('A10', 'automatic prompt is back on the next start', (await calls()).length === 1);
		await unlock();
		await setFocus(false);
		// Swap the file back under the running renderer; A8 starts with the reload that killed it on the Mac.
		if (process.env.MAC_ORDER) installBuild('A');
	});

	if (process.env.CRASH_SWAP) return crashSwap();

	await section('A8', async () => {
		await reload();
		await unlock();
		await p.eval(`window.__old=1; setTimeout(()=>app.emulateMobile(true),0); true`);
		await p.waitFor(READY, 30_000);
		await sleep(1500);
		let s = await state();
		const env = await p.eval(`({mobile:document.body.classList.contains('is-mobile'), fake:window.electron.remote.systemPreferences.__fake})`);
		check('A8', 'mobile emulation: locked at start', env.mobile && locked(s), { env, s });
		check('A8', 'info: emulation keeps Platform.isDesktopApp, so the Touch ID button stays (not so on a phone)', null, s.buttons);
		check('A8', 'mobile start leak monitor', (await p.eval(`__agMon.leaks.length`)) === 0, await p.eval(`__agMon.leaks`));
		await p.screenshot('lock-mobile-emulation.png');
		await unlock();
		await p.eval(`(async()=>{await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('sentinel.md'),{state:{mode:'source'}}); app.workspace.leftSplit.collapse?.(); app.workspace.activeEditor.editor.setCursor({line:2,ch:5}); app.workspace.activeEditor.editor.focus()})()`);
		await sleep(800);
		await p.eval(`window.__realNow=Date.now; window.__skew=0; Date.now=()=>__realNow()+__skew; window.__vis='visible'; Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>__vis}); true`);
		const vis = async (v, skew = 0) => {
			await p.eval(`__skew+=${skew}; __vis='${v}'; document.dispatchEvent(new Event('visibilitychange')); true`);
			await sleep(200);
		};
		const cursor = () => p.eval(`JSON.stringify([app.workspace.activeEditor?.editor.getCursor(), document.activeElement.className])`);
		const before = await cursor();
		await vis('hidden');
		s = await state();
		check('A8', 'hidden: opaque shade, no form, no inert', s.covers === 1 && s.forms === 0 && s.opaque && s.inert === 0, s);
		await vis('hidden');
		check('A8', 'repeated hidden does not stack shades', (await state()).covers === 1);
		await vis('visible', 10_000);
		s = await state();
		check('A8', 'back after 10 s: shade gone, cursor and focus kept', s.covers === 0 && s.inert === 0 && (await cursor()) === before, { before, after: await cursor() });
		await vis('hidden');
		await vis('visible', 40_000);
		s = await state();
		check('A8', 'back after 40 s: still unlocked (design constant is 60 s, not E2 30 s)', s.covers === 0, s);
		await vis('hidden');
		await vis('visible', 61_000);
		s = await state();
		check('A8', 'back after 61 s: password required, shade removed', locked(s), s);
		await p.type('zz');
		check('A8', 'typing after relock does not reach the editor', (await p.eval(`app.workspace.activeEditor?.editor.getValue() ?? ''`)).includes('zz') === false);
		await vis('hidden');
		await vis('visible', 90_000);
		check('A8', 'hidden/visible while locked changes nothing', locked(await state()));
		await submit(p, PW);
		check('A8', 'unlock after relock', open(await state()));
		await vis('hidden');
		await vis('visible', 61_000);
		check('A8', 'relocks a second time', locked(await state()));
		await submit(p, PW);
		// A modal (e.g. 1.13 mobile settings) open at relock time.
		await p.eval(`app.setting.open(); true`);
		await sleep(800);
		await vis('hidden');
		await vis('visible', 61_000);
		const m = await p.eval(`(()=>{const e=document.querySelector('.modal.mod-settings')?.closest('.modal-container'); return e&&{inert:!!e.closest('[inert]'), coverOnTop:!!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('.bitjang')}})()`);
		check('A8', 'settings modal open at relock is inert under the cover', !m || (m.inert && m.coverOnTop), m);
		await submit(p, PW);
		const fire = async (type, skew = 0) => {
			await p.eval(`__skew+=${skew}; window.dispatchEvent(new Event('${type}')); true`);
			await sleep(200);
		};
		await fire('pagehide');
		s = await state();
		check('A8', 'pagehide alone shades', s.covers === 1 && s.forms === 0 && s.opaque && s.inert === 0, s);
		await fire('pageshow', 10_000);
		check('A8', 'pageshow after 10 s removes the shade', (await state()).covers === 0);
		await fire('pagehide');
		await fire('pageshow', 61_000);
		check('A8', 'pageshow after 61 s locks', locked(await state()));
		await submit(p, PW);
		await vis('hidden');
		await vis('visible', -5_000);
		check('A8', 'clock moved backwards while hidden: locks', locked(await state()), await state());
		await submit(p, PW);
		await p.eval(`app.setting.close(); window.__old=1; setTimeout(()=>app.emulateMobile(false),0); true`);
		await p.waitFor(READY, 30_000);
		await sleep(1500);
		await unlock();
	});

	await section('I18N', async () => {
		await unlock();
		await writeData(PW);
		await p.eval(`localStorage.setItem('ag-fake-mode','reject')`);
		await relockByReload();
		const cover = () => p.eval(`(()=>{const r=document.querySelector('.bitjang'); const panel=r?.querySelector('.bitjang-panel'); const h=r?.querySelector('h2');
 const paras=[...(r?.querySelectorAll('details p')??[])].map(e=>e.textContent);
 return {title:h?.textContent, role:panel?.getAttribute('role'), modal:panel?.getAttribute('aria-modal'), labelled:!!h&&document.getElementById(panel?.getAttribute('aria-labelledby'))===h,
 summary:r?.querySelector('summary')?.textContent, paras, text:r?.innerText??'', buttons:[...(r?.querySelectorAll('button')??[])].map(e=>e.textContent),
 label:r?.querySelector('input[type=password]')?.getAttribute('aria-label')}})()`);
		let c = await cover();
		check('I18N', `${LANG}: cover is in the app language`, LANG !== 'ko' || (c.title === '잠겨 있습니다' && c.summary === '비밀번호를 잊었다면' && c.label === '비밀번호'), c);
		check('I18N', 'cover is a modal dialog named by its title', c.role === 'dialog' && c.modal === 'true' && c.labelled, c);
		check('I18N', 'forgot help: biometric path, plugin folder, quit Obsidian, and the warning about every device', c.paras.length === 4 && c.paras[2].includes('.obsidian/plugins/bitjang') && c.paras[2].includes('Obsidian') && c.paras[3].includes('data.json') && c.paras[0].includes('Touch ID'), c.paras);
		await submit(p, 'wrong-password');
		const err = await p.eval(`(()=>{const e=document.querySelector('.bitjang-status'); const cs=getComputedStyle(e); return {cls:e.className, weight:Number(cs.fontWeight), color:cs.color, muted:getComputedStyle(document.body).getPropertyValue('--text-muted')}})()`);
		check('I18N', 'wrong password message is styled as an error (class, bold)', err.cls.includes('bitjang-error') && err.weight >= 600, err);
		await p.screenshot('i18n-ko-wrong-password.png');
		await p.eval(`localStorage.setItem('language','en'); true`);
		await relockByReload();
		c = await cover();
		check('I18N', 'English: cover texts', c.title === 'Locked' && c.summary === 'Forgot your password?' && c.label === 'Password' && c.buttons.some((b) => b.startsWith('Unlock with Touch ID')) && c.buttons.includes('Use password'), c);
		check('I18N', 'English: no Hangul on the cover', !/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/.test(c.text), c.text);
		await submit(p, 'wrong-password');
		check('I18N', 'English: wrong password message', (await state()).status === 'Incorrect password.', await state());
		await p.screenshot('i18n-en-wrong-password.png');
		await p.eval(`localStorage.setItem('language','fr-FR'); true`);
		await relockByReload();
		check('I18N', 'a language without translation falls back to English', (await cover()).title === 'Locked', await cover());
		await p.eval(`localStorage.setItem('language',${JSON.stringify(LANG)}); true`);
		await relockByReload();
		check('I18N', `back to ${LANG}`, (await cover()).title === (LANG === 'ko' ? '잠겨 있습니다' : 'Locked'), await cover());
		await unlock();
		await writeData(PW);

		// Touch ID turned off on this computer: no button, and no help that points to it.
		const plugin = `app.plugins.plugins['bitjang']`;
		const advice = `(()=>{const r=document.querySelector('.bitjang'); const q=r?.querySelector('details p'); return {hidden:q?.hidden ?? null, buttons:[...(r?.querySelectorAll('button')??[])].filter(b=>!b.hidden&&b.textContent).map(b=>b.textContent)}})()`;
		// Read the file written above first: a password that changes during the check refuses the switch.
		await relockByReload();
		await unlock();
		const off = await p.eval(`${plugin}.setDeviceAuthSwitch(false, ${JSON.stringify(PW)}).then(r => 'proof' in r || r.error)`);
		await relockByReload();
		const a = await p.eval(advice);
		check('I18N', 'device switch off, after a reload: no Touch ID button and its forgot-help line is hidden', off === true && a.hidden === true && !a.buttons.some((b) => b.includes('Touch ID')), { off, a });
		await unlock();
		await p.eval(`${plugin}.setDeviceAuthSwitch(true, ${JSON.stringify(PW)}).then(() => true)`);
		await relockByReload();
		const b = await p.eval(advice);
		check('I18N', 'device switch on again: the button and the line are back', b.hidden === false && b.buttons.some((x) => x.includes('Touch ID')), b);
		await unlock();
	});

	await section('DATA', async () => {
		const plugin = `app.plugins.plugins['bitjang']`;
		const pw = hashPassword(PW);
		const put = (obj) => fs.writeFileSync(dataFile('A'), JSON.stringify(obj));
		await unlock();
		// 1) A file of this version with a key this version does not know: saving keeps it.
		put({ v: 1, password: pw, autoLockMinutes: 10, future: { a: [1, 2] } });
		await reload();
		await unlock();
		const r1 = await p.eval(`${plugin}.setAutoLockMinutes(15)`);
		const f1 = JSON.parse(readData());
		check('DATA', 'save keeps unknown keys and writes v', r1 === 'ok' && f1.v === 1 && f1.autoLockMinutes === 15 && f1.password === pw && JSON.stringify(f1.future) === '{"a":[1,2]}', { r1, f1: { ...f1, password: '...' } });
		// 2) The file written before versions existed.
		put({ password: pw, autoLockMinutes: 10 });
		await reload();
		await unlock();
		const r2 = await p.eval(`${plugin}.setAutoLockMinutes(5)`);
		const f2 = JSON.parse(readData());
		check('DATA', 'a file without v is read as version 1 and gets v on the next save', r2 === 'ok' && f2.v === 1 && f2.autoLockMinutes === 5 && f2.password === pw, { r2, v: f2.v });
		// 3) A newer file: still locks with the password it has, and is never overwritten.
		const newer = JSON.stringify({ v: 2, password: pw, autoLockMinutes: 10, theme: 'x' });
		fs.writeFileSync(dataFile('A'), newer);
		await reload();
		const s = await state();
		const n = await notices();
		check('DATA', 'newer data.json with a readable password: still locked at start', locked(s), s);
		check('DATA', 'a visible notice tells to update the plugin', n.some((t) => t.includes('더 새 버전')), n);
		await submit(p, PW);
		check('DATA', 'and the password still opens', open(await state()));
		const r3 = await p.eval(`Promise.all([${plugin}.setAutoLockMinutes(15), ${setPw('another-pass-1')}])`);
		check('DATA', 'saving over a newer file is refused', JSON.stringify(r3) === '["newer","newer"]' && readData() === newer, { r3, same: readData() === newer });
		check('DATA', 'the plugin reports the newer file', await p.eval(`${plugin}.dataIsNewer`));
		await writeData(PW);
		await reload();
		await unlock();
	});

	// A `password` that is there but cannot be read keeps the lock on.
	await section('D1', async () => {
		const plugin = `app.plugins.plugins['bitjang']`;
		const pw = hashPassword(PW);
		const put = (obj) => fs.writeFileSync(dataFile('A'), JSON.stringify(obj));
		const view = () => p.eval(`(()=>{const shown=(e)=>!!e&&!e.hidden&&getComputedStyle(e).display!=='none'; const q=(s)=>document.querySelector(s);
 return {recovery:shown(q('.bitjang-recovery')), text:q('.bitjang-recovery')?.innerText??'', form:shown(q('.bitjang form')), toggle:shown(q('.bitjang-toggle')), help:shown(q('.bitjang details')), native:!!q('.bitjang button.mod-cta[type=button]'), status:q('.bitjang-status')?.textContent??'', lockOn:${plugin}.lockOn, unreadable:${plugin}.data.passwordUnreadable}})()`);
		// JSON.stringify, with the characters that could break out of generated code escaped too.
		const jsString = (v) => JSON.stringify(v).replace(/[<>/\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
		const forceSubmit = async (value) => {
			// The form is hidden, so no one can type: push the value through anyway.
			await p.eval(`(()=>{const i=document.querySelector('.bitjang input[type=password]'); i.value=${jsString(value)}; document.querySelector('.bitjang form').requestSubmit(); return true})()`);
			await sleep(1500);
		};
		await unlock();
		await p.eval(`localStorage.setItem('ag-platform','linux'); localStorage.setItem('ag-fake-mode','reject'); true`);
		const bad = [
			['unknown format', { v: 2, password: 'argon2id$19$AAAA$AAAA' }],
			['bad record', { password: 'abc' }],
			['empty string', { password: '' }],
			['object', { password: { alg: 'x' } }],
			['number', { password: 1 }],
			// A newer layout without a password this version can read is not "no password".
			['newer file, no password key', { v: 2 }],
			['newer file, password elsewhere', { v: 2, auth: { h: 'x' } }],
		];
		for (const [name, obj] of bad) {
			put(obj);
			await reload();
			const s = await state();
			const v = await view();
			const n = await notices();
			check('D1', `${name}: still locked at start, cover opaque`, locked(s) && v.lockOn && v.unreadable, { s, v: { ...v, text: '' } });
			check('D1', `${name}: the cover says why and how to get back in (data.json, folder, update), no password form, toggle or forgot-help`, v.recovery && !v.form && !v.toggle && !v.help && v.text.includes('data.json') && v.text.includes('.obsidian/plugins/bitjang') && v.text.includes('업데이트'), v);
			check('D1', `${name}: a notice says the lock stays on`, n.some((t) => t.includes('읽을 수 없어 잠금을 유지')), n);
			if (name === 'unknown format') await p.screenshot('d1-recovery.png');
			for (const guess of [PW, 'argon2id$19$AAAA$AAAA', 'abc', 'x']) {
				await forceSubmit(guess);
				if (!locked(await state())) break;
			}
			check('D1', `${name}: no password opens it (forced through the hidden form)`, locked(await state()), await state());
		}

		// Absent and null still mean "no password": nothing locks, as before.
		for (const [name, obj] of [['empty object', {}], ['null', { password: null }], ['only v', { v: 1, autoLockMinutes: 5 }]]) {
			put(obj);
			await reload();
			const v = await view();
			check('D1', `${name}: no lock (unchanged)`, open(await state()) && !v.lockOn && !v.unreadable, v);
		}

		// Sync while locked: a file with a readable password replaces it, an unreadable one never opens.
		put({ password: pw });
		await reload();
		put({ v: 2, password: 'argon2id$19$AAAA$AAAA' });
		await p.eval(`${plugin}.onExternalSettingsChange()`);
		await sleep(500);
		let v = await view();
		check('D1', 'Sync: an unreadable file arriving while locked keeps it locked and shows the recovery help', locked(await state()) && v.recovery && !v.form && v.unreadable, { v: { ...v, text: '' } });
		await forceSubmit(PW);
		check('D1', 'Sync: the old password no longer opens it (nothing to compare)', locked(await state()), await state());
		put({ password: pw });
		await p.eval(`${plugin}.onExternalSettingsChange()`);
		await sleep(500);
		v = await view();
		check('D1', 'Sync: a readable file arriving later brings the password form back, still locked', locked(await state()) && !v.recovery && v.form && !v.unreadable, { v: { ...v, text: '' } });
		await submit(p, PW);
		check('D1', 'and the password opens', open(await state()));

		// Sync while unlocked with the lock on: not unlocked-and-forgotten, the lock stays on.
		put({ v: 2, password: 'argon2id$19$AAAA$AAAA' });
		await p.eval(`${plugin}.onExternalSettingsChange()`);
		await sleep(500);
		v = await view();
		check('D1', 'Sync while unlocked: stays open for now, but the lock is on and the next lock cannot be opened with a password', open(await state()) && v.lockOn && v.unreadable, v);
		await p.eval(`app.commands.executeCommandById('bitjang:lock-now')`);
		await sleep(500);
		v = await view();
		check('D1', 'Lock now works and shows the recovery help', locked(await state()) && v.recovery && !v.form, { v: { ...v, text: '' } });

		// Device authentication is the one way in (here the fake Touch ID of the harness).
		await p.eval(`localStorage.removeItem('ag-platform'); true`);
		await reload();
		v = await view();
		check('D1', 'with device authentication: its button is there, the password parts are not', locked(await state()) && v.native && v.recovery && !v.form && !v.toggle, { v: { ...v, text: '' } });
		const before = (await calls()).length;
		await p.click(NATIVE);
		await sleep(900);
		check('D1', 'device authentication refused: stays locked', locked(await state()) && (await calls()).length === before + 1, await state());
		await p.eval(`localStorage.setItem('ag-fake-mode','success'); true`);
		await p.click(NATIVE);
		await sleep(900);
		check('D1', 'device authentication accepted: opens', open(await state()), await state());
		await p.eval(`localStorage.setItem('ag-fake-mode','reject'); true`);

		// Settings while unreadable: other changes keep the stored value; a new password recovers.
		const file0 = readData();
		const r1 = await p.eval(`${plugin}.setAutoLockMinutes(5)`);
		check('D1', 'unreadable password in a newer file: another setting is refused, file untouched', r1 === 'newer' && readData() === file0, { r1 });
		put({ v: 1, password: 'argon2id$19$AAAA$AAAA', autoLockMinutes: 10 });
		await p.eval(`${plugin}.onExternalSettingsChange()`);
		const r2 = await p.eval(`${plugin}.setAutoLockMinutes(5)`);
		const f2 = JSON.parse(readData());
		check('D1', 'same version, unreadable: another setting saves and the password value is untouched', r2 === 'ok' && f2.password === 'argon2id$19$AAAA$AAAA' && f2.autoLockMinutes === 5 && f2.v === 1, { r2, f2 });
		const r3 = await p.eval(setPw('recovered-pw-1'));
		const f3 = JSON.parse(readData());
		v = await view();
		check('D1', 'a new backup password replaces it and clears the flag', r3 === 'ok' && /^pbkdf2-sha256\$/.test(f3.password) && !v.unreadable && v.lockOn, { r3, unreadable: v.unreadable });
		// A newer file is never overwritten, not even to recover.
		put({ v: 2, password: 'argon2id$19$AAAA$AAAA', theme: 'x' });
		const newer = readData();
		await p.eval(`${plugin}.onExternalSettingsChange()`);
		const r4 = await p.eval(`Promise.all([${setPw('another-pass-1')}, ${plugin}.setAutoLockMinutes(15)])`);
		check('D1', 'a newer unreadable file is not overwritten', JSON.stringify(r4) === '["newer","newer"]' && readData() === newer, r4);
		// Overlapping saves, and a password that arrived by Sync before this device knew of it.
		const keep = hashPassword('kept-on-disk-1');
		put({ v: 1, password: pw, autoLockMinutes: 10, relockGraceSeconds: 60 });
		await p.eval(`${plugin}.onExternalSettingsChange()`);
		await sleep(300);
		put({ v: 1, password: keep, autoLockMinutes: 10, relockGraceSeconds: 60 });
		const r5 = await p.eval(`Promise.all([${plugin}.setAutoLockMinutes(30), ${plugin}.setRelockGraceSeconds(15)])`);
		const f5 = JSON.parse(readData());
		check('D1', 'two overlapping setting saves both land, and the password another device brought is not put back to the old one', JSON.stringify(r5) === '["ok","ok"]' && f5.password === keep && f5.autoLockMinutes === 30 && f5.relockGraceSeconds === 15, { r5, f5: { ...f5, password: f5.password === keep } });
		await p.eval(`localStorage.setItem('ag-fake-mode','reject'); true`);
		await writeData(PW);
		await reload();
		await unlock();
	});

	// Wrong passwords: 4 free, then a wait that a reload does not clear.
	await section('DELAY', async () => {
		await unlock();
		await writeData(PW);
		await relockByReload();
		for (let i = 0; i < 5; i++) await submit(p, 'wrong-password');
		let s = await state();
		check('DELAY', '5th wrong password starts a wait', locked(s) && s.status.includes('초 뒤에'), s);
		await submit(p, PW);
		check('DELAY', 'the right password is not taken during the wait', locked(await state()), await state());
		await reload();
		await submit(p, PW);
		check('DELAY', 'a restart does not clear the wait', locked(await state()), await state());
		await sleep(31_000);
		await submit(p, PW);
		check('DELAY', 'after the wait the password opens', open(await state()), await state());
		check('DELAY', 'and the count is cleared', (await p.eval(`app.loadLocalStorage('bitjang-attempts')`)) === null);
	});

	await section('FEATURES', async () => {
		const plugin = `app.plugins.plugins['bitjang']`;
		const label = LANG === 'ko' ? '지금 잠그기' : 'Lock now';
		const ribbon = `document.querySelector('.side-dock-ribbon-action[aria-label="${label}"]')`;
		const json = () => JSON.parse(readData());
		await writeData(PW);
		await reload();
		await unlock();

		// Ribbon icon = the command.
		check('RIBBON', 'the ribbon has a lock icon with the translated tooltip', await p.eval(`!!${ribbon} && !!${ribbon}.querySelector('svg.lucide-lock')`), await p.eval(`[...document.querySelectorAll('.side-dock-ribbon-action')].map(e=>e.getAttribute('aria-label'))`));
		await p.click(ribbon);
		await sleep(600);
		check('RIBBON', 'clicking it locks now', locked(await state()), await state());
		await unlock();
		await writeData(null);
		await reload();
		await p.eval(`document.querySelectorAll('.notice').forEach(n=>n.remove())`);
		await p.click(ribbon);
		await sleep(600);
		check('RIBBON', 'without a password it only says to set one (same as the command)', open(await state()) && (await notices()).some((t) => t.includes('예비 비밀번호를 먼저')), await notices());
		await writeData(PW);
		await reload();
		await unlock();

		// Mobile relock grace (the handlers run here by hand: the harness has no phone).
		const away = async (ms, helper = '') => {
			await p.eval(`(()=>{const pl=${plugin}; ${helper} pl.hiddenAt=Date.now()-${ms}; pl.onForeground(); return true})()`);
			await sleep(300);
		};
		check('GRACE', 'a file without the key reads as 60 s (nothing changes for existing users)', (await p.eval(`${plugin}.times.relockGraceSeconds`)) === 60 && !('relockGraceSeconds' in json()), json());
		await away(50_000);
		check('GRACE', 'default 60 s: away 50 s does not relock', open(await state()), await state());
		await away(61_000);
		check('GRACE', 'default 60 s: away 61 s relocks', locked(await state()), await state());
		await unlock();
		const r = await p.eval(`${plugin}.setRelockGraceSeconds(15)`);
		check('GRACE', 'the choice is saved in data.json next to the other keys', r === 'ok' && json().relockGraceSeconds === 15 && json().autoLockMinutes === 10 && json().v === 1 && /^pbkdf2/.test(json().password), json());
		await away(10_000);
		check('GRACE', '15 s: away 10 s stays open', open(await state()), await state());
		await away(16_000);
		check('GRACE', '15 s: away 16 s relocks', locked(await state()), await state());
		await unlock();
		await p.eval(`${plugin}.setRelockGraceSeconds(0)`);
		await away(50);
		check('GRACE', 'immediately: even a short absence relocks', locked(await state()), await state());
		await unlock();
		const dialog = (pending, held = false) => `pl.helper = { setupOpen: true, roundTrip: { hasPending: () => ${pending} }, holdsLock: () => ${held}, closeSetup() { globalThis.__closedSetup = true; } };`;
		await away(30_000, dialog(true));
		check('GRACE', 'immediately, but the connect dialog is open with its call pending, away 30 s: no relock (the flow is not cut off), idle clock restarted', open(await state()) && (await p.eval(`Date.now() - ${plugin}.lastInput < 2000`)), await state());
		await p.eval(`${plugin}.lastInput = Date.now() - 600_000; true`);
		await away(100_000, dialog(true));
		check('GRACE', 'the dialog is open and its call pending but the absence was 100 s: relocks as usual, dialog closed, idle clock not restarted', locked(await state()) && (await p.eval(`globalThis.__closedSetup === true && Date.now() - ${plugin}.lastInput > 500_000`)), await state());
		await unlock();
		await p.eval(`globalThis.__closedSetup = false; true`);
		await away(600_000, dialog(true));
		check('GRACE', 'a 10 minute absence with the dialog open relocks', locked(await state()), await state());
		await unlock();
		await away(10_000, dialog(false));
		check('GRACE', 'the dialog is open but no call is pending: relocks (grace 0)', locked(await state()), await state());
		await unlock();
		await away(10_000, dialog(false, true));
		check('GRACE', 'immediately, the connect dialog holds the lock: no relock', open(await state()), await state());
		await p.eval(`${plugin}.setAutoLockMinutes(1); ${plugin}.lastInput = Date.now() - 600_000; ${plugin}.checkIdle(); true`);
		check('GRACE', 'nor an idle lock while it holds', open(await state()), await state());
		await p.eval(`${plugin}.helper.holdsLock = () => false; ${plugin}.checkIdle(); true`);
		check('GRACE', 'the idle lock applies once the hold is over', locked(await state()), await state());
		await p.eval(`${plugin}.setAutoLockMinutes(10)`);
		await unlock();
		await p.eval(`${plugin}.helper = null; true`);
		await away(100);
		check('GRACE', 'dialog closed: relocks again', locked(await state()), await state());
		await unlock();

		// "Unlock and reconnect" (phones), with a stand-in for the helper.
		const voided = `${plugin}.screen.setNative({ label: 'helper', authenticate: async () => 'denied', cancel() {}, cancelEndsPrompt: true, openPasswordOnFailure: true, reconnect: { offered: () => true, run: () => { globalThis.__reconnects++ } } }); ${plugin}.screen.runNative(window)`;
		const button = `document.querySelector('.bitjang-reconnect')`;
		const offer = async () => {
			await p.eval(`globalThis.__reconnects ??= 0; ${plugin}.screen.lock(); ${voided}; true`);
			await sleep(300);
		};
		const count = () => p.eval(`globalThis.__reconnects`);
		await offer();
		check('RECONNECT', 'after a void key the button and its note are shown', await p.eval(`${button}.offsetHeight > 0 && document.querySelector('.bitjang-reconnect-note').offsetHeight > 0`), await state());
		await p.click(PW_INPUT);
		await p.type(PW);
		await p.key('Enter');
		await sleep(2000);
		check('RECONNECT', 'Enter only unlocks', open(await state()) && (await count()) === 0, await count());
		await offer();
		await p.click(PW_INPUT);
		await p.type('wrong password');
		await p.click(button);
		await sleep(2000);
		check('RECONNECT', 'a wrong password neither unlocks nor connects', locked(await state()) && (await count()) === 0, await count());
		await p.click(PW_INPUT);
		await p.type(PW);
		await p.click(button);
		await sleep(2000);
		check('RECONNECT', 'the button unlocks and then connects, once', open(await state()) && (await count()) === 1, await count());
		await p.eval(`${plugin}.screen.setNative(null); true`);
		await p.eval(`${plugin}.setRelockGraceSeconds(300)`);
		await away(120_000);
		check('GRACE', '5 min: away 2 min stays open', open(await state()), await state());
		await away(301_000);
		check('GRACE', '5 min: away 5 min relocks', locked(await state()), await state());
		await unlock();
		await p.eval(`${plugin}.setRelockGraceSeconds(-1)`);
		await p.eval(`${plugin}.setAutoLockMinutes(0)`);
		await away(60 * 60_000);
		check('GRACE', 'off, with auto lock off: an hour away does not relock', open(await state()), await state());
		await p.eval(`${plugin}.setAutoLockMinutes(10)`);
		await p.eval(`${plugin}.setRelockGraceSeconds(60)`);

		// Per-device values.
		await p.eval(`${plugin}.setDeviceTimes({ enabled: true, autoLockMinutes: 1, relockGraceSeconds: 15 })`);
		const times = await p.eval(`${plugin}.times`);
		check('DEVICE', 'with the switch on, this device uses its own values', times.autoLockMinutes === 1 && times.relockGraceSeconds === 15, times);
		check('DEVICE', 'they are stored in the vault-independent local storage, not in data.json', JSON.stringify(await p.eval(`app.loadLocalStorage('bitjang-device-times')`)) === '{"enabled":true,"autoLockMinutes":1,"relockGraceSeconds":15}' && json().autoLockMinutes === 10 && json().relockGraceSeconds === 60 && !readData().includes('enabled'), json());
		await p.eval(`${plugin}.lastInput = Date.now() - 61_000; ${plugin}.checkIdle()`);
		check('DEVICE', 'the device value 1 min locks after 61 s idle (synced value is 10 min)', locked(await state()), await state());
		await unlock();
		await reload();
		check('DEVICE', 'they survive a restart', JSON.stringify(await p.eval(`${plugin}.times`)) === '{"autoLockMinutes":1,"relockGraceSeconds":15}', await p.eval(`${plugin}.times`));
		await unlock();
		await away(20_000);
		check('DEVICE', 'and the device relock time applies (15 s)', locked(await state()), await state());
		await unlock();
		fs.writeFileSync(dataFile('A'), JSON.stringify({ v: 1, password: hashPassword(PW), autoLockMinutes: 30, relockGraceSeconds: 300 }));
		await p.eval(`${plugin}.onExternalSettingsChange()`);
		await sleep(300);
		check('DEVICE', 'Sync brings new synced values: the data follows, this device keeps its own', (await p.eval(`${plugin}.data.autoLockMinutes`)) === 30 && (await p.eval(`${plugin}.times.autoLockMinutes`)) === 1, await p.eval(`({data:${plugin}.data.autoLockMinutes, times:${plugin}.times})`));
		await p.eval(`${plugin}.setDeviceTimes({ ...${plugin}.deviceTimes, enabled: false })`);
		check('DEVICE', 'switch off: back to the synced values', JSON.stringify(await p.eval(`${plugin}.times`)) === '{"autoLockMinutes":30,"relockGraceSeconds":300}', await p.eval(`${plugin}.times`));
		await p.eval(`${plugin}.lastInput = Date.now() - 61_000; ${plugin}.checkIdle()`);
		check('DEVICE', 'switch off: 61 s idle no longer locks', open(await state()), await state());
		await writeData(PW);
		await p.eval(`${plugin}.onExternalSettingsChange()`);

		// The settings screen: names, what syncs, and the controls work.
		await p.eval(`app.setting.open(); app.setting.openTabById('bitjang'); true`);
		await sleep(1500);
		const [win] = await o.extras();
		const sp = win ?? p;
		const text = await sp.eval(`document.body.innerText`);
		const names = LANG === 'ko' ? ['이 기기에서만 다른 값 사용', '자동 잠금', '앱을 떠났다 돌아오면 다시 잠금'] : ['Use different values on this device', 'Auto lock', 'Lock again after leaving the app'];
		check('SETTINGS2', 'the new settings are listed, with what is synced and what is not', names.every((n) => text.includes(n)) && text.includes('data.json') && (LANG !== 'ko' || (text.includes('동기화되지 않습니다') && text.includes('휴대폰이나 태블릿'))), text.slice(0, 600));
		check('SETTINGS2', 'the Linux fingerprint switch is not listed off Linux', !text.includes('fprintd'), text.slice(0, 200));
		const row = (name) => `[...document.querySelectorAll('.setting-item')].find(e=>e.querySelector('.setting-item-name')?.textContent.startsWith('${name}'))`;
		const rowTest = await sp.eval(`!!(${row(names[0])})`);
		check('SETTINGS2', 'rows can be found for the UI test', rowTest, rowTest);
		if (rowTest) {
			await sp.click(`${row(names[0])}.querySelector('.checkbox-container')`);
			await sleep(800);
			check('SETTINGS2', 'clicking the switch turns the device values on, starting from the values that applied', (await p.eval(`${plugin}.deviceTimes.enabled`)) === true && (await p.eval(`${plugin}.times.autoLockMinutes`)) === 10, await p.eval(`({dt:${plugin}.deviceTimes, t:${plugin}.times})`));
			await sp.eval(`(()=>{const s=(${row(names[1])}).querySelector('select'); s.value='5'; s.dispatchEvent(new Event('change',{bubbles:true})); return true})()`);
			await sleep(800);
			check('SETTINGS2', 'with the switch on, the auto lock choice goes to this device only', (await p.eval(`${plugin}.deviceTimes.autoLockMinutes`)) === 5 && !('autoLockMinutes' in json()), { dt: await p.eval(`${plugin}.deviceTimes`), file: json() });
			await sp.click(`${row(names[0])}.querySelector('.checkbox-container')`);
			await sleep(800);
			await sp.eval(`(()=>{const s=(${row(names[1])}).querySelector('select'); s.value='15'; s.dispatchEvent(new Event('change',{bubbles:true})); return true})()`);
			await sleep(1200);
			check('SETTINGS2', 'with the switch off, the choice is the synced one (data.json)', (await p.eval(`${plugin}.deviceTimes.enabled`)) === false && json().autoLockMinutes === 15 && (await p.eval(`${plugin}.deviceTimes.autoLockMinutes`)) === 5, { dt: await p.eval(`${plugin}.deviceTimes`), file: json() });
			await sp.eval(`(()=>{const s=(${row(names[2])}).querySelector('select'); s.value='30'; s.dispatchEvent(new Event('change',{bubbles:true})); return true})()`);
			await sleep(1200);
			check('SETTINGS2', 'the relock choice is saved too', json().relockGraceSeconds === 30, json());
			await sp.screenshot('settings-new.png');
		}
		await p.eval(`app.setting.close(); true`);
		await sleep(1500);
		await p.eval(`${plugin}.setDeviceTimes({ enabled: false, autoLockMinutes: 10, relockGraceSeconds: 60 }); true`);
		await writeData(PW);
		await reload();
		await unlock();
	});

	// Experimental Linux fingerprint. A fake program stands in for fprintd-verify:
	// nothing here says anything about real hardware. provision.sh installs root-owned
	// /usr/bin/fprintd-verify and -list, which run /tmp/ag-fprintd-*, written (or removed) per case.
	await section('LINUX', async () => {
		const plugin = `app.plugins.plugins['bitjang']`;
		const fp = '/tmp/ag-fprintd-verify';
		const ran = '/tmp/ag-fp-ran';
		const env = '/tmp/ag-fp-env';
		const program = (body, mode = 0o755) => {
			fs.writeFileSync(fp, `#!/bin/sh\ntouch ${ran}\nenv > ${env}\n${body}\n`);
			fs.chmodSync(fp, mode);
		};
		const gone = () => fs.rmSync(fp, { force: true });
		const listing = (body) => {
			fs.writeFileSync('/tmp/ag-fprintd-list', `#!/bin/sh\n${body}\n`);
			fs.chmodSync('/tmp/ag-fprintd-list', 0o755);
		};
		const enrolled = () => listing('echo " - #0: right-index-finger"; exit 0');
		enrolled();
		const view = () => p.eval(`(()=>{const q=(s)=>document.querySelector(s); const f=q('.bitjang form'); const n=q('.bitjang button.mod-cta[type=button]');
 return {button:n?.textContent??null, disabled:n?.disabled??null, form:!!f&&!f.hidden&&getComputedStyle(f).display!=='none', status:q('.bitjang-status')?.textContent??'', err:q('.bitjang-status')?.classList.contains('bitjang-error')??null}})()`);
		const procs = (pattern) => spawnSync('pgrep', ['-f', pattern]).stdout.toString().trim();
		const scenario = async (name, body, { mode, wait = 2500 } = {}) => {
			fs.rmSync(ran, { force: true });
			fs.rmSync(env, { force: true });
			if (body === null) gone();
			else program(body, mode);
			await reload();
			await sleep(wait);
			// The automatic call needs a focused window; if it did not happen, press the button.
			if (!fs.existsSync(ran) && body !== null && (await state()).covers === 1) {
				await p.click(NATIVE).catch(() => undefined);
				await sleep(wait);
			}
			return { s: await state(), v: await view() };
		};
		await writeData(PW);
		await unlock();

		// Off the Linux path (the harness's macOS simulation): the switch is not offered.
		await p.eval(`app.setting.open(); app.setting.openTabById('bitjang'); true`);
		await sleep(1500);
		let [win] = await o.extras();
		let text = await (win ?? p).eval(`document.body.innerText`);
		check('LINUX', 'macOS/Windows: no Linux fingerprint switch in settings', !text.includes('fprintd') && !text.includes('Linux 지문'), text.slice(0, 200));
		await p.eval(`app.setting.close(); true`);
		await sleep(1000);

		await p.eval(`localStorage.setItem('ag-platform','linux'); true`);
		program('echo "Verify result: verify-match (done)"; exit 0');
		await p.eval(`${plugin}.setLinuxFingerprint(false); true`);
		await relockByReload();
		check('LINUX', 'switched off: real Linux shows no fingerprint button and never starts the program', (await view()).button === null && !fs.existsSync(ran), { v: await view(), ran: fs.existsSync(ran) });
		await submit(p, PW);
		await p.eval(`app.saveLocalStorage('bitjang-linux-fingerprint', null); true`);
		await reload();
		check('LINUX', 'nothing stored: on by default', (await p.eval(`${plugin}.linuxFingerprint`)) === true, null);
		await sleep(2500);
		if ((await state()).covers === 1) await submit(p, PW);
		await p.eval(`${plugin}.setLinuxFingerprint(false); true`);
		await p.eval(`app.setting.open(); app.setting.openTabById('bitjang'); true`);
		await sleep(1500);
		[win] = await o.extras();
		text = await (win ?? p).eval(`document.body.innerText`);
		check('LINUX', 'Linux: the switch is listed with the experimental / untested wording', text.includes(LANG === 'ko' ? '실험적: Linux 지문' : 'Experimental: fingerprint on Linux') && text.includes(LANG === 'ko' ? '시험되지 않았고' : 'Untested on real hardware') && text.includes('fprintd'), text.slice(0, 500));
		const toggle = `[...document.querySelectorAll('.setting-item')].find(e=>e.querySelector('.setting-item-name')?.textContent.startsWith('${LANG === 'ko' ? '실험적' : 'Experimental'}'))?.querySelector('.checkbox-container')`;
		check('LINUX', 'it stays off until the user turns it on', (await p.eval(`${plugin}.linuxFingerprint`)) === false, null);
		await (win ?? p).click(toggle);
		await sleep(800);
		check('LINUX', 'clicking the switch turns it on, for this device (local storage, not data.json)', (await p.eval(`${plugin}.linuxFingerprint`)) === true && (await p.eval(`app.loadLocalStorage('bitjang-linux-fingerprint')`)) === null && !readData().includes('inux'), readData().slice(0, 80));
		await (win ?? p).screenshot('linux-settings.png');
		await p.eval(`app.setting.close(); true`);
		await sleep(1000);

		let r = await scenario('match', 'echo "Using device /net/reactivated/Fprint/Device/0"; echo "Verify result: verify-match (done)"; exit 0');
		check('LINUX', 'fake fprintd says verify-match, exit 0: unlocked', open(r.s) && fs.existsSync(ran), r);
		const e = fs.existsSync(env) ? fs.readFileSync(env, 'utf8') : '';
		check('LINUX', 'the program got a minimal environment: fixed language, no PATH', /^LC_ALL=C$/m.test(e) && /^LANG=C$/m.test(e) && !/^PATH=/m.test(e) && !/^LD_/m.test(e), e.split('\n').map((l) => l.split('=')[0]));
		const names = e.split('\n').map((l) => l.split('=')[0]).filter((n) => n && !['PWD', 'SHLVL', '_', 'OLDPWD'].includes(n)).sort();
		check('LINUX', 'nothing that could steer it is inherited (HOME, DBUS_SYSTEM_BUS_ADDRESS, XDG_*, USER); only LANG and LC_ALL', names.join(',') === 'LANG,LC_ALL', names);

		listing('echo "User ag has no fingers enrolled for Reader."; exit 0');
		r = await scenario('not enrolled', 'echo "Verify result: verify-match (done)"; exit 0');
		check('LINUX', 'no enrolled finger: password only, no fingerprint button, verify never runs', locked(r.s) && r.v.button === null && r.v.form && !fs.existsSync(ran), r);
		await p.screenshot('linux-missing.png');
		await submit(p, PW);
		check('LINUX', 'not enrolled: the password still unlocks', open(await state()));
		enrolled();

		r = await scenario('busy', 'echo "failed to claim device: GDBus.Error:net.reactivated.Fprint.Error.AlreadyInUse: x"; exit 1');
		check('LINUX', 'sensor busy: says so, password form open', locked(r.s) && r.v.form && r.v.status.includes('sudo'), r);
		await submit(p, PW);

		r = await scenario('no match', 'echo "Verify result: verify-no-match (done)"; exit 1');
		check('LINUX', 'verify-no-match: stays locked with the "not recognised" message, password form open', locked(r.s) && r.v.form && r.v.status.includes('지문이 맞지 않거나'), r);
		await submit(p, PW);

		for (const [name, body] of [
			['exit 0 with plain "ok"', 'echo ok; exit 0'],
			['match line but exit 1', 'echo "Verify result: verify-match (done)"; exit 1'],
			['look-alike line', 'echo "verify-match"; echo "Verify result: verify-match"; exit 0'],
			['match, then a later no-match', 'echo "Verify result: verify-match (done)"; echo "Verify result: verify-no-match (done)"; exit 0'],
			['unknown error', 'echo "Verify result: verify-unknown-error (done)"; exit 1'],
			['crash', 'kill -SEGV $$'],
			['no output, exit 0', 'exit 0'],
		]) {
			r = await scenario(name, body);
			check('LINUX', `${name}: never unlocks, falls back to the password with a message`, locked(r.s) && r.v.form && r.v.err && r.v.status.length > 0, r);
			await submit(p, PW);
		}

		r = await scenario('waiting', 'exec sleep 301', { wait: 2500 });
		check('LINUX', 'waiting for a finger: asks to touch the sensor, button busy, still locked', locked(r.s) && r.v.status.includes('지문 센서에 손가락을 대세요') && r.v.disabled === true && procs('sleep 301') !== '', r);
		await sleep(30_000);
		r = { s: await state(), v: await view() };
		check('LINUX', 'after the 30 s timeout: the program is killed, password form open with a message', locked(r.s) && r.v.form && r.v.status.includes('지문이 맞지 않거나') && procs('sleep 301') === '', { r, procs: procs('sleep 301') });
		await submit(p, PW);

		r = await scenario('left', 'exec sleep 303', { wait: 2500 });
		await p.eval(`window.dispatchEvent(new Event('blur')); true`);
		await sleep(800);
		r = { s: await state(), v: await view() };
		check('LINUX', 'leaving the window ends the waiting program and stays locked', locked(r.s) && r.v.form && procs('sleep 303') === '', { r, procs: procs('sleep 303') });
		await submit(p, PW);

		r = await scenario('cancel', 'exec sleep 302', { wait: 2500 });
		check('LINUX', 'cancel: waiting again', locked(r.s) && procs('sleep 302') !== '', r);
		await submit(p, PW);
		await sleep(500);
		check('LINUX', 'unlocking with the password ends the waiting program', open(await state()) && procs('sleep 302') === '', procs('sleep 302'));

		// Clean up: off again, no program, back to the simulation.
		await p.eval(`${plugin}.setLinuxFingerprint(false); localStorage.removeItem('ag-platform'); true`);
		gone();
		fs.rmSync('/tmp/ag-fprintd-list', { force: true });
		fs.rmSync(ran, { force: true });
		fs.rmSync(env, { force: true });
		await writeData(PW);
		await reload();
		await unlock();
		check('LINUX', 'cleaned up: switch off', (await p.eval(`${plugin}.linuxFingerprint`)) === false, null);
	});

	await section('WINDOW', async () => {
		await writeData(PW);
		await relockByReload();
		const ours = (kind) => `document.querySelector('.bitjang .bitjang-window-${kind}')`;
		const native = (kind) => `document.querySelector('.titlebar-button.mod-${kind}')`;
		const frame = await p.eval(`({minimize: !!${native('minimize')}, close: !!${native('close')}})`);
		check('WINDOW', 'Obsidian draws its own window buttons here', frame.minimize && frame.close, frame);
		const hit = (kind) => p.eval(`(()=>{const b=${ours(kind)}; if(!b) return null; const r=b.getBoundingClientRect(); const top=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2); return {hit: !!top && (top===b || b.contains(top)), drag: b.closest('.bitjang-window').style.getPropertyValue('-webkit-app-region'), label: b.getAttribute('aria-label')}})()`);
		for (const [kind, label] of [['minimize', '창 최소화'], ['close', '창 닫기']]) {
			const h = await hit(kind);
			check('WINDOW', `${kind}: the cover's button is on top, not a drag area`, h?.hit === true && h.drag === 'no-drag' && h.label === label, h);
			// A copy without Obsidian's handler takes the button's place, so that the window stays.
			await p.eval(`(()=>{window.__agWindow=0; window.__agReal=${native(kind)}; const copy=__agReal.cloneNode(true); copy.addEventListener('click',()=>window.__agWindow++); __agReal.replaceWith(copy); return true})()`);
			await p.click(ours(kind));
			await sleep(200);
			check('WINDOW', `${kind}: a click reaches Obsidian's button under the cover, which stays`, (await p.eval(`window.__agWindow`)) === 1 && locked(await state()));
			await p.eval(`${native(kind)}.replaceWith(window.__agReal); true`);
		}
		// The first frame of a cold start: the plugin's styles.css is not loaded yet.
		const first = await p.eval(`(()=>{const sheets=[...document.querySelectorAll('style')].filter(e=>e.textContent.includes('.bitjang-panel')); sheets.forEach(e=>e.disabled=true);
			const r=document.querySelector('.bitjang-panel').getBoundingClientRect(); const u=getComputedStyle(document.querySelector('.bitjang-username'));
			const out={sheets:sheets.length, left:r.left, right:innerWidth-r.right, width:r.width, username:u.opacity, position:u.position}; sheets.forEach(e=>e.disabled=false); return out})()`);
		check('WINDOW', 'without styles.css the panel is centred and the username field unseen', first.sheets > 0 && Math.abs(first.left - first.right) < 20 && first.width <= 400 && first.username === '0' && first.position === 'absolute', first);
		// A note can carry the same classes: not one of Obsidian's buttons.
		await unlock();
		await p.eval(`window.__agMoved=${native('close')}; window.__agHome=__agMoved.parentElement; __agMoved.remove(); const fake=document.createElement('a'); fake.className='titlebar-button mod-close agfake'; document.querySelector('.workspace').append(fake); app.plugins.plugins.bitjang.lockNow(true); true`);
		await sleep(200);
		check('WINDOW', 'an element with these classes elsewhere in the page gets no button', (await p.eval(`!!document.querySelector('.bitjang') && !document.querySelector('.bitjang-window-close')`)) === true);
		await p.eval(`document.querySelector('.agfake').remove(); __agHome.append(__agMoved); true`);
		await unlock();
		check('WINDOW', 'unlocked: the added buttons are gone', !(await p.eval(`!!document.querySelector('.bitjang-window')`)));
	});

	await section('A16', async () => {
		installBuild('B');
		await writeData('vault-b-pass', 'B');
		await relockByReload();
		await p.eval(`electron.ipcRenderer.sendSync('vault-open', ${JSON.stringify(VAULTS.B.dir)}, false)`);
		await sleep(3000);
		const b = await o.vault('B');
		await b.waitFor(READY, 30_000);
		await sleep(1000);
		check('A16', 'second vault starts locked', locked(await state(b)), await state(b));
		await submit(p, PW);
		check('A16', 'unlocking A leaves B locked', open(await state()) && locked(await state(b)));
		await submit(b, PW);
		check('A16', "A's password does not open B", locked(await state(b)));
		await submit(b, 'vault-b-pass');
		check('A16', "B's password opens B", open(await state(b)));
		await b.eval(`setTimeout(()=>window.close(),0); true`);
		await sleep(2000);
	});

	await section('A17', async () => {
		await unlock();
		await p.eval(`(async()=>{await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('sentinel.md')); const l=app.workspace.openPopoutLeaf(); await l.openFile(app.vault.getAbstractFileByPath('sentinel.md'))})()`);
		await sleep(5000);
		await o.kill();
		p = await o.start();
		await p.waitFor(READY, 30_000);
		await sleep(3000);
		const s = await state();
		const mon = await p.eval(`({docs:__agMon.docs.size, samples:__agMon.samples, withNote:__agMon.withNote, noteAtPrelude:__agMon.noteAtPreludeTime, leaks:__agMon.leaks})`);
		check('A17', 'after SIGKILL and cold start: locked', locked(s), s);
		check('A17', 'cold-start leak monitor (from plugin evaluation on)', mon.withNote > 0 && mon.leaks.length === 0 && mon.noteAtPrelude === false, mon);
		const n = await p.eval(`app.workspace.floatingSplit.children.length`);
		if (n) check('A17', 'restored popout locked after cold start', locked(await p.eval(STATE(popDoc))), await p.eval(STATE(popDoc)));
		else check('A17', 'info: popout not restored after kill', null, n);
		check('A17', 'cold start: at most one automatic (fake) prompt', (await calls()).length <= 1, await calls());
		await submit(p, PW);
		check('A17', 'unlock after cold start', open(await state()));
	});
}

try {
	await main();
} finally {
	console.log('\n=== plugin/page console (errors and Bitjang lines)');
	for (const page of o.pages.values()) for (const l of page.logs) if (/auth.?gate|exception|console\.error/i.test(l)) console.log(l);
	fs.writeFileSync(path.join(SCREENS, `app-output-${process.env.CRASH_SWAP ?? (process.env.MAC_ORDER ? 'mac-order' : 'full')}.log`), o.output.slice(-2_000_000));
	await o.kill();
	const failed = results.filter((r) => r.ok === false);
	console.log(`\n# pass=${results.filter((r) => r.ok === true).length} fail=${failed.length} info=${results.filter((r) => r.ok === null).length}`);
	for (const f of failed) console.log(`#   FAIL [${f.id}] ${f.name}`);
}
