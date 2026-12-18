#!/usr/bin/env bash
set -euo pipefail
cd /opt/trade-sentinel
[[ ${1:-} =~ ^backups/monitor-[0-9]+T[0-9]+\.sqlite$ && -s $1 ]]
test "$(sqlite3 -readonly "$1" 'PRAGMA integrity_check')" = ok
sqlite3 -readonly "$1" 'SELECT id FROM users LIMIT 0; SELECT key FROM sessions LIMIT 0;'
exec 9>/run/sentinel-release.lock
flock -w 30 9
volume=$(docker volume inspect -f '{{.Mountpoint}}' trade-sentinel_monitor)
compose=(docker compose --env-file release.env -f compose.production.yaml)
"${compose[@]}" stop sentinel
bash backup.sh
exec 8>/run/sentinel-backup.lock
flock -w 60 8
# SQLite's restore API replaces the database transactionally, including WAL state.
sqlite3 "$volume/monitor.sqlite" ".restore '$1'"
chown 1000:1000 "$volume"/monitor.sqlite*
test "$(sqlite3 -readonly "$volume/monitor.sqlite" 'PRAGMA integrity_check')" = ok
"${compose[@]}" up -d --wait --wait-timeout 60 --pull never
