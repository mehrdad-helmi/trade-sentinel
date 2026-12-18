#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/trade-sentinel
[[ ${1:-} =~ ^backups/monitor-[0-9]+T[0-9]+\.sqlite$ && -s $1 ]]
exec 9>/run/sentinel-release.lock
flock -w 30 9
snapshot=$(mktemp backups/restore.XXXXXXXX)
trap 'rm -f "$snapshot" "$snapshot-wal" "$snapshot-shm"' EXIT
cp "$1" "$snapshot"
test "$(sqlite3 -readonly "$snapshot" 'PRAGMA integrity_check')" = ok
sqlite3 -readonly "$snapshot" 'SELECT id FROM users LIMIT 0; SELECT key FROM sessions LIMIT 0;'
volume=$(docker volume inspect -f '{{.Mountpoint}}' trade-sentinel_monitor)
compose=(docker compose --env-file release.env -f compose.production.yaml)
"${compose[@]}" stop sentinel
bash backup.sh
exec 8>/run/sentinel-backup.lock
flock -w 60 8
# SQLite's restore API replaces the database transactionally, including WAL state.
sqlite3 "$volume/monitor.sqlite" ".restore '$snapshot'"
chown 1000:1000 "$volume"/monitor.sqlite*
test "$(sqlite3 -readonly "$volume/monitor.sqlite" 'PRAGMA integrity_check')" = ok
"${compose[@]}" up -d --wait --wait-timeout 60 --pull never
