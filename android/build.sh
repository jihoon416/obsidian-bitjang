#!/bin/sh
# Builds the "Bitjang for Obsidian" helper APK (io.github.jihoon416.bitjang) with the Android SDK and JDK that are already
# installed. Downloads and installs nothing.
#
#   build.sh [unsigned|sign|all]     (default: all)
#     unsigned  compile resources and code, zipalign -> $OUT/unsigned-aligned.apk
#               (no key needed: this is the step an F-Droid style build runs)
#     sign      sign $OUT/unsigned-aligned.apk -> $OUT/bitjang-helper.apk
#     all       both
#
# Settings (environment):
#   ANDROID_HOME / ANDROID_SDK_ROOT  SDK location (else ~/Android/Sdk or
#                                    ~/Library/Android/sdk, whichever exists)
#   BUILD_TOOLS_VERSION  default 36.0.0     ANDROID_PLATFORM  default android-36
#   VERSION_CODE / VERSION_NAME      default 6 / 1.5 (versionCode only ever goes up,
#                                    on every store)
#   BITJANG_OUT                     output directory (default: android/build)
#   BITJANG_SIGNING_DIR             REQUIRED for the sign step: a directory outside
#                                    the repository that holds the signing key
#   BITJANG_KEYSTORE_FILE           key file name inside it (default release.p12)
#   BITJANG_KEYSTORE_PASS_FILE      file name of the key's passphrase file inside it
#                                    (default: see the script)
#   BITJANG_KEY_ALIAS               key alias (default bitjang). A key made earlier
#                                    under another alias needs that alias here (an alias
#                                    that is not in the key file stops the build with a
#                                    message; nothing is created)
#
# Back the signing folder up: without it an installed app cannot be updated. A
# missing key stops the build; a new one is created only with BITJANG_NEW_KEY=1.
set -eu
umask 077

HERE=$(cd "$(dirname "$0")" && pwd)
STEP=${1:-all}
case $STEP in unsigned | sign | all) ;; *) echo "Usage: $0 [unsigned|sign|all]" >&2; exit 2 ;; esac

SDK=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}
if [ -z "$SDK" ]; then
	for candidate in "$HOME/Android/Sdk" "$HOME/Library/Android/sdk"; do
		[ -d "$candidate" ] && { SDK=$candidate; break; }
	done
fi
[ -n "$SDK" ] || { echo "Set ANDROID_HOME to the Android SDK." >&2; exit 1; }
TOOLS=$SDK/build-tools/${BUILD_TOOLS_VERSION:-36.0.0}
PLATFORM=$SDK/platforms/${ANDROID_PLATFORM:-android-36}/android.jar
KEYS=${BITJANG_SIGNING_DIR:-}
KEYSTORE=${BITJANG_KEYSTORE_FILE:-release.p12}
PASS=${BITJANG_KEYSTORE_PASS_FILE:-password.txt}
KEY_ALIAS=${BITJANG_KEY_ALIAS:-bitjang}
OUT=${BITJANG_OUT:-$HERE/build}
VERSION_CODE=${VERSION_CODE:-6}
VERSION_NAME=${VERSION_NAME:-1.5}

for file in "$TOOLS/aapt2" "$TOOLS/d8" "$TOOLS/zipalign" "$TOOLS/apksigner" "$PLATFORM"; do
	[ -e "$file" ] || { echo "Missing: $file" >&2; exit 1; }
done

build_unsigned() {
	# Only what this script makes is removed, never the whole $OUT.
	rm -rf "$OUT/classes" "$OUT/gen" "$OUT/res.zip" "$OUT/classes.dex" \
		"$OUT/unsigned.apk" "$OUT/unsigned-aligned.apk"
	mkdir -p "$OUT/classes" "$OUT/gen"

	"$TOOLS/aapt2" compile --dir "$HERE/res" -o "$OUT/res.zip"
	"$TOOLS/aapt2" link -I "$PLATFORM" --manifest "$HERE/AndroidManifest.xml" \
		--min-sdk-version 30 --target-sdk-version 36 \
		--version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
		--java "$OUT/gen" -o "$OUT/unsigned.apk" "$OUT/res.zip"
	javac -Xlint:-options -encoding UTF-8 -source 8 -target 8 \
		-bootclasspath "$PLATFORM:$TOOLS/core-lambda-stubs.jar" \
		-d "$OUT/classes" "$HERE"/src/io/github/jihoon416/bitjang/*.java "$OUT/gen/io/github/jihoon416/bitjang/R.java"
	"$TOOLS/d8" --release --min-api 30 --lib "$PLATFORM" --output "$OUT" "$OUT"/classes/io/github/jihoon416/bitjang/*.class
	# A fixed entry time, so that the same source and tools give the same file.
	TZ=UTC touch -t 198001010000.00 "$OUT/classes.dex"
	(cd "$OUT" && TZ=UTC zip -q -X -D unsigned.apk classes.dex)
	"$TOOLS/zipalign" -f 4 "$OUT/unsigned.apk" "$OUT/unsigned-aligned.apk"
	rm -f "$OUT/unsigned.apk"
	echo "Built $OUT/unsigned-aligned.apk (versionCode $VERSION_CODE, versionName $VERSION_NAME)"
}

ensure_key() {
	if [ -z "$KEYS" ]; then
		echo "Set BITJANG_SIGNING_DIR to the directory that holds your signing key" >&2
		echo "(keep it outside the repository and back it up)." >&2
		exit 1
	fi
	[ -f "$KEYS/$KEYSTORE" ] && return 0
	if [ "${BITJANG_NEW_KEY:-}" != 1 ]; then
		echo "Missing signing key: $KEYS/$KEYSTORE" >&2
		echo "Restore it from backup. A new key cannot update an installed app;" >&2
		echo "to create one anyway, run with BITJANG_NEW_KEY=1." >&2
		exit 1
	fi
	mkdir -p "$KEYS"
	chmod 700 "$KEYS"
	[ -f "$KEYS/$PASS" ] || openssl rand -hex 24 > "$KEYS/$PASS"
	# The password is read from the file: it never shows in a command line or output.
	keytool -genkeypair -keystore "$KEYS/$KEYSTORE" -storetype PKCS12 \
		-storepass:file "$KEYS/$PASS" -alias "$KEY_ALIAS" \
		-keyalg EC -groupname secp256r1 -validity 10000 -dname "CN=Bitjang for Obsidian"
	chmod 600 "$KEYS/$KEYSTORE" "$KEYS/$PASS"
	echo "New signing key in $KEYS. Back it up."
}

sign() {
	[ -f "$OUT/unsigned-aligned.apk" ] || { echo "Missing $OUT/unsigned-aligned.apk: run the unsigned step first." >&2; exit 1; }
	ensure_key
	if ! keytool -list -keystore "$KEYS/$KEYSTORE" -storepass:file "$KEYS/$PASS" -alias "$KEY_ALIAS" >/dev/null 2>&1; then
		echo "The key file has no key with the alias '$KEY_ALIAS'." >&2
		echo "Set BITJANG_KEY_ALIAS to the alias of your key." >&2
		exit 1
	fi
	"$TOOLS/apksigner" sign --ks "$KEYS/$KEYSTORE" --ks-key-alias "$KEY_ALIAS" \
		--ks-pass "file:$KEYS/$PASS" --out "$OUT/bitjang-helper.apk" "$OUT/unsigned-aligned.apk"
	"$TOOLS/apksigner" verify --print-certs "$OUT/bitjang-helper.apk" 2>/dev/null | grep 'SHA-256'
	rm -f "$OUT/bitjang-helper.apk.idsig"
	echo "Built $OUT/bitjang-helper.apk"
}

# A missing key must stop the build before any work, as before.
case $STEP in sign | all) ensure_key ;; esac
case $STEP in unsigned | all) build_unsigned ;; esac
case $STEP in sign | all) sign ;; esac
