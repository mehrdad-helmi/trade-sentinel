# Trade Sentinel operations

[Production](https://chita.pro) runs one read-only ETHUSDT monitor. It needs no trading keys. Do not copy a personal database or start a second poller with the same Telegram token.

## Request path

Arvan CDN terminates public TLS and redirects HTTP to HTTPS. Keep the apex A record proxied to the VPS. Preserve Host, cookies, query strings, WebSocket upgrades and the Arvan client IP header. Bypass caching for the application, especially /api/*, /socket.io/* and /healthz. Use HTTPS to the origin and enable certificate validation if supported. The initial Arvan setting was automatic, which follows the incoming protocol.

Nginx runs on the host. It accepts application traffic only from [Arvan's listed networks](https://www.arvancloud.ir/fa/ips.txt), overwrites forwarded headers and proxies to 127.0.0.1:3000. Port 80 serves ACME challenges and redirects other requests. The origin uses a separate Let's Encrypt certificate for chita.pro. Certbot renews it via webroot and reloads Nginx. Preserve /.well-known/acme-challenge/ on both ports. Keep the UFW allow list at TCP 22, 80 and 443. Do not publish the app on all interfaces.

Docker Compose runs Node 24 as UID 1000 with a read-only root filesystem, a 768 MiB memory limit and one writable volume. SQLite uses WAL, full synchronization and a busy timeout. One app instance owns the database, long polling, HTTP and Socket.IO.

## Host layout

Use the operator's SSH alias `ssh tr-sen` for maintenance. Commands below run as root on the VPS unless stated otherwise.

- `/opt/trade-sentinel` contains compose.production.yaml, .env.production (0600), release.env, previous.env after an upgrade, the operations scripts and backups/. Keep the directory mode 0700.
- `trade-sentinel_monitor` is the named Docker volume mounted at /app/data. Never run Compose down with -v or prune volumes.
- `/etc/nginx/sites-available/sentinel` holds ops/sentinel.conf. Run `bash edges.sh` in the deployment directory to refresh the network includes. Review changes against Arvan's published ranges.
- `/etc/letsencrypt/live/chita.pro/` contains the origin certificate and key. The renewal hook is in /etc/letsencrypt/renewal-hooks/deploy/.
- `/usr/local/sbin/sentinel-deploy` and `/usr/local/sbin/sentinel-ssh` are root-owned copies of ops/deploy.sh and ops/sentinel-ssh.sh. The SSH public key is in /etc/ssh/authorized_keys/sentinel-deploy. The account has no Docker group membership. Its sudo rule allows only the release script.
- `/etc/cron.d/trade-sentinel` schedules daily backup at 02:33 UTC and weekly Arvan network refresh on Monday at 03:15 UTC. Docker uses the local log driver with three 10 MiB files per container.

## Configuration

Start with .env.production.example on a fresh machine. Edit the server file with a private editor. Never paste secrets into commands or print resolved Compose configuration.

| Variable | Production value or purpose |
| --- | --- |
| HOST | 0.0.0.0 inside the container |
| PORT | 3000 inside the container |
| PUBLIC_ORIGIN | https://chita.pro exactly, enables Secure cookies and host and origin validation |
| ALLOW_SIGNUP | true opens public registration. Set false after enrollment |
| TELEGRAM_TOKEN | Private BotFather token, empty disables Telegram |
| TRUST_PROXY | true only in production Compose, trusts the immediate sanitized proxy hop |
| NODE_ENV / UV_THREADPOOL_SIZE | production / 2 in Compose |
| SENTINEL_IMAGE | GHCR repository and immutable digest supplied by release.env |
| REVISION | Full Git SHA embedded in the image and checked against the release |

Define this function for the current operator shell.

```bash
cd /opt/trade-sentinel
dc() { docker compose --env-file release.env -f compose.production.yaml "$@"; }
dc ps
dc logs --tail 80 sentinel
dc restart sentinel
dc up -d --force-recreate --pull never --wait
```

Use restart for an unchanged container. Use the last command after editing .env.production, including when disabling signup. A restart can send normal startup notifications to linked users. Keep the local Compose service stopped while production is connected.

## Deploy and roll back

A push to main runs .github/workflows/production.yaml. The build job uses the frozen pnpm lockfile, type checks, tests, Vite and Docker. It publishes the full SHA tag once. The deployment job selects the immutable digest, passes a short-lived package read token over verified SSH and waits for container and public HTTPS checks. The host checks the image revision, takes a pre-upgrade backup and serializes changes with flock. Deployment does not depend on a workstation.

Use GitHub CLI in the local repository for a manual deployment of main.

```bash
gh workflow run production.yaml --ref main
gh run list --workflow production.yaml --limit 3
gh run watch RUN_ID --exit-status
```

Application releases do not grant CI permission to rewrite host infrastructure. For reviewed infrastructure changes, copy compose.production.yaml and the required ops files to /opt/trade-sentinel using operator SSH. Validate with `dc config -q`. Install changed scripts with `install -m755 deploy.sh /usr/local/sbin/sentinel-deploy` and `install -m755 sentinel-ssh.sh /usr/local/sbin/sentinel-ssh`. Install the Nginx file with `install -m644 sentinel.conf /etc/nginx/sites-available/sentinel`, then run `nginx -t && systemctl reload nginx`. Coordinate incompatible changes before pushing main.

On the VPS, to redeploy a specific previously published image, supply its verified SHA and digest from the workflow. A private image missing locally requires a temporary read:packages credential on stdin. Prefer the workflow for normal deployment.

```bash
read -r -p 'Commit SHA ' sha
read -r -p 'Image digest including sha256 prefix ' digest
read -rs -p 'Package read token if required ' token
printf '%s' "$token" | /usr/local/sbin/sentinel-deploy "deploy $sha $digest"
unset token
```

Failed candidate checks restore the current release. The runner also requests rollback if its external HTTPS probe fails. A first installation has no previous image. To roll back a successful upgrade manually, run the following in /opt/trade-sentinel.

```bash
test -s previous.env && /usr/local/sbin/sentinel-deploy "rollback $(sed -n 's/^REVISION=//p' release.env)"
curl -fsS https://chita.pro/healthz
```

Rollback swaps images and keeps the database. Keep schema changes backward compatible and review migration requirements before rolling back. Only current and previous images need to remain cached. Revert the corresponding Git change before the next release if necessary.

## Backups and recovery

Backups contain private data, including session hashes. The SQLite online backup API produces an integrity-checked standalone file. Local retention is 14 days. Protect a separate encrypted off-host copy for disaster recovery. No off-site destination is configured.

```bash
cd /opt/trade-sentinel
bash backup.sh
ls -lht backups/
journalctl -t sentinel-backup --since yesterday
sqlite3 -readonly backups/monitor-TIMESTAMP.sqlite 'PRAGMA integrity_check'
```

To replace production data, first confirm the intended backup and maintenance window. Changes after that snapshot will be lost, including account and pairing changes. Restoring old sessions can reactivate previously revoked access. The restore script validates the snapshot, stops the app, takes a safety backup, restores SQLite and starts the app. If a check fails after stopping, inspect the error before restarting.

```bash
bash restore.sh backups/monitor-TIMESTAMP.sqlite
dc ps
curl -fsS https://chita.pro/healthz
```

## Verification and troubleshooting

- Check `curl -fsS https://chita.pro/healthz` against release.env. This checks HTTP and SQLite independently of Telegram and Nobitex. An authenticated dashboard should show Live and fresh candles for 5m, 15m, 1h, 4h and 1d.
- For a 502, run `dc ps`, `curl -fsS -H 'Host: chita.pro' http://127.0.0.1:3000/healthz`, `nginx -t` and `journalctl -u nginx -n 40`. Direct HTTPS to the origin should reject non-CDN application requests. For 403, check Arvan ranges, forwarded host, origin and HTTPS mode.
- For stale data, check VPS DNS and access to apiv2.nobitex.ir. Do not restart repeatedly. For socket failures, check Arvan WebSocket support, cache bypass, cookies and the Nginx upgrade headers.
- Check certificate renewal with `certbot renew --dry-run` and `systemctl list-timers certbot.timer`. Check the public edge certificate separately through the domain.
- For bot issues, inspect polling transitions in `dc logs --tail 80 sentinel`. Confirm api.telegram.org is reachable, no webhook is set and only one process polls. Use a designated test chat only.
- Check capacity with `docker stats --no-stream`, `free -h`, `df -h /` and `docker system df`. Never post environment dumps, database files, pairing URLs or raw browser session data in tickets.

## Rotate credentials

For Telegram, revoke the old token in BotFather. Put the replacement only in .env.production, recreate the container and verify the polling log. Keep old servers and local copies disconnected.

For deployment, generate a fresh Ed25519 key in a private local directory. Add its public half with the same `restrict,command="/usr/local/sbin/sentinel-ssh"` prefix to the root-owned authorized keys file. Keep SSH ForceCommand, DisableForwarding and PermitTTY restrictions. Update the main-only production environment through GitHub CLI using stdin.

```bash
gh secret set DEPLOY_KEY --env production < /private/path/new-key
gh secret set DEPLOY_HOST --env production < /private/path/host
gh secret set DEPLOY_KNOWN_HOSTS --env production < /private/path/known_hosts
```

The host file contains the address only. Use its matching OpenSSH known_hosts entry after checking the host fingerprint through the provider console. Verify a deployment before removing the old public key and discarding the temporary private key. Maintain a separate operator key and test an independent session before changing SSH access.
