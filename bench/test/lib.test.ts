import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sha256 } from '@noble/hashes/sha2.js';
import { PublicKey } from '@solana/web3.js';
import { W16, W256, wotsKeygen, wotsSign, wotsVerify, wotsSigLen, wotsVerifyHashCount } from '../src/lib/wots.ts';
import { xmssKeygen, xmssSign, xmssVerify, xmssSigLen, XMSS_SIG_LEN, XMSS_PK_LEN } from '../src/lib/xmss.ts';
import { expand, signWith, verifyOffchain } from '../src/lib/signers.ts';
import { SCHEMES } from '../src/lib/schemes.ts';
import { rentExempt, priorityFee, baseFee, recommendedCuLimit } from '../src/lib/fees.ts';
import { writeIx, TAG, verifyInlineIx, noopLike } from '../src/lib/instructions.ts';

const msg = sha256(new TextEncoder().encode('hello pq'));
const flip = (b: Uint8Array, i = 5) => {
  const c = b.slice();
  c[i] ^= 1;
  return c;
};

for (const [name, p] of [['w16', W16], ['w256', W256]] as const) {
  test(`winternitz ${name}: sign/verify, tamper and size`, () => {
    const seed = expand('t/' + name, 32);
    const pk = wotsKeygen(p, seed);
    const sig = wotsSign(p, seed, msg);
    assert.equal(pk.length, 32);
    assert.equal(sig.length, wotsSigLen(p));
    assert.ok(wotsVerify(p, pk, msg, sig));
    assert.ok(!wotsVerify(p, pk, flip(msg, 0), sig), 'wrong message');
    assert.ok(!wotsVerify(p, pk, msg, flip(sig, 100)), 'tampered signature');
    assert.ok(!wotsVerify(p, flip(pk, 0), msg, sig), 'wrong key');
    assert.ok(!wotsVerify(p, pk, msg, sig.subarray(1)), 'wrong length');
  });
}

test('winternitz signature sizes', () => {
  assert.equal(wotsSigLen(W16), 2144);
  assert.equal(wotsSigLen(W256), 1088);
});

test('winternitz verify hash count is in the expected range', () => {
  const n16 = wotsVerifyHashCount(W16, msg);
  const n256 = wotsVerifyHashCount(W256, msg);
  assert.ok(n16 > 100 && n16 < 67 * 15 + 1, `w16 ${n16}`);
  assert.ok(n256 > 1000 && n256 < 34 * 255 + 1, `w256 ${n256}`);
});

test('xmss (h=3): every leaf signs and verifies, tamper and index checks fail', () => {
  const h = 3;
  const key = xmssKeygen(expand('t/xmss/sk', 32), expand('t/xmss/pub', 32), h);
  assert.equal(key.publicKey.length, XMSS_PK_LEN);
  for (let idx = 0; idx < 2 ** h; idx++) {
    const sig = xmssSign(key, idx, msg);
    assert.equal(sig.length, xmssSigLen(h));
    assert.ok(xmssVerify(key.publicKey, msg, sig, h), `leaf ${idx}`);
    assert.ok(!xmssVerify(key.publicKey, flip(msg, 1), sig, h), `leaf ${idx} wrong message`);
    assert.ok(!xmssVerify(key.publicKey, msg, flip(sig, 60), h), `leaf ${idx} tampered`);
  }
  const sig = xmssSign(key, 2, msg);
  const bad = sig.slice();
  bad[3] = 3; // claim leaf 3 with leaf 2's data
  assert.ok(!xmssVerify(key.publicKey, msg, bad, h));
  const other = xmssKeygen(expand('t/xmss/sk2', 32), expand('t/xmss/pub', 32), h);
  assert.ok(!xmssVerify(other.publicKey, msg, sig, h), 'wrong key');
});

test('xmss h=10 constants match RFC 8391 sizes', () => {
  assert.equal(XMSS_SIG_LEN, 2500);
  assert.equal(XMSS_PK_LEN, 68);
});

test('lattice signers round-trip and match published sizes', () => {
  for (const id of ['falcon512', 'mldsa44'] as const) {
    const s = signWith(id, msg, expand('t/' + id, id === 'falcon512' ? 48 : 32));
    const info = SCHEMES.find((x) => x.id === id)!;
    assert.equal(s.publicKey.length, info.publicKeyBytes, id + ' pk');
    assert.equal(s.signature.length, info.signatureBytes, id + ' sig');
    assert.ok(verifyOffchain(id, s));
    assert.ok(!verifyOffchain(id, { ...s, message: flip(msg, 0) }));
  }
});

test('scheme table sizes agree with the implementations', () => {
  const byId = Object.fromEntries(SCHEMES.map((s) => [s.id, s]));
  assert.equal(byId.wots16.signatureBytes, 2144);
  assert.equal(byId.wots256.signatureBytes, 1088);
  assert.equal(byId.xmss.signatureBytes, 2500);
});

test('fee model constants', () => {
  assert.equal(rentExempt(0), 329_600); // getMinimumBalanceForRentExemption(0) on mainnet, Dec 2026
  assert.equal(rentExempt(1595), 4_436_725); // same call for 1,595 bytes
  assert.equal(baseFee(2), 10_000);
  assert.equal(priorityFee(1_000_000, 1), 1);
  assert.equal(priorityFee(1_400_000, 1000), 1_400);
  assert.equal(recommendedCuLimit(100_000), 105_000);
  assert.equal(recommendedCuLimit(2_000_000), 1_400_000);
});

test('instruction wire format', () => {
  const pid = new PublicKey('11111111111111111111111111111111');
  const buf = new PublicKey(new Uint8Array(32).fill(7));
  const w = writeIx(pid, buf, 0x01020304, new Uint8Array([9, 8]));
  assert.deepEqual([...w.data], [TAG.Write, 4, 3, 2, 1, 9, 8]);
  assert.equal(w.keys.length, 1);
  assert.ok(w.keys[0]!.isWritable);
  const v = verifyInlineIx(pid, new Uint8Array(2), new Uint8Array(2), new Uint8Array(2));
  assert.equal(v.data[0], TAG.VerifyInline);
  const n = noopLike(v);
  assert.equal(n.data.length, v.data.length);
  assert.equal(n.data[0], TAG.Noop);
});
