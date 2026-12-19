#!/bin/bash
# Runs as the unprivileged user INSIDE the test container, without a network.
# usage: run.sh <run.mjs|crash.mjs> [args...]
set -euo pipefail
[ -f /.dockerenv ] && [ "${AG_CONTAINER:-}" = 1 ] || { echo 'not the test container' >&2; exit 1; }
# Only the header line: no IPv4 route, so nothing can be reached or downloaded.
[ "$(wc -l </proc/net/route)" -le 1 ] || { echo 'the container still has a network' >&2; exit 1; }

# A run that stopped half-way leaves its stand-in fprintd programs; they would answer "match".
rm -f /tmp/ag-fprintd-* /tmp/ag-fp-*

export DISPLAY=:99
Xvfb :99 -screen 0 1600x1000x24 -nolisten tcp >/tmp/xvfb.log 2>&1 &
xvfb=$!
trap 'kill "${wm:-}" "$xvfb" 2>/dev/null || true' EXIT
for _ in $(seq 50); do [ -S /tmp/.X11-unix/X99 ] && break; sleep 0.1; done
openbox >/tmp/openbox.log 2>&1 &
wm=$!
sleep 1
script=$1
shift
/opt/node/bin/node "/work/in/harness/$script" "$@"
