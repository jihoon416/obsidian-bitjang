// The phone start-up snippet. The community registry installs only main.js,
// manifest.json and styles.css, so the plugin writes this file itself.
// No `obsidian` import, so `node --test` can load this file.

/** File name without `.css`: what Obsidian lists under CSS snippets. */
export const STARTUP_SNIPPET = 'bitjang-mobile-startup';

/** The part of Obsidian's `DataAdapter` that is needed. */
export interface SnippetFiles {
	exists(path: string): Promise<boolean>;
	mkdir(path: string): Promise<void>;
	write(path: string, data: string): Promise<void>;
}

/**
 * Writes `<configDir>/snippets/bitjang-mobile-startup.css` if there is no such
 * file, and returns true if it did. An existing file is never written to. Does
 * not turn the snippet on.
 */
export async function createStartupSnippet(files: SnippetFiles, configDir: string, css: string): Promise<boolean> {
	const folder = `${configDir}/snippets`;
	const path = `${folder}/${STARTUP_SNIPPET}.css`;
	if (await files.exists(path)) return false;
	if (!(await files.exists(folder))) await files.mkdir(folder);
	await files.write(path, css);
	return true;
}

export interface SnippetDeps {
	/** Writes the file if it is missing. */
	create(): Promise<void>;
	/** Obsidian's switch, or null where it cannot be reached. */
	snippets(): { isOn(name: string): boolean; set(name: string, on: boolean): Promise<void> } | null;
	/** Kept per device: true once the snippet was turned on by itself, or the user chose. */
	isDecided(): boolean;
	setDecided(): void;
}

/**
 * Everything that touches the snippet, one at a time: two creations cannot
 * collide, and a choice made with the switch always comes after, and so wins
 * over, an automatic turning on that was already under way.
 */
export class StartupSnippet {
	private last: Promise<unknown> = Promise.resolve();
	private readonly deps: SnippetDeps;

	constructor(deps: SnippetDeps) {
		this.deps = deps;
	}

	create(): Promise<void> {
		return this.queue(() => this.deps.create());
	}

	/** For a password that is set: turns the snippet on, once ever on this device. */
	turnOnOnce(): Promise<void> {
		return this.queue(async () => {
			const snippets = this.deps.snippets();
			if (this.deps.isDecided() || !snippets) return;
			await this.deps.create();
			await snippets.set(STARTUP_SNIPPET, true);
			// Recorded only when it took: otherwise the next time tries again.
			if (snippets.isOn(STARTUP_SNIPPET)) this.deps.setDecided();
		});
	}

	/** The switch in the settings. */
	choose(on: boolean): Promise<void> {
		return this.queue(async () => {
			const snippets = this.deps.snippets();
			if (!snippets) throw new Error('CSS snippets cannot be switched');
			// The file may have been deleted since the app started.
			if (on) await this.deps.create();
			await snippets.set(STARTUP_SNIPPET, on);
			this.deps.setDecided();
		});
	}

	private queue(job: () => Promise<void>): Promise<void> {
		const next = this.last.then(job);
		this.last = next.catch(() => undefined);
		return next;
	}
}
