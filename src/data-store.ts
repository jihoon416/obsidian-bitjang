// Writes data.json. No `obsidian` import (the file access is injected), so `node --test` can load this file.
import { isNewerData, mergeData, parseData, passwordChangedSince, type DataChange, type PluginData, type SaveResult } from './logic.ts';

export interface DataIO {
	/** Obsidian's `loadData`: `undefined` for a file that is not JSON, `null` for no file. */
	load(): Promise<unknown>;
	/** Obsidian's `saveData`, which swallows write errors. */
	save(data: Record<string, unknown>): Promise<void>;
}

export interface SaveOutcome {
	result: SaveResult;
	/** True if the file on disk is from a newer version. */
	newer: boolean;
	/** What the file holds now; only for `ok`. */
	data: PluginData | null;
}

/**
 * All writes of data.json, one at a time. Each one reads the file right before it
 * writes (Sync may have brought a newer file, other keys, or another device's
 * password) and changes only the keys of its own change: the password is written
 * only by a change that carries one. So an older value in memory, a save that was
 * slow, or a Sync that arrives late can never put back an old password.
 */
export class DataStore {
	private tail: Promise<unknown> = Promise.resolve();
	private readonly io: DataIO;
	private readonly lockOn: () => boolean;

	/** `lockOn`: whether this device has a lock that a broken file must not remove. */
	constructor(io: DataIO, lockOn: () => boolean) {
		this.io = io;
		this.lockOn = lockOn;
	}

	update(change: DataChange): Promise<SaveOutcome> {
		const run = this.tail.then(() => this.write(change));
		// A failure reaches the caller of that change, and does not stop the ones behind it.
		this.tail = run.catch(() => undefined);
		return run;
	}

	private async write(change: DataChange): Promise<SaveOutcome> {
		const current: unknown = await this.io.load();
		if (isNewerData(current)) return { result: 'newer', newer: true, data: null };
		// A file that cannot be read as JSON, while a lock is on: writing "no password" over
		// it would remove the lock. Only a new password may replace it.
		if (current === undefined && change.password === undefined && this.lockOn()) {
			return { result: 'failed', newer: false, data: null };
		}
		// Sync may have brought another password since the user proved to know it.
		if (change.replaces && passwordChangedSince(current, change.replaces)) {
			return { result: 'changed', newer: false, data: null };
		}
		const merged = mergeData(current, change);
		await this.io.save(merged);
		// Obsidian swallows write errors, so read it back.
		const stored = parseData(await this.io.load());
		const expected = parseData(merged);
		if (
			stored.password !== expected.password ||
			stored.passwordUnreadable !== expected.passwordUnreadable ||
			stored.autoLockMinutes !== expected.autoLockMinutes ||
			stored.relockGraceSeconds !== expected.relockGraceSeconds
		) {
			return { result: 'failed', newer: false, data: null };
		}
		return { result: 'ok', newer: false, data: stored };
	}
}
