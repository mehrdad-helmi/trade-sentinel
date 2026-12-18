#!/usr/bin/env bash
set -euo pipefail
umask 077
# Only the installed, root-owned entry point selects the target. No SSH input
# or environment variable can redirect staging credentials to production.
case "$(realpath "$0")" in
	/opt/trade-sentinel-staging/deploy.sh)
		cd /opt/trade-sentinel-staging
		origin=https://staging.chita.pro
		compose=(docker compose -f compose.staging.yaml)
		exec 9>/run/sentinel-staging-release.lock ;;
	/usr/local/sbin/sentinel-deploy|/opt/trade-sentinel/deploy.sh)
		cd /opt/trade-sentinel
		origin=https://chita.pro
		compose=(docker compose -f compose.production.yaml)
		exec 9>/run/sentinel-release.lock ;;
	*) exit 2 ;;
esac
repo=ghcr.io/mehrdad-helmi/${PWD##*/}
flock -w 60 9
verify() {
	local rev=$1
	for _ in {1..10}; do
		if curl -fsS --max-time 6 "$origin/healthz?check=$RANDOM" |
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
if [[ -f release.env ]]; then bash backup.sh; fi
if start candidate.env; then
	retired=
	if [[ -f release.env ]] && ! cmp -s release.env candidate.env; then
		if [[ -f previous.env ]]; then
			retired=$(sed -n 's/^SENTINEL_IMAGE=//p' previous.env)
		fi
		cp release.env fallback.env
		mv fallback.env previous.env
	fi
	mv candidate.env release.env
	echo "Verified $(grep '^REVISION=' release.env)"
	# Only retire a superseded Sentinel image. Never prune other workloads.
	if [[ $retired == "$repo"@sha256:* ]] &&
		! grep -Fxq "SENTINEL_IMAGE=$retired" release.env previous.env; then
		docker image rm "$retired" || echo 'Review retained image' >&2
	fi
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
