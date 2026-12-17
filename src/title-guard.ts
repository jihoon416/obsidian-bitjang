// No `obsidian` import, so `node --test` can load this file.

function titleAccessor(doc: object): PropertyDescriptor {
	for (let proto: unknown = Object.getPrototypeOf(doc); proto; proto = Object.getPrototypeOf(proto)) {
		const found = Object.getOwnPropertyDescriptor(proto, 'title');
		if (found?.get && found.set) return found;
	}
	throw new Error('document.title cannot be intercepted');
}

/**
 * Keeps the window title at `placeholder` and returns a function that restores it.
 * The setter itself is taken over: a title that is written and then reverted has
 * already reached the native window.
 */
export function guardTitle(doc: Document, placeholder: string): () => void {
	const native = titleAccessor(doc);
	const read = () => native.get?.call(doc) as string;
	const write = (value: string) => native.set?.call(doc, value);
	let title = read();
	Object.defineProperty(doc, 'title', {
		configurable: true,
		get: () => placeholder,
		set: (value: unknown) => {
			title = String(value);
		},
	});
	write(placeholder);
	// For edits of the <title> element, which bypass the setter.
	const observer = new MutationObserver(() => {
		if (read() === placeholder) return;
		title = read();
		write(placeholder);
	});
	observer.observe(doc.head, { childList: true, subtree: true, characterData: true });
	return () => {
		observer.disconnect();
		delete (doc as { title?: string }).title;
		write(title);
	};
}
