#!/bin/sh
# Consistency check for the icon assets (no output files are produced):
#  - the themed-icon path in icon/monochrome.svg equals the pathData of
#    res/drawable/ic_launcher_monochrome.xml
#  - the background colour in res/drawable/ic_launcher_background.xml equals the master's (icon/icon.svg)
#  - the foreground layer is a 432x432 PNG with alpha, the store icon a 512x512 PNG < 1024 KB
# All of them are made from icon/icon.svg with `node scripts/icons/build-assets.cjs` (needs rsvg-convert).
# Needs sips (macOS) for the PNG size checks; without it those are skipped.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
RES=$HERE/../res

path_svg=$(tr '\n' ' ' < "$HERE/monochrome.svg" | sed -n 's/.*id="monochrome"[^>]* d="\([^"]*\)".*/\1/p')
[ -n "$path_svg" ] || { echo "No monochrome path in monochrome.svg" >&2; exit 1; }
path_xml=$(sed -n 's/.*android:pathData="\([^"]*\)".*/\1/p' "$RES/drawable/ic_launcher_monochrome.xml")
[ "$path_xml" = "$path_svg" ] || { echo "ic_launcher_monochrome.xml differs from monochrome.svg" >&2; exit 1; }

want=$(sed -n 's/.*<g id="background"><rect [^>]*fill="\(#[0-9A-Fa-f]*\)".*/\1/p' "$HERE/icon.svg" | tr a-f A-F)
have=$(sed -n 's/.*android:fillColor="\(#[0-9A-Fa-f]*\)".*/\1/p' "$RES/drawable/ic_launcher_background.xml")
[ -n "$want" ] && [ "$have" = "$want" ] || { echo "background colour $have differs from icon.svg ($want)" >&2; exit 1; }

for layer in "$RES/mipmap-anydpi/ic_launcher.xml" "$RES/mipmap-anydpi/ic_launcher_round.xml"; do
	for tag in background foreground monochrome; do
		grep -q "<$tag " "$layer" || { echo "$layer has no <$tag>" >&2; exit 1; }
	done
done

if command -v sips >/dev/null; then
	dim() { sips -g pixelWidth -g pixelHeight -g hasAlpha "$1" | awk '/pixelWidth/{w=$2}/pixelHeight/{h=$2}/hasAlpha/{a=$2}END{print w "x" h " alpha=" a}'; }
	[ "$(dim "$RES/drawable-nodpi/ic_launcher_foreground.png")" = "432x432 alpha=yes" ] || { echo "foreground png must be 432x432 with alpha" >&2; exit 1; }
	[ "$(dim "$HERE/store-icon-512.png")" = "512x512 alpha=yes" ] || { echo "store-icon-512.png must be 512x512 32-bit" >&2; exit 1; }
fi
size=$(wc -c < "$HERE/store-icon-512.png")
[ "$size" -lt 1048576 ] || { echo "store icon is 1 MB or larger" >&2; exit 1; }
echo "launcher assets consistent"
