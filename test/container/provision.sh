#!/bin/bash
# Runs as root INSIDE the test container, once, while it still has a network.
set -euo pipefail
[ -f /.dockerenv ] && [ "${AG_CONTAINER:-}" = 1 ] || { echo 'not the test container' >&2; exit 1; }

NODE_V=v24.13.0
# Installer 1.8.4 (Electron 33) running app asar 1.15.1: where the unexplained renderer crash happened.
REL=https://github.com/obsidianmd/obsidian-releases/releases/download
OBS_URL=$REL/v1.8.4/obsidian-1.8.4-arm64.tar.gz
OBS_SIZE=114838386 # GitHub publishes no digest for 1.8.4; the sha256 is recorded below.
ASAR_URL=$REL/v1.15.1/obsidian-1.15.1.asar.gz
ASAR_SHA=3f6808c14204063349d5a7a59b9f2f637958063fa85eeebe767e13e06d314c0f
# PowerShell 7.4 (LTS), only to parse and compile-check the Windows script.
PS_URL=https://github.com/PowerShell/PowerShell/releases/download/v7.4.22/powershell-7.4.22-linux-arm64.tar.gz
PS_SHA=ef95973facf60cf735f6d8caef3383394b9e8200cbd078d6068f7e14ca6b9078
NODE_FILE=node-$NODE_V-linux-arm64.tar.xz

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends \
	ca-certificates curl xz-utils procps \
	xvfb xauth openbox fonts-nanum \
	libgtk-3-0 libnss3 libasound2 libgbm1 libxss1 libxtst6 libdrm2 libxkbcommon0 \
	libxshmfence1 libatk-bridge2.0-0 libcups2 libsecret-1-0

mkdir -p /work/dl /work/out /opt/obsidian /opt/obsidian-asar /opt/pwsh /opt/node /tmp/.X11-unix
chmod 1777 /tmp/.X11-unix
cd /work/dl
curl -fL --proto '=https' -o obsidian.tar.gz "$OBS_URL"
[ "$(stat -c %s obsidian.tar.gz)" = "$OBS_SIZE" ] || { echo 'unexpected installer size' >&2; exit 1; }
sha256sum obsidian.tar.gz | tee /work/out/downloads.sha256.txt
curl -fL --proto '=https' -o obsidian.asar.gz "$ASAR_URL"
echo "$ASAR_SHA  obsidian.asar.gz" | sha256sum -c -
curl -fL --proto '=https' -o pwsh.tar.gz "$PS_URL"
echo "$PS_SHA  pwsh.tar.gz" | sha256sum -c -
curl -fL --proto '=https' -o "$NODE_FILE" "https://nodejs.org/dist/$NODE_V/$NODE_FILE"
curl -fL --proto '=https' -o SHASUMS256.txt "https://nodejs.org/dist/$NODE_V/SHASUMS256.txt"
grep "  $NODE_FILE\$" SHASUMS256.txt | sha256sum -c -
tar -xzf obsidian.tar.gz -C /opt/obsidian --strip-components=1
gunzip -c obsidian.asar.gz >/opt/obsidian-asar/obsidian-1.15.1.asar
tar -xzf pwsh.tar.gz -C /opt/pwsh
chmod -R a+rX /opt/pwsh /opt/obsidian-asar
chmod a+x /opt/pwsh/pwsh
tar -xJf "$NODE_FILE" -C /opt/node --strip-components=1
rm -rf /work/dl

if ldd /opt/obsidian/obsidian | grep 'not found'; then exit 1; fi
useradd --create-home ag
# Experimental Linux fingerprint tests: the fixed paths the plugin looks at are root's programs
# (it refuses others) that run a file the test user writes per case; without the file they fail.
for name in verify list; do
	printf '#!/bin/sh\nexec /tmp/ag-fprintd-%s "$@"\n' "$name" >/usr/bin/fprintd-$name
	chmod 755 /usr/bin/fprintd-$name
done
chown ag:ag /work /work/out
dpkg-query -W -f='${Package} ${Version}\n' >/work/out/packages.txt
