#!/bin/sh
# Protocol checks of the helper app, on a Mac with Xcode. `pnpm test` runs them too.
#   sh ios/test.sh [output]     with an output path: only build the test program there
set -eu
here=$(cd "$(dirname "$0")" && pwd)
out=${1:-$(mktemp -d)/protocol-test}
xcrun --sdk macosx swiftc -o "$out" "$here/Sources/HelperProtocol.swift" "$here/Tests/main.swift"
if [ $# -eq 0 ]; then
    "$out"
    rm -rf "$(dirname "$out")"
fi
