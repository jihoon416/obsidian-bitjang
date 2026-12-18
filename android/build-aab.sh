#!/bin/sh
# Builds an UNSIGNED Android App Bundle (.aab) of the Bitjang helper for Google Play.
# Needs no signing key: the bundle is signed later with the Play *upload* key
# (sign-aab.sh). Downloads and installs nothing.
#
#   BUNDLETOOL_JAR=/path/to/bundletool-all-<version>.jar  android/build-aab.sh
#
# Settings (environment): the same as build.sh (ANDROID_HOME / ANDROID_SDK_ROOT,
# BUILD_TOOLS_VERSION, ANDROID_PLATFORM, VERSION_CODE, VERSION_NAME, BITJANG_OUT) plus
#   BUNDLETOOL_JAR   REQUIRED: path to the official bundletool-all jar (get it from
#                    https://github.com/google/bundletool/releases and check its sha256)
#   BITJANG_AAB_OUT  where the bundle goes (default: $BITJANG_OUT, i.e. android/build)
#
# Output: bitjang-helper-unsigned.aab. It is not signed and cannot be uploaded to
# Play until it is signed with the upload key (sign-aab.sh).
set -eu
umask 077

HERE=$(cd "$(dirname "$0")" && pwd)

SDK=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}
if [ -z "$SDK" ]; then
	for candidate in "$HOME/Android/Sdk" "$HOME/Library/Android/sdk"; do
		[ -d "$candidate" ] && { SDK=$candidate; break; }
	done
fi
[ -n "$SDK" ] || { echo "Set ANDROID_HOME to the Android SDK." >&2; exit 1; }
TOOLS=$SDK/build-tools/${BUILD_TOOLS_VERSION:-36.0.0}
PLATFORM=$SDK/platforms/${ANDROID_PLATFORM:-android-36}/android.jar
OUT=${BITJANG_OUT:-$HERE/build}
AAB_OUT=${BITJANG_AAB_OUT:-$OUT}
VERSION_CODE=${VERSION_CODE:-7}
VERSION_NAME=${VERSION_NAME:-1.6}
JAR=${BUNDLETOOL_JAR:-}

[ -n "$JAR" ] && [ -f "$JAR" ] || { echo "Set BUNDLETOOL_JAR to the bundletool-all jar." >&2; exit 1; }
command -v java >/dev/null 2>&1 || { echo "Java is required to run bundletool." >&2; exit 1; }
for file in "$TOOLS/aapt2" "$PLATFORM"; do
	[ -e "$file" ] || { echo "Missing: $file" >&2; exit 1; }
done

# Own work directory: build.sh's unsigned step is run there so that nothing in
# $OUT (for example the finished APKs) is touched.
WORK=$OUT/aab-work
rm -rf "$WORK"
mkdir -p "$WORK" "$AAB_OUT"

# 1. classes.dex (and the compiled resources) with the existing, unchanged steps.
BITJANG_OUT=$WORK/apk-build "$HERE/build.sh" unsigned >/dev/null
DEX=$WORK/apk-build/classes.dex
[ -f "$DEX" ] || { echo "Missing $DEX" >&2; exit 1; }

# 2. Link the resources again in protobuf format (what bundletool needs).
"$TOOLS/aapt2" link --proto-format -I "$PLATFORM" --manifest "$HERE/AndroidManifest.xml" \
	--min-sdk-version 30 --target-sdk-version 36 \
	--version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
	-o "$WORK/proto.apk" "$WORK/apk-build/res.zip"

# 3. Module layout: manifest/AndroidManifest.xml, dex/classes.dex, res/, resources.pb
MOD=$WORK/base
mkdir -p "$MOD/manifest" "$MOD/dex"
unzip -q -o "$WORK/proto.apk" -d "$WORK/proto"
cp "$WORK/proto/AndroidManifest.xml" "$MOD/manifest/AndroidManifest.xml"
cp "$WORK/proto/resources.pb" "$MOD/resources.pb"
[ -d "$WORK/proto/res" ] && cp -R "$WORK/proto/res" "$MOD/res"
cp "$DEX" "$MOD/dex/classes.dex"
(cd "$MOD" && zip -q -r -X -D "$WORK/base.zip" .)

# 4. The bundle (bundletool adds BundleConfig.pb). Not signed.
rm -f "$AAB_OUT/bitjang-helper-unsigned.aab"
java -jar "$JAR" build-bundle --modules="$WORK/base.zip" --output="$AAB_OUT/bitjang-helper-unsigned.aab"
java -jar "$JAR" validate --bundle="$AAB_OUT/bitjang-helper-unsigned.aab"
rm -rf "$WORK"
echo "Built $AAB_OUT/bitjang-helper-unsigned.aab (versionCode $VERSION_CODE, versionName $VERSION_NAME, unsigned)"
