#!/usr/bin/env bash
# Keep the StarQuest backend running on ec-dn. Safe to run from cron every 5 minutes.
ROOT=/data/tbaha001/starquest_api
GUNICORN=/data/tbaha001/starlet_demo/venv05/bin/gunicorn
cd "$ROOT" || exit 1

if [ "$1" = "restart" ]; then
  pids=$(ss -ltnp 2>/dev/null | grep "127.0.0.1:8770 " | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u)
  [ -n "$pids" ] && kill $pids 2>/dev/null && sleep 2
fi

if ! curl -s -o /dev/null --max-time 5 http://127.0.0.1:8770/health; then
  STARQUEST_CHALLENGES="$ROOT/challenges.json" \
  STARQUEST_DB="$ROOT/sessions.db" \
  nohup "$GUNICORN" --chdir "$ROOT/server" \
    --workers 4 --worker-class sync --timeout 30 --bind 127.0.0.1:8770 \
    --log-level warning app:app >> "$ROOT/serve.log" 2>&1 &
  sleep 2
fi
