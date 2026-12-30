// Dependency-free CDP harness for the Obsidian inside the test container.
// It refuses to run anywhere else: see guard() below.
import { spawn } from 'node:child_process';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { PRELUDE } from './prelude.mjs';

export { sleep };
const APP = '/opt/obsidian/obsidian';
// Which Obsidian `up` provisioned (AG_OBSIDIAN in provision.sh).
const COMBOS = {
	'1.16': { electron: '45.3.4', app: '1.16.2' },
	'1.15': { electron: '33.3.2', app: '1.15.1' },
};
export const EXPECT = COMBOS[fs.readFileSync('/opt/obsidian-asar/combo', 'utf8').trim()];
// The app code the installer loads from the user-data dir, as an in-app update would leave it.
const ASAR = `/opt/obsidian-asar/obsidian-${EXPECT.app}.asar`;
export const ROOT = '/work/e2e';
export const BUILD = '/work/in/build';
export const SCREENS = '/work/out';
export const SENTINEL = 'SENTINEL-7f3a';

function guard() {
	if (process.platform !== 'linux' || !fs.existsSync('/.dockerenv') || process.env.AG_CONTAINER !== '1' || !fs.existsSync(APP)) {
		throw new Error('this harness runs only inside the obsidian-bitjang test container');
	}
}
guard();
fs.mkdirSync(ROOT, { recursive: true });
fs.mkdirSync(SCREENS, { recursive: true });

export const udata = path.join(ROOT, 'udata');
export const home = path.join(ROOT, 'home');
export const VAULTS = {
	A: { id: 'aaaaaaaaaaaaaaaa', dir: path.join(ROOT, 'vaultA') },
	B: { id: 'bbbbbbbbbbbbbbbb', dir: path.join(ROOT, 'vaultB') },
};
export const pluginDir = (v) => path.join(VAULTS[v].dir, '.obsidian/plugins/bitjang');
export const dataFile = (v) => path.join(pluginDir(v), 'data.json');

/** Same format as src/logic.ts (PBKDF2-SHA256, 600000, NFC). */
export function hashPassword(password) {
	const salt = randomBytes(16);
	const hash = pbkdf2Sync(password.normalize('NFC'), salt, 600_000, 32, 'sha256');
	return `pbkdf2-sha256$600000$${salt.toString('base64')}$${hash.toString('base64')}`;
}

// MAC_ORDER=1 repeats the Mac run that crashed: e2e build, release build for A9/A10, e2e build again.
export const DEFAULT_BUILD = process.env.MAC_ORDER ? 'e2e-main.js' : 'main.js';

/** Copies a build (default: release) into a scratch vault, with the test prelude in front of it. */
export function installBuild(vault, file = DEFAULT_BUILD) {
	fs.mkdirSync(pluginDir(vault), { recursive: true });
	fs.writeFileSync(path.join(pluginDir(vault), 'main.js'), PRELUDE + '\n' + fs.readFileSync(path.join(BUILD, file), 'utf8'));
	for (const f of ['manifest.json', 'styles.css']) fs.copyFileSync(path.join(BUILD, f), path.join(pluginDir(vault), f));
}

export function setup() {
	fs.rmSync(ROOT, { recursive: true, force: true });
	fs.mkdirSync(udata, { recursive: true });
	fs.mkdirSync(home, { recursive: true });
	fs.copyFileSync(ASAR, path.join(udata, path.basename(ASAR)));
	for (const [name, v] of Object.entries(VAULTS)) {
		fs.mkdirSync(path.join(v.dir, '.obsidian'), { recursive: true });
		fs.writeFileSync(path.join(v.dir, '.obsidian/community-plugins.json'), '["bitjang"]');
		fs.writeFileSync(path.join(v.dir, 'sentinel.md'), `# note ${name}\n\n${SENTINEL} secret text of vault ${name}\n`);
		installBuild(name);
	}
	fs.writeFileSync(
		path.join(udata, 'obsidian.json'),
		JSON.stringify({
			vaults: { [VAULTS.A.id]: { path: VAULTS.A.dir, ts: 1, open: true }, [VAULTS.B.id]: { path: VAULTS.B.dir, ts: 0 } },
			updateDisabled: true,
		}),
	);
}

export class Page {
	constructor(ws, info) {
		this.ws = ws;
		this.info = info;
		this.id = 0;
		this.pending = new Map();
		this.logs = [];
		ws.addEventListener('message', (e) => {
			const m = JSON.parse(e.data);
			if (m.id) {
				const p = this.pending.get(m.id);
				this.pending.delete(m.id);
				if (m.error) p?.reject(new Error(`${p.method}: ${m.error.message}`));
				else p?.resolve(m.result);
			} else if (m.method === 'Runtime.consoleAPICalled') {
				this.logs.push(`console.${m.params.type}: ${m.params.args.map((a) => a.description ?? a.value).join(' ').slice(0, 400)}`);
			} else if (m.method === 'Inspector.targetCrashed') {
				this.crashed = true;
				this.logs.push('TARGET CRASHED');
			} else if (m.method === 'Runtime.exceptionThrown') {
				this.logs.push(`exception: ${m.params.exceptionDetails.exception?.description?.slice(0, 600)}`);
			}
		});
		ws.addEventListener('close', () => {
			for (const p of this.pending.values()) p.reject(new Error(`${p.method}: target closed`));
			this.pending.clear();
		});
	}

	static async open(info) {
		const ws = new WebSocket(info.webSocketDebuggerUrl);
		await new Promise((resolve, reject) => {
			ws.onopen = resolve;
			ws.onerror = () => reject(new Error('websocket failed'));
		});
		const page = new Page(ws, info);
		await page.send('Runtime.enable');
		await page.send('Inspector.enable').catch(() => {});
		return page;
	}

	send(method, params = {}) {
		return new Promise((resolve, reject) => {
			const id = ++this.id;
			const timer = setTimeout(() => reject(new Error(`${method}: timeout ${String(params.expression ?? '').slice(0, 160)}`)), 20_000);
			this.pending.set(id, {
				method,
				resolve: (v) => (clearTimeout(timer), resolve(v)),
				reject: (e) => (clearTimeout(timer), reject(e)),
			});
			this.ws.send(JSON.stringify({ id, method, params }));
		});
	}

	// CDP Runtime.evaluate inside the scratch instance; not a local eval().
	async eval(expression) {
		const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
		if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
		return r.result.value;
	}

	async waitFor(expression, ms = 10_000) {
		const end = Date.now() + ms;
		for (;;) {
			try {
				const v = await this.eval(expression);
				if (v) return v;
			} catch (e) {
				if (Date.now() > end) throw e;
			}
			if (Date.now() > end) throw new Error(`waitFor timed out: ${expression}`);
			await sleep(100);
		}
	}

	async key(key, { meta = false, shift = false, ctrl = false } = {}) {
		const special = { Enter: ['Enter', 13, '\r'], Escape: ['Escape', 27], Tab: ['Tab', 9], Backspace: ['Backspace', 8], ' ': ['Space', 32, ' '] };
		let [code, vk, text] = special[key] ?? [];
		if (!code) {
			const u = key.toUpperCase();
			if (/^[A-Z]$/.test(u)) [code, vk] = [`Key${u}`, u.charCodeAt(0)];
			else if (/^[0-9]$/.test(u)) [code, vk] = [`Digit${u}`, u.charCodeAt(0)];
			else if (key === ',') [code, vk] = ['Comma', 188];
			else if (key === '-') [code, vk] = ['Minus', 189];
			else [code, vk] = ['', 0];
			text = key;
		}
		const modifiers = (ctrl ? 2 : 0) | (meta ? 4 : 0) | (shift ? 8 : 0);
		const base = { key, code, windowsVirtualKeyCode: vk, modifiers };
		if (meta || ctrl) text = undefined;
		await this.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...base, ...(text ? { text } : {}) });
		await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
	}

	async type(text) {
		for (const c of text) await this.key(c);
	}

	/** A real mouse click at the centre of the element, so overlays and `inert` apply. */
	async click(selectorExpression) {
		const at = await this.eval(
			`(()=>{const e=${selectorExpression}; if(!e) return null; e.scrollIntoView?.({block:'center'}); const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}})()`,
		);
		if (!at) throw new Error(`no element: ${selectorExpression}`);
		for (const type of ['mousePressed', 'mouseReleased']) {
			await this.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
		}
	}

	async screenshot(name) {
		const r = await this.send('Page.captureScreenshot', { format: 'png' });
		fs.writeFileSync(path.join(SCREENS, name), Buffer.from(r.data, 'base64'));
		return path.join(SCREENS, name);
	}
}

/** Aborts unless this really is the provisioned installer and app (EXPECT). Needs an unlocked window. */
export async function assertVersions(page) {
	const title = await page.waitFor(`/Obsidian \\d+\\.\\d+\\.\\d+/.test(document.title) && document.title`, 30_000);
	const versions = JSON.parse(await page.eval(`JSON.stringify(process.versions)`));
	console.log('versions', JSON.stringify({ title, electron: versions.electron, chrome: versions.chrome, node: versions.node, v8: versions.v8 }));
	if (versions.electron !== EXPECT.electron || !title.endsWith(`Obsidian ${EXPECT.app}`)) throw new Error(`wrong configuration, want ${JSON.stringify(EXPECT)}`);
}

function assertScratch(dir) {
	const real = fs.realpathSync(dir);
	if (!real.startsWith(ROOT + path.sep)) throw new Error(`UNSAFE vault ${real}`);
}

export class Obsidian {
	child = null;
	port = 0;
	pages = new Map();
	output = '';

	async start() {
		const portFile = path.join(udata, 'DevToolsActivePort');
		fs.rmSync(portFile, { force: true });
		// --no-sandbox: the container gives no user namespaces; the container is the boundary.
		const args = [`--user-data-dir=${udata}`, '--remote-debugging-port=0', '--no-sandbox', '--disable-gpu', '--password-store=basic', '--enable-logging=stderr'];
		// Runtime experiment only, e.g. AG_JSFLAGS=--no-compilation-cache.
		if (process.env.AG_JSFLAGS) args.push(`--js-flags=${process.env.AG_JSFLAGS}`);
		this.child = spawn(APP, args, {
			env: { ...process.env, HOME: home },
			stdio: ['ignore', 'pipe', 'pipe'],
		});
		this.child.stdout.on('data', (d) => (this.output += d));
		this.child.stderr.on('data', (d) => (this.output += d));
		for (let i = 0; i < 200 && !fs.existsSync(portFile); i++) await sleep(100);
		await sleep(100);
		this.port = Number(fs.readFileSync(portFile, 'utf8').split('\n')[0]);
		console.log(`# spawned pid=${this.child.pid} port=${this.port}`);
		return this.vault('A');
	}

	async targets() {
		const list = await (await fetch(`http://127.0.0.1:${this.port}/json/list`)).json();
		return list.filter((t) => t.type === 'page');
	}

	async page(info) {
		let p = this.pages.get(info.id);
		if (!p || p.ws.readyState !== WebSocket.OPEN) {
			p = await Page.open(info);
			this.pages.set(info.id, p);
		}
		return p;
	}

	/** The main page of a vault window, after verifying that the vault is under scratch. */
	async vault(name) {
		const end = Date.now() + 30_000;
		for (;;) {
			for (const t of await this.targets()) {
				if (!t.url.startsWith('app://obsidian.md/index.html')) continue;
				const p = await this.page(t);
				const base = await p
					.eval(`window.app?.vault?.adapter?.getBasePath?.() ?? null`)
					.catch(() => null);
				if (!base) continue;
				try {
					assertScratch(base);
				} catch (e) {
					console.error(e.message);
					this.kill();
					process.exit(3);
				}
				if (fs.realpathSync(base) === fs.realpathSync(VAULTS[name].dir)) return p;
			}
			if (Date.now() > end) throw new Error(`vault ${name} window not found`);
			await sleep(200);
		}
	}

	/** Popout, settings and other about:blank windows. */
	async extras() {
		const out = [];
		for (const t of await this.targets()) {
			if (!t.url.startsWith('app://obsidian.md/index.html') && !t.url.startsWith('devtools:')) out.push(await this.page(t));
		}
		return out;
	}

	/** Kills only the process spawned here. */
	async kill() {
		const c = this.child;
		if (!c || c.exitCode !== null || c.signalCode !== null) return;
		const gone = new Promise((r) => c.once('exit', r));
		console.log(`# kill own pid=${c.pid}`);
		c.kill('SIGKILL');
		await gone;
		this.pages.clear();
	}
}
