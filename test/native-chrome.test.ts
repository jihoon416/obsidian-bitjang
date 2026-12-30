import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dismissNativeSurfaces, holdNativeNotices, linkOpener, markCoversNativeChrome } from '../src/platform/internals.ts';

type App = Parameters<typeof dismissNativeSurfaces>[0];

const events: { type: string; detail: unknown }[] = [];
globalThis.window = {
	dispatchEvent: (event: CustomEvent) => {
		events.push({ type: event.type, detail: event.detail });
		return true;
	},
} as unknown as typeof window;

/** A confirmation dialog of the page, with the buttons it has. */
function doc(clicked: string[], buttons: string[]): Document {
	const dialog = {
		querySelector: (selector: string) => (buttons.includes(selector) ? { click: () => clicked.push(selector) } : null),
	};
	return {
		querySelectorAll: (selector: string) => (selector === '.modal-container.mod-native-alert' ? [dialog] : []),
	} as unknown as Document;
}

test('the mark that makes Obsidian hide its bars', () => {
	const attributes: string[][] = [];
	markCoversNativeChrome({ setAttribute: (...a: string[]) => attributes.push(a) } as unknown as HTMLElement);
	assert.deepEqual(attributes, [['data-covers-native-chrome', 'true']]);
});

test('without the native interface nothing is touched', () => {
	events.length = 0;
	const clicked: string[] = [];
	let closed = 0;
	for (const nativeChrome of [null, undefined]) {
		const app = { nativeChrome, setting: { close: () => closed++ } } as unknown as App;
		dismissNativeSurfaces(app, [doc(clicked, ['.mod-cancel'])]);
	}
	assert.deepEqual([events, clicked, closed], [[], [], 0]);
});

test('menus, dialogs, sheets and settings are closed', () => {
	events.length = 0;
	const clicked: string[] = [];
	const posted: unknown[] = [];
	const hidden: number[] = [];
	let closed = 0;
	const alerts = new Map([[7, null]]);
	const app = {
		nativeChrome: {
			menus: {
				menus: new Map([1, 2].map((id) => [id, { menu: { hide: () => hidden.push(id) } }])),
				alerts,
				handler: { postMessage: (message: unknown) => posted.push(message) },
			},
		},
		setting: { close: () => closed++ },
	} as unknown as App;
	dismissNativeSurfaces(app, [doc(clicked, ['.mod-cancel', '.modal-close-button']), doc(clicked, ['.modal-close-button'])]);
	assert.deepEqual(hidden, [1, 2]);
	assert.deepEqual(clicked, ['.mod-cancel', '.modal-close-button']);
	assert.deepEqual(posted, [{ dismissAlert: 7 }]);
	assert.equal(alerts.size, 0);
	assert.deepEqual(events, [{ type: 'native-sheet-dismissed', detail: { index: 0 } }]);
	assert.equal(closed, 1);
});

test('a part that changed or throws does not stop the others, and nothing is thrown', (t) => {
	events.length = 0;
	t.mock.method(console, 'error', () => undefined);
	const hidden: number[] = [];
	const broken = {
		nativeChrome: {
			menus: {
				menus: new Map([
					[1, { menu: { hide: () => assert.fail('changed') } }],
					[2, { menu: { hide: () => hidden.push(2) } }],
				]),
				alerts: 'not a map',
			},
		},
	} as unknown as App;
	const throwing = { querySelectorAll: () => assert.fail('gone') } as unknown as Document;
	dismissNativeSurfaces(broken, [throwing]);
	dismissNativeSurfaces({ nativeChrome: {} } as unknown as App, []);
	assert.deepEqual(hidden, [2]);
	assert.equal(events.length, 2);
});

test('notices stay in the page while held, and are given back', () => {
	class Notices {
		present(text: unknown) {
			return { native: text };
		}
	}
	const notices = new Notices();
	const app = { nativeChrome: { notices } } as unknown as App;
	const release = holdNativeNotices(app);
	assert.equal(notices.present('a'), null);
	release();
	assert.deepEqual(notices.present('b'), { native: 'b' });
	assert.equal(Object.keys(notices).length, 0);
	holdNativeNotices({ nativeChrome: null } as unknown as App)();
	holdNativeNotices({} as unknown as App)();
});

test('a wrapper put over ours later is left in place, and ours passes through', () => {
	const notices = { present: (): unknown => 'native' };
	const release = holdNativeNotices({ nativeChrome: { notices } } as unknown as App);
	const held = notices.present;
	const later = () => held();
	notices.present = later;
	release();
	assert.equal(notices.present, later);
	assert.equal(notices.present(), 'native');
});

test('notices and an open iPhone search field are moved back into the page', () => {
	const restored: string[] = [];
	const searches: unknown[] = [];
	const app = {
		nativeChrome: {
			notices: { restore: () => restored.push('notices') },
			searchField: { searches, restore: () => (restored.push('search'), searches.splice(0)) },
		},
	} as unknown as App;
	dismissNativeSurfaces(app, []);
	assert.deepEqual(restored, ['notices']);
	searches.push({});
	dismissNativeSurfaces(app, []);
	dismissNativeSurfaces(app, []);
	assert.deepEqual(restored, ['notices', 'notices', 'search', 'notices']);
});

test('a link of another app is opened in a frame, not by leaving the page', () => {
	const added: Record<string, unknown>[] = [];
	const removed: unknown[] = [];
	const doc = {
		createElement: (tag: string) => {
			const element = { tag, hidden: false, src: '', remove: () => void removed.push(element) };
			return element;
		},
		documentElement: { appendChild: (element: Record<string, unknown>) => void added.push(element) },
	} as unknown as Document;
	const links = linkOpener(() => doc);
	links.open('bitjang-helper://pair');
	// The same address again needs a new frame, or nothing is loaded.
	links.open('bitjang-helper://pair');
	assert.deepEqual(
		added.map(({ tag, hidden, src }) => ({ tag, hidden, src })),
		[
			{ tag: 'iframe', hidden: true, src: 'bitjang-helper://pair' },
			{ tag: 'iframe', hidden: true, src: 'bitjang-helper://pair' },
		],
	);
	assert.deepEqual(removed, [added[0]]);
	links.remove();
	links.remove();
	assert.deepEqual(removed, added);
});
