#!/usr/bin/env bash
# Builds one SBF program per scheme into out/<scheme>.so and keeps each build log in out/<scheme>.log.
# Needs the Solana CLI (cargo-build-sbf): Linux, macOS or WSL2.
set -uo pipefail
cd "$(dirname "$0")/.."
mkdir -p out
for scheme in ${SCHEMES:-falcon512 mldsa44 wots16 wots256 xmss}; do
  rm -f "out/$scheme.so"
  # Clean so that stack-size diagnostics are printed on every run, not only the first.
  cargo clean --release --target-dir target -p pq-program -p pq-verify >/dev/null 2>&1
  rm -rf target/sbpf*-solana-solana/release
  if cargo build-sbf --manifest-path crates/pq-program/Cargo.toml \
       --features "$scheme" --sbf-out-dir "out/_$scheme" >"out/$scheme.log" 2>&1; then
    cp "out/_$scheme/pq_program.so" "out/$scheme.so"
    echo "$scheme: $(stat -c %s "out/$scheme.so") bytes, sha256 $(sha256sum "out/$scheme.so" | cut -c1-12), stack diagnostics: $(grep -ciE 'stack (offset|frame|size)' "out/$scheme.log")"
  else
    echo "$scheme: BUILD FAILED, see out/$scheme.log"
  fi
done
