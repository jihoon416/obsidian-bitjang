/** Set by esbuild; true only in the e2e test build. */
declare const __NO_AUTOPROMPT__: boolean;

/** esbuild loads .css imports as text (see esbuild.config.mjs). */
declare module '*.css' {
	const text: string;
	export default text;
}
