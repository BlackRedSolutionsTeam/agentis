#!/usr/bin/env bash
set -euo pipefail

HOST="${AGENTIS_DEPLOY_HOST:-Vagner-VM}"
REMOTE_DIR="${AGENTIS_DEPLOY_DIR:-/opt/agentis}"
WEB_DIR="${AGENTIS_WEB_DIR:-/var/www/agentis}"
ROOT="$(git rev-parse --show-toplevel)"

cd "$ROOT"
npm run build -w @agentis/web

git archive --format=tar HEAD | ssh "$HOST" "mkdir -p '$REMOTE_DIR/src' && tar -x -C '$REMOTE_DIR/src'"
rsync -a --delete apps/web/dist/ "$HOST:$WEB_DIR.next/"

ssh "$HOST" bash -s -- "$REMOTE_DIR" "$WEB_DIR" <<'REMOTE'
set -euo pipefail
REMOTE_DIR="$1"
WEB_DIR="$2"
cd "$REMOTE_DIR/src/deploy"
cp "$REMOTE_DIR/.env.production" .env.production
cp "$REMOTE_DIR/.env.db" .env.db
docker compose -f compose.prod.yaml up -d --build
for attempt in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:3110/api/health >/dev/null; then break; fi
  sleep 2
done
curl -fsS http://127.0.0.1:3110/api/health
rm -rf "$WEB_DIR.prev"
if [ -d "$WEB_DIR" ]; then mv "$WEB_DIR" "$WEB_DIR.prev"; fi
mv "$WEB_DIR.next" "$WEB_DIR"
REMOTE
echo "Deploy concluído"
