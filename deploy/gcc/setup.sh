#!/usr/bin/env bash
# One-time setup of the GCC MatrixPOS site on the Riyadh VPS. Safe to run again (it keeps existing secrets and data).
# Run from this folder as root:   sudo ./setup.sh gcc.yourdomain.com
# It does NOT touch the other Supabase stacks on the server, or Caddy's config: it prints the Caddy block to add.
set -euo pipefail
DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then echo "Usage: sudo ./setup.sh <the GCC site's domain, e.g. gcc.yourdomain.com>"; exit 1; fi
cd "$(dirname "$0")"
command -v docker >/dev/null || { echo "Docker is not installed."; exit 1; }

rnd() { openssl rand -base64 "$1" | tr -d '/+=\n' | cut -c1-"$2"; }

if [ ! -f .env ]; then
  printf "POSTGRES_PASSWORD=%s\nAPP_PORT=3100\n" "$(rnd 36 40)" > .env
  chmod 600 .env
  echo "Created .env with a random database password."
fi

if [ ! -f app.env ]; then
  sed -e "s|^APP_URL=.*|APP_URL=\"https://$DOMAIN\"|" \
      -e "s|^AUTH_SECRET=.*|AUTH_SECRET=\"$(rnd 64 64)\"|" \
      -e "s|^SECRETS_ENCRYPTION_KEY=.*|SECRETS_ENCRYPTION_KEY=\"$(rnd 48 44)\"|" \
      -e "s|^CRON_SECRET=.*|CRON_SECRET=\"$(rnd 48 40)\"|" app.env.example > app.env
  chmod 600 app.env
  echo "Created app.env with new random secrets. Fill in the email and admin settings in it, then run this again."
fi

mkdir -p certs backups
if [ ! -f certs/server.crt ]; then
  openssl req -new -x509 -days 3650 -nodes -subj "/CN=matrixpos-gcc-db" -keyout certs/server.key -out certs/server.crt 2>/dev/null
  chown 70:70 certs/server.key certs/server.crt   # postgres (alpine) runs as uid 70
  chmod 600 certs/server.key
fi
chmod +x backup.sh cron.sh

docker compose build app
docker compose up -d
sleep 10
docker compose ps

PORT=$(grep '^APP_PORT=' .env | cut -d= -f2)
echo
echo "Health check: $(curl -s "http://127.0.0.1:${PORT}/api/health" || echo 'not answering yet, try again in a minute')"
echo
echo "Add this to the Caddyfile (usually /etc/caddy/Caddyfile), then run: systemctl reload caddy"
echo
echo "$DOMAIN {"
echo "    encode gzip"
echo "    reverse_proxy 127.0.0.1:${PORT}"
echo "}"
