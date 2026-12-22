#!/usr/bin/env bash
# One-time toolchain setup inside Ubuntu (WSL2, Linux or macOS-like apt systems): Rust + Solana CLI.
set -uo pipefail
export DEBIAN_FRONTEND=noninteractive

if command -v apt-get >/dev/null; then
  apt-get update -qq
  apt-get install -y -qq build-essential curl pkg-config libssl-dev libudev-dev clang cmake git ca-certificates bzip2 rsync
fi

if ! command -v cargo >/dev/null && [ ! -x "$HOME/.cargo/bin/cargo" ]; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
fi
. "$HOME/.cargo/env"
rustc --version
cargo --version
