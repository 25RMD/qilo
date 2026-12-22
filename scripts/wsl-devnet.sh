#!/usr/bin/env bash
# Deploys all five programs to devnet from WSL with the benchmark payer (needs about 0.5 devnet SOL).
# Afterwards, on Windows: cd bench; npm run bench; npm run check (with RPC_URL set to a devnet endpoint).
set -euo pipefail
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
KEYPAIR="$SRC/bench/.keys/payer.json" bash "$SRC/scripts/deploy-all.sh"
