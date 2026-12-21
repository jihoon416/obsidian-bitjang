// Decides, for the release workflow, whether the helper APK has to be signed again.
//
//   node android/helper-plan.mjs RELEASED_VERSION_CODE auto|reuse
//
// Prints `sign=true` or `sign=false`. The decision is the versionCode: a higher one
// in android/build.sh is signed, the released one is reused. Reusing stops with an
// error if what goes into the APK differs, other than in comments, from the first
// release that had this versionCode: that change would be left out of the release,
// and a published release cannot be fixed. `reuse` turns the error into a warning.
import { execFileSync } from "node:child_process";

const SOURCES = ["android/src", "android/res", "android/AndroidManifest.xml", "android/build.sh"];

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });

function versionCode(ref) {
	const found = /^VERSION_CODE=\$\{VERSION_CODE:-(\d+)\}$/m.exec(git("show", `${ref}:android/build.sh`));
	return found ? Number(found[1]) : null;
}

/** Path to blob id, for every file that goes into the APK. */
function files(ref) {
	return new Map(
		git("ls-tree", "-r", "-z", ref, "--", ...SOURCES)
			.split("\0")
			.filter(Boolean)
			.map((line) => {
				const [meta, path] = line.split("\t");
				return [path, meta];
			}),
	);
}

/** A file without its comments, indentation and empty lines. */
function code(ref, path) {
	let text = git("show", `${ref}:${path}`);
	if (path.endsWith(".java")) {
		// String and character literals are matched first, so that "//" in them stays.
		text = text.replace(
			/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
			(_, literal) => literal ?? " ",
		);
	} else if (path.endsWith(".xml")) {
		text = text.replace(/(<!\[CDATA\[[\s\S]*?\]\]>)|<!--[\s\S]*?-->/g, (_, cdata) => cdata ?? " ");
	} else if (path.endsWith(".sh")) {
		text = text.replace(/^[ \t]*#.*$/gm, "");
	}
	return text
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean)
		.join("\n");
}

/** The files that differ between two commits in more than comments. */
function changed(from, to) {
	const before = files(from);
	const after = files(to);
	return [...new Set([...before.keys(), ...after.keys()])].filter((path) => {
		if (before.get(path) === after.get(path)) return false;
		if (!before.has(path) || !after.has(path)) return true;
		if (!/\.(java|xml|sh)$/.test(path)) return true;
		return code(from, path) !== code(to, path);
	});
}

function fail(message) {
	console.error(message);
	process.exit(1);
}

function warn(message) {
	// Standard error, so that standard output stays the step's output.
	console.error(`::warning title=Helper APK::${message}`);
}

const [releasedText, mode] = process.argv.slice(2);
if (!/^\d+$/.test(releasedText ?? "") || !["auto", "reuse"].includes(mode)) {
	fail("usage: helper-plan.mjs RELEASED_VERSION_CODE auto|reuse");
}
const released = Number(releasedText);
const current = versionCode("HEAD");
if (current === null) fail("No VERSION_CODE=${VERSION_CODE:-N} line in android/build.sh");

let sign = false;
if (current > released) {
	if (mode === "reuse") {
		warn(`android/build.sh has versionCode ${current}, but the released APK (${released}) is attached as asked.`);
	} else {
		sign = true;
	}
} else {
	if (current < released) {
		const message = `android/build.sh has versionCode ${current}, lower than the released ${released}.`;
		if (mode !== "reuse") fail(message);
		warn(message);
	}
	const base = git("tag", "--list", "--merged", "HEAD", "--sort=v:refname")
		.split("\n")
		.filter((tag) => /^\d+\.\d+\.\d+$/.test(tag))
		.find((tag) => versionCode(tag) === released);
	const paths = base ? changed(base, "HEAD") : null;
	if (paths === null || paths.length > 0) {
		const message = paths
			? `The helper app changed since ${base} without a new versionCode: ${paths.join(", ")}.`
			: `No release tag has versionCode ${released}, so the helper sources cannot be compared.`;
		if (mode !== "reuse") {
			fail(
				`${message}\nRaise VERSION_CODE and VERSION_NAME in android/build.sh and build-aab.sh, ` +
					"or, if the released APK is the right one, run Release with helper=reuse.",
			);
		}
		warn(`${message} The released APK is attached as asked.`);
	}
}
console.log(`sign=${sign}`);
