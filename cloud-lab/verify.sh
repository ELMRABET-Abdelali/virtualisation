#!/usr/bin/env bash
set -euo pipefail
cd /opt/buildapps
set -a; . ./.env; set +a
docker compose config --quiet
docker compose ps
docker compose exec -T proxy nginx -t
docker run --rm --user 1000:1000 -v buildapps_app-data:/proof alpine cat /proof/proof.txt
docker compose exec -T -u www-data nextcloud test -w /mnt/shared-documents
test -s secrets/admin-verified
echo 'Compute checks passed; see docker compose logs SERVICE for diagnostics.'
