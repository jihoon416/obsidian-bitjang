// Code prepended to the SCRATCH copy of main.js inside the container. It runs in
// the renderer before any plugin code, so also on a cold start:
//  1. (localStorage 'ag-platform' != 'linux') gives THIS PLUGIN ONLY a `Platform`
//     that says macOS. Obsidian itself keeps seeing Linux (Mod = Ctrl);
//  2. replaces window.electron.remote.systemPreferences with a fake, and throws
//     (= the plugin does not load) if the fake is not in place;
//  3. records every frame or DOM change in which the sentinel note is in a
//     document that has no opaque full-window cover.
// Linux Electron has no Touch ID, so no real dialog can ever appear here.

function fakePlatform(realRequire) {
	if (window.localStorage.getItem('ag-platform') === 'linux') return realRequire;
	const real = realRequire('obsidian');
	const fake = { isMacOS: true, isWin: false, isLinux: false };
	const Platform = new Proxy(real.Platform, { get: (t, k) => (k in fake ? fake[k] : t[k]) });
	const module = Object.create(real, { Platform: { value: Platform, enumerable: true } });
	window.__agFakeMac = true;
	return (id) => (id === 'obsidian' ? module : realRequire(id));
}

function prelude() {
	const w = window;
	const ls = w.localStorage;
	if (!w.electron?.remote?.systemPreferences?.__fake) {
		const real = w.electron;
		if (!real?.remote) throw new Error('e2e: no window.electron.remote to replace');
		const fake = {
			__fake: true,
			canPromptTouchID: () => true,
			promptTouchID(reason) {
				(w.__agCalls ||= []).push({ reason, focused: document.hasFocus() });
				const mode = ls.getItem('ag-fake-mode') || 'reject';
				if (mode === 'success') return Promise.resolve();
				if (mode === 'reject') return Promise.reject(new Error('fake: user cancelled'));
				return new Promise((resolve, reject) => (w.__agPending ||= []).push({ resolve, reject }));
			},
		};
		const remote = new Proxy({}, { get: (_, k) => (k === 'systemPreferences' ? fake : real.remote[k]) });
		w.electron = new Proxy({}, { get: (_, k) => (k === 'remote' ? remote : real[k]) });
	}
	if (w.electron.remote.systemPreferences.__fake !== true) throw new Error('e2e: fake systemPreferences not installed');

	if (w.__agMon) return;
	const SENTINEL = 'SENTINEL-7f3a';
	const mon = (w.__agMon = { samples: 0, withNote: 0, covered: 0, leaks: [], docs: new Set([document]) });
	const coverOf = (doc) =>
		Array.from(doc.body.children).find((e) => {
			if (!e.classList.contains('bitjang')) return false;
			const win = doc.defaultView;
			const s = win.getComputedStyle(e);
			const r = e.getBoundingClientRect();
			const alpha = /^rgba\(.*,\s*([\d.]+)\)$/.exec(s.backgroundColor);
			return (
				s.display !== 'none' && s.visibility === 'visible' && s.opacity === '1' && s.position === 'fixed' &&
				s.zIndex === '2147483647' && s.backgroundColor !== 'transparent' && (!alpha || Number(alpha[1]) === 1) &&
				r.left <= 0 && r.top <= 0 && r.right >= win.innerWidth && r.bottom >= win.innerHeight
			);
		});
	mon.coverOf = coverOf;
	const sample = (why) => {
		for (const doc of mon.docs) {
			if (!doc.body || !doc.defaultView) continue;
			mon.samples++;
			const hasNote = Array.from(doc.body.children).some(
				(e) => !e.classList.contains('bitjang') && e.textContent.includes(SENTINEL),
			);
			// The element, not `document.title`: the cover replaces that getter.
			const title = doc.querySelector('title')?.textContent ?? '';
			const titleLeak = /sentinel/i.test(title);
			if (!hasNote && !titleLeak) continue;
			mon.withNote++;
			if (coverOf(doc)) {
				mon.covered++;
				if (titleLeak && mon.leaks.length < 50) mon.leaks.push({ why, title, covered: true });
			} else if (mon.leaks.length < 50) {
				mon.leaks.push({ why, hasNote, title, t: Math.round(performance.now()) });
			}
		}
	};
	const watch = (doc) => {
		mon.docs.add(doc);
		new MutationObserver(() => sample('mutation')).observe(doc.documentElement, {
			childList: true,
			subtree: true,
			characterData: true,
		});
	};
	mon.noteAtPreludeTime = document.body.textContent.includes(SENTINEL);
	mon.watch = watch;
	// Armed later (microtask): the plugin's synchronous onload runs right after this code.
	queueMicrotask(() => {
		watch(document);
		sample('start');
		const frame = () => {
			sample('frame');
			requestAnimationFrame(frame);
		};
		requestAnimationFrame(frame);
		setInterval(() => sample('timer'), 16);
		w.app?.workspace?.on('window-open', (_, win) => queueMicrotask(() => watch(win.document)));
	});
}

// `require` is a parameter of the function Obsidian wraps around main.js.
export const PRELUDE = `require = (${fakePlatform})(require);\n;(${prelude})();`;
