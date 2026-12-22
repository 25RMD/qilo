#!/usr/bin/env bash
# Checks this project's XMSS against the RFC 8391 authors' reference code, both ways:
# the reference signs with 1,023 leaves and our verifier checks; our fixture is checked by the reference.
set -euo pipefail
. "$HOME/.cargo/env"
SRC="$(cd "$(dirname "$0")/.." && pwd)"; REF="$HOME/ref/xmss-reference"; REV=171ccbd26f098542a67eb5d2b128281c80bd71a6
[ -d "$REF" ] || git clone -q https://github.com/XMSS/xmss-reference "$REF"
[ "$(git -C "$REF" rev-parse HEAD)" = "$REV" ] || git -C "$REF" checkout -q "$REV"
OUT="$HOME/ref/xmss-check"; mkdir -p "$OUT"
(cd "$REF" && gcc -O3 -w -I. -o "$OUT/check" "$SRC/scripts/xmss_reference.c" params.c hash.c fips202.c hash_address.c wots.c xmss.c xmss_core_fast.c xmss_commons.c utils.c -lcrypto)
"$OUT/check" gen > "$OUT/all.json"
python3 -c 'import json,sys;d=json.load(open(sys.argv[1]));d["vectors"]=[v for v in d["vectors"] if v["index"] in (0,1,2,511,512,767,1022)];json.dump(d,open(sys.argv[2],"w"))' "$OUT/all.json" "$SRC/fixtures/xmss-reference.json"
read -r PK MSG SIG < <(python3 -c 'import json,sys;f=json.load(open(sys.argv[1]));print(*[f[k].removeprefix("0x") for k in ("publicKey","message","signature")])' "$SRC/fixtures/xmss.json")
echo "our fixture, checked by the reference: $("$OUT/check" open "$PK" "$MSG" "$SIG")"
BAD="${SIG:0:4990}$([ "${SIG:4990:1}" = 0 ] && echo 1 || echo 0)${SIG:4991}"
echo "our fixture with one digit changed:    $("$OUT/check" open "$PK" "$MSG" "$BAD" || true)"
bash "$SRC/scripts/wsl-sync.sh" "$SRC" >/dev/null
cd "$HOME/pq-bench"
XMSS_VECTORS="$OUT/all.json" cargo test --release -q -p pq-verify --features all --test xmss_reference -- --nocapture
