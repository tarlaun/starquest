#!/usr/bin/env bash
# Deploy StarQuest frontend + server backend to ec-dn.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REMOTE="${STARQUEST_SSH:-ec-dn}"
WEB_DIR="/var/www/sites/starmap.cs.ucr.edu/public_html/starquest"
API_DIR="/data/tbaha001/starquest_api"

python3 "$ROOT/scripts/validate_challenges.py"
python3 -m py_compile "$ROOT/server/app.py"

# Deploy public web assets (excluding challenges.json and server code)
scp \
  "$ROOT/.htaccess" \
  "$ROOT/index.html" \
  "$ROOT/create.html" \
  "$ROOT/styles.css" \
  "$ROOT/app.js" \
  "$ROOT/create.js" \
  "$ROOT/map-style.js" \
  "$ROOT/favicon.svg" \
  "$REMOTE:$WEB_DIR/"

# Deploy backend + challenges.json outside public_html
scp "$ROOT/challenges.json" "$REMOTE:$API_DIR/challenges.json"
scp "$ROOT/server/app.py" "$ROOT/server/serve_start.sh" "$REMOTE:$API_DIR/server/"

ssh "$REMOTE" "rm -f $WEB_DIR/challenges.json && chmod a+r $WEB_DIR/* && chmod +x $API_DIR/server/serve_start.sh && $API_DIR/server/serve_start.sh restart"
echo "Deployed StarQuest cleanly to $REMOTE."
