#!/usr/bin/env bash
# Run as root once per environment after creating its private app env file.
set -euo pipefail
umask 077
cd /opt/chita-database
case "${1:-}" in
  staging) db=chita_staging; env=/opt/trade-sentinel-staging/.env.staging ;;
  production) db=chita; env=/opt/trade-sentinel/.env.production ;;
  *) exit 2 ;;
esac
test -f "$env"
if [[ ! -s .env.database ]]; then
  printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 32)" > .env.database
fi
docker compose -f compose.database.yaml up -d --wait --wait-timeout 90
admin=(docker exec -i chita-postgres psql -X -U postgres -q -v ON_ERROR_STOP=1)
if grep -q '^DATABASE_URL=.' "$env"; then
  echo "Database URL already configured. Leaving credentials unchanged."
  exit 0
fi
password=$(openssl rand -hex 32)
"${admin[@]}" <<SQL
REVOKE CONNECT ON DATABASE postgres, template1 FROM PUBLIC;
CREATE ROLE $db LOGIN PASSWORD '$password' CONNECTION LIMIT 10;
CREATE DATABASE $db OWNER $db;
REVOKE ALL ON DATABASE $db FROM PUBLIC;
SQL
sed -i '/^DATABASE_URL=$/d' "$env"
printf '\nDATABASE_URL=postgresql://%s:%s@postgres:5432/%s\n' "$db" "$password" "$db" >> "$env"
chmod 600 "$env"
