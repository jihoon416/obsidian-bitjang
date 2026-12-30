#!/bin/bash
# The only script of this harness that runs on the host. Of Docker objects it
# creates, and later removes, nothing but
#   container obsidian-bitjang-e2e, network obsidian-bitjang-net,
#   image debian:bookworm-slim (only if it was not there before).
# No build, no volume, no bind mount, no published port.
#
#   AG_SCRATCH=<scratch dir> host.sh up                 -> prints AG_STAGE
#   AG_STAGE=<dir> host.sh test [KEY=VAL...] [-- run.mjs|crash.mjs args...]
#   AG_STAGE=<dir> host.sh down
#
# macOS uses Docker Desktop and an arm64 container. On Linux the local daemon is used and
# the container has the machine's own architecture (arm64 or amd64).
# AG_OBSIDIAN=1.15, for `up`, tests the older Obsidian instead of 1.16 (see provision.sh).
# AG_CA_BUNDLE=<file>, for `up` behind a TLS-intercepting proxy, is trusted by the
# downloads inside the container.
set -euo pipefail
unset DOCKER_HOST
if [ "$(uname -s)" = Darwin ]; then
	export DOCKER_CONTEXT=desktop-linux
	PLATFORM=linux/arm64
else
	export DOCKER_CONTEXT=default
	case $(uname -m) in
	x86_64) PLATFORM=linux/amd64 ;;
	aarch64 | arm64) PLATFORM=linux/arm64 ;;
	*) echo "unsupported architecture: $(uname -m)" >&2; exit 1 ;;
	esac
fi
NAME=obsidian-bitjang-e2e
NET=obsidian-bitjang-net
IMAGE=debian:bookworm-slim
LABEL=obsidian-bitjang.run=1
HERE=$(cd "$(dirname "$0")" && pwd)
PLUGIN=$(cd "$HERE/../.." && pwd)

# Read-only docker commands.
snapshot() {
	local d=$AG_STAGE/snapshot-$1
	mkdir -p "$d"
	docker context show >"$d/context.txt"
	docker ps -a --no-trunc --format '{{.ID}} {{.Names}} {{.Image}} {{.State}}' | sort >"$d/containers.txt"
	for id in $(docker ps -aq --no-trunc | sort); do
		docker inspect --format '{{.Id}} {{.Name}} started={{.State.StartedAt}} restarts={{.RestartCount}} nets={{range $k,$v := .NetworkSettings.Networks}}{{$k}},{{end}}' "$id" || true
	done >"$d/container-details.txt"
	docker images --no-trunc --digests --format '{{.Repository}}:{{.Tag}} {{.ID}} {{.Digest}}' | sort >"$d/images.txt"
	docker volume ls -q | sort >"$d/volumes.txt"
	docker network ls --no-trunc --format '{{.ID}} {{.Name}} {{.Driver}}' | sort >"$d/networks.txt"
	docker system df --format '{{.Type}} total={{.TotalCount}} size={{.Size}}' >"$d/df.txt"
}

stage_files() {
	rm -rf "$AG_STAGE/in"
	mkdir -p "$AG_STAGE/in/build" "$AG_STAGE/in/harness"
	cp "$PLUGIN/main.js" "$PLUGIN/manifest.json" "$PLUGIN/styles.css" "$AG_STAGE/in/build/"
	cp "$PLUGIN/e2e-build/main.js" "$AG_STAGE/in/build/e2e-main.js"
	cp "$HERE"/{lib,prelude,png,run,crash,wincheck}.mjs "$HERE"/{provision,run}.sh "$HERE/wincheck.ps1" "$AG_STAGE/in/harness/"
	cp "$PLUGIN/src/platform/hello-script.ts" "$PLUGIN/docs/windows-hello-check.ps1" "$AG_STAGE/in/harness/"
	chmod -R a+rX "$AG_STAGE/in"
	(cd "$AG_STAGE/in" && find . -type f -exec shasum -a 256 {} + | sort -k2) >"$AG_STAGE/staged.sha256"
}

# The container this run created, by ID; refuses anything else.
own() {
	local cid
	cid=$(cat "$AG_STAGE/container.id")
	[ "$(docker inspect --format '{{.Name}} {{index .Config.Labels "obsidian-bitjang.run"}}' "$cid")" = "/$NAME 1" ] || { echo 'not our container' >&2; exit 1; }
	echo "$cid"
}

case ${1:-} in
up)
	[ -n "${AG_SCRATCH:-}" ] || { echo 'set AG_SCRATCH' >&2; exit 1; }
	AG_STAGE=$(mktemp -d "$AG_SCRATCH/obsidian-bitjang-stage.XXXXXX")
	echo "AG_STAGE=$AG_STAGE"
	snapshot before
	[ -z "$(docker ps -aq --filter "name=^/$NAME\$")" ] || { echo "$NAME already exists" >&2; exit 1; }
	[ -z "$(docker network ls -q --filter "name=^$NET\$")" ] || { echo "$NET already exists" >&2; exit 1; }
	(cd "$PLUGIN" && pnpm run build:e2e)
	[ -z "$(find "$PLUGIN/src" -type f -newer "$PLUGIN/main.js")" ] || { echo 'main.js is older than src' >&2; exit 1; }
	stage_files
	if docker image inspect "$IMAGE" >/dev/null 2>&1; then
		echo 'preexisting' >"$AG_STAGE/image.state"
	else
		echo 'pulled' >"$AG_STAGE/image.state"
		docker pull --platform "$PLATFORM" "$IMAGE"
		docker image inspect --format '{{.Id}}' "$IMAGE" >"$AG_STAGE/image.pulled"
	fi
	docker image inspect --format '{{.Id}} {{.RepoDigests}}' "$IMAGE" | tee "$AG_STAGE/image.digest"
	docker network create --label "$LABEL" "$NET" >"$AG_STAGE/network.id"
	docker run -d --pull never --platform "$PLATFORM" --name "$NAME" --label "$LABEL" \
		--network "$NET" --init --restart no \
		--memory 2g --memory-swap 2g --oom-score-adj 1000 --cpus 4 --pids-limit 1024 --shm-size 512m \
		--security-opt no-new-privileges --cap-drop NET_RAW --cap-drop MKNOD \
		--env AG_CONTAINER=1 \
		"$IMAGE" sleep infinity >"$AG_STAGE/container.id"
	cid=$(own)
	trap 'docker network disconnect "$NET" "$cid" >/dev/null 2>&1 || true' EXIT
	docker inspect --format 'mounts={{json .Mounts}} privileged={{.HostConfig.Privileged}} net={{.HostConfig.NetworkMode}} ports={{json .HostConfig.PortBindings}} binds={{json .HostConfig.Binds}}' "$cid" | tee "$AG_STAGE/isolation.txt"
	grep -qx "mounts=\[\] privileged=false net=$NET ports={} binds=null" "$AG_STAGE/isolation.txt" || { echo 'isolation check failed' >&2; exit 1; }
	docker exec "$cid" mkdir -p /work/in
	docker cp "$AG_STAGE/in/." "$cid:/work/in"
	ca=()
	if [ -n "${AG_CA_BUNDLE:-}" ]; then
		docker cp -L "$AG_CA_BUNDLE" "$cid:/work/ca.crt"
		ca=(-e CURL_CA_BUNDLE=/work/ca.crt)
	fi
	docker exec -e AG_OBSIDIAN="${AG_OBSIDIAN:-1.16}" ${ca[@]+"${ca[@]}"} "$cid" bash /work/in/harness/provision.sh
	docker network disconnect "$NET" "$cid"
	docker inspect --format '{{json .NetworkSettings.Networks}}' "$cid" | tee "$AG_STAGE/networks-after-disconnect.txt"
	trap - EXIT
	grep -qx '{}' "$AG_STAGE/networks-after-disconnect.txt" || { echo 'still networked' >&2; exit 1; }
	;;
test)
	shift
	cid=$(own)
	envs=()
	while [ $# -gt 0 ] && [ "$1" != -- ]; do case $1 in *=*) envs+=(-e "$1") ;; *) echo "need KEY=VAL: $1" >&2; exit 1 ;; esac; shift; done
	[ $# -gt 0 ] && shift
	[ $# -gt 0 ] || set -- run.mjs
	stage_files
	docker cp "$AG_STAGE/in/." "$cid:/work/in"
	status=0
	docker exec -u ag -e HOME=/home/ag ${envs[@]+"${envs[@]}"} "$cid" bash /work/in/harness/run.sh "$@" 2>&1 |
		tee "$AG_STAGE/test-$(date +%H%M%S).log" || status=$?
	rm -rf "${AG_STAGE:?}/out"
	mkdir -p "$AG_STAGE/out"
	docker cp "$cid:/work/out/." "$AG_STAGE/out"
	# Keep only plain screenshot and text files, in the project.
	mkdir -p "$HERE/results"
	find "$AG_STAGE/out" "$AG_STAGE"/test-*.log -type f \( -name '*.png' -o -name '*.log' -o -name '*.txt' \) -exec cp {} "$HERE/results/" \;
	exit "$status"
	;;
down)
	[ -d "${AG_STAGE:-}" ] || { echo 'set AG_STAGE' >&2; exit 1; }
	if [ -s "$AG_STAGE/container.id" ] && docker inspect "$(cat "$AG_STAGE/container.id")" >/dev/null 2>&1; then cid=$(own); docker rm -f "$cid"; fi
	if [ -s "$AG_STAGE/network.id" ] && docker network inspect "$(cat "$AG_STAGE/network.id")" >/dev/null 2>&1; then docker network rm "$(cat "$AG_STAGE/network.id")" || echo 'network kept'; fi
	# No -f: if anything else started using the image meanwhile, it stays.
	if [ -s "$AG_STAGE/image.pulled" ] && [ "$(docker image inspect --format '{{.Id}}' "$IMAGE" 2>/dev/null)" = "$(cat "$AG_STAGE/image.pulled")" ]; then
		docker image rm "$IMAGE" || echo 'image kept'
	fi
	snapshot after
	for f in context containers container-details images volumes networks df; do
		echo "== $f"
		diff "$AG_STAGE/snapshot-before/$f.txt" "$AG_STAGE/snapshot-after/$f.txt" && echo same || true
	done | tee "$AG_STAGE/impact.txt"
	mkdir -p "$HERE/results"
	cp "$AG_STAGE/impact.txt" "$AG_STAGE/isolation.txt" "$AG_STAGE/image.digest" "$AG_STAGE/staged.sha256" "$HERE/results/" 2>/dev/null || true
	;;
*)
	echo "usage: $0 up|test|down" >&2
	exit 1
	;;
esac
