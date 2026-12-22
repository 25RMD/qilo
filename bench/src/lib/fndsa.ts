/**
 * Independent FN-DSA-512 (draft, as in the fn-dsa 0.4 Rust crates) signature verifier.
 * Written from the algorithm with schoolbook polynomial arithmetic: slow, simple, test use only.
 * It exists so the Falcon fixture is checked by code that shares nothing with the on-chain verifier.
 *
 * Differences from round-3 Falcon: hashes nonce || mu instead of nonce || msg, reads the 16-bit
 * hash-to-point samples little-endian, packs keys and signatures least-significant bit
 * first, and stores the public key polynomial in NTT form.
 * Sizes are the same but the formats are NOT interchangeable.
 */
import { shake256 } from '@noble/hashes/sha3.js';
import { concat } from './bytes.ts';

const N = 512;
const Q = 12289;
const SQ_BETA = 34034726;

function powmod(b: number, e: number): number {
  let r = 1;
  for (let x = b % Q; e > 0; e = Math.floor(e / 2), x = (x * x) % Q) if (e & 1) r = (r * x) % Q;
  return r;
}
const bitrev9 = (i: number) => parseInt(i.toString(2).padStart(9, '0').split('').reverse().join(''), 2);
const PSI = 49; // 7^2, a primitive 1024th root of unity mod 12289
const ROOTS = Array.from({ length: N }, (_, i) => powmod(PSI, 2 * bitrev9(i) + 1));
const INV_N = powmod(N, Q - 2);

/** mu = SHAKE256(SHAKE256(pk, 64) || 0x00 || len(ctx)=0x00 || msg, 64) for a raw message, empty context. */
export function fnDsaMu(publicKey: Uint8Array, message: Uint8Array): Uint8Array {
  const hpk = shake256(publicKey, { dkLen: 64 });
  return shake256(concat(hpk, new Uint8Array([0, 0]), message), { dkLen: 64 });
}

/** Least-significant bit first. */
function bitReader(b: Uint8Array) {
  let pos = 0;
  return {
    bit(): number {
      if (pos >= b.length * 8) return -1;
      const v = (b[pos >> 3]! >> (pos & 7)) & 1;
      pos++;
      return v;
    },
    restIsZero(): boolean {
      for (; pos < b.length * 8; pos++) if ((b[pos >> 3]! >> (pos & 7)) & 1) return false;
      return true;
    },
  };
}

function decodeKey(pk: Uint8Array): number[] | null {
  if (pk.length !== 897 || pk[0] !== 0x09) return null;
  const r = bitReader(pk.subarray(1));
  const h: number[] = [];
  for (let i = 0; i < N; i++) {
    let v = 0;
    for (let k = 0; k < 14; k++) v |= r.bit() << k;
    if (v >= Q) return null;
    h.push(v);
  }
  return h;
}

/** Sign bit, 7 low bits, then the high part in unary (zeros ended by a one). */
function decodeS2(b: Uint8Array): number[] | null {
  const r = bitReader(b);
  const s: number[] = [];
  for (let i = 0; i < N; i++) {
    const neg = r.bit();
    let low = 0;
    for (let k = 0; k < 7; k++) low |= r.bit() << k;
    let high = 0;
    for (;;) {
      const x = r.bit();
      if (x < 0) return null;
      if (x === 1) break;
      if (++high > 15) return null;
    }
    const v = high * 128 + low;
    if (neg && v === 0) return null;
    s.push(neg ? -v : v);
  }
  return r.restIsZero() ? s : null;
}

function hashToPoint(nonce: Uint8Array, mu: Uint8Array): number[] {
  const x = shake256.create().update(nonce).update(mu);
  const c: number[] = [];
  while (c.length < N) {
    const b = x.xof(2);
    const w = b[0]! | (b[1]! << 8);
    if (w < 5 * Q) c.push(w % Q);
  }
  return c;
}

export function fnDsa512Verify(pk: Uint8Array, msg: Uint8Array, sig: Uint8Array): boolean {
  if (sig.length !== 666 || sig[0] !== 0x39) return false;
  const h = decodeKey(pk);
  const s2 = decodeS2(sig.subarray(41));
  if (!h || !s2) return false;
  const c = hashToPoint(sig.subarray(1, 41), fnDsaMu(pk, msg));
  // The encoded key is h in NTT form: h[i] = h(r_i), r_i = psi^(2*bitrev9(i)+1), psi a primitive 1024th root.
  // Evaluate s2 at the same points, multiply, then interpolate back: prod = s2 * h mod (x^512 + 1, q).
  const pts = ROOTS;
  const evals = pts.map((r, i) => {
    let acc = 0;
    for (let j = N - 1; j >= 0; j--) acc = (acc * r + s2[j]! + Q) % Q; // Horner
    return (acc * h[i]!) % Q;
  });
  const prod = new Array<number>(N).fill(0);
  for (let i = 0; i < N; i++) {
    const inv = powmod(pts[i]!, Q - 2);
    let t = (evals[i]! * INV_N) % Q;
    for (let j = 0; j < N; j++) {
      prod[j] = (prod[j]! + t) % Q;
      t = (t * inv) % Q;
    }
  }
  // s1 = c - prod, centred
  let norm = 0;
  for (let i = 0; i < N; i++) {
    let v = (((c[i]! - prod[i]!) % Q) + Q) % Q;
    if (v > Q / 2) v -= Q;
    norm += v * v + s2[i]! * s2[i]!;
  }
  return norm <= SQ_BETA;
}
