#!/usr/bin/env bash
set -euo pipefail

HOST="${AGENTIS_DEPLOY_HOST:-Vagner-VM}"
REMOTE_DIR="${AGENTIS_DEPLOY_DIR:-/opt/agentis}"
APP_DIR="${AGENTIS_APP_DIR:-/var/www/agentis-app}"
SITE_DIR="${AGENTIS_SITE_DIR:-/var/www/agentis-site}"
NGINX_AVAILABLE="${AGENTIS_NGINX_AVAILABLE:-/etc/nginx/sites-available}"
NGINX_ENABLED="${AGENTIS_NGINX_ENABLED:-/etc/nginx/sites-enabled}"
ROOT="$(git rev-parse --show-toplevel)"

cd "$ROOT"
for vhost in app.agentis.blackred.com.br agentis.blackred.com.br; do
  if ! ssh "$HOST" "sudo test -f /etc/letsencrypt/live/$vhost/fullchain.pem"; then
    echo "Falta o certificado de $vhost no servidor: crie o DNS e rode 'sudo certbot certonly --webroot -w /var/www/html -d $vhost'" >&2
    exit 1
  fi
done
npm run build -w @agentis/web
npm run build -w @agentis/site

git archive --format=tar HEAD | ssh "$HOST" "mkdir -p '$REMOTE_DIR/src' && tar -x -C '$REMOTE_DIR/src'"
rsync -a --delete apps/web/dist/ "$HOST:$APP_DIR.next/"
rsync -a --delete apps/site/dist/ "$HOST:$SITE_DIR.next/"

ssh "$HOST" bash -s -- "$REMOTE_DIR" "$APP_DIR" "$SITE_DIR" "$NGINX_AVAILABLE" "$NGINX_ENABLED" <<'REMOTE'
set -euo pipefail
REMOTE_DIR="$1"
APP_DIR="$2"
SITE_DIR="$3"
NGINX_AVAILABLE="$4"
NGINX_ENABLED="$5"
SUDO=""
if [ "$(id -u)" -ne 0 ]; then SUDO="sudo"; fi
cd "$REMOTE_DIR/src/deploy"
cp "$REMOTE_DIR/.env.production" .env.production
cp "$REMOTE_DIR/.env.db" .env.db
docker compose -f compose.prod.yaml up -d --build
for attempt in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:3110/api/health >/dev/null; then break; fi
  sleep 2
done
curl -fsS http://127.0.0.1:3110/api/health
for dir in "$APP_DIR" "$SITE_DIR"; do
  rm -rf "$dir.prev"
  if [ -d "$dir" ]; then mv "$dir" "$dir.prev"; fi
  mv "$dir.next" "$dir"
done
for vhost in app.agentis.blackred.com.br agentis.blackred.com.br; do
  $SUDO install -m 644 "$REMOTE_DIR/src/deploy/nginx/$vhost.conf" "$NGINX_AVAILABLE/$vhost.conf"
  $SUDO ln -sfn "$NGINX_AVAILABLE/$vhost.conf" "$NGINX_ENABLED/$vhost.conf"
done
$SUDO nginx -t
$SUDO systemctl reload nginx
REMOTE
echo "Deploy concluído"
