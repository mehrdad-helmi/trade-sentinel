#!/usr/bin/env bash
# Install with compose.houston.yaml in /opt/houston[-staging].
set -euo pipefail
umask 077
cd "$(dirname "$(realpath "$0")")"
case "$PWD" in
 /opt/houston) db=houston ;;
 /opt/houston-staging) db=houston_staging ;;
 *) exit 2 ;;
esac
exec 8>operation.lock
flock -w 30 8
pg=(docker exec -i chita-postgres)
sql=("${pg[@]}" psql -X -U postgres -q -v ON_ERROR_STOP=1)
backup(){
 mkdir -p backups
 file="backups/$db-$(date -u +%Y%m%dT%H%M%S%N).dump"
 "${pg[@]}" pg_dump -U "$db" -d "$db" -Fc --no-owner --no-acl > "$file.tmp"
 "${pg[@]}" pg_restore -f /dev/null < "$file.tmp"
 mv "$file.tmp" "$file"
 echo "$file"
 find backups -type f -name "$db-*.dump" -mtime +13 -delete
}
case "${1:-}" in
 init)
 test -f .env.houston
 if grep -q '^HOUSTON_DATABASE_URL=.' .env.houston; then echo 'Already configured'; exit 0; fi
 password=$(openssl rand -hex 32)
 "${sql[@]}" <<SQL
CREATE ROLE $db LOGIN PASSWORD '$password' CONNECTION LIMIT 5;
CREATE DATABASE $db OWNER $db;
REVOKE ALL ON DATABASE $db FROM PUBLIC;
SQL
 sed -i '/^HOUSTON_DATABASE_URL=$/d; /^HOUSTON_KEY=$/d; /^HOUSTON_INGEST_TOKEN=$/d' .env.houston
 printf '\nHOUSTON_DATABASE_URL=postgresql://%s:%s@postgres:5432/%s\n' "$db" "$password" "$db" >> .env.houston
 for name in HOUSTON_KEY HOUSTON_INGEST_TOKEN; do
  grep -q "^$name=." .env.houston || printf '%s=%s\n' "$name" "$(openssl rand -hex 32)" >> .env.houston
 done
 chmod 600 .env.houston
 ;;
 backup) backup ;;
 restore)
 [[ ${2:-} =~ ^backups/$db-[0-9]+T[0-9]+\.dump$ && -s $2 && ! -L $2 ]]
 "${pg[@]}" pg_restore -f /dev/null < "$2"
 docker compose --env-file release.env -f compose.houston.yaml stop houston
 backup
 "${pg[@]}" pg_restore -U "$db" -d "$db" --no-owner --no-acl --clean --if-exists --single-transaction < "$2"
 # Force interactive provisioning before allowing any sign-in.
 "${sql[@]}" -d "$db" -c 'TRUNCATE sessions, recovery_codes, enrollment, administrator; DELETE FROM notices WHERE sent IS NULL;'
 echo 'Run the SSH setup command again before starting Houston.'
 ;;
 *) exit 2 ;;
esac
