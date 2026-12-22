/**
 * Uniform signing helpers for the four off-chain implementations.
 * Used by the fixture generator (deterministic seeds) and the web demo (random seeds).
 *
 * Falcon here is ROUND-3 Falcon (padded). Sizes equal FN-DSA-512, but the on-chain program verifies the
 * FN-DSA draft, which hashes differently, so these Falcon signatures are for size/plan demos only.
 * The on-chain fixture comes from crates/pq-verify/examples/gen_falcon.rs.
 */
import { falcon512padded } from '@noble/post-quantum/falcon.js';
import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { concat } from './bytes.ts';
import { W16, W256, wotsKeygen, wotsSign, wotsVerify } from './wots.ts';
import type { SchemeId } from './schemes.ts';

export interface Signed {
  publicKey: Uint8Array;
  message: Uint8Array;
  signature: Uint8Array;
}

/** Expand a label into `n` deterministic bytes (test material only, never for real keys). */
export function expand(label: string, n: number): Uint8Array {
  const out: Uint8Array[] = [];
  let have = 0;
  for (let i = 0; have < n; i++) {
    const block = sha256(concat(new TextEncoder().encode(label), new Uint8Array([i])));
    out.push(block);
    have += block.length;
  }
  return concat(...out).subarray(0, n);
}

export const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Sign a 32-byte message with a lattice scheme or Winternitz. XMSS is stateful and handled separately. */
export function signWith(id: Exclude<SchemeId, 'xmss'>, message: Uint8Array, seed?: Uint8Array): Signed {
  switch (id) {
    case 'falcon512': {
      const { secretKey, publicKey } = falcon512padded.keygen(seed ?? randomBytes(48));
      return { publicKey, message, signature: falcon512padded.sign(message, secretKey) };
    }
    case 'mldsa44': {
      const { secretKey, publicKey } = ml_dsa44.keygen(seed ?? randomBytes(32));
      return { publicKey, message, signature: ml_dsa44.sign(message, secretKey) };
    }
    case 'wots16':
    case 'wots256': {
      const p = id === 'wots16' ? W16 : W256;
      const s = seed ?? randomBytes(32);
      return { publicKey: wotsKeygen(p, s), message, signature: wotsSign(p, s, message) };
    }
  }
}

export function verifyOffchain(id: Exclude<SchemeId, 'xmss'>, s: Signed): boolean {
  switch (id) {
    case 'falcon512':
      return falcon512padded.verify(s.signature, s.message, s.publicKey);
    case 'mldsa44':
      return ml_dsa44.verify(s.signature, s.message, s.publicKey);
    case 'wots16':
      return wotsVerify(W16, s.publicKey, s.message, s.signature);
    case 'wots256':
      return wotsVerify(W256, s.publicKey, s.message, s.signature);
  }
}
