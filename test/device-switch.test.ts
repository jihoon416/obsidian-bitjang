// The switch that turns Touch ID or Windows Hello off on one computer.
// `obsidian` has no code outside the app, so every name imported from it is a stub.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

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
	'export const Platform = { isDesktopApp: true, isMacOS: true };',
	...Array.from(names, (name) => `export class ${name} {}`),
].join('\n');
registerHooks({
	resolve: (specifier, context, next) =>
		specifier === 'obsidian'
			? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true }
			: next(specifier, context),
	load: (url, context, next) =>
		url.endsWith('.css') ? { format: 'module', source: "export default '';", shortCircuit: true } : next(url, context),
});
Object.assign(globalThis, { __NO_AUTOPROMPT__: true });
// A Mac with Touch ID.
Object.assign(globalThis, {
	window: { electron: { remote: { systemPreferences: { promptTouchID: async () => undefined } } } },
});

const { default: BitjangPlugin } = await import('../src/main.ts');
const { deviceAuthAllowed, deviceAuthSwitchFrom, deviceAuthSwitchToStore, deviceSwitchProof, hashPassword, parseData } =
	await import('../src/logic.ts');

const PASSWORD = 'correct horse';
const encoded = await hashPassword(PASSWORD);

interface Internals {
	data: ReturnType<typeof parseData>;
	armed: boolean;
	native: unknown;
	deviceAuthSwitch: boolean;
	screen: { locked: boolean; lockCount: number; setNative(native: unknown): void; refresh(): void };
	deviceAuth: { wrap<T>(native: T): T };
	applyDesktopNative(): void;
	apply(data: ReturnType<typeof parseData>): void;
	setDeviceAuthSwitch(on: boolean, typed: string): Promise<object>;
}

function setup(data: unknown) {
	const stored = new Map<string, unknown>();
	const Plugin = BitjangPlugin as unknown as new () => object;
	const plugin = new Plugin() as Internals;
	Object.assign(plugin, {
		app: {
			loadLocalStorage: (key: string) => stored.get(key) ?? null,
			saveLocalStorage: (key: string, value: unknown) => void stored.set(key, value),
			workspace: { containerEl: { doc: { body: { classList: { toggle: () => undefined } } } } },
		},
		armed: true,
		data: parseData(data),
		screen: { locked: false, lockCount: 0, setNative: () => undefined, refresh: () => undefined },
		deviceAuth: { wrap: <T>(native: T) => native },
	});
	plugin.applyDesktopNative();
	return { plugin, stored };
}

test('the switch is on unless it was turned off; an unreadable password overrides it', () => {
	assert.equal(deviceAuthSwitchFrom(null), true);
	assert.equal(deviceAuthSwitchFrom(deviceAuthSwitchToStore(false)), false);
	assert.equal(deviceAuthSwitchFrom(deviceAuthSwitchToStore(true)), true);
	assert.equal(deviceAuthAllowed(false, false), false);
	assert.equal(deviceAuthAllowed(false, true), true);
});

test('changing the switch takes the typed password, never the device', () => {
	const set = { password: encoded, passwordUnreadable: false };
	const none = { password: null, passwordUnreadable: false };
	for (const on of [true, false]) {
		assert.equal(deviceSwitchProof(set, on, ''), 'type-password');
		assert.equal(deviceSwitchProof(set, on, 'x'), 'password');
		assert.equal(deviceSwitchProof({ password: null, passwordUnreadable: true }, on, 'x'), 'blocked');
	}
	assert.equal(deviceSwitchProof(none, true, ''), 'none');
	assert.equal(deviceSwitchProof(none, false, ''), 'blocked');
});

test('off and on again only with the right password', async () => {
	const { plugin, stored } = setup({ password: encoded });
	assert.notEqual(plugin.native, null);
	for (const typed of ['', 'wrong password']) assert.ok('error' in (await plugin.setDeviceAuthSwitch(false, typed)), typed);
	assert.notEqual(plugin.native, null);
	assert.ok('proof' in (await plugin.setDeviceAuthSwitch(false, PASSWORD)));
	assert.equal(plugin.native, null);
	assert.equal(stored.get('bitjang-device-auth'), 'off');
	for (const typed of ['', 'wrong password']) assert.ok('error' in (await plugin.setDeviceAuthSwitch(true, typed)), typed);
	assert.equal(plugin.native, null);
	assert.ok('proof' in (await plugin.setDeviceAuthSwitch(true, PASSWORD)));
	assert.notEqual(plugin.native, null);
});

test('nothing changes before the data is read, or while locked', async () => {
	const { plugin, stored } = setup({ password: encoded });
	plugin.armed = false;
	assert.ok('error' in (await plugin.setDeviceAuthSwitch(false, PASSWORD)));
	plugin.armed = true;
	plugin.screen.locked = true;
	assert.ok('error' in (await plugin.setDeviceAuthSwitch(false, PASSWORD)));
	assert.equal(stored.get('bitjang-device-auth'), undefined);
});

test('without a password it cannot be turned off, so a password from Sync traps no one', async () => {
	const { plugin, stored } = setup(null);
	assert.ok('error' in (await plugin.setDeviceAuthSwitch(false, '')));
	assert.notEqual(plugin.native, null);
	assert.equal(stored.size, 0);
});

test('switched off, the dialog is offered only while the saved password cannot be read', () => {
	const { plugin } = setup({ password: encoded });
	plugin.deviceAuthSwitch = false;
	plugin.applyDesktopNative();
	assert.equal(plugin.native, null);
	plugin.apply(parseData({ password: 'damaged' }));
	assert.notEqual(plugin.native, null);
	plugin.apply(parseData({ password: encoded }));
	assert.equal(plugin.native, null);
});

/** Starts a change with the right password and lets `during` happen while the password is checked. */
async function whileChecked(during: (plugin: Internals) => void) {
	const { plugin, stored } = setup({ password: encoded });
	const change = plugin.setDeviceAuthSwitch(false, PASSWORD);
	// Past the start of the check, long before PBKDF2 is done.
	await new Promise((resolve) => setTimeout(resolve, 5));
	during(plugin);
	return { outcome: await change, plugin, stored };
}

test('a lock during the check drops the change, also when it was unlocked again', async () => {
	for (const during of [
		(plugin: Internals) => void (plugin.screen.locked = true),
		(plugin: Internals) => void plugin.screen.lockCount++,
	]) {
		const { outcome, plugin, stored } = await whileChecked(during);
		assert.deepEqual(outcome, { error: 'relocked' });
		assert.equal(stored.get('bitjang-device-auth'), undefined);
		assert.notEqual(plugin.native, null);
	}
});

test('a password that Sync changes during the check drops the change', async () => {
	const other = await hashPassword('another password');
	for (const password of [other, 'damaged']) {
		const { outcome, stored } = await whileChecked((plugin) => void (plugin.data = parseData({ password })));
		assert.deepEqual(outcome, { error: 'failed' });
		assert.equal(stored.get('bitjang-device-auth'), undefined);
	}
});

test('turning it off, or Sync making the password readable again, ends an open dialog', async () => {
	let cancelled = 0;
	const { plugin } = setup({ password: encoded });
	plugin.deviceAuth = { wrap: <T>(native: T) => ({ ...native, cancel: () => void cancelled++ }) };
	plugin.applyDesktopNative();
	await plugin.setDeviceAuthSwitch(false, PASSWORD);
	assert.equal(cancelled, 1);
	plugin.apply(parseData({ password: 'damaged' }));
	cancelled = 0;
	plugin.apply(parseData({ password: encoded }));
	assert.equal(cancelled, 1);
	assert.equal(plugin.native, null);
});

test('the switch is offered only on a Mac or Windows computer that has a dialog', async () => {
	const { Platform } = (await import('obsidian' as string)) as { Platform: Record<string, boolean> };
	const { plugin } = setup({ password: encoded });
	const shown = () => (plugin as unknown as { hasDeviceSwitch: boolean }).hasDeviceSwitch;
	assert.equal(shown(), true);
	Object.assign(Platform, { isMacOS: false, isWin: true });
	assert.equal(shown(), true, 'Windows');
	Object.assign(Platform, { isMacOS: true, isWin: false });
	for (const platform of [{ isLinux: true }, { isDesktopApp: false }]) {
		const before = { ...Platform };
		Object.assign(Platform, platform);
		assert.equal(shown(), false, JSON.stringify(platform));
		Object.assign(Platform, { isLinux: false }, before);
	}
	const { electron } = window as unknown as { electron: unknown };
	Object.assign(window, { electron: undefined });
	assert.equal(shown(), false, 'no dialog');
	Object.assign(window, { electron });
});
