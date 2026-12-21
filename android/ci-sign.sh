#!/bin/sh
# Signs an unsigned, aligned APK with a key passed in the environment, for the
# `sign` job of the release workflow. Runs apksigner and nothing else from
# outside this repository; the key is only written to a temporary directory that
# is removed on exit.
#
#   ci-sign.sh UNSIGNED_APK SIGNED_APK
#
# Settings (environment): KEYSTORE_B64 (the PKCS12 key file, base64),
# KEYSTORE_PASSWORD, KEY_ALIAS, plus those of check-apk-cert.sh.
set -eu
umask 077

HERE=$(cd "$(dirname "$0")" && pwd)
IN=${1:?usage: ci-sign.sh UNSIGNED_APK SIGNED_APK}
OUT=${2:?usage: ci-sign.sh UNSIGNED_APK SIGNED_APK}
APKSIGNER=${ANDROID_HOME:?set ANDROID_HOME}/build-tools/${BUILD_TOOLS_VERSION:-36.0.0}/apksigner

if [ -z "${KEYSTORE_B64:-}" ] || [ -z "${KEYSTORE_PASSWORD:-}" ] || [ -z "${KEY_ALIAS:-}" ]; then
	echo "A signing secret is missing from the environment (see android/set-signing-secrets.sh)." >&2
	exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'exit 1' HUP INT TERM
printf '%s' "$KEYSTORE_B64" | base64 -d > "$work/key.p12"
unset KEYSTORE_B64

# The password goes through the environment, never the command line.
"$APKSIGNER" sign --ks "$work/key.p12" --ks-key-alias "$KEY_ALIAS" \
	--ks-pass env:KEYSTORE_PASSWORD --out "$work/signed.apk" "$IN"
unset KEYSTORE_PASSWORD
sh "$HERE/check-apk-cert.sh" "$work/signed.apk"
mv "$work/signed.apk" "$OUT"
