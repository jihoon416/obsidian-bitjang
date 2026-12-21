#!/bin/sh
# Fails unless APK has a valid signature with exactly one signer: the release
# certificate. Prints nothing secret.
#
#   check-apk-cert.sh APK
#
# Settings (environment): ANDROID_HOME (required), BUILD_TOOLS_VERSION (default
# 36.0.0), BITJANG_CERT_FILE (default: release-cert.sha256 next to this script).
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
APK=${1:?usage: check-apk-cert.sh APK}
CERT_FILE=${BITJANG_CERT_FILE:-$HERE/release-cert.sha256}
APKSIGNER=${ANDROID_HOME:?set ANDROID_HOME}/build-tools/${BUILD_TOOLS_VERSION:-36.0.0}/apksigner

expected=$(tr -d '[:space:]' < "$CERT_FILE")
# A variable, not a pipe, so that a failing `verify` stops the script.
certs=$("$APKSIGNER" verify --print-certs "$APK")
actual=$(printf '%s\n' "$certs" | sed -n 's/.*certificate SHA-256 digest: *//p' | sort -u)
if [ -z "$expected" ] || [ "$actual" != "$expected" ]; then
	echo "Wrong signing certificate on $APK" >&2
	echo "  expected: $expected" >&2
	echo "  actual:   $actual" >&2
	exit 1
fi
echo "Signing certificate matches: $actual"
