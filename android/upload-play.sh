#!/bin/sh
# Sends a signed app bundle to the closed testing track on Google Play through the
# Play Developer API (https://developers.google.com/android-publisher/edits), with
# curl and jq only. Everything happens in one "edit", which changes nothing on
# Play unless it is committed.
#
#   upload-play.sh check|upload SIGNED_AAB VERSION_CODE
#
#     check   commits nothing: looks up the track, uploads and validates the
#             bundle if Play does not have its versionCode yet, drops the edit
#     upload  makes the bundle the release of the testing track and commits;
#             stops if changes are already in review
#
# Settings (environment): PLAY_ACCESS_TOKEN (OAuth token with the androidpublisher
# scope), PLAY_PACKAGE_NAME.
set -eu
umask 077

# The closed testing track "Alpha". Fixed on purpose: this script never releases
# to production.
TRACK=alpha

usage='usage: upload-play.sh check|upload SIGNED_AAB VERSION_CODE'
MODE=${1:?$usage}
AAB=${2:?$usage}
CODE=${3:?$usage}
case $MODE in check | upload) ;; *) echo "$usage" >&2; exit 2 ;; esac
case $CODE in *[!0-9]*) echo "$usage" >&2; exit 2 ;; esac
[ -f "$AAB" ] || { echo "Missing bundle: $AAB" >&2; exit 1; }
: "${PLAY_ACCESS_TOKEN:?set PLAY_ACCESS_TOKEN}"
: "${PLAY_PACKAGE_NAME:?set PLAY_PACKAGE_NAME}"
case $PLAY_PACKAGE_NAME in *[!A-Za-z0-9._]*) echo "Not a package name: $PLAY_PACKAGE_NAME" >&2; exit 1 ;; esac

HOST=https://androidpublisher.googleapis.com
APP=androidpublisher/v3/applications/$PLAY_PACKAGE_NAME
EDITS=$HOST/$APP/edits

work=$(mktemp -d)
edit=
cleanup() {
	# An edit that was not committed is dropped. It would expire by itself too.
	if [ -n "$edit" ]; then
		curl -sS --max-time 60 -o /dev/null -X DELETE -H "@$work/auth" "$EDITS/$edit" ||
			echo "Could not delete the edit; it expires by itself." >&2
	fi
	rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
# In a file, so that the token is not on a command line.
printf 'Authorization: Bearer %s\n' "$PLAY_ACCESS_TOKEN" > "$work/auth"
unset PLAY_ACCESS_TOKEN

# request WHAT curl-arguments...: the response body goes to $work/response.
# Anything but HTTP 2xx stops the script with Play's message. Nothing is retried.
request() {
	what=$1
	shift
	status=$(curl -sS --max-time 600 -o "$work/response" -w '%{http_code}' -H "@$work/auth" "$@") || {
		echo "$what: the request failed." >&2
		exit 1
	}
	case $status in
	2??) ;;
	*)
		echo "$what: HTTP $status" >&2
		jq -r '.error.message // .' "$work/response" >&2 2>/dev/null || cat "$work/response" >&2
		exit 1
		;;
	esac
}

request "Open an edit" -X POST -H 'Content-Length: 0' "$EDITS"
edit=$(jq -er .id "$work/response")

request "List the tracks" "$EDITS/$edit/tracks"
echo "Tracks: $(jq -r '[.tracks[]?.track] | join(", ")' "$work/response")"
jq -e --arg track "$TRACK" 'any(.tracks[]?; .track == $track)' "$work/response" >/dev/null || {
	echo "There is no track '$TRACK' for $PLAY_PACKAGE_NAME." >&2
	exit 1
}
released=false
if jq -e --arg track "$TRACK" --arg code "$CODE" '
	any(.tracks[] | select(.track == $track) | .releases[]?;
		(.status == "completed" or .status == "inProgress") and any(.versionCodes[]?; . == $code))' \
	"$work/response" >/dev/null; then
	released=true
fi

if [ "$MODE" = upload ] && [ "$released" = true ]; then
	echo "versionCode $CODE is on the track '$TRACK' already: nothing to upload."
	# Play's bundle may come from other sources than this run's: say so loudly.
	echo "::warning title=Google Play::versionCode $CODE is on the track '$TRACK' already, so this run's bundle was not sent. Fine after an earlier upload of the same sources; otherwise raise VERSION_CODE." >&2
	exit 0
fi

if [ "$MODE" = check ]; then
	request "List the bundles" "$EDITS/$edit/bundles"
	if jq -e --argjson code "$CODE" 'any(.bundles[]?; .versionCode == $code)' "$work/response" >/dev/null; then
		echo "Check passed: signed in to Play, edit opened, track '$TRACK' found."
		echo "Play has versionCode $CODE already, so no bundle was uploaded. Nothing was committed."
		exit 0
	fi
fi

request "Upload the bundle" -X POST -H 'Content-Type: application/octet-stream' \
	--data-binary "@$AAB" "$HOST/upload/$APP/edits/$edit/bundles?uploadType=media"
sum=$( (sha256sum "$AAB" 2>/dev/null || shasum -a 256 "$AAB") | cut -d ' ' -f 1)
jq -e --argjson code "$CODE" --arg sum "$sum" '.versionCode == $code and .sha256 == $sum' "$work/response" >/dev/null || {
	echo "Play received another bundle than expected (versionCode $CODE, sha256 $sum):" >&2
	jq -c '{versionCode, sha256}' "$work/response" >&2
	exit 1
}

jq -n --arg track "$TRACK" --arg code "$CODE" \
	'{track: $track, releases: [{status: "completed", versionCodes: [$code]}]}' > "$work/track.json"
request "Set the track" -X PUT -H 'Content-Type: application/json' \
	--data-binary "@$work/track.json" "$EDITS/$edit/tracks/$TRACK"

if [ "$MODE" = check ]; then
	request "Validate the edit" -X POST -H 'Content-Length: 0' "$EDITS/$edit:validate"
	echo "Check passed: Play accepted versionCode $CODE for the track '$TRACK'. Nothing was committed."
	exit 0
fi

# Without this parameter Play would cancel a review that is under way.
request "Commit" -X POST -H 'Content-Length: 0' "$EDITS/$edit:commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW"
edit=
echo "Committed versionCode $CODE to the track '$TRACK'. Play reviews it before testers get it."
