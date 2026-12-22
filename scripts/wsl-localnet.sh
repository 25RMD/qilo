#!/usr/bin/env bash
# Runs a local validator in WSL with every built program preloaded, and writes programs.json.
# RPC is reachable from Windows at http://127.0.0.1:8899. Stop it with Ctrl+C.
set -uo pipefail
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
cd "$HOME/pq-bench"
mkdir -p out/keys
args=(); json=""
for so in out/*.so; do
  s="$(basename "$so" .so)"; k="out/keys/$s.json"
  [ -f "$k" ] || solana-keygen new --no-bip39-passphrase --silent -o "$k" >/dev/null
  id="$(solana-keygen pubkey "$k")"
  args+=(--bpf-program "$id" "$so")
  json="$json${json:+,
}  \"$s\": \"$id\""
done
printf '{\n%s\n}\n' "$json" > "$SRC/programs.json"
cat "$SRC/programs.json"
exec solana-test-validator --reset --quiet --ledger "$HOME/pq-ledger" --limit-ledger-size 10000 "${args[@]}"
