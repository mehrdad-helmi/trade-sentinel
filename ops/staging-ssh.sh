#!/bin/sh
set -eu
if [ -z "${SSH_ORIGINAL_COMMAND:-}" ]; then
	curl -fsS --max-time 5 -H 'Host: staging.chita.pro' http://127.0.0.1:3001/healthz
	exit
fi
exec sudo -n /opt/trade-sentinel-staging/deploy.sh "$SSH_ORIGINAL_COMMAND"
