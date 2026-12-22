#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$(realpath "$0")")"
case "$PWD" in
  /opt/trade-sentinel) db=chita; target=production; lock=/run/sentinel ;;
  /opt/trade-sentinel-staging) db=chita_staging; target=staging; lock=/run/sentinel-staging ;;
  *) exit 2 ;;
esac
[[ ${1:-} =~ ^backups/$db-[0-9]+T[0-9]+\.dump$ && -s $1 ]]
exec 9>"$lock-release.lock"
flock -w 30 9
snapshot=$(mktemp backups/restore.XXXXXXXX)
trap 'rm -f "$snapshot"' EXIT
cp "$1" "$snapshot"
docker exec -i chita-postgres pg_restore -f /dev/null < "$snapshot"
compose=(docker compose --env-file release.env -f "compose.$target.yaml")
"${compose[@]}" stop sentinel
bash backup.sh
exec 8>"$lock-backup.lock"
flock -w 60 8
docker exec -i chita-postgres pg_restore -U "$db" -d "$db" --no-owner --no-acl --clean --if-exists --single-transaction < "$snapshot"
"${compose[@]}" up -d --wait --wait-timeout 60 --pull never
