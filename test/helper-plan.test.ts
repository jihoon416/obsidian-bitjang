import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../android/helper-plan.mjs", import.meta.url));
const repos: string[] = [];
after(() => repos.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const BASE = {
	"android/build.sh": "#!/bin/sh\n# Build.\nVERSION_CODE=${VERSION_CODE:-9}\nbuild\n",
	"android/AndroidManifest.xml": "<manifest>\n<!-- one -->\n<application/>\n</manifest>\n",
	"android/src/A.java": '/** Doc. */\nclass A {\n\tString url = "bitjang://x"; // note\n}\n',
	"android/res/values/strings.xml": "<resources>\n<string>a</string>\n</resources>\n",
};

/** A repository with one release tag, then a commit that writes `changes`. */
function plan(changes: Record<string, string>, mode = "auto", released = "9") {
	const dir = mkdtempSync(join(tmpdir(), "helper-plan-"));
	repos.push(dir);
	const git = (...args: string[]) =>
		execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", "-c", "commit.gpgsign=false",
			"-c", "tag.gpgsign=false", ...args], { cwd: dir, stdio: "pipe" });
	const write = (files: Record<string, string>) => {
		for (const [path, text] of Object.entries(files)) {
			mkdirSync(dirname(join(dir, path)), { recursive: true });
			writeFileSync(join(dir, path), text);
		}
		git("add", "-A");
		git("commit", "--allow-empty", "-m", "c");
	};
	git("init", "-q");
	write(BASE);
	git("tag", "0.1.0");
	write(changes);
	return spawnSync(process.execPath, [script, released, mode], { cwd: dir, encoding: "utf8" });
}

void test("unchanged and comment-only sources reuse the released APK", () => {
	const commentsOnly = {
		"android/build.sh": "#!/bin/sh\n# Build the APK.\n# More.\nVERSION_CODE=${VERSION_CODE:-9}\nbuild\n",
		"android/AndroidManifest.xml": "<manifest>\n<!-- one\n two -->\n<application/>\n</manifest>\n",
		"android/src/A.java": '/**\n * Longer doc.\n */\nclass A {\n\tString url = "bitjang://x"; /* other */\n}\n',
	};
	for (const changes of [{}, commentsOnly]) {
		const result = plan(changes);
		assert.equal(result.status, 0, result.stderr);
		assert.equal(result.stdout, "sign=false\n");
	}
});

void test("a code change without a new versionCode stops, unless reuse is asked for", () => {
	const changes: Record<string, string>[] = [
		// Only inside a string that looks like a comment.
		{ "android/src/A.java": '/** Doc. */\nclass A {\n\tString url = "bitjang://y"; // note\n}\n' },
		{ "android/res/values/strings.xml": "<resources>\n<string>b</string>\n</resources>\n" },
		{ "android/src/B.java": "class B {}\n" },
		{ "android/build.sh": "#!/bin/sh\n# Build.\nVERSION_CODE=${VERSION_CODE:-9}\nbuild --more\n" },
	];
	for (const change of changes) {
		const stopped = plan(change);
		assert.equal(stopped.status, 1);
		assert.equal(stopped.stdout, "");
		const reused = plan(change, "reuse");
		assert.equal(reused.stdout, "sign=false\n");
		assert.match(reused.stderr, /::warning/);
	}
});

void test("the versionCode decides", () => {
	const bumped = { "android/build.sh": "VERSION_CODE=${VERSION_CODE:-10}\nbuild\n" };
	assert.equal(plan(bumped).stdout, "sign=true\n");
	assert.equal(plan(bumped, "reuse").stdout, "sign=false\n");
	assert.equal(plan({}, "auto", "10").status, 1);
	// No tag has the released versionCode: nothing to compare with.
	assert.equal(plan({ "android/build.sh": "VERSION_CODE=${VERSION_CODE:-8}\n" }, "auto", "8").status, 1);
});
