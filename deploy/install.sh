#!/usr/bin/env bash
# Nastavi automaticke spousteni dashboardu a kontrolu aktualizaci kazdych 5 minut.
# Na systemech se systemd pouzije uzivatelske jednotky (bez sudo),
# jinak (macOS, systemy bez systemd) cron.
# Pouziti: deploy/install.sh [--uninstall]
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SERVICE="rpi-dashboard"
NODE_BIN="$(command -v node || true)"
NPM_BIN="$(command -v npm || true)"

if [ -z "$NODE_BIN" ] || [ -z "$NPM_BIN" ]; then
  echo "Chybi node/npm v PATH." >&2
  exit 1
fi
command -v git >/dev/null || { echo "Chybi git v PATH." >&2; exit 1; }

# PATH pro sluzby: at najdou stejny node/npm (i z nvm) a git
RUN_PATH="$(dirname "$NODE_BIN"):$(dirname "$NPM_BIN"):/usr/local/bin:/usr/bin:/bin"

chmod +x "$REPO_DIR/deploy/"*.sh

has_systemd() {
  command -v systemctl >/dev/null 2>&1 && systemctl --user show-environment >/dev/null 2>&1
}

install_systemd() {
  local dir="$HOME/.config/systemd/user"
  mkdir -p "$dir"

  cat >"$dir/$SERVICE.service" <<UNIT
[Unit]
Description=RPi dashboard
After=network-online.target

[Service]
WorkingDirectory=$REPO_DIR
Environment=PATH=$RUN_PATH
ExecStart=$NODE_BIN --env-file-if-exists=.env server.js
Restart=on-failure

[Install]
WantedBy=default.target
UNIT

  cat >"$dir/$SERVICE-update.service" <<UNIT
[Unit]
Description=Kontrola a stazeni nove verze $SERVICE z GitHubu
After=network-online.target

[Service]
Type=oneshot
Environment=PATH=$RUN_PATH
ExecStart=$REPO_DIR/deploy/auto-update.sh
UNIT

  cat >"$dir/$SERVICE-update.timer" <<UNIT
[Unit]
Description=Kazdych 5 minut zkontroluj novou verzi $SERVICE

[Timer]
OnBootSec=1min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
UNIT

  systemctl --user daemon-reload
  systemctl --user enable --now "$SERVICE.service" "$SERVICE-update.timer"

  # Aby sluzby bezely i bez prihlaseni uzivatele (a po rebootu)
  if command -v loginctl >/dev/null 2>&1; then
    loginctl enable-linger "$USER" 2>/dev/null \
      || echo "Upozorneni: 'loginctl enable-linger $USER' selhal, spust ho rucne se sudo."
  fi

  echo "Nainstalovano (systemd --user)."
  echo "  Log aplikace:     journalctl --user -u $SERVICE -f"
  echo "  Log aktualizaci:  journalctl --user -u $SERVICE-update"
}

uninstall_systemd() {
  local dir="$HOME/.config/systemd/user"
  systemctl --user disable --now "$SERVICE.service" "$SERVICE-update.timer" 2>/dev/null || true
  rm -f "$dir/$SERVICE.service" "$dir/$SERVICE-update.service" "$dir/$SERVICE-update.timer"
  systemctl --user daemon-reload
  echo "Odinstalovano (systemd --user)."
}

CRON_TAG="# $SERVICE ($REPO_DIR)"

install_cron() {
  local current
  current="$(crontab -l 2>/dev/null | grep -vF "$CRON_TAG" || true)"
  {
    [ -n "$current" ] && echo "$current"
    echo "@reboot PATH=$RUN_PATH $REPO_DIR/deploy/start.sh start $CRON_TAG"
    echo "*/5 * * * * PATH=$RUN_PATH $REPO_DIR/deploy/auto-update.sh >> $REPO_DIR/deploy/update.log 2>&1 $CRON_TAG"
  } | crontab -
  PATH="$RUN_PATH" "$REPO_DIR/deploy/start.sh" start
  echo "Nainstalovano (cron)."
  echo "  Log aplikace:     $REPO_DIR/deploy/app.log"
  echo "  Log aktualizaci:  $REPO_DIR/deploy/update.log"
}

uninstall_cron() {
  crontab -l 2>/dev/null | grep -vF "$CRON_TAG" | crontab - || true
  "$REPO_DIR/deploy/start.sh" stop
  echo "Odinstalovano (cron)."
}

if [ "${1:-}" = "--uninstall" ]; then
  if has_systemd; then uninstall_systemd; else uninstall_cron; fi
else
  if has_systemd; then install_systemd; else install_cron; fi
fi
