#!/usr/bin/env bash
# Installs the Solana (Agave) CLI, which provides cargo-build-sbf and solana-test-validator.
set -uo pipefail
. "$HOME/.cargo/env"
if [ ! -x "$HOME/.local/share/solana/install/active_release/bin/solana" ]; then
  sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
fi
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
solana --version
cargo-build-sbf --version
