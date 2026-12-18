#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/trade-sentinel
repo=ghcr.io/mehrdad-helmi/trade-sentinel
exec 9>/run/sentinel-release.lock
flock -w 60 9
compose=(docker compose -f compose.production.yaml)
verify() {
	local rev=$1
	for _ in {1..10}; do
		if curl -fsS --max-time 6 "https://chita.pro/healthz?check=$RANDOM" |
			jq -e --arg rev "$rev" '.ok == true and .revision == $rev' >/dev/null; then
			return 0
		fi
		sleep 3
	done
	return 1
}
start() {
	local file=$1
	local rev
	rev=$(sed -n 's/^REVISION=//p' "$file")
	"${compose[@]}" --env-file "$file" up -d --pull never --wait --wait-timeout 60 &&
		verify "$rev"
}
# The SSH account cannot choose the registry, pass flags or change the stack.
if [[ ${1:-} =~ ^deploy\ ([0-9a-f]{40})\ (sha256:[0-9a-f]{64})$ ]]; then
	rev=${BASH_REMATCH[1]}
	image=$repo@${BASH_REMATCH[2]}
	if ! docker image inspect "$image" >/dev/null 2>&1; then
		export DOCKER_CONFIG
		DOCKER_CONFIG=$(mktemp -d /run/sentinel-registry.XXXXXXXX)
		trap 'rm -f "$DOCKER_CONFIG/config.json"; rmdir "$DOCKER_CONFIG"' EXIT
		docker login ghcr.io -u mehrdad-helmi --password-stdin >/dev/null
		docker pull -q "$image"
		rm -f "$DOCKER_CONFIG/config.json"
		rmdir "$DOCKER_CONFIG"
		trap - EXIT
		unset DOCKER_CONFIG
	fi
	test "$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" = "$rev"
	printf 'SENTINEL_IMAGE=%s\nREVISION=%s\n' "$image" "$rev" > candidate.env
elif [[ ${1:-} =~ ^rollback\ ([0-9a-f]{40})$ ]]; then
	grep -qx "REVISION=${BASH_REMATCH[1]}" release.env
	cp previous.env candidate.env
else
	echo 'Invalid release request' >&2
	exit 2
fi
if [[ -f release.env ]]; then
	bash backup.sh
	cp release.env fallback.env
fi
if start candidate.env; then
	if [[ -f release.env ]] && ! cmp -s release.env candidate.env; then
		mv fallback.env previous.env
	fi
	mv candidate.env release.env
	echo "Verified $(grep '^REVISION=' release.env)"
else
	echo 'Release verification failed' >&2
	if [[ -f release.env ]]; then
		start release.env || { echo 'Rollback needs operator attention' >&2; exit 1; }
		echo 'Previous release restored'
	else
		"${compose[@]}" --env-file candidate.env stop sentinel
	fi
	exit 1
fi
