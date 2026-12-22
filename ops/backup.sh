#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$(realpath "$0")")"
case "$PWD" in
  /opt/trade-sentinel) db=chita; exec 8>/run/sentinel-backup.lock ;;
  /opt/trade-sentinel-staging) db=chita_staging; exec 8>/run/sentinel-staging-backup.lock ;;
  *) exit 2 ;;
esac
flock -w 60 8
mkdir -p backups
file=backups/$db-$(date -u +%Y%m%dT%H%M%S%N).dump
trap 'rm -f "$file.tmp"' EXIT
docker exec chita-postgres pg_dump -U "$db" -d "$db" -Fc --no-owner --no-acl > "$file.tmp"
docker exec -i chita-postgres pg_restore -f /dev/null < "$file.tmp"
mv "$file.tmp" "$file"
echo "$file"
find backups -type f -name "$db-*.dump" -mtime +13 -delete
