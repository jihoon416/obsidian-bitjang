import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guardTitle } from '../src/title-guard.ts';

let observed: (() => void) | null = null;
globalThis.MutationObserver = class {
	constructor(callback: () => void) {
		observed = callback;
	}
	observe() {}
	disconnect() {
		observed = null;
	}
} as unknown as typeof MutationObserver;

/** `shown` collects everything that reaches the native window. */
class FakeDocument {
	head = {};
	text = 'note - vault';
	shown: string[] = [];
	get title() {
		return this.text;
	}
	set title(value: string) {
		this.text = value;
		this.shown.push(value);
	}
}

test('writes while guarded never reach the window; the last one is restored', () => {
	const doc = new FakeDocument();
	const restore = guardTitle(doc as unknown as Document, 'Obsidian');
	doc.title = 'secret - vault';
	doc.title = 'other - vault';
	assert.equal(doc.title, 'Obsidian');
	assert.deepEqual(doc.shown, ['Obsidian']);
	restore();
	assert.equal(doc.title, 'other - vault');
	assert.equal(Object.getOwnPropertyDescriptor(doc, 'title'), undefined);
});

test('an edit of the title element is reverted and remembered', () => {
	const doc = new FakeDocument();
	const restore = guardTitle(doc as unknown as Document, 'Obsidian');
	doc.text = 'edited - vault';
	observed?.();
	assert.equal(doc.text, 'Obsidian');
	restore();
	assert.equal(doc.title, 'edited - vault');
});
