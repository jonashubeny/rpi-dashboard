#!/usr/bin/env bash
# Zkontroluje, jestli je na GitHubu nova verze, a pokud ano, pullne ji
# a restartuje dashboard. Spousti se periodicky (systemd timer nebo cron,
# nastavi deploy/install.sh).
set -euo pipefail

REPO_DIR="${REPO_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
BRANCH="${BRANCH:-$(git -C "$REPO_DIR" rev-parse --abbrev-ref HEAD)}"
SERVICE="${SERVICE:-rpi-dashboard}"

cd "$REPO_DIR"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }

git fetch --quiet origin "$BRANCH"

LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse "origin/$BRANCH")

if [ "$LOCAL" = "$REMOTE" ]; then
  exit 0
fi

log "Nova verze: $(git rev-parse --short "$LOCAL") -> $(git rev-parse --short "$REMOTE")"

if ! git merge --ff-only --quiet "origin/$BRANCH"; then
  log "CHYBA: nejde fast-forward (lokalni zmeny nebo rozbehnuta historie), preskakuji."
  exit 1
fi

# Zavislosti preinstalovat jen kdyz se zmenily
if git diff --name-only "$LOCAL" "$REMOTE" | grep -qE '^package(-lock)?\.json$'; then
  log "Zmena zavislosti, spoustim npm ci"
  npm ci --omit=dev
fi

# Restart podle toho, jak aplikace bezi
if command -v systemctl >/dev/null 2>&1 && systemctl --user is-enabled "$SERVICE.service" >/dev/null 2>&1; then
  log "Restartuji systemd --user sluzbu $SERVICE"
  systemctl --user restart "$SERVICE.service"
elif command -v systemctl >/dev/null 2>&1 && systemctl is-enabled "$SERVICE.service" >/dev/null 2>&1; then
  log "Restartuji systemovou sluzbu $SERVICE"
  sudo -n systemctl restart "$SERVICE.service"
else
  log "Restartuji proces (bez systemd)"
  "$REPO_DIR/deploy/start.sh" restart
fi

log "Hotovo"
