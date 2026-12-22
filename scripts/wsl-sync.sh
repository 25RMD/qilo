#!/usr/bin/env bash
# Mirrors the project into WSL's native filesystem (much faster builds than /mnt/c).
# Usage: wsl-sync.sh <windows-project-path-as-seen-from-wsl>   (default: the repo containing this script)
set -euo pipefail
SRC="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
DST="$HOME/pq-bench"
mkdir -p "$DST"
rsync -a --delete \
  --exclude node_modules --exclude target --exclude out --exclude dist --exclude .keys --exclude .git \
  "$SRC"/ "$DST"/
echo "synced $SRC -> $DST"
