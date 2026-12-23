import { setIcon } from 'obsidian';
import { t } from './i18n.ts';

/** Puts an eye button after a password field that is already in the DOM. It starts masked. */
export function addRevealButton(input: HTMLInputElement): void {
	// The main window's helpers: a window that has just been opened may not have
	// its own yet. Inserting moves the elements into the field's document.
	const wrap = createDiv();
	wrap.className = 'bitjang-reveal';
	const button = createEl('button');
	button.type = 'button';
	button.className = 'bitjang-eye';
	input.before(wrap);
	wrap.append(input, button);
	// A shown password is not for the keyboard to correct.
	input.spellcheck = false;
	input.setAttribute('autocapitalize', 'off');
	input.setAttribute('autocorrect', 'off');
	show(input, button, false);
	// Keeps the focus in the field, so that a phone's keyboard stays open.
	button.addEventListener('mousedown', (event) => event.preventDefault());
	button.addEventListener('click', () => show(input, button, input.type === 'password'));
}

/** Masks every field of a window again. */
export function maskPasswords(doc: Document): void {
	for (const wrap of Array.from(doc.querySelectorAll('.bitjang-reveal'))) {
		const input = wrap.querySelector('input');
		const button = wrap.querySelector('button');
		if (input && button) show(input, button, false);
	}
}

function show(input: HTMLInputElement, button: HTMLButtonElement, visible: boolean): void {
	const { selectionStart, selectionEnd } = input;
	input.type = visible ? 'text' : 'password';
	// Android's WebView moves the caret to the start after the type changes, once
	// this task is over: it is put back after that.
	input.ownerDocument.defaultView?.setTimeout(() => input.setSelectionRange(selectionStart, selectionEnd));
	button.setAttribute('aria-label', visible ? t('reveal.hide') : t('reveal.show'));
	setIcon(button, visible ? 'eye-off' : 'eye');
}
