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
- A change to what `PRIVACY.md` says also changes its effective date, in both languages.
- Keep user-facing text in English with sentence case, and update the Korean strings and `README.ko.md` if you change it.
- Do not add network access, telemetry, or anything that downloads or installs code.
- Do not report security problems in a public issue; see [SECURITY.md](SECURITY.md).
- Bug reports and questions go to the [issues](https://github.com/jihoon416/obsidian-bitjang/issues). Blank issues are off: use the bug report form, also for a question.

## Releasing (maintainer)

Both workflows are started from the Actions page, on the web or in GitHub Mobile, on `main`.

1. **Prepare release** with the new version. It pushes a `release/<version>` branch; open the pull request from the link in the run summary and replace the TODO lines in `docs/release-notes/<version>.md` there. If the Android helper changed (other than comments) since the latest release, also raise `VERSION_CODE` and `VERSION_NAME` in `android/build.sh` and `android/build-aab.sh`.
2. Merge when CI passes and wait for CI on `main`.
3. **Release**. It creates a draft with the plugin files and the helper APK; check it and publish it on the Releases page, or set `publish`. Publishing creates the tag. A newly signed helper also goes to Google Play (see below).

The APK is signed again only when `VERSION_CODE` is higher than that of the latest release's APK; otherwise that release's APK is checked and attached again. A run stops if `android/src`, `android/res`, `android/AndroidManifest.xml` or `android/build.sh` changed in more than comments without a new `VERSION_CODE` (`android/helper-plan.mjs`), because a published release cannot be changed. `helper=reuse` attaches the released APK anyway, with a warning. A signing run waits until the maintainer approves the `release-signing` environment. `dry_run` builds and signs the APK without creating a release or touching Play.

The signing key is in that environment's secrets, put there once with `android/set-signing-secrets.sh` (run it again if the key changes). The iOS app and other app stores are not updated by the workflow.

### Google Play

With `play=upload` (the default), a run that signs a new helper APK also sends the app bundle to the closed testing track (`alpha`), never to production. After the draft is created, the run waits until the maintainer approves the `play-upload` environment; with `publish`, the release is published only after the upload succeeded. The upload stops if changes are already in review on Play. If it fails, the draft stays: fix the cause and use "Re-run failed jobs", which builds from the same commit (if the fix needs a new commit, delete the draft and run **Release** again). `play=off` leaves Play alone.

If Play says that the changes cannot be sent for review automatically (for example after a rejection), the workflow cannot upload until that is resolved in Play Console. The signed bundle is not stored, so build and sign it locally (`android/build-aab.sh`, `android/sign-aab.sh`), send it in Play Console and publish the draft by hand.

If the versionCode is on the track already, nothing is sent and the run passes with a warning: Play keeps the bundle it has.

`play=check` creates no release and commits nothing on Play: it builds and signs the bundle, signs in, and looks up the track. If Play does not have the versionCode yet, it also uploads and validates the bundle in an edit that is then dropped.

Set up once, all in the `play-upload` environment (required reviewer: the maintainer; `main` only; no admin bypass):

| Kind | Name | Value |
|---|---|---|
| variable | `PLAY_WIF_PROVIDER` | `projects/<number>/locations/global/workloadIdentityPools/<pool>/providers/<provider>` |
| variable | `PLAY_SERVICE_ACCOUNT` | the service account's email |
| variable | `PLAY_PACKAGE_NAME` | `io.github.jihoon416.bitjang` |
| secret | `UPLOAD_KEYSTORE_B64`, `UPLOAD_KEYSTORE_PASSWORD` | put there with `android/set-upload-secrets.sh` |

In Google Cloud: enable the Google Play Android Developer, IAM Service Account Credentials and Security Token Service APIs; make a service account without project roles; make a workload identity pool with an OIDC provider for `https://token.actions.githubusercontent.com`, mapping `google.subject=assertion.sub` and `attribute.repository_id=assertion.repository_id`, with the condition below; give the principal set of this repository's ID in that pool `roles/iam.workloadIdentityUser` on the service account. In Play Console, invite the service account for this app only, with the permission to release to testing tracks and no production permission.

```
assertion.repository_id == '1500939954' && assertion.environment == 'play-upload' && assertion.ref == 'refs/heads/main'
```

## License

This project is under the MIT License (see `LICENSE`). Contributions are made under the same license.
