#!/usr/bin/env bash
# Saathi Games online rooms on this server (moved from Supabase). Run as root in /opt/sadasneha:
#   wget -O games.sh https://sadasneha.in/server/games.sh && bash games.sh
# Adds one small service next to n8n. No keys or passwords. If anything is not right, the old settings come back.
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo "Run this in /opt/sadasneha (where .env is)"; exit 1; }
echo "== Downloading the games rooms server and the new server settings =="
mkdir -p games
for f in server.js package.json package-lock.json; do curl -fsSL -o "games/$f" "https://sadasneha.in/server/games/$f"; done
cp -f Caddyfile Caddyfile.before-games; cp -f docker-compose.yml docker-compose.before-games.yml
curl -fsSL -o docker-compose.yml https://sadasneha.in/server/docker-compose.yml
curl -fsSL -o Caddyfile https://sadasneha.in/server/Caddyfile
echo "== Installing its one helper library (about 20 seconds) =="
docker run --rm -v "$PWD/games:/app" -w /app node:22-alpine npm ci --omit=dev --no-audit --no-fund >/dev/null
echo "== Starting =="
docker compose up -d games
docker compose restart caddy >/dev/null
sleep 8
DOMAIN=$(grep '^DOMAIN=' .env | cut -d= -f2)
SITE=$(curl -s -o /dev/null -w '%{http_code}' "https://${DOMAIN}/healthz" || true)
GAMES=$(curl -s "https://${DOMAIN}/games/health" || true)
if [ "$SITE" != "200" ] || [ "$GAMES" != "ok" ]; then
  echo "Something is not right (site: $SITE, games: $GAMES). Putting the old settings back…"
  cp -f Caddyfile.before-games Caddyfile; cp -f docker-compose.before-games.yml docker-compose.yml
  docker compose stop games >/dev/null 2>&1 || true
  docker compose rm -f games >/dev/null 2>&1 || true
  docker compose restart caddy >/dev/null
  echo "Old settings back; Sneha works as before. Tell Claude: site $SITE, games $GAMES."
  exit 1
fi
echo "site: ok · games rooms: ok"
docker stats --no-stream --format '{{.Name}}: {{.MemUsage}}' | grep -i games || true
echo "== Done. Tell Claude \"games installed\". =="
