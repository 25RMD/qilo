import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PublicKey } from '@solana/web3.js';
import { fromHex } from '../src/lib/bytes.ts';
import { planStrategy, STRATEGIES, maxChunk } from '../src/lib/planner.ts';
import { MAX_TX_SIZE, MAX_TX_SIZE_V1 } from '../src/lib/fees.ts';
import { SCHEMES } from '../src/lib/schemes.ts';
import { wotsVerify, W16, W256 } from '../src/lib/wots.ts';
import { xmssVerify } from '../src/lib/xmss.ts';
import { signWith, verifyOffchain } from '../src/lib/signers.ts';
import { fnDsa512Verify } from '../src/lib/fndsa.ts';
import type { Fixture } from '../src/lib/types.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const fx = (id: string): Fixture => JSON.parse(readFileSync(join(root, 'fixtures', `${id}.json`), 'utf8'));
const k = (n: number) => new PublicKey(new Uint8Array(32).fill(n));
const plan = (id: string, strategy: (typeof STRATEGIES)[number]) => {
  const f = fx(id);
  return planStrategy({
    strategy, programId: k(1), payer: k(2), stage: k(3),
    pk: fromHex(f.publicKey), msg: fromHex(f.message), sig: fromHex(f.signature), bigHeap: id === 'falcon512' || id === 'mldsa44',
  });
};

test('fixtures: sizes match the scheme table and signatures verify', () => {
  for (const s of SCHEMES) {
    const f = fx(s.id);
    assert.equal(f.publicKey.length / 2, s.publicKeyBytes, s.id + ' pk');
    assert.equal(f.signature.length / 2, s.signatureBytes, s.id + ' sig');
    assert.equal(f.message.length / 2, 32);
  }
  const m = fromHex(fx('wots16').message);
  assert.ok(wotsVerify(W16, fromHex(fx('wots16').publicKey), m, fromHex(fx('wots16').signature)));
  assert.ok(wotsVerify(W256, fromHex(fx('wots256').publicKey), m, fromHex(fx('wots256').signature)));
  assert.ok(xmssVerify(fromHex(fx('xmss').publicKey), m, fromHex(fx('xmss').signature)), 'xmss h=10 fixture');
});

test('falcon512 fixture: independent FN-DSA verifier accepts it, rejects tampering and round-3 Falcon', () => {
  const f = fx('falcon512');
  const pk = fromHex(f.publicKey), msg = fromHex(f.message), sig = fromHex(f.signature);
  assert.ok(fnDsa512Verify(pk, msg, sig));
  const badMsg = msg.slice(); badMsg[0]! ^= 1;
  assert.ok(!fnDsa512Verify(pk, badMsg, sig));
  const badSig = sig.slice(); badSig[10]! ^= 1; // nonce
  assert.ok(!fnDsa512Verify(pk, msg, badSig));
  const round3 = signWith('falcon512', msg);
  assert.ok(!fnDsa512Verify(round3.publicKey, msg, round3.signature), 'formats are not interchangeable');
});

test('mldsa44 fixture verifies off-chain', () => {
  const f = fx('mldsa44');
  assert.ok(verifyOffchain('mldsa44', { publicKey: fromHex(f.publicKey), message: fromHex(f.message), signature: fromHex(f.signature) }));
});

test('every planned transaction in a feasible plan fits the limit; infeasible plans name the culprit', () => {
  for (const s of SCHEMES) {
    for (const st of STRATEGIES) {
      const p = plan(s.id, st);
      if (p.feasible) for (const step of p.steps) assert.ok(step.sizeBytes <= (st.endsWith('-v1') ? MAX_TX_SIZE_V1 : MAX_TX_SIZE), `${s.id}/${st}/${step.role}`);
      else assert.ok(p.reason.length > 0);
    }
  }
});

test('buffer strategy is always feasible and chunks are maximal (one more byte would not fit)', () => {
  for (const s of SCHEMES) assert.ok(plan(s.id, 'buffer').feasible, s.id);
  const c = maxChunk(k(1), k(2), k(3));
  assert.ok(c > 900 && c < 1100, `chunk ${c}`);
  const p = plan('mldsa44', 'buffer');
  const writes = p.steps.filter((x) => x.role === 'write');
  assert.equal(writes.length, Math.ceil(p.stagedBytes / c));
  assert.equal(Math.max(...writes.map((w) => w.sizeBytes)), MAX_TX_SIZE);
});

test('v1 transactions (4,096 B) fit every scheme inline in a single transaction', () => {
  for (const s of SCHEMES) {
    const p = plan(s.id, 'inline-v1');
    assert.ok(p.feasible, `${s.id}: ${p.reason}`);
    assert.equal(p.steps.filter((x) => x.role !== 'noop-baseline').length, 1);
  }
});

test('legacy transactions: Falcon fits only with the pk in an account; ML-DSA-44 never fits in one transaction', () => {
  assert.ok(!plan('falcon512', 'inline').feasible);
  assert.ok(plan('falcon512', 'account-pk').feasible);
  assert.ok(!plan('mldsa44', 'inline').feasible);
  assert.ok(!plan('mldsa44', 'account-pk').feasible);
});

test('per-verify steps exclude one-time setup and the baseline', () => {
  const p = plan('falcon512', 'account-pk');
  assert.deepEqual(p.steps.filter((s) => !s.oneTime && s.role !== 'noop-baseline').map((s) => s.role), ['verify']);
  assert.ok(p.steps.some((s) => s.role === 'create' && s.oneTime));
});

test('a different message changes the lattice signature (sanity for fresh demo signing)', () => {
  const a = signWith('mldsa44', new Uint8Array(32).fill(1));
  const b = signWith('mldsa44', new Uint8Array(32).fill(2));
  assert.notDeepEqual(a.signature, b.signature);
});
