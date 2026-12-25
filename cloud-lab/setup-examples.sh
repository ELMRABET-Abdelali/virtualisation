#!/usr/bin/env bash
# Retry examples separately after core accounts are ready.
set -euo pipefail
[[ $EUID == 0 ]] || { echo 'Use sudo'; exit 1; }
cd /opt/buildapps
set -a; . ./.env; set +a
python3 -u scripts/examples.py < secrets/service-passwords.json
