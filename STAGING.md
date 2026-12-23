# Chita Trade staging

[staging.chita.pro](https://staging.chita.pro) runs the latest successful release from `staging`. To promote an approved release, merge it into `main` and push. This triggers the [production deployment](PRODUCTION.md).

## Release path

[Staging Actions](https://github.com/mehrdad-helmi/trade-sentinel/actions/workflows/staging.yaml) installs frozen pnpm dependencies, checks TypeScript, runs tests, builds the PWA and publishes `ghcr.io/mehrdad-helmi/trade-sentinel-staging:<full-sha>`. Jobs serialize separately from production. Before deploying, the workflow checks that the commit is still the branch head. A superseded or failed build leaves the working release in place.

The GitHub environment `staging` accepts only the `staging` branch. Its own DEPLOY_HOST, DEPLOY_KNOWN_HOSTS and DEPLOY_KEY secrets target `sentinel-staging`. This account has no shell or Docker group membership. SSH forces /usr/local/sbin/sentinel-staging-ssh (ops/staging-ssh.sh). Its single sudo command runs the root-owned /opt/trade-sentinel-staging/deploy.sh. Keep this identity separate from production when rotating keys. The registry pull uses the job's temporary read-only token.

The host checks the image digest and revision, backs up the current database and starts one container. Both host and runner verify the exact revision through [public HTTPS](https://staging.chita.pro/healthz). Failure reverts to the last verified image when available. External market availability is separate from application health.

## Environment and isolation

Use the [database setup procedure](PRODUCTION.md#postgresql) with `bash database.sh staging`. This creates the `chita_staging` role and database and writes DATABASE_URL to .env.staging. The staging network is `chita-staging-db`. The app volume holds fonts only.

- Keep the proxied Arvan staging A record on the VPS and preserve host, cookies, query strings and WebSocket upgrades. Bypass caching for dynamic traffic. The Nginx staging site uses production's shared Arvan network and WebSocket maps. It has its own Certbot certificate and forwards only to 127.0.0.1:3001.
- The separate Compose project and volume are `trade-sentinel-staging` and `trade-sentinel-staging_monitor`. The app runs as UID 1000 with a 512 MiB memory limit and half a CPU. Never mount or restore production data here.
- Use /opt/trade-sentinel-staging/.env.staging (0600) from .env.staging.example. The backend listens on 0.0.0.0:3000 inside Docker. PUBLIC_ORIGIN must be https://staging.chita.pro. ALLOW_SIGNUP=true opens registration. Set it to false after enrollment if desired. TELEGRAM_TOKEN stays empty unless you supply a separate staging bot. Never share production's polling token.
- The daily PostgreSQL backup runs at 03:03 UTC from /etc/cron.d/trade-sentinel-staging. Backups and release history are local to staging. Copy encrypted backups off-host separately for disaster recovery.

Staging reports aggregate metrics to the single Houston service over the internal `houston-reporting` Docker network. Configure the staging-only token and URL as described in [Houston operations](HOUSTON.md). Keep production ingestion credentials out of staging.

## Operator commands

From the repository, compare the remote branch with the health response. To retry a failed release use the run ID for the current staging head.

```bash
git ls-remote origin refs/heads/staging
curl -fsS https://staging.chita.pro/healthz
gh run list --branch staging --limit 3
gh run rerun RUN_ID --failed
```

On the VPS via `ssh tr-sen`, run the following commands as needed.

```bash
cd /opt/trade-sentinel-staging
dc() { docker compose --env-file release.env -f compose.staging.yaml "$@"; }
dc ps
dc logs --tail 60 sentinel
dc restart sentinel
# Apply environment file changes
dc up -d --force-recreate --pull never --wait
# Verify app connectivity without the CDN
curl -fsS -H 'Host: staging.chita.pro' http://127.0.0.1:3001/healthz
bash backup.sh
journalctl -t sentinel-staging-backup --since yesterday
```

To roll back the image, first review previous.env and confirm schema compatibility. This keeps the database. A later push deploys the branch again.

```bash
test -s previous.env && ./deploy.sh "rollback $(sed -n 's/^REVISION=//p' release.env)"
curl -fsS https://staging.chita.pro/healthz
```

For a database restore, verify a staging backup and schedule downtime. Running `bash restore.sh backups/chita_staging-TIMESTAMP.dump` stops staging, takes a safety snapshot and replaces the database. Newer records are lost and old sessions may become valid again.

Application pushes do not install privileged host files. Review and copy changes to compose.staging.yaml, ops/deploy.sh, ops/backup.sh and ops/restore.sh to /opt/trade-sentinel-staging as root. Keep the directory and deploy.sh mode 0700. Install ops/sentinel-staging.conf in /etc/nginx/sites-available/sentinel-staging and validate with `nginx -t` before reloading. Check certificate renewal with `certbot renew --cert-name staging.chita.pro --dry-run`.
