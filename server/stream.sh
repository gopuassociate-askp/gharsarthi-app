#!/usr/bin/env bash
# Sneha's reply as it is written (streaming). Run as root in /opt/sadasneha:
#   wget -O stream.sh https://sadasneha.in/server/stream.sh && bash stream.sh
# Adds a small service next to n8n. It asks you once for a Claude API key (typed here on the server only,
# never shown and never sent anywhere except to Claude). Without a key, everything works exactly as before.
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo "Run this in /opt/sadasneha (where .env is)"; exit 1; }
echo "== Downloading the streaming service and the new server settings =="
mkdir -p stream
for f in server.js cut.js; do curl -fsSL -o "stream/$f" "https://sadasneha.in/server/stream/$f"; done
cp -f Caddyfile Caddyfile.before-stream 2>/dev/null || true
curl -fsSL -o docker-compose.yml https://sadasneha.in/server/docker-compose.yml
curl -fsSL -o Caddyfile https://sadasneha.in/server/Caddyfile
if ! grep -q '^STREAM_CLAUDE_KEY=.\+' .env; then
  echo
  echo "Paste the Claude API key for SadaSneha streaming (console.anthropic.com, account care@sadasneha.in)."
  echo "Nothing will show while you paste; press Enter after it."
  read -rs KEY; echo
  [ -n "$KEY" ] || { echo "No key given: nothing changed. Run this again when you have it."; exit 1; }
  sed -i '/^STREAM_CLAUDE_KEY=/d' .env
  printf 'STREAM_CLAUDE_KEY=%s\n' "$KEY" >> .env
  unset KEY
fi
chmod 600 .env
echo "== Starting (about 20 seconds) =="
docker compose up -d
docker compose restart caddy >/dev/null
sleep 8
DOMAIN=$(grep '^DOMAIN=' .env | cut -d= -f2)
SITE=$(curl -s -o /dev/null -w '%{http_code}' "https://${DOMAIN}/healthz" || true)
INSIDE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "https://${DOMAIN}/webhook/app-talk-inside" || true)
if [ "$SITE" != "200" ] || [ "$INSIDE" != "404" ]; then
  echo "Something is not right (site: $SITE, inside path: $INSIDE). Putting the old settings back…"
  [ -f Caddyfile.before-stream ] && cp -f Caddyfile.before-stream Caddyfile
  docker compose stop stream >/dev/null 2>&1 || true
  docker compose restart caddy >/dev/null
  echo "Old settings back; the app works as before. Tell Claude: site $SITE, inside $INSIDE."
  exit 1
fi
echo "site: ok · inside path closed from outside: ok"
echo -n "streaming: "; curl -fsS "https://${DOMAIN}/stream/health" || echo "not answering yet – open https://${DOMAIN}/stream/health in a minute"
echo
echo "== Done. Tell Claude \"streaming installed\" (never the key). =="
