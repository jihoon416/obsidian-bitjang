// No `obsidian` import, so `node --test` can load this file.

/**
 * Where the user can download the Android helper app. Shown in the setup dialog.
 * Left empty until the app has a public page (Google Play, F-Droid, or the releases
 * page of the repository). Empty: the dialog points to the README.
 */
export const HELPER_INSTALL_URL = '' as string;

/**
 * Android package of the helper app (android/AndroidManifest.xml). The helper
 * sends its answer to Obsidian's own package and the plugin accepts only an
 * `obsidian://bitjang` link whose nonce and signature check out; the package
 * name is kept here so that docs and tests name the same app.
 */
export const HELPER_PACKAGE = 'io.github.jihoon416.bitjang';

/** URL scheme the plugin uses to start the helper app (its `GateActivity` filter). */
export const HELPER_SCHEME = 'bitjang-helper';
