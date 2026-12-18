#!/usr/bin/env bash
set -euo pipefail
cd /etc/nginx
tmp=$(mktemp -d)
trap 'rm -f "$tmp"/{ips,realip,edges}; rmdir "$tmp"' EXIT
curl -fsSL --max-time 20 https://www.arvancloud.ir/fa/ips.txt >"$tmp/ips"
python3 - "$tmp" <<'PY'
import ipaddress, pathlib, sys
root = pathlib.Path(sys.argv[1])
nets = [ipaddress.ip_network(line.strip()) for line in (root/'ips').read_text().splitlines() if line.strip()]
if len(nets) < 5 or any(not n.is_global or n.prefixlen < 16 for n in nets):
    raise SystemExit('Review unexpected Arvan network list')
(root/'realip').write_text(''.join(f'set_real_ip_from {n};\n' for n in nets))
(root/'edges').write_text(''.join(f'{n} 1;\n' for n in nets))
PY
install -m644 "$tmp/realip" sentinel-realip.inc
install -m644 "$tmp/edges" sentinel-edges.inc
nginx -t && systemctl reload nginx
