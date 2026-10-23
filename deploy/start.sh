#!/usr/bin/env bash
# Spusti/zastavi dashboard na pozadi bez systemd (pouziva cron, macOS apod.).
# Pouziti: start.sh [start|stop|restart]
set -euo pipefail

REPO_DIR="${REPO_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
PIDFILE="$REPO_DIR/deploy/app.pid"
LOGFILE="$REPO_DIR/deploy/app.log"

cd "$REPO_DIR"

is_running() { [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; }

stop() {
  if is_running; then
    kill "$(cat "$PIDFILE")"
    for _ in 1 2 3 4 5 6 7 8 9 10; do is_running || break; sleep 0.5; done
  fi
  rm -f "$PIDFILE"
}

start() {
  if is_running; then
    echo "Uz bezi (PID $(cat "$PIDFILE"))"
    return
  fi
  nohup node --env-file-if-exists=.env server.js >>"$LOGFILE" 2>&1 &
  echo $! >"$PIDFILE"
  echo "Spusteno (PID $!), log: $LOGFILE"
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  restart) stop; start ;;
  *) echo "Pouziti: $0 [start|stop|restart]" >&2; exit 2 ;;
esac
