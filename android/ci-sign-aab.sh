#!/bin/sh
# Signs the unsigned app bundle with the Play upload key passed in the environment,
# for the `play` job of the release workflow. The key is only written to a
# temporary directory that is removed on exit; the signing itself is sign-aab.sh.
#
#   ci-sign-aab.sh UNSIGNED_AAB SIGNED_AAB
#
# Settings (environment): UPLOAD_KEYSTORE_B64 (the PKCS12 key file, base64),
# UPLOAD_KEYSTORE_PASSWORD, BITJANG_UPLOAD_CERT_FILE (default: upload-cert.sha256
# next to this script).
set -eu
umask 077

HERE=$(cd "$(dirname "$0")" && pwd)
IN=${1:?usage: ci-sign-aab.sh UNSIGNED_AAB SIGNED_AAB}
OUT=${2:?usage: ci-sign-aab.sh UNSIGNED_AAB SIGNED_AAB}
CERT_FILE=${BITJANG_UPLOAD_CERT_FILE:-$HERE/upload-cert.sha256}

if [ -z "${UPLOAD_KEYSTORE_B64:-}" ] || [ -z "${UPLOAD_KEYSTORE_PASSWORD:-}" ]; then
	echo "An upload key secret is missing from the environment (see android/set-upload-secrets.sh)." >&2
	exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'exit 1' HUP INT TERM
printf '%s' "$UPLOAD_KEYSTORE_B64" | base64 -d > "$work/upload.p12"
printf '%s\n' "$UPLOAD_KEYSTORE_PASSWORD" > "$work/password.txt"
unset UPLOAD_KEYSTORE_B64 UPLOAD_KEYSTORE_PASSWORD

BITJANG_UPLOAD_SIGNING_DIR=$work sh "$HERE/sign-aab.sh" "$IN" "$work/signed.aab"

# Exactly one signer: the upload certificate that Play knows.
certs=$(keytool -J-Duser.language=en -printcert -jarfile "$work/signed.aab")
actual=$(printf '%s\n' "$certs" | sed -n 's/^[[:space:]]*SHA256: *//p' | tr -d ':' | tr 'A-F' 'a-f' | sort -u)
expected=$(tr -d '[:space:]' < "$CERT_FILE")
if [ -z "$expected" ] || [ "$actual" != "$expected" ]; then
	echo "Wrong upload certificate on the signed bundle" >&2
	echo "  expected: $expected" >&2
	echo "  actual:   $actual" >&2
	exit 1
fi
echo "Upload certificate matches: $actual"
mv "$work/signed.aab" "$OUT"
