#!/usr/bin/env bash
# VM 1, Ubuntu 24.04. Start privately; public HTTPS is a separate step.
set -euo pipefail
[[ $EUID == 0 && $# == 2 ]] || { echo 'Usage: sudo bash install-compute.sh BASE_DOMAIN NAS_PRIVATE_IP'; exit 1; }
DOMAIN=$1 NAS=$2
python3 - "$DOMAIN" "$NAS" <<'PY'
import ipaddress,re,sys
assert re.fullmatch(r'(?=.{1,180}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}',sys.argv[1]),'Use a lowercase DNS domain, not a URL'
a=ipaddress.IPv4Address(sys.argv[2]);assert a.is_private and not a.is_loopback and not a.is_link_local
PY
cd "$(dirname "$0")"
SRC=$(pwd)
bash scripts/compute.sh
umask 077
install -d -m 700 /opt/buildapps /opt/buildapps/secrets
cd /opt/buildapps
if [[ -f .env ]]; then
  grep -Fx "LAB_DOMAIN=$DOMAIN" .env >/dev/null
  grep -Fx "NAS_IP=$NAS" .env >/dev/null
else
  cat > .env <<ENV
LAB_DOMAIN=$DOMAIN
NAS_IP=$NAS
POSTGRES_PASSWORD=$(openssl rand -hex 32)
GUAC_PASSWORD=$(openssl rand -hex 32)
NEXTCLOUD_ADMIN_PASSWORD=$(openssl rand -hex 24)
COMPOSE_PROFILES=drive,desktop
ENV
fi
# Keep generated state; update source files only.
cp "$SRC/stacks/compose.yaml" "$SRC/routes.json" "$SRC/website.html" .
cp -r "$SRC/desktop" "$SRC/scripts" .
cp "$SRC/publish-https.sh" "$SRC/show-credentials.sh" "$SRC/verify.sh" "$SRC/setup-examples.sh" .
[[ -s secrets/desktop-password ]] || openssl rand -hex 24 > secrets/desktop-password
if [[ ! -s secrets/service-passwords.json ]]; then
python3 - <<'PY'
import json,pathlib,secrets
p=pathlib.Path('secrets/service-passwords.json')
with p.open('x') as f:json.dump({k:'Lab-'+secrets.token_urlsafe(24)+'!9' for k in ('npm','portainer','nextcloud','guacamole','kuma')},f)
PY
fi
if [[ ! -s secrets/guac-init.sql ]]; then
  docker run --rm guacamole/guacamole:1.6.0 /opt/guacamole/bin/initdb.sh --postgresql > secrets/guac-init.sql.tmp
  test -s secrets/guac-init.sql.tmp
  chmod 644 secrets/guac-init.sql.tmp
  mv secrets/guac-init.sql.tmp secrets/guac-init.sql
fi
set -a; . ./.env; set +a
# Verify NFS and persistence BEFORE starting services.
docker compose config --quiet
docker volume create --label com.docker.compose.project=buildapps --label com.docker.compose.volume=app-data --driver local --opt type=nfs --opt "o=addr=$NAS,nfsvers=4,rw,hard" --opt device=:/srv/buildapps/app-data buildapps_app-data >/dev/null
docker run --rm --user 1000:1000 -v buildapps_app-data:/proof alpine sh -c 'echo persistence-test > /proof/proof.txt'
docker run --rm --user 1000:1000 -v buildapps_app-data:/proof alpine cat /proof/proof.txt
docker compose up -d --build
# Wait until Nextcloud's setup & Guacamole API are genuinely ready.
python3 - <<'PY'
import json,time,urllib.request
for url,check in [('http://127.0.0.1:8081/status.php',lambda x:json.loads(x).get('installed') is True),('http://127.0.0.1:8088/',lambda x:True),('http://127.0.0.1:8181/',lambda x:True),('http://127.0.0.1:3001/',lambda x:True)]:
 for _ in range(90):
  try:
   with urllib.request.urlopen(url,timeout=5) as r:
    if check(r.read()):break
  except Exception:pass
  time.sleep(4)
 else:raise SystemExit('Service not ready: '+url)
PY
python3 -u scripts/proxy-check.py
python3 -u scripts/service-admin.py < secrets/service-passwords.json
if ! bash setup-examples.sh; then
  echo "WARNING: optional example setup incomplete; inspect logs and rerun sudo bash /opt/buildapps/setup-examples.sh. Core accounts validated." >&2
fi
bash verify.sh
echo 'Private stack ready. Run sudo bash /opt/buildapps/publish-https.sh YOUR_EMAIL after setting DNS.'
echo 'Retrieve generated passwords: sudo bash /opt/buildapps/show-credentials.sh'
