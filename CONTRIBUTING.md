# Contributing

Thanks for looking. This is a small project with one maintainer, so please keep changes focused.

## Setup

Node 26 (the LTS release CI uses) and [pnpm](https://pnpm.io/installation). The exact pnpm version is pinned by `packageManager` in `package.json`, and a different pnpm switches to it by itself.

```sh
pnpm install --frozen-lockfile
pnpm run lint
pnpm test
pnpm run build
```

`pnpm run build:e2e` makes a test build in `e2e-build/main.js` with the automatic biometric prompt turned off. Do not distribute it.

`pnpm test` runs the unit tests in `test/`; on a Mac with Xcode it also checks the iOS helper's protocol code (see [`ios/`](ios/README.md)). `test/container/` holds a Linux container test run that needs Docker and is not part of CI.

## Pull requests

- Say which platforms you tested on a real device and which you did not. The README states per-platform status only for what was actually tried.
- Keep user-facing text in English with sentence case, and update the Korean strings and `README.ko.md` if you change it.
- Do not add network access, telemetry, or anything that downloads or installs code.
- Do not report security problems in a public issue; see [SECURITY.md](SECURITY.md).
- Bug reports and questions go to the [issues](https://github.com/jihoon416/obsidian-bitjang/issues). Blank issues are off: use the bug report form, also for a question.

## Releasing (maintainer)

Both workflows are started from the Actions page, on the web or in GitHub Mobile, on `main`.

1. **Prepare release** with the new version. It pushes a `release/<version>` branch; open the pull request from the link in the run summary and replace the TODO lines in `docs/release-notes/<version>.md` there. If the Android helper changed (other than comments) since the latest release, also raise `VERSION_CODE` and `VERSION_NAME` in `android/build.sh` and `android/build-aab.sh`.
2. Merge when CI passes and wait for CI on `main`.
3. **Release**. It creates a draft with the plugin files and the helper APK; check it and publish it on the Releases page, or set `publish`. Publishing creates the tag.

The APK is signed again only when `VERSION_CODE` is higher than that of the latest release's APK; otherwise that release's APK is checked and attached again. A run stops if `android/src`, `android/res`, `android/AndroidManifest.xml` or `android/build.sh` changed in more than comments without a new `VERSION_CODE` (`android/helper-plan.mjs`), because a published release cannot be changed. `helper=reuse` attaches the released APK anyway, with a warning. A signing run waits until the maintainer approves the `release-signing` environment. `dry_run` builds and signs without creating a release.

The signing key is in that environment's secrets, put there once with `android/set-signing-secrets.sh` (run it again if the key changes). The app stores are not updated by the workflow.

## License

This project is under the MIT License (see `LICENSE`). Contributions are made under the same license.
