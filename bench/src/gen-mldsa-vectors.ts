/** Extra ML-DSA-44 test signatures from @noble/post-quantum, one key each. Usage: tsx src/gen-mldsa-vectors.ts <count> <file> */
import { writeFileSync } from 'node:fs';
import { sha256 } from '@noble/hashes/sha2.js';
import { toHex, u32be } from './lib/bytes.ts';
import { expand, signWith } from './lib/signers.ts';
const [count = '6', file = '../fixtures/mldsa44-extra.json'] = process.argv.slice(2);
writeFileSync(file, JSON.stringify(Array.from({ length: Number(count) }, (_, i) => {
  const s = signWith('mldsa44', sha256(u32be(i)), expand(`extra/mldsa44/${i}`, 32));
  return { publicKey: toHex(s.publicKey), message: toHex(s.message), signature: toHex(s.signature) };
})) + '\n');
