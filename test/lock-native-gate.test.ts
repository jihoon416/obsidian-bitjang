// The wiring around the native interface: the timer of the lock screen, its
// cleanup, covering a page written anew, and when the plugin lets it close things.
// `obsidian` has no code outside the app, so every name imported from it is a stub.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { mock, test } from 'node:test';

const names = new Set<string>();
for (const folder of ['../src/', '../src/platform/']) {
	const url = new URL(folder, import.meta.url);
	for (const file of readdirSync(url).filter((name) => name.endsWith('.ts'))) {
		for (const [, list] of readFileSync(new URL(file, url), 'utf8').matchAll(/import\s*\{([^}]*)\}\s*from 'obsidian'/g)) {
			for (const part of (list ?? '').split(',')) {
				const name = part.trim();
				if (name && !name.startsWith('type ')) names.add(name);
			}
		}
	}
}
names.delete('Platform');
const stub = [
	'export const Platform = { isMobile: true };',
	...Array.from(names, (name) => `export class ${name} {}`),
].join('\n');
registerHooks({
	resolve: (specifier, context, next) =>
		specifier === 'obsidian'
			? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true }
			: next(specifier, context),
	// The build puts style sheets into the code as text.
	load: (url, context, next) =>
		url.endsWith('.css') ? { format: 'module', source: "export default '';", shortCircuit: true } : next(url, context),
});
Object.assign(globalThis, { __NO_AUTOPROMPT__: true });

const timers = new Map<number, () => void>();
let nextTimer = 1;
Object.assign(globalThis, {
	window: {
		open: () => null,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		setInterval: (run: () => void) => (timers.set(nextTimer, run), nextTimer++),
		clearInterval: (id: number) => void timers.delete(id),
		clearTimeout: () => undefined,
		queueMicrotask,
	},
});

const { LockScreen } = await import('../src/lock-screen.ts');
const { PhoneHelper } = await import('../src/phone-helper.ts');
const { companion } = await import('../src/helper-companion.ts');
const { default: BitjangPlugin } = await import('../src/main.ts');

type Deps = ConstructorParameters<typeof LockScreen>[0];
function screen() {
	const calls = { dismiss: 0, held: 0, released: 0 };
	const deps = {
		app: { workspace: { containerEl: { doc: {} } } },
		documents: () => [],
		unlocked: () => undefined,
		dismissNative: () => void calls.dismiss++,
		holdNativeNotices: () => (calls.held++, () => void calls.released++),
	} as unknown as Deps;
	return { lock: new LockScreen(deps), calls };
}

test('while locked the native interface is closed on a timer, until unlocked', () => {
	const { lock, calls } = screen();
	lock.cover = () => undefined;
	lock.lock();
	assert.deepEqual(calls, { dismiss: 1, held: 1, released: 0 });
	assert.equal(timers.size, 1);
	for (const run of timers.values()) run();
	assert.equal(calls.dismiss, 2);
	lock.lock();
	assert.equal(timers.size, 1);
	lock.unlock();
	assert.equal(timers.size, 0);
	assert.equal(calls.released, 1);
});

test('a page is covered anew only when its cover is gone', () => {
	const { lock } = screen();
	const inner = lock as unknown as {
		isLocked: boolean;
		covers: Map<unknown, unknown>;
		uncover(doc: unknown): void;
	};
	inner.isLocked = true;
	const removed = mock.fn((doc: unknown) => void inner.covers.delete(doc));
	inner.uncover = removed;
	const rebuilt = new Error('covering again');
	const doc = {
		get defaultView(): never {
			throw rebuilt;
		},
		querySelectorAll: () => [],
	};
	const root = { isConnected: true };
	inner.covers.set(doc, { root });
	lock.cover(doc as unknown as Document);
	assert.equal(removed.mock.callCount(), 0);
	root.isConnected = false;
	assert.throws(() => lock.cover(doc as unknown as Document), rebuilt);
	assert.equal(removed.mock.callCount(), 1);
});

test('nothing native is closed before a password is known to be set', () => {
	const prototype = BitjangPlugin.prototype as unknown as {
		closeNative(documents: Iterable<unknown>): void;
	};
	let looked = 0;
	const app = {
		get nativeChrome() {
			looked++;
			return null;
		},
	};
	for (const [armed, lockOn] of [[false, false], [false, true], [true, false]]) {
		prototype.closeNative.call({ armed, lockOn, app }, []);
	}
	assert.equal(looked, 0);
	prototype.closeNative.call({ armed: true, lockOn: true, app }, []);
	assert.equal(looked, 1);
});

// Obsidian on phones writes a new window's page only after `window.open` has
// returned, which throws away what was just put there. These tests do the same.
const host = (globalThis as unknown as { window: { open: () => unknown } }).window;

test('a new window is covered again, and its sheet closed, right after it was opened', async () => {
	const doc = {};
	host.open = () => ({ document: doc });
	const { lock, calls } = screen();
	lock.cover = () => undefined;
	const covered: unknown[] = [];
	lock.tryCover = (target) => void covered.push(target);
	lock.lock();
	const dismissed = calls.dismiss;
	host.open();
	assert.deepEqual([covered.length, calls.dismiss - dismissed], [1, 0]);
	await Promise.resolve();
	assert.deepEqual(covered, [doc, doc]);
	assert.equal(calls.dismiss - dismissed, 1);
	lock.unlock();
});

/** A document that keeps its listeners, one per type, function and capture. */
function listenedDocument() {
	const listeners = new Map<string, Set<unknown>>();
	const add = (type: string, listener: unknown) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type))?.add(listener);
	const view = { addEventListener: (type: string, listener: unknown) => add(`window ${type}`, listener) };
	const count = () => Array.from(listeners.values(), (set) => set.size).reduce((sum, size) => sum + size, 0);
	return { doc: { addEventListener: add, defaultView: view }, count, writeAnew: () => listeners.clear() };
}

function watcher() {
	return Object.assign(Object.create(BitjangPlugin.prototype) as object, {
		watched: new WeakMap(),
		registerDomEvent: (target: { addEventListener(type: string, listener: unknown): void }, type: string, listener: unknown) =>
			target.addEventListener(type, listener),
	}) as unknown as { watchInput(doc: unknown): void };
}

test('a page written anew gets its input listeners back, none of them twice', () => {
	const page = listenedDocument();
	const plugin = watcher();
	plugin.watchInput(page.doc);
	const all = page.count();
	assert.ok(all > 0);
	plugin.watchInput(page.doc);
	assert.equal(page.count(), all);
	page.writeAnew();
	plugin.watchInput(page.doc);
	assert.equal(page.count(), all);
});

test('the input listeners of a new window are added again after it was written', async (t) => {
	// `onload` as far as its wrapper of `window.open`, and no further.
	t.mock.method(console, 'error', () => undefined);
	const page = listenedDocument();
	host.open = () => ({ document: page.doc });
	const stop = new Error('far enough');
	const undo: (() => void)[] = [];
	const plugin = Object.assign(watcher(), {
		register: (cleanup: () => void) => void undo.push(cleanup),
		app: {
			loadLocalStorage: () => null,
			get workspace(): never {
				throw stop;
			},
		},
	}) as unknown as { onload(): void };
	assert.throws(() => plugin.onload(), stop);
	host.open();
	const all = page.count();
	assert.ok(all > 0);
	page.writeAnew();
	await Promise.resolve();
	assert.equal(page.count(), all);
	for (const cleanup of undo) cleanup();
});

// `location.assign` fires `beforeunload`, on which Obsidian 1.16 closes the settings
// sheet and the connect dialog in it.
test('on Android the helper is called without navigating the page', () => {
	const frames: { src: string }[] = [];
	const doc = {
		createElement: () => ({ src: '', remove: () => undefined }),
		documentElement: { appendChild: (frame: { src: string }) => void frames.push(frame) },
	};
	const app = {
		workspace: { containerEl: { doc } },
		vault: { getName: () => 'vault' },
		loadLocalStorage: () => null,
		saveLocalStorage: () => undefined,
	} as unknown as ConstructorParameters<typeof PhoneHelper>[0];
	const assigned: string[] = [];
	Object.assign(window, { location: { assign: (url: string) => void assigned.push(url) }, setTimeout: () => 1 });
	const helper = new PhoneHelper(app, companion);
	void helper.roundTrip.authenticate();
	assert.equal(assigned.length, 0);
	assert.match(frames[0]?.src ?? '', /^bitjang-helper:\/\/unlock\?v=1&n=[0-9a-f]{32}&vault=vault$/);
	helper.roundTrip.cancel();
});
<<<<<<< HEAD

// Android: at start-up a `focus` can arrive while the helper is in front.
test('on Android only `resume` tells that the helper is gone', () => {
	const listeners = new Map<string, () => void>();
	const timers: number[] = [];
	const doc = {
		createElement: () => ({ src: '', remove: () => undefined }),
		documentElement: { appendChild: () => undefined },
	};
	const app = {
		workspace: { containerEl: { doc } },
		vault: { getName: () => 'vault' },
		loadLocalStorage: () => null,
		saveLocalStorage: () => undefined,
	} as unknown as ConstructorParameters<typeof PhoneHelper>[0];
	Object.assign(window, { setTimeout: (_: () => void, ms: number) => timers.push(ms) });
	const helper = new PhoneHelper(app, companion);
	helper.register(
		{
			register: () => undefined,
			registerObsidianProtocolHandler: () => undefined,
			registerDomEvent: (_: unknown, type: string, run: () => void) => void listeners.set(type, run),
		} as unknown as Parameters<typeof helper.register>[0],
		() => undefined,
	);
	assert.deepEqual([...listeners.keys()].sort(), ['pause', 'resume']);
	void helper.roundTrip.authenticate();
	listeners.get('pause')?.();
	assert.deepEqual(timers, [3000]);
	listeners.get('resume')?.();
	assert.deepEqual(timers, [3000, 1000]);
	helper.roundTrip.cancel();
});
=======
>>>>>>> origin/main
