/**
 * Plain Winternitz one-time signatures over SHA-256 (n = 32 bytes).
 *
 * This is the classic hash-chain construction (no per-step bitmasks, no ADRS),
 * the kind used by Solana "Winternitz vault" style programs. It is NOT WOTS+.
 *
 *   sk_i  = sha256(seed || u16be(i))
 *   pk    = sha256(chain(sk_0, w-1) || ... || chain(sk_{len-1}, w-1))      (32 bytes)
 *   d     = sha256(msg), split into base-w digits, plus a checksum
 *   sig_i = chain(sk_i, digit_i)
 *
 * Verification finishes every chain (w-1-digit_i more hashes) and compares the
 * hash of the results with the 32-byte public key.
 *
 * The Rust verifier in crates/pq-verify/src/wots.rs implements the same layout.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { concat, equal, u16be } from './bytes.ts';

export interface WotsParams {
  w: 16 | 256;
  len1: number;
  len2: number;
}

export const W16: WotsParams = { w: 16, len1: 64, len2: 3 };
export const W256: WotsParams = { w: 256, len1: 32, len2: 2 };

export const wotsLen = (p: WotsParams) => p.len1 + p.len2;
export const wotsSigLen = (p: WotsParams) => wotsLen(p) * 32;
export const WOTS_PK_LEN = 32;

/** Base-w digits of sha256(msg) followed by the checksum digits. */
export function wotsDigits(p: WotsParams, msg: Uint8Array): number[] {
  const d = sha256(msg);
  const out: number[] = [];
  if (p.w === 16) {
    for (const b of d) out.push(b >> 4, b & 15);
  } else {
    for (const b of d) out.push(b);
  }
  let csum = 0;
  for (const x of out) csum += p.w - 1 - x;
  if (p.w === 16) out.push((csum >> 8) & 15, (csum >> 4) & 15, csum & 15);
  else out.push((csum >> 8) & 255, csum & 255);
  return out;
}

function chain(x: Uint8Array, steps: number): Uint8Array {
  let t = x;
  for (let i = 0; i < steps; i++) t = sha256(t);
  return t;
}

const skAt = (seed: Uint8Array, i: number) => sha256(concat(seed, u16be(i)));

export function wotsKeygen(p: WotsParams, seed: Uint8Array): Uint8Array {
  const ends: Uint8Array[] = [];
  for (let i = 0; i < wotsLen(p); i++) ends.push(chain(skAt(seed, i), p.w - 1));
  return sha256(concat(...ends));
}

export function wotsSign(p: WotsParams, seed: Uint8Array, msg: Uint8Array): Uint8Array {
  const ds = wotsDigits(p, msg);
  return concat(...ds.map((d, i) => chain(skAt(seed, i), d)));
}

export function wotsVerify(p: WotsParams, pk: Uint8Array, msg: Uint8Array, sig: Uint8Array): boolean {
  if (pk.length !== WOTS_PK_LEN || sig.length !== wotsSigLen(p)) return false;
  const ds = wotsDigits(p, msg);
  const ends: Uint8Array[] = [];
  for (let i = 0; i < ds.length; i++) {
    ends.push(chain(sig.subarray(i * 32, i * 32 + 32), p.w - 1 - ds[i]!));
  }
  return equal(sha256(concat(...ends)), pk);
}

/** Number of SHA-256 calls a verifier performs for this message (useful for CU sanity checks). */
export function wotsVerifyHashCount(p: WotsParams, msg: Uint8Array): number {
  const ds = wotsDigits(p, msg);
  let n = 1;
  for (const d of ds) n += p.w - 1 - d;
  return n;
}
