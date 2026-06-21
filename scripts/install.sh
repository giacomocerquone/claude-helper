#!/usr/bin/env bash
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
INSTALL_DIR="${CH_INSTALL_DIR:-$HOME/.local/bin}"
CH_BIN="$INSTALL_DIR/ch"

cd "$REPO"

if command -v npm >/dev/null 2>&1; then
  if [[ -f package-lock.json ]]; then
    npm ci
  else
    npm install
  fi
else
  echo "npm is required" >&2
  exit 1
fi

npm run build

mkdir -p "$INSTALL_DIR"
rm -f "$CH_BIN"
ln -sf "$REPO/dist/index.js" "$CH_BIN"
chmod +x "$REPO/dist/index.js"

echo "✓ ch installed → $CH_BIN"
"$CH_BIN" --version
