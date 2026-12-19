/** Capacitor fires these on the document; `pause` is already known as a media event. */
interface DocumentEventMap {
	resume: Event;
}

/** Set by esbuild; true only in the e2e test build. */
declare const __NO_AUTOPROMPT__: boolean;

/** esbuild loads .css imports as text (see esbuild.config.mjs). */
declare module '*.css' {
	const text: string;
	export default text;
}
