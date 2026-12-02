#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js 20+ is required. Install from https://nodejs.org/ or 'brew install node'."
  exit 1
fi

PORT="${CT_PORT:-3030}"
echo "Starting Local Tavern on http://127.0.0.1:${PORT} ..."
(sleep 1 && open "http://127.0.0.1:${PORT}") &
exec node server.mjs
