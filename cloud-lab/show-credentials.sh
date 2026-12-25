#!/usr/bin/env bash
set -euo pipefail
[[ $EUID == 0 ]] || { echo 'Use sudo'; exit 1; }
cd /opt/buildapps
python3 - <<'PY'
import json,pathlib
env=dict(line.strip().split('=',1) for line in pathlib.Path('.env').read_text().splitlines() if '=' in line)
p=json.loads(pathlib.Path('secrets/service-passwords.json').read_text())
d=env['LAB_DOMAIN']
for host,user,k in [('proxy','admin@example.com','npm'),('portainer','admin','portainer'),('drive','buildadmin','nextcloud'),('remote','guacadmin','guacamole'),('monitor','admin','kuma')]:
 print(f'https://{host}.{d}\nUsername: {user}\nPassword: {p[k]}\n')
print('Ubuntu desktop (via Guacamole): student / '+pathlib.Path('secrets/desktop-password').read_text().strip())
print(f'Public demo: https://lab.{d} (no password)')
PY
