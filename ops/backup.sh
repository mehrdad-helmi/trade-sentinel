#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/trade-sentinel
exec 8>/run/sentinel-backup.lock
flock -w 60 8
volume=$(docker volume inspect -f '{{.Mountpoint}}' trade-sentinel_monitor)
db=$volume/monitor.sqlite
test -s "$db"
file=backups/monitor-$(date -u +%Y%m%dT%H%M%S%N).sqlite
trap 'rm -f "$file.tmp" "$file.tmp-wal" "$file.tmp-shm"' EXIT
sqlite3 -readonly -cmd '.timeout 10000' "$db" ".backup '$file.tmp'"
# Make the standalone snapshot readable without WAL sidecars.
test "$(sqlite3 "$file.tmp" 'PRAGMA journal_mode=DELETE; PRAGMA integrity_check')" = $'delete\nok'
mv "$file.tmp" "$file"
echo "$file"
find backups -type f -name 'monitor-*.sqlite' -mtime +13 -delete
