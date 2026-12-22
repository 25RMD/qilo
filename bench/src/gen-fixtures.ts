/**
 * Generates fixtures/<scheme>.json: public key, 32-byte message, signature.
 * Keys are DETERMINISTIC TEST KEYS derived from public labels. Never use them for anything real.
 * Both the on-chain runner and the Rust verifier tests (crates/pq-verify/tests) read these files,
 * so a signature produced by the TypeScript signer is checked by an independent Rust verifier.
 *
 * Usage: npm run fixtures [-- mldsa44 wots16 wots256 xmss]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from '@noble/hashes/sha2.js';
import { toHex } from './lib/bytes.ts';
import { expand, signWith, verifyOffchain } from './lib/signers.ts';
import { xmssKeygen, xmssSign, xmssVerify } from './lib/xmss.ts';
import { SCHEMES, type SchemeId } from './lib/schemes.ts';
import type { Fixture } from './lib/types.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = join(root, 'fixtures');
mkdirSync(outDir, { recursive: true });

export const FIXTURE_MESSAGE = sha256(new TextEncoder().encode('pq-bench/v1'));

const want = new Set<string>(process.argv.slice(2));
// falcon512 is generated in Rust (FN-DSA draft format): cargo run -p pq-verify --features all --example gen_falcon
const ids = SCHEMES.map((s) => s.id).filter((id) => id !== 'falcon512' && (want.size === 0 || want.has(id)));

function write(f: Fixture) {
  writeFileSync(join(outDir, `${f.scheme}.json`), JSON.stringify(f, null, 2) + '\n');
  console.log(`  wrote fixtures/${f.scheme}.json  pk=${f.publicKey.length / 2}B sig=${f.signature.length / 2}B`);
}

for (const id of ids as SchemeId[]) {
  const t0 = Date.now();
  console.log(`${id} ...`);
  if (id === 'xmss') {
    const key = xmssKeygen(expand('pq-bench/xmss/skseed', 32), expand('pq-bench/xmss/pubseed', 32));
    const signature = xmssSign(key, 0, FIXTURE_MESSAGE);
    if (!xmssVerify(key.publicKey, FIXTURE_MESSAGE, signature)) throw new Error('xmss self-check failed');
    write({
      scheme: id,
      publicKey: toHex(key.publicKey),
      message: toHex(FIXTURE_MESSAGE),
      signature: toHex(signature),
      note: 'XMSS leaf index 0, single-use fixture. Deterministic test key.',
    });
  } else {
    const s = signWith(id, FIXTURE_MESSAGE, expand(`pq-bench/${id}/seed`, 32));
    if (!verifyOffchain(id, s)) throw new Error(`${id} self-check failed`);
    write({
      scheme: id,
      publicKey: toHex(s.publicKey),
      message: toHex(s.message),
      signature: toHex(s.signature),
      note: 'Deterministic test key; signature randomness is not fixed.',
    });
  }
  console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
