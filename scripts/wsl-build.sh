#!/usr/bin/env bash
# Syncs into WSL, builds every program, copies the .so files and logs back.
set -uo pipefail
. "$HOME/.cargo/env"
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
bash "$SRC/scripts/wsl-sync.sh" "$SRC" >/dev/null
cd "$HOME/pq-bench"
bash scripts/build-all.sh
mkdir -p "$SRC/out" && cp out/*.so out/*.log "$SRC/out/"
cp Cargo.lock "$SRC/Cargo.lock"
grep -hiE 'stack (offset|frame|size)|LTO' out/*.log | cut -c1-330 | sort | uniq -c | sort -rn | head -20
