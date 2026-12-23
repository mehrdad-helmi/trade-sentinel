# Houston operations

Houston is the English-only operations dashboard at [houston.chita.pro](https://houston.chita.pro). Its single administrator can inspect diagnostics and manage the production and staging applications. There is no registration page.

## Running the two services

Use Node 24, pnpm 10.28.2 and PostgreSQL 17. Run `pnpm install --frozen-lockfile`, `pnpm test` and `pnpm build`. The build checks both TypeScript entry points. Chita serves `dist/` and Houston serves `dist-houston/`. They run independently. Only Chita opens the market stream and polls its customer bot.

| Process | Database and ports | Configuration |
| --- | --- | --- |
| Chita | Existing Chita database and HTTP port | Set `HOUSTON_INGEST` and `HOUSTON_INGEST_TOKEN` together to enable publishing. |
| Houston | Dedicated database on the existing PostgreSQL server, public UI listener 3280 and private ingestion listener 3281 | Use `.env.houston.example` as the template. Keep the database URL and both random keys out of source control. |
| Grafana | No database access | Check the public Chita endpoint independently. |

For a local trial, use two disposable databases and different owners. Copy the Houston template to a private `.env.houston`. Set the database URL, `HOUSTON_SOURCE=local` and `HOUSTON_ORIGIN=http://127.0.0.1:3280`. Generate two independent 32-byte random values in hex for `HOUSTON_KEY` and `HOUSTON_INGEST_TOKEN`. Keep Telegram unset for tests. Start the administrator tool and service from the repository root.

```sh
node --env-file=.env.houston src/houston/admin.ts setup operator
node --env-file=.env.houston src/houston/server.ts
```

For local Chita, set `HOUSTON_INGEST=http://127.0.0.1:3281/v1/diagnostics` and only the matching ingestion token in Chita's environment. Open the configured Houston origin. Allow one sample period for the first update. To test without external market connections use the disposable database tests in `test/houston.test.ts`.

## Local Docker verification

Build both targets and run the integration check from the repository root.

```sh
docker build --target houston -t houston:local-check .
docker build --target sentinel -t chita:houston-check .
node test/houston-smoke.ts
```

The check creates a disposable internal network, three separate PostgreSQL databases and restricted roles. It verifies sample delivery, stops each application independently, checks event replay, restores both dumps into new databases and checks the restored account counts. It publishes no ports and removes the test containers on exit.

## Administrator access

Run setup once at an interactive SSH terminal. Set a password of 14–256 characters. Enter the displayed manual key into a time-based authenticator app with six digits, SHA1 and a 30-second period. Confirm a code and save the ten one-time recovery codes offline. Use the next code to sign in. Keep the host clock synchronized.

- Houston uses its own host-only, eight-hour session. Only the Houston origin may submit sign-in, recovery and logout requests.
- If the phone is lost, choose **Use a recovery code**, enter the password and one unused code, and confirm a replacement authenticator within ten minutes. Starting recovery consumes the code. Successful confirmation invalidates old sessions and replaces every code.
- For a lost password or exhausted codes, run the same SSH command with `reset` instead of `setup`. It replaces the singleton credentials and revokes sessions. Avoid recording terminal output.
- Keep the encryption key separate from dumps. Use a private password manager and encrypted backup storage. Do not pass passwords, bot tokens or authenticator seeds on command lines.

## Using the dashboard

The overview shows the latest sample and puts open incidents first. Select a symbol for recent observations. **Markets** separates quote freshness from analysis completion. REST may supply a current price during a stream problem. A missing hourly candle may pause analysis even when the price is current.

**System** separates process CPU and resident memory from container percentages. Process CPU uses one core as the unit. Cgroup v2 supplies container counters when available. An unavailable limit produces an unknown percentage. Traffic, gap and failure counters reset on Chita restart. Database size is refreshed once a minute. A sample gap greater than 45 seconds makes live status unknown.

**Telegram** separates polling from actual alert sends. Accepted means the Telegram API accepted a request. It cannot establish whether anyone read it. Suppressed and unlinked alerts are skipped. **Users** shows distinct connected accounts and foreground visits or interactions in the past five minutes, today, seven days and 30 days. Calendar reporting uses Asia/Tehran. Automatic polling and socket reconnects do not count. Existing registration dates may be unknown. The directory excludes message bodies, chat identifiers, positions and watchlists.

**Incidents** shows onset, duration, resolution and administrative delivery state. The application samples every ten seconds regardless of browser use.

| Condition | Open | Recover |
| --- | --- | --- |
| All price feeds unavailable | 1 minute | 1 minute of fresh updates |
| Analysis stalled with prices available | 2 minutes | 1 minute of successful analysis |
| Individual market stale | 5 minutes | 1 minute of healthy updates |
| CPU or memory | Warning at 70%, alert at 85% for 5 minutes | Below 75% for 2 minutes |
| Telegram alert sending | 3 consecutive failures | Next accepted alert |
| External Chita availability | Both Grafana probes failing for 2 minutes | Grafana resolves the incident |

Configure a separate administrative bot and destination through `HOUSTON_TELEGRAM_TOKEN` and `HOUSTON_TELEGRAM_CHAT`. This bot only sends notices. Houston never polls it. Missing credentials leave notifications unsent. Retries back off to 15 minutes. An ambiguous external delivery can be retried, so Telegram delivery is not guaranteed exactly once.

Chita queues transitions, delivery outcomes, account changes and activity in PostgreSQL. Its bounded batches use event IDs and a private bearer token. Houston acknowledges only committed batches. Routine samples can have gaps. A resolved incident replayed after interruption stays in history without a new outage notice. Monitor queue growth and free disk during extended outages. Detailed samples, failures and activity have a 30-day window. Daily summaries and resolved incidents have a 12-month window.

## System and database views

One Houston dashboard monitors production, staging, Houston itself and PostgreSQL. **System** opens with whole-VPS CPU, memory, root disk, swap, load and uptime. CPU is averaged across all cores and memory usage excludes available memory. Select a container for its resource counters and application trends. Select a database name for its own size, connections, transactions, cache activity, deadlocks and temporary writes. PostgreSQL CPU and memory are shared. A missing Docker reading appears as unknown. The other dashboard pages and all incident notifications remain scoped to production.

The host service reads status for four named containers through a fixed Docker inspect template. It reads cgroup v2 and Linux network counters, then atomically replaces `/opt/houston/metrics/latest.json` every ten seconds. Houston reads this directory through a read-only mount. No Docker socket, Docker credentials, environment variables, customer records or command lines are exported. The monitored names and host paths are defined in `ops/houston-stats.py`. The host requires Python 3, systemd and Docker with the systemd cgroup driver.

Houston reads aggregate PostgreSQL counters from `pg_stat_database` through its own database connection. Database sizes come from each application. Staging sends only timestamped aggregate metrics every ten seconds over a dedicated internal network. Its token cannot submit production samples, user events or alerts. There is no separate staging dashboard. Metrics have 30 days of detail and 12 months of daily summaries.

## Application controls

In **System**, select **Staging** or **Production**. Confirm the action for the selected app. Stopping or restarting production requires a fresh six-digit authenticator code, including immediately after login.

- **Stop** shuts down the app, releases its CPU and memory and preserves its database. The stopped app stays down across Docker restarts. Deploying a release can start it again.
- **Resume** starts the stopped container with its current configuration.
- **Restart** stops and starts the running app. Production downtime interrupts users, market monitoring and alert delivery. Grafana can report an outage.

The controls leave Houston and PostgreSQL running. Allow up to two sample intervals to see a change. The host checks the container start time and takes the same lock as deployment before invoking Docker on the exact container ID. Stale or conflicting requests require a refresh. Check the system journal for `houston-control@*.service` for results.

Install `ops/houston-control.py` in /opt/houston and the matching `houston-control.socket` and `houston-control@.service` in /etc/systemd/system as root. Create the private mount with `install -d -m755 /opt/houston/control` under the root-only parent. Run `systemctl daemon-reload` and `systemctl enable --now houston-control.socket` before deploying Houston. The socket is restricted to Houston's UID 1000. It has no TCP listener and accepts only the two application names and three lifecycle operations. Stop the socket to disable controls independently.

## Staging and production

1. Check available CPU, memory, PostgreSQL connections and disk on the existing VPS. Budget for Houston's 384 MiB cap, half a CPU and three application connections. Allow for Chita, PostgreSQL, staging and backup connections. Keep the staging reporting token separate from the production ingestion token.
2. Install `compose.houston.yaml`, `ops/houston-db.sh` and `ops/houston-release.sh` into the root-owned `/opt/houston` directory. In that directory copy the example to `.env.houston`, restrict it to mode 600 and set the exact Houston HTTPS origin. Set `HOUSTON_SOURCE` to the production Chita `PUBLIC_ORIGIN`. Run `bash houston-db.sh init` against the existing chita-postgres container. This creates the dedicated database, generates credentials and preserves existing nonempty configuration. Keep administrative SSH commands separate from the restricted Chita deploy account.
3. Provision DNS, the CDN and a valid origin certificate before enabling the host. Install `ops/houston.conf` alongside the existing trusted edge configuration. Bypass CDN caching for the entire host. Validate with `nginx -t` before reloading. Forward only the public listener. Never publish port 3281.
4. Create the shared private network once with `docker network create --internal houston-reporting`. Install `ops/houston-stats.py` in /opt/houston and `ops/houston-stats.service` in /etc/systemd/system. Run `install -d -m755 /opt/houston/metrics`, `systemctl daemon-reload` and `systemctl enable --now houston-stats`. Build from the reviewed revision with the manual **Houston image** workflow. On the VPS use an authenticated read-only registry session. Run `bash houston-release.sh sha256:IMAGE_DIGEST FULL_COMMIT_SHA` with the actual digest and full revision. It verifies the image label and checks the public revision. Houston has a separate Compose project and release file. The release does not start a second Chita instance.
5. Run `docker compose --env-file release.env -f compose.houston.yaml exec houston node src/houston/admin.ts setup operator` over SSH. Verify the dashboard rejects Chita cookies. Set Chita's private `HOUSTON_INGEST=http://houston:3281/v1/diagnostics` and the matching service token on the corresponding internal Docker network. Never copy the Houston database or admin encryption key into Chita.
6. Set `HOUSTON_STAGING_TOKEN` to the same new 32-byte random hex value in Houston and Chita staging. Set only staging's `HOUSTON_STAGING_URL=http://houston:3281/v1/staging`. Install the matching compose.staging.yaml before redeploying staging. Verify both sources in System, including sample ages and separate trends. Check that neither app accepts the other's session. Verify backup restoration before production. Clear obsolete administrator configuration from host-managed Chita environment files. No panel-specific database objects exist in the checked-in baseline. Verify live drift before removing any unrelated data.
7. Roll out Houston first. Pushing to staging or main invokes the existing Chita deployment workflows. Verify Chita's public health response and Houston's private updates after cutover. Keep live notification tests limited to an authorized destination.

### Backups and rollback

Schedule `bash houston-db.sh backup` daily in the appropriate release directory. It retains two weeks of local dumps and validates each archive. Copy protected backups off the host. Perform test restores to a separate disposable database first.

Use `bash houston-release.sh rollback` to swap to the previous verified Houston release. A failed candidate attempts to restore the prior image without replacing Chita. If publishing causes a problem, disable the sender in Chita's environment and restart only Chita. Keep the ingestion queue for later replay. Disabling the publisher preserves open incident state and account removals. On restart, Chita refreshes the directory and resumes confirmation of recovery.

For an authorized data restore, stop publishing, then run `bash houston-db.sh restore backups/EXACT_DUMP_NAME.dump`. This stops Houston, backs up the current database, restores the chosen dump and removes the restored administrator, sessions, old recovery material and pending notices. Run `docker compose --env-file release.env -f compose.houston.yaml run --rm --no-deps houston node src/houston/admin.ts setup operator` before starting Houston again. Resume publishing and verify receipt ages and incident state. This operation leaves Chita's database intact.

## Grafana Cloud Free

The [Terraform configuration](ops/grafana/main.tf) targets Grafana 13.4 or later and uses the current [notification receiver resource](https://registry.terraform.io/providers/grafana/grafana/latest/docs/resources/apps_notifications_receiver_v1beta1). Before applying, verify the stack version, available public probe names, service account permissions and remaining API execution allowance. Check for duplicate monitors. Frankfurt and Ohio checking one URL every minute use 89,280 executions in 31 days. Stay within the [free quota](https://grafana.com/products/cloud/synthetic-monitoring/).

Use protected Terraform state, including for local plans. It can contain the Telegram token. Supply provider credentials through `GRAFANA_URL`, `GRAFANA_AUTH`, `GRAFANA_SM_URL` and `GRAFANA_SM_ACCESS_TOKEN`. Supply the metrics datasource UID, dedicated external bot token and chat ID through `TF_VAR_prometheus_uid`, `TF_VAR_telegram_token` and `TF_VAR_telegram_chat`. Keep them independent of the Chita bot and Houston server.

Run `terraform init`, `terraform validate` and `terraform plan` in `ops/grafana`. Inspect the target stack, existing quota and planned resources before applying. The rule checks HTTP 200 and a healthy body, waits two minutes after detecting a failure at both locations and uses Telegram for firing and resolved notifications. A single missing probe does not establish an outage. Check both probe series in Grafana. The check monitors Chita, so a Houston-only outage does not trigger it.
