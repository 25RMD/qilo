/**
 * XMSS-SHA2_10_256 following RFC 8391 (n = 32, w = 16, h = 10, SHA-256).
 *
 *   public key = OID(4) || root(32) || PUB_SEED(32)               = 68 bytes
 *   signature  = idx(4) || r(32) || WOTS+ sig (67*32) || auth(10*32) = 2500 bytes
 *
 * Checked against the RFC authors' xmss-reference code, which accepts this
 * signer's fixture (scripts/wsl-xmss-reference.sh).
 *
 * The signer is slow-ish (builds the whole 1024-leaf tree) and stateful: a leaf
 * index must never be reused. Verification is what we benchmark on-chain.
 *
 * `h` is a parameter only so unit tests can use tiny trees; production = 10.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { concat, equal, u32be } from './bytes.ts';

const N = 32;
const LEN1 = 64;
const LEN2 = 3;
const LEN = LEN1 + LEN2;
export const XMSS_H = 10;
export const XMSS_OID = 1; // XMSS-SHA2_10_256
export const XMSS_PK_LEN = 4 + N + N;
export const xmssSigLen = (h = XMSS_H) => 4 + N + LEN * N + h * N;
export const XMSS_SIG_LEN = xmssSigLen();

const pad = (t: number) => {
  const p = new Uint8Array(32);
  p[31] = t;
  return p;
};
const F = (key: Uint8Array, m: Uint8Array) => sha256(concat(pad(0), key, m));
const H = (key: Uint8Array, m: Uint8Array) => sha256(concat(pad(1), key, m));
const HMSG = (key: Uint8Array, m: Uint8Array) => sha256(concat(pad(2), key, m));
const PRF = (seed: Uint8Array, adrs: Uint8Array) => sha256(concat(pad(3), seed, adrs));

/** 32-byte ADRS: layer(4) tree(8) type(4) word1(4) word2(4) word3(4) keyAndMask(4). */
class Adrs {
  readonly b = new Uint8Array(32);
  private put(off: number, v: number) {
    this.b.set(u32be(v), off);
  }
  setType(t: number) {
    this.put(12, t);
    this.b.fill(0, 16, 32); // RFC: setting the type zeroes the following words
  }
  // type 0 (OTS hash)
  setOtsAddress(v: number) { this.put(16, v); }
  setChainAddress(v: number) { this.put(20, v); }
  setHashAddress(v: number) { this.put(24, v); }
  // type 1 (L-tree)
  setLtreeAddress(v: number) { this.put(16, v); }
  // types 1 and 2
  setTreeHeight(v: number) { this.put(20, v); }
  setTreeIndex(v: number) { this.put(24, v); }
  setKeyAndMask(v: number) { this.put(28, v); }
}

function chain(x: Uint8Array, start: number, steps: number, seed: Uint8Array, adrs: Adrs): Uint8Array {
  let tmp = x;
  for (let j = start; j < start + steps; j++) {
    adrs.setHashAddress(j);
    adrs.setKeyAndMask(0);
    const key = PRF(seed, adrs.b);
    adrs.setKeyAndMask(1);
    const bm = PRF(seed, adrs.b);
    tmp = F(key, xor(tmp, bm));
  }
  return tmp;
}

function xor(a: Uint8Array, b: Uint8Array): Uint8Array {
  const o = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = a[i]! ^ b[i]!;
  return o;
}

function randHash(left: Uint8Array, right: Uint8Array, seed: Uint8Array, adrs: Adrs): Uint8Array {
  adrs.setKeyAndMask(0);
  const key = PRF(seed, adrs.b);
  adrs.setKeyAndMask(1);
  const bm0 = PRF(seed, adrs.b);
  adrs.setKeyAndMask(2);
  const bm1 = PRF(seed, adrs.b);
  return H(key, concat(xor(left, bm0), xor(right, bm1)));
}

function ltree(pk: Uint8Array[], seed: Uint8Array, adrs: Adrs): Uint8Array {
  let len = pk.length;
  const nodes = pk.slice();
  adrs.setTreeHeight(0);
  let height = 0;
  while (len > 1) {
    const half = len >> 1;
    for (let i = 0; i < half; i++) {
      adrs.setTreeIndex(i);
      nodes[i] = randHash(nodes[2 * i]!, nodes[2 * i + 1]!, seed, adrs);
    }
    if (len % 2 === 1) nodes[half] = nodes[len - 1]!;
    len = (len + 1) >> 1;
    height++;
    adrs.setTreeHeight(height);
  }
  return nodes[0]!;
}

/** base-16 digits of a 32-byte value, then the 3 checksum digits (RFC 8391 §3.1.5). */
function wotsDigits(m: Uint8Array): number[] {
  const out: number[] = [];
  for (const b of m) out.push(b >> 4, b & 15);
  let csum = 0;
  for (const d of out) csum += 15 - d;
  csum <<= 4; // 8 - ((len2 * lg(w)) % 8) = 4
  const b0 = (csum >> 8) & 255;
  const b1 = csum & 255;
  out.push(b0 >> 4, b0 & 15, b1 >> 4);
  return out;
}

function wotsPkFromSig(sigOts: Uint8Array, m: Uint8Array, seed: Uint8Array, adrs: Adrs): Uint8Array[] {
  const ds = wotsDigits(m);
  const pk: Uint8Array[] = [];
  for (let i = 0; i < LEN; i++) {
    adrs.setChainAddress(i);
    pk.push(chain(sigOts.subarray(i * N, i * N + N), ds[i]!, 15 - ds[i]!, seed, adrs));
  }
  return pk;
}

function rootFromSig(
  idx: number,
  sigOts: Uint8Array,
  auth: Uint8Array[],
  m: Uint8Array,
  seed: Uint8Array,
): Uint8Array {
  const adrs = new Adrs();
  adrs.setType(0);
  adrs.setOtsAddress(idx);
  const pkOts = wotsPkFromSig(sigOts, m, seed, adrs);
  adrs.setType(1);
  adrs.setLtreeAddress(idx);
  let node = ltree(pkOts, seed, adrs);
  adrs.setType(2);
  adrs.setTreeIndex(idx);
  for (let k = 0; k < auth.length; k++) {
    adrs.setTreeHeight(k);
    if (Math.floor(idx / 2 ** k) % 2 === 0) {
      adrs.setTreeIndex(Math.floor(readIndex(adrs) / 2));
      node = randHash(node, auth[k]!, seed, adrs);
    } else {
      adrs.setTreeIndex((readIndex(adrs) - 1) / 2);
      node = randHash(auth[k]!, node, seed, adrs);
    }
  }
  return node;
}

function readIndex(a: Adrs): number {
  const b = a.b;
  return ((b[24]! << 24) | (b[25]! << 16) | (b[26]! << 8) | b[27]!) >>> 0;
}

export function xmssVerify(pk: Uint8Array, msg: Uint8Array, sig: Uint8Array, h = XMSS_H): boolean {
  if (pk.length !== XMSS_PK_LEN || sig.length !== xmssSigLen(h)) return false;
  if (pk[0] !== 0 || pk[1] !== 0 || pk[2] !== 0 || pk[3] !== XMSS_OID) return false;
  const root = pk.subarray(4, 36);
  const seed = pk.subarray(36, 68);
  const idx = ((sig[0]! << 24) | (sig[1]! << 16) | (sig[2]! << 8) | sig[3]!) >>> 0;
  if (idx >= 2 ** h) return false;
  const r = sig.subarray(4, 36);
  const sigOts = sig.subarray(36, 36 + LEN * N);
  const auth: Uint8Array[] = [];
  for (let k = 0; k < h; k++) {
    const o = 36 + LEN * N + k * N;
    auth.push(sig.subarray(o, o + N));
  }
  const m = HMSG(concat(r, root, pad32Index(idx)), msg);
  return equal(rootFromSig(idx, sigOts, auth, m, seed), root);
}

function pad32Index(idx: number): Uint8Array {
  const o = new Uint8Array(32);
  o.set(u32be(idx), 28);
  return o;
}

/* ------------------------------ signer side ------------------------------ */

export interface XmssKey {
  h: number;
  skSeed: Uint8Array;
  pubSeed: Uint8Array;
  root: Uint8Array;
  /** levels[0] = leaf L-tree roots, levels[h] = [root] */
  levels: Uint8Array[][];
  publicKey: Uint8Array;
}

const skAt = (skSeed: Uint8Array, leaf: number, chainIdx: number) =>
  sha256(concat(skSeed, u32be(leaf), u32be(chainIdx)));

function leafNode(skSeed: Uint8Array, seed: Uint8Array, leaf: number): Uint8Array {
  const adrs = new Adrs();
  adrs.setType(0);
  adrs.setOtsAddress(leaf);
  const pk: Uint8Array[] = [];
  for (let i = 0; i < LEN; i++) {
    adrs.setChainAddress(i);
    pk.push(chain(skAt(skSeed, leaf, i), 0, 15, seed, adrs));
  }
  adrs.setType(1);
  adrs.setLtreeAddress(leaf);
  return ltree(pk, seed, adrs);
}

export function xmssKeygen(skSeed: Uint8Array, pubSeed: Uint8Array, h = XMSS_H): XmssKey {
  const leaves: Uint8Array[] = [];
  for (let i = 0; i < 2 ** h; i++) leaves.push(leafNode(skSeed, pubSeed, i));
  const levels: Uint8Array[][] = [leaves];
  const adrs = new Adrs();
  adrs.setType(2);
  for (let k = 0; k < h; k++) {
    const prev = levels[k]!;
    const next: Uint8Array[] = [];
    adrs.setTreeHeight(k);
    for (let j = 0; j < prev.length / 2; j++) {
      adrs.setTreeIndex(j);
      next.push(randHash(prev[2 * j]!, prev[2 * j + 1]!, pubSeed, adrs));
    }
    levels.push(next);
  }
  const root = levels[h]![0]!;
  const publicKey = concat(u32be(XMSS_OID), root, pubSeed);
  return { h, skSeed, pubSeed, root, levels, publicKey };
}

/** Signs with leaf `idx`. The caller owns state: never sign two messages with one idx. */
export function xmssSign(key: XmssKey, idx: number, msg: Uint8Array): Uint8Array {
  const r = sha256(concat(key.skSeed, new TextEncoder().encode('r'), u32be(idx), msg));
  const m = HMSG(concat(r, key.root, pad32Index(idx)), msg);
  const ds = wotsDigits(m);
  const adrs = new Adrs();
  adrs.setType(0);
  adrs.setOtsAddress(idx);
  const sigOts: Uint8Array[] = [];
  for (let i = 0; i < LEN; i++) {
    adrs.setChainAddress(i);
    sigOts.push(chain(skAt(key.skSeed, idx, i), 0, ds[i]!, key.pubSeed, adrs));
  }
  const auth: Uint8Array[] = [];
  for (let k = 0; k < key.h; k++) auth.push(key.levels[k]![(idx >> k) ^ 1]!);
  return concat(u32be(idx), r, ...sigOts, ...auth);
}
