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

`pnpm test` runs the unit tests in `test/`; on a Mac with Xcode it also checks the iOS helper's protocol code (see [`ios/`](ios/README.md)). `test/container/` holds a Linux container test run that needs Docker and is not part of CI.

## Pull requests

- Say which platforms you tested on a real device and which you did not. The README states per-platform status only for what was actually tried.
- Keep user-facing text in English with sentence case, and update the Korean strings and `README.ko.md` if you change it.
- Do not add network access, telemetry, or anything that downloads or installs code.
- Do not report security problems in a public issue; see [SECURITY.md](SECURITY.md).
- Bug reports and questions go to the [issues](https://github.com/jihoon416/obsidian-bitjang/issues). Blank issues are off: use the bug report form, also for a question.

## License

This project is under the MIT License (see `LICENSE`). Contributions are made under the same license.

`pnpm run build:e2e` makes a test build in `e2e-build/main.js` with the automatic biometric prompt turned off. Do not distribute it.
