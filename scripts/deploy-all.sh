#!/usr/bin/env bash
# Deploys every out/<scheme>.so to the cluster in $RPC_URL (default devnet), side by side, and writes programs.json.
# Uses the Solana CLI default keypair as fee payer / upgrade authority unless KEYPAIR is set.
# Safe to run again: a program that is already there is upgraded in place.
set -euo pipefail
cd "$(dirname "$0")/.."
URL="${RPC_URL:-https://api.devnet.solana.com}"
KP_ARGS=()
[ -n "${KEYPAIR:-}" ] && KP_ARGS=(--keypair "$KEYPAIR")
mkdir -p out/keys
pids=(); json=""
for so in out/*.so; do
  scheme="$(basename "$so" .so)"
  key="out/keys/$scheme.json"
  [ -f "$key" ] || solana-keygen new --no-bip39-passphrase --silent -o "$key" >/dev/null
  id="$(solana-keygen pubkey "$key")"
  echo "deploying $scheme -> $id"
  solana program deploy "$so" --program-id "$key" --url "$URL" --max-sign-attempts 20 "${KP_ARGS[@]}" > "out/$scheme.deploy.log" 2>&1 &
  pids+=("$!:$scheme")
  json="$json${json:+,
}  \"$scheme\": \"$id\""
done
failed=0
for p in "${pids[@]}"; do
  if wait "${p%%:*}"; then echo "ok ${p#*:}"; else failed=1; echo "FAILED ${p#*:}: $(grep -v -i 'seed\|recover\|===\|^[a-z ]*$' "out/${p#*:}.deploy.log" | tail -3)"; fi
done
[ $failed -eq 0 ] || exit 1
printf '{\n%s\n}\n' "$json" > programs.json
cat programs.json
