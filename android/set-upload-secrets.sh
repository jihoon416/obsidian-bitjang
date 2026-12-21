#!/bin/sh
# Puts the Play upload key into the secrets of the GitHub environment that the
# release workflow uploads from. Run it yourself, on the computer that has the key.
# Needs `gh` (signed in with admin rights) and `keytool`. No key or password is
# printed or passed on a command line.
#
#   BITJANG_UPLOAD_SIGNING_DIR=<dir> sh android/set-upload-secrets.sh
#
# Settings (environment):
#   BITJANG_UPLOAD_SIGNING_DIR     REQUIRED: the directory with the upload key
#   BITJANG_UPLOAD_KEYSTORE_FILE   key file name inside it (default upload.p12)
#   BITJANG_UPLOAD_PASS_FILE       password file name inside it (default password.txt)
#   BITJANG_UPLOAD_KEY_ALIAS       key alias (default bitjang-upload)
#   BITJANG_REPO                   repository (default jihoon416/obsidian-bitjang)
#   BITJANG_UPLOAD_ENV             environment (default play-upload)
#   BITJANG_UPLOAD_CERT_FILE       expected certificate (default: upload-cert.sha256
#                                  next to this script)
set -eu
umask 077

HERE=$(cd "$(dirname "$0")" && pwd)
DIR=${BITJANG_UPLOAD_SIGNING_DIR:?set BITJANG_UPLOAD_SIGNING_DIR to the directory that holds the upload key}
KEYSTORE=$DIR/${BITJANG_UPLOAD_KEYSTORE_FILE:-upload.p12}
PASS=$DIR/${BITJANG_UPLOAD_PASS_FILE:-password.txt}
KEY_ALIAS=${BITJANG_UPLOAD_KEY_ALIAS:-bitjang-upload}
REPO=${BITJANG_REPO:-jihoon416/obsidian-bitjang}
ENVIRONMENT=${BITJANG_UPLOAD_ENV:-play-upload}
CERT_FILE=${BITJANG_UPLOAD_CERT_FILE:-$HERE/upload-cert.sha256}

# The workflow signs with the default alias (android/sign-aab.sh).
[ "$KEY_ALIAS" = bitjang-upload ] || echo "Note: the release workflow uses the alias 'bitjang-upload'." >&2
[ -f "$KEYSTORE" ] || { echo "Missing key file: $KEYSTORE" >&2; exit 1; }
[ -f "$PASS" ] || { echo "Missing password file: $PASS" >&2; exit 1; }

# Check the key before anything is uploaded: it must open with this password and
# alias, and be the upload key that Play knows.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'exit 1' HUP INT TERM
if ! keytool -exportcert -keystore "$KEYSTORE" -storetype PKCS12 -storepass:file "$PASS" \
	-alias "$KEY_ALIAS" -file "$work/cert.der" >/dev/null 2>&1; then
	echo "Cannot read the key with alias '$KEY_ALIAS'. Check BITJANG_UPLOAD_KEY_ALIAS and the password file." >&2
	exit 1
fi
actual=$(shasum -a 256 < "$work/cert.der" | cut -d ' ' -f 1)
expected=$(tr -d '[:space:]' < "$CERT_FILE")
[ "$actual" = "$expected" ] || {
	echo "This is not the upload key: its certificate SHA-256 is $actual" >&2
	exit 1
}

# The key must not go into an environment that other branches can use, that runs
# without approval, or that lets an admin skip the approval.
protected=$(gh api "repos/$REPO/environments/$ENVIRONMENT" --jq '
	.can_admins_bypass == false
	and .deployment_branch_policy.custom_branch_policies == true
	and any(.protection_rules[]; .type == "required_reviewers")') &&
	branches=$(gh api "repos/$REPO/environments/$ENVIRONMENT/deployment-branch-policies" \
		--jq '[.branch_policies[] | .type + ":" + .name] | join(",")') || {
	echo "Cannot read the environment '$ENVIRONMENT' of $REPO." >&2
	exit 1
}
if [ "$protected" != true ] || [ "$branches" != branch:main ]; then
	echo "The environment '$ENVIRONMENT' is not protected as expected: it needs a required reviewer," >&2
	echo "no admin bypass and 'main' as its only deployment branch (now: ${branches:-none})." >&2
	exit 1
fi

# `gh secret set` reads the value from standard input and encrypts it locally.
# The password is the first line of its file, as keytool and jarsigner read it.
base64 < "$KEYSTORE" | tr -d '\n' | gh secret set UPLOAD_KEYSTORE_B64 --env "$ENVIRONMENT" --repo "$REPO"
head -n 1 "$PASS" | tr -d '\r\n' | gh secret set UPLOAD_KEYSTORE_PASSWORD --env "$ENVIRONMENT" --repo "$REPO"

echo "Done. Secrets in $REPO, environment $ENVIRONMENT:"
gh secret list --env "$ENVIRONMENT" --repo "$REPO"
