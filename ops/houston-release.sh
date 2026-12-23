#!/usr/bin/env bash
# Operator command, independent of Chita's deployment credentials.
set -euo pipefail
umask 077
cd "$(dirname "$(realpath "$0")")"
case "$PWD" in
 /opt/houston) project=houston; network=chita-production-db; port=3280 ;;
 /opt/houston-staging) project=houston-staging; network=chita-staging-db; port=3282 ;;
 *) exit 2 ;;
esac
exec 9>release.lock
flock -w 60 9
origin=$(sed -n 's/^HOUSTON_ORIGIN=//p' .env.houston)
[[ $origin =~ ^https://[a-z0-9.-]+$ ]]
if [[ ${1:-} == rollback ]]; then
 cp previous.env candidate.env
else
 [[ ${1:-} =~ ^sha256:[0-9a-f]{64}$ && ${2:-} =~ ^[0-9a-f]{40}$ ]]
 image="ghcr.io/mehrdad-helmi/trade-sentinel-houston@$1"
 docker pull "$image"
 test "$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" = "$2"
 printf 'HOUSTON_IMAGE=%s\nHOUSTON_NETWORK=%s\nHOUSTON_PORT=%s\nCOMPOSE_PROJECT_NAME=%s\nREVISION=%s\n' "$image" "$network" "$port" "$project" "$2" >candidate.env
fi
if [[ -f release.env ]]; then bash houston-db.sh backup; fi
exec 8>operation.lock
flock -w 60 8
start(){
 local revision
 revision=$(sed -n 's/^REVISION=//p' "$1")
 docker compose --env-file "$1" -f compose.houston.yaml up -d --wait --wait-timeout 90 --pull never houston || return 1
 for _ in {1..6}; do
  if curl -fsS --max-time 5 "$origin/healthz?check=$RANDOM" | jq -e --arg rev "$revision" '.ok == true and .revision == $rev' >/dev/null; then return 0; fi
  sleep 3
 done
 return 1
}
if start candidate.env; then
 if [[ -f release.env ]] && ! cmp -s candidate.env release.env; then cp release.env previous.env; fi
 mv candidate.env release.env
else
 if [[ -f release.env ]]; then start release.env; else docker compose --env-file candidate.env -f compose.houston.yaml stop houston; fi
 exit 1
fi
