#!/usr/bin/env bash
# Syncs into WSL, regenerates the Falcon fixture, copies it back, and runs the Rust cross-check tests.
set -euo pipefail
. "$HOME/.cargo/env"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
bash "$SRC/scripts/wsl-sync.sh" "$SRC"
cd "$HOME/pq-bench"
cargo run -q -p pq-verify --features all --example gen_falcon
cp fixtures/falcon512.json "$SRC/fixtures/falcon512.json"
cp Cargo.lock "$SRC/Cargo.lock"
cargo test -p pq-verify --features all --test fixtures 2>&1 | grep -E "^test |panicked|rejected|accepted|error" 
