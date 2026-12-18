#!/bin/sh
# Signs the bundle from build-aab.sh with a Play *upload* key.
#
#   BITJANG_UPLOAD_SIGNING_DIR=/path/outside/the/repository  android/sign-aab.sh [in.aab [out.aab]]
#
# Settings (environment):
#   BITJANG_UPLOAD_SIGNING_DIR     REQUIRED: directory that holds the upload key
#   BITJANG_UPLOAD_KEYSTORE_FILE   key file name inside it (default upload.p12)
#   BITJANG_UPLOAD_PASS_FILE       passphrase file name inside it (default password.txt)
#   BITJANG_UPLOAD_KEY_ALIAS       key alias (default bitjang-upload)
#   BITJANG_OUT                    directory of the default in/out files (default android/build)
#
# The passphrase is passed as a file and never printed. The input is not changed.
set -eu
umask 077

HERE=$(cd "$(dirname "$0")" && pwd)
OUT_DIR=${BITJANG_OUT:-$HERE/build}
KEYS=${BITJANG_UPLOAD_SIGNING_DIR:-}
[ -n "$KEYS" ] || { echo "Set BITJANG_UPLOAD_SIGNING_DIR to the directory that holds your upload key." >&2; exit 1; }
KEYSTORE=$KEYS/${BITJANG_UPLOAD_KEYSTORE_FILE:-upload.p12}
PASS=$KEYS/${BITJANG_UPLOAD_PASS_FILE:-password.txt}
KEY_ALIAS=${BITJANG_UPLOAD_KEY_ALIAS:-bitjang-upload}
IN=${1:-$OUT_DIR/bitjang-helper-unsigned.aab}
OUT=${2:-$OUT_DIR/bitjang-helper.aab}
[ -f "$KEYSTORE" ] && [ -f "$PASS" ] || { echo "Missing upload key or passphrase file in $KEYS" >&2; exit 1; }
[ -f "$IN" ] || { echo "Missing input bundle: $IN" >&2; exit 1; }
cp "$IN" "$OUT"
jarsigner -keystore "$KEYSTORE" -storetype PKCS12 \
	-storepass:file "$PASS" -keypass:file "$PASS" \
	-sigalg SHA256withRSA -digestalg SHA-256 "$OUT" "$KEY_ALIAS" >/dev/null
jarsigner -verify "$OUT" | head -1
echo "Signed $OUT"
