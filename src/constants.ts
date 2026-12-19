// No `obsidian` import, so `node --test` can load this file.

/**
 * Linked in the connect dialog; opened only when the user selects the link, and the
 * plugin downloads nothing. Android: the latest release, which must carry the APK.
 * iOS: there is nothing to download, only how to build the app. Change these to the
 * store pages once the apps are listed.
 */
export const HELPER_INSTALL_URL = {
	android: 'https://github.com/jihoon416/obsidian-bitjang/releases/latest',
	ios: 'https://github.com/jihoon416/obsidian-bitjang/tree/main/ios#build-and-install',
} as const;

/**
 * Android package of the helper app (android/AndroidManifest.xml). The helper
 * sends its answer to Obsidian's own package and the plugin accepts only an
 * `obsidian://bitjang` link whose nonce and signature check out; the package
 * name is kept here so that docs and tests name the same app.
 */
export const HELPER_PACKAGE = 'io.github.jihoon416.bitjang';

/** URL scheme the plugin uses to start the helper app (its `GateActivity` filter). */
export const HELPER_SCHEME = 'bitjang-helper';
