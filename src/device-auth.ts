// No `obsidian` import, so `node --test` can load this file.
import type { NativeResult } from './logic.ts';
import type { NativeAuth } from './native-auth.ts';

/** Kept on the window, which outlives the plugin: a reload must find a dialog that is still open. */
const PENDING = Symbol.for('bitjang.pending');

/** Device-local mark that stays behind if the app dies while the dialog is open. */
export interface InflightMark {
	isSet(): boolean;
	set(on: boolean): void;
}

/** When the device's dialog opens: never two at once, and by itself at most once. */
export class DeviceAuth {
	private readonly host: { [PENDING]?: Promise<NativeResult> };
	private readonly mark: InflightMark;
	private awaitingFocus = false;

	constructor(host: object, mark: InflightMark) {
		this.host = host;
		this.mark = mark;
	}

	wrap(native: NativeAuth): NativeAuth {
		return {
			...native,
			// Joins a dialog that is already open, also one from before a plugin reload.
			authenticate: (win) => {
				this.awaitingFocus = false;
				return this.host[PENDING] ?? this.open(native, win);
			},
			cancel: () => {
				native.cancel();
				// A killed prompt has no result left to wait for.
				if (native.cancelEndsPrompt) delete this.host[PENDING];
			},
		};
	}

	/** A lock that must not open the dialog by itself: forget a wait for the focus. */
	stopWaiting(): void {
		this.awaitingFocus = false;
	}

	passwordAccepted(): void {
		// A dialog that is still open keeps its mark until it returns.
		if (!this.host[PENDING]) this.mark.set(false);
	}

	/** At start-up, under the lock. `run` must end up in `authenticate`. */
	start(focused: Window | undefined, main: Window, autoPrompt: boolean, run: (win: Window) => void): void {
		// Takes over the result of the open dialog; this opens nothing.
		if (this.host[PENDING]) return run(focused ?? main);
		if (!autoPrompt || this.mark.isSet()) return;
		// Without focus the dialog would come up over another app.
		if (focused) run(focused);
		else this.awaitingFocus = true;
	}

	/** A window of the app got the focus. */
	focused(win: Window, run: (win: Window) => void): void {
		if (!this.awaitingFocus) return;
		this.awaitingFocus = false;
		if (!this.mark.isSet()) run(win);
	}

	private open(native: NativeAuth, win: Window): Promise<NativeResult> {
		this.mark.set(true);
		const dialog: Promise<NativeResult> = native.authenticate(win).finally(() => {
			const current = this.host[PENDING];
			if (current !== undefined && current !== dialog) return;
			delete this.host[PENDING];
			this.mark.set(false);
		});
		this.host[PENDING] = dialog;
		return dialog;
	}
}
