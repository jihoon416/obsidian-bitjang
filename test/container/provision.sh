#!/bin/bash
# Runs as root INSIDE the test container, once, while it still has a network.
set -euo pipefail
[ -f /.dockerenv ] && [ "${AG_CONTAINER:-}" = 1 ] || { echo 'not the test container' >&2; exit 1; }

NODE_V=v26.15.1
REL=https://github.com/obsidianmd/obsidian-releases/releases/download
# AG_OBSIDIAN picks the Obsidian under test:
#   1.16 (default)  installer 1.16.2 (Electron 45) running its own app code
#   1.15            installer 1.8.4 (Electron 33) running app asar 1.15.1,
#                   where the unexplained renderer crash happened
AG_OBSIDIAN=${AG_OBSIDIAN:-1.16}
# GitHub publishes no digest for the 1.8.4 installer: its size is checked and the sha256
# recorded below. The 1.16.2 sha256 values are of the files as downloaded on 2026-12-30.
case $AG_OBSIDIAN:$(uname -m) in
1.16:aarch64)
	OBS_URL=$REL/v1.16.2/obsidian-1.16.2-arm64.tar.gz
	OBS_SIZE=129407610
	OBS_SHA=d70c630c179119f6f8916e6bdd3ea419cadf2d910fe1d4f0626be74d32bae0b8
	;;
1.16:x86_64)
	OBS_URL=$REL/v1.16.2/obsidian-1.16.2.tar.gz
	OBS_SIZE=128459347
	OBS_SHA=22c9fb2747ce7c960e030087cc3d6fc2a1e4402a09fdb82ec131485a348527bd
	;;
1.15:aarch64)
	OBS_URL=$REL/v1.8.4/obsidian-1.8.4-arm64.tar.gz
	OBS_SIZE=114838386
	OBS_SHA=
	;;
1.15:x86_64)
	OBS_URL=$REL/v1.8.4/obsidian-1.8.4.tar.gz
	OBS_SIZE=110349282
	OBS_SHA=
	;;
*) echo "unsupported: AG_OBSIDIAN=$AG_OBSIDIAN on $(uname -m)" >&2; exit 1 ;;
esac
if [ "$AG_OBSIDIAN" = 1.16 ]; then
	ASAR_V=1.16.2
	ASAR_SHA=f0e41f71c74476dee38cd2f10cdf9b69b27e2c2482885007acd9cb8f749aa7f0
else
	ASAR_V=1.15.1
	ASAR_SHA=3f6808c14204063349d5a7a59b9f2f637958063fa85eeebe767e13e06d314c0f
fi
ASAR_URL=$REL/v$ASAR_V/obsidian-$ASAR_V.asar.gz
# PowerShell 7.6 (LTS), only to parse and compile-check the Windows script.
PS_REL=https://github.com/PowerShell/PowerShell/releases/download/v7.6.11
case $(uname -m) in
aarch64)
	PS_URL=$PS_REL/powershell-7.6.11-linux-arm64.tar.gz
	PS_SHA=92e565d57588b625d3f086b94101bc5b1250cc22d07f50b02b1f7313fee7ebb0
	NODE_FILE=node-$NODE_V-linux-arm64.tar.xz
	;;
x86_64)
	PS_URL=$PS_REL/powershell-7.6.11-linux-x64.tar.gz
	PS_SHA=8c0150127a24e1d2058b725d205fde9c64217934f9ff7bb1b5e14ccc68a2d798
	NODE_FILE=node-$NODE_V-linux-x64.tar.xz
	;;
esac

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends \
	ca-certificates curl xz-utils procps libatomic1 \
	xvfb xauth openbox fonts-nanum \
	libgtk-3-0 libnss3 libasound2 libgbm1 libxss1 libxtst6 libdrm2 libxkbcommon0 \
	libxshmfence1 libatk-bridge2.0-0 libcups2 libsecret-1-0

mkdir -p /work/dl /work/out /opt/obsidian /opt/obsidian-asar /opt/pwsh /opt/node /tmp/.X11-unix
chmod 1777 /tmp/.X11-unix
cd /work/dl
curl -fL --proto '=https' -o obsidian.tar.gz "$OBS_URL"
[ "$(stat -c %s obsidian.tar.gz)" = "$OBS_SIZE" ] || { echo 'unexpected installer size' >&2; exit 1; }
[ -z "$OBS_SHA" ] || echo "$OBS_SHA  obsidian.tar.gz" | sha256sum -c -
sha256sum obsidian.tar.gz | tee /work/out/downloads.sha256.txt
curl -fL --proto '=https' -o obsidian.asar.gz "$ASAR_URL"
echo "$ASAR_SHA  obsidian.asar.gz" | sha256sum -c -
curl -fL --proto '=https' -o pwsh.tar.gz "$PS_URL"
echo "$PS_SHA  pwsh.tar.gz" | sha256sum -c -
curl -fL --proto '=https' -o "$NODE_FILE" "https://nodejs.org/dist/$NODE_V/$NODE_FILE"
curl -fL --proto '=https' -o SHASUMS256.txt "https://nodejs.org/dist/$NODE_V/SHASUMS256.txt"
grep "  $NODE_FILE\$" SHASUMS256.txt | sha256sum -c -
tar -xzf obsidian.tar.gz -C /opt/obsidian --strip-components=1
gunzip -c obsidian.asar.gz >"/opt/obsidian-asar/obsidian-$ASAR_V.asar"
echo "$AG_OBSIDIAN" >/opt/obsidian-asar/combo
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
