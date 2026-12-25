#!/usr/bin/env bash
# Run after ALL six DNS-only A records resolve to this VM and TCP 80/443 are allowed.
set -euo pipefail
[[ $EUID == 0 && $# == 1 ]] || { echo 'Usage: sudo bash publish-https.sh YOUR_EMAIL'; exit 1; }
cd /opt/buildapps
set -a; . ./.env; set +a
test -s secrets/admin-verified
apt-get update
apt-get install -y certbot
args=()
for h in lab proxy portainer drive remote monitor; do args+=(-d "$h.$LAB_DOMAIN"); done
# Standalone binds TCP/80 only for the public ACME proof. No DNS API key required.
# On reissue stop the proxy only if it already binds 80; trap restarts it on failure.
if [[ -f compose.override.yaml ]]; then
  docker compose stop proxy
  trap 'docker compose up -d proxy' EXIT
fi
certbot certonly --standalone --non-interactive --agree-tos --keep-until-expiring --email "$1" --cert-name buildapps-lab "${args[@]}"
if [[ -f compose.override.yaml ]]; then docker compose up -d proxy; trap - EXIT; fi
python3 scripts/tls.py /etc/letsencrypt/live/buildapps-lab/cert.pem /etc/letsencrypt/live/buildapps-lab/privkey.pem /etc/letsencrypt/live/buildapps-lab/chain.pem
echo 'HTTPS enabled. Open your generated URLs.'
echo 'For renewal on longer labs, rerun this script before expiry; see README.'
