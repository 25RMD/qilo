#!/usr/bin/env bash
# Deploys every out/<scheme>.so to the cluster in $RPC_URL (default devnet) and writes programs.json.
# Uses the Solana CLI default keypair as fee payer / upgrade authority unless KEYPAIR is set.
set -euo pipefail
cd "$(dirname "$0")/.."
URL="${RPC_URL:-https://api.devnet.solana.com}"
KP_ARGS=()
[ -n "${KEYPAIR:-}" ] && KP_ARGS=(--keypair "$KEYPAIR")
mkdir -p out/keys
echo "{" > programs.json
first=1
for so in out/*.so; do
  scheme="$(basename "$so" .so)"
  key="out/keys/$scheme.json"
  [ -f "$key" ] || solana-keygen new --no-bip39-passphrase --silent -o "$key"
  id="$(solana-keygen pubkey "$key")"
  echo "== deploying $scheme -> $id"
  solana program deploy "$so" --program-id "$key" --url "$URL" "${KP_ARGS[@]}"
  [ $first -eq 1 ] || echo "," >> programs.json
  first=0
  printf '  "%s": "%s"' "$scheme" "$id" >> programs.json
done
printf '\n}\n' >> programs.json
cat programs.json
