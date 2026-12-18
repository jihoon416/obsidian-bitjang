import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { App } from 'obsidian';
import { snippetSwitch } from '../src/platform/internals.ts';
import { createStartupSnippet, StartupSnippet, STARTUP_SNIPPET, type SnippetDeps, type SnippetFiles } from '../src/startup-snippet.ts';

const PATH = `.cfg/snippets/${STARTUP_SNIPPET}.css`;

function memory(initial: Record<string, string | null> = {}) {
	const entries = new Map(Object.entries(initial));
	const writes: string[] = [];
	const files: SnippetFiles = {
		exists: async (path) => entries.has(path),
		mkdir: async (path) => {
			assert.ok(!entries.has(path), 'folder made twice');
			entries.set(path, null);
		},
		write: async (path, data) => {
			writes.push(path);
			entries.set(path, data);
		},
	};
	return { entries, writes, files };
}

test('a missing snippet is created, with its folder', async () => {
	const { entries, writes, files } = memory();
	assert.equal(await createStartupSnippet(files, '.cfg', 'css'), true);
	assert.equal(entries.get(PATH), 'css');
	assert.ok(entries.has('.cfg/snippets'));
	assert.deepEqual(writes, [PATH]);
});

test('an existing folder is used as it is', async () => {
	const { entries, files } = memory({ '.cfg/snippets': null });
	await createStartupSnippet(files, '.cfg', 'css');
	assert.equal(entries.get(PATH), 'css');
});

test('an existing file is never overwritten, even an empty one', async () => {
	for (const own of ['mine', '']) {
		const { entries, writes, files } = memory({ '.cfg/snippets': null, [PATH]: own });
		assert.equal(await createStartupSnippet(files, '.cfg', 'css'), false);
		assert.equal(entries.get(PATH), own);
		assert.deepEqual(writes, []);
	}
});

test('a failed write is reported to the caller', async () => {
	const { files } = memory();
	files.write = async () => {
		throw new Error('read-only');
	};
	await assert.rejects(createStartupSnippet(files, '.cfg', 'css'), /read-only/);
});

test('the file name matches the file in the repository, which hides only the loading workspace', () => {
	const css = readFileSync(new URL(`../${STARTUP_SNIPPET}.css`, import.meta.url), 'utf8');
	assert.match(css, /\.app-container\.mod-loading \.workspace \{/);
});

test('the snippet switch is null when any part of the API is missing', () => {
	const full = { enabledSnippets: new Set<string>(), readSnippets: () => {}, setCssEnabledStatus: () => {} };
	const app = (customCss: unknown) => ({ customCss }) as unknown as App;
	assert.ok(snippetSwitch(app(full)));
	assert.equal(snippetSwitch({} as unknown as App), null);
	for (const key of Object.keys(full)) assert.equal(snippetSwitch(app({ ...full, [key]: undefined })), null, key);
});

test('the switch shows the real state, reads the folder first and passes the name on', async () => {
	const calls: unknown[] = [];
	const customCss = {
		enabledSnippets: new Set(['other']),
		async readSnippets() {
			calls.push('read');
		},
		setCssEnabledStatus(name: string, on: boolean) {
			// Obsidian uses `this` here.
			if (on) this.enabledSnippets.add(name);
			else this.enabledSnippets.delete(name);
			calls.push([name, on]);
		},
	};
	const snippets = snippetSwitch({ customCss } as unknown as App);
	assert.ok(snippets);
	assert.equal(snippets.isOn(STARTUP_SNIPPET), false);
	await snippets.set(STARTUP_SNIPPET, true);
	assert.equal(snippets.isOn(STARTUP_SNIPPET), true);
	// Changed elsewhere (Appearance settings): the switch follows.
	customCss.enabledSnippets.delete(STARTUP_SNIPPET);
	assert.equal(snippets.isOn(STARTUP_SNIPPET), false);
	await snippets.set(STARTUP_SNIPPET, false);
	assert.deepEqual(calls, ['read', [STARTUP_SNIPPET, true], 'read', [STARTUP_SNIPPET, false]]);
});

test('after adding a file, the folder is read and then the Appearance page is told', async () => {
	const calls: string[] = [];
	const app = {
		customCss: {
			enabledSnippets: new Set<string>(),
			readSnippets: async () => void calls.push('read'),
			setCssEnabledStatus: () => {},
		},
		workspace: { trigger: (name: string) => void calls.push(name) },
	} as unknown as App;
	await snippetSwitch(app)?.reload();
	assert.deepEqual(calls, ['read', 'css-change']);
});

function device(options: { api?: boolean; takes?: boolean } = {}) {
	const state = { on: false, decided: false, created: 0, sets: [] as boolean[], api: options.api ?? true };
	const deps: SnippetDeps = {
		create: async () => void state.created++,
		snippets: () =>
			state.api
				? {
						isOn: () => state.on,
						set: async (name, on) => {
							assert.equal(name, STARTUP_SNIPPET);
							state.sets.push(on);
							if (options.takes ?? true) state.on = on;
						},
					}
				: null,
		isDecided: () => state.decided,
		setDecided: () => (state.decided = true),
	};
	return { state, deps, snippet: new StartupSnippet(deps) };
}

test('a password turns the snippet on once, and never again after it is turned off', async () => {
	const { state, deps, snippet } = device();
	await snippet.turnOnOnce();
	assert.deepEqual([state.on, state.decided, state.created], [true, true, 1]);
	await snippet.choose(false);
	await snippet.turnOnOnce();
	// The same after a restart: only the record on the device is left.
	await new StartupSnippet(deps).turnOnOnce();
	assert.equal(state.on, false);
	assert.deepEqual(state.sets, [true, false]);
});

test('a snippet turned off elsewhere after the one time stays off', async () => {
	const { state, snippet } = device();
	await snippet.turnOnOnce();
	state.on = false;
	await snippet.turnOnOnce();
	assert.equal(state.on, false);
});

test('using the switch counts as the one time', async () => {
	const { state, snippet } = device();
	await snippet.choose(false);
	await snippet.turnOnOnce();
	assert.deepEqual(state.sets, [false]);
	assert.equal(state.decided, true);
});

test('nothing is recorded when turning on fails, and it is tried again', async () => {
	// The API is missing.
	const missing = device({ api: false });
	await missing.snippet.turnOnOnce();
	assert.equal(missing.state.decided, false);
	assert.equal(missing.state.created, 0);
	missing.state.api = true;
	await missing.snippet.turnOnOnce();
	assert.deepEqual([missing.state.on, missing.state.decided], [true, true]);

	// The call goes through but the snippet does not come on.
	const ignored = device({ takes: false });
	await ignored.snippet.turnOnOnce();
	assert.equal(ignored.state.decided, false);

	// Writing the file fails; the queue goes on afterwards.
	const broken = device();
	const create = broken.deps.create;
	broken.deps.create = async () => {
		throw new Error('read-only');
	};
	await assert.rejects(broken.snippet.turnOnOnce(), /read-only/);
	await assert.rejects(broken.snippet.choose(true), /read-only/);
	assert.equal(broken.state.decided, false);
	broken.deps.create = create;
	await broken.snippet.turnOnOnce();
	assert.deepEqual([broken.state.on, broken.state.decided], [true, true]);
});

test('jobs run one at a time, so a choice made meanwhile wins', async () => {
	const { state, deps, snippet } = device();
	let release = () => {};
	let running = 0;
	deps.create = async () => {
		assert.equal(++running, 1, 'two at once');
		await new Promise<void>((resolve) => (release = resolve));
		running--;
	};
	const first = snippet.create();
	const auto = snippet.turnOnOnce();
	const chosen = snippet.choose(false);
	for (let i = 0; i < 2; i++) {
		await new Promise((resolve) => setImmediate(resolve));
		release();
	}
	await Promise.all([first, auto, chosen]);
	assert.deepEqual(state.sets, [true, false]);
	assert.equal(state.on, false);
});
