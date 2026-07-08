#!/usr/bin/env bash
# Aiuto.live installer bootstrap for macOS and Linux.
# Usage:  bash installer/install.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo ""
echo "  Aiuto.live installer"
echo "  --------------------"

if ! command -v node >/dev/null 2>&1; then
  echo "  ✗ Node.js is not installed."
  echo "    Install Node.js 20+ from https://nodejs.org/ and run this again."
  exit 1
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "  ✗ Node.js 20 or newer is required (found $(node -v))."
  exit 1
fi

cd "$ROOT_DIR"
exec node installer/install.js
