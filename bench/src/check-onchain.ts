/**
 * On-chain sanity checks for the deployed verifiers (RPC_URL, default local validator):
 *  1. a tampered signature and a tampered message must both be rejected with Custom(1)
 *  2. compute units across several messages, because hash-chain schemes cost more or less per message
 * Needs the payer created by `npm run bench`. Adds cuRange to results/results.json.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Connection, Keypair, PublicKey, VersionedTransaction } from '@solana/web3.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { fromHex, u32be } from './lib/bytes.ts';
import { planStrategy, type Step } from './lib/planner.ts';
import { SCHEMES, type SchemeId } from './lib/schemes.ts';
import { expand, signWith, type Signed } from './lib/signers.ts';
import { xmssKeygen, xmssSign } from './lib/xmss.ts';
import type { Results } from './lib/types.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SAMPLES = Number(process.env.SAMPLES ?? 12);
/** Rides out dropped connections and rate limits. Safe for sends too: a signed transaction can land only once. */
const plainFetch = globalThis.fetch;
globalThis.fetch = async (...args: Parameters<typeof fetch>) => {
  for (let n = 0; ; n++) {
    try {
      const r = await plainFetch(...args);
      if (r.status !== 429 || n >= 20) return r;
    } catch (e) { if (n >= 20) throw e; }
    await new Promise((ok) => setTimeout(ok, 1000 * 2 ** Math.min(n, 4)));
  }
};

const RPC = process.env.RPC_URL ?? 'http://127.0.0.1:8899';
const conn = new Connection(RPC, 'confirmed');
/** Samples in flight at once: public endpoints limit how fast they can be called. */
const PARALLEL = Number(process.env.PARALLEL ?? (/127\.0\.0\.1|localhost/.test(RPC) ? 12 : 3));
const payer = await Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(join(ROOT, 'bench', '.keys', 'payer.json'), 'utf8'))));
const programs = JSON.parse(readFileSync(join(ROOT, 'programs.json'), 'utf8')) as Record<string, string>;

async function build(step: Step, stage: Keypair) {
  const bh = await conn.getLatestBlockhash('confirmed');
  const tx = new VersionedTransaction(step.compile(bh.blockhash, 1_400_000));
  await tx.sign(step.extraSigners ? [payer, stage] : [payer], { lastValidBlockHeight: BigInt(bh.lastValidBlockHeight) });
  return tx;
}

/** Sends, then polls over HTTP (no socket to lose), sending the same signed transaction again until it lands. */
async function land(tx: VersionedTransaction) {
  const sig = await conn.sendTransaction(tx, { preflightCommitment: 'confirmed' });
  for (let n = 1; n <= 60; n++) {
    await new Promise((ok) => setTimeout(ok, 1500));
    const st = (await conn.getSignatureStatuses([sig])).value[0];
    if (st?.err) throw new Error(`staging transaction ${sig} failed`);
    if (st && st.confirmationStatus !== 'processed') return;
    if (n % 6 === 0) await conn.sendTransaction(tx, { skipPreflight: true }).catch(() => {});
  }
  throw new Error(`staging transaction ${sig} did not land`);
}

/** Starts over with a new staging account when the network, not the verifier, got in the way. Verdicts are never retried. */
async function tryVerify(id: SchemeId, s: Signed) {
  for (let n = 1; ; n++) {
    try { return await verifyOnce(id, s); } catch (e) { if (n >= 4) throw e; console.log(`  network trouble, trying again: ${(e as Error).message.slice(0, 90)}`); }
  }
}

/** Stages pk|msg|sig on-chain, simulates the verify transaction, cleans up. */
async function verifyOnce(id: SchemeId, s: Signed): Promise<{ cu: number; err: string | null; logs: string[] }> {
  const stage = await Keypair.generate();
  const space = s.publicKey.length + s.message.length + s.signature.length;
  const lamports = await conn.getMinimumBalanceForRentExemption(space); // rates differ between clusters
  const plan = planStrategy({
    rent: () => lamports,
    strategy: 'buffer', programId: new PublicKey(programs[id]!), payer: payer.publicKey, stage: stage.publicKey,
    pk: s.publicKey, msg: s.message, sig: s.signature, bigHeap: id === 'falcon512' || id === 'mldsa44',
  });
  let out = { cu: 0, err: null as string | null, logs: [] as string[] };
  for (const step of plan.steps) {
    if (step.role === 'noop-baseline') continue;
    const tx = await build(step, stage);
    if (step.role === 'verify') {
      const r = (await conn.simulateTransaction(tx, { sigVerify: false, commitment: 'confirmed' })).value;
      out = {
        cu: Number(r.unitsConsumed ?? 0),
        err: r.err ? JSON.stringify(r.err, (_, v) => (typeof v === 'bigint' ? Number(v) : v)) : null,
        logs: r.logs ?? [],
      };
    } else {
      await land(tx);
    }
  }
  return out;
}

async function pooled<T, R>(items: T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (next < items.length) { const i = next++; out[i] = await run(items[i]!); }
  }));
  return out;
}

const flip = (b: Uint8Array, i: number) => { const c = b.slice(); c[i]! ^= 1; return c; };
const only = new Set(process.argv.slice(2));
const variance: Record<string, { samples: number; min: number; median: number; max: number }> = {};
let bad = 0;

for (const { id } of SCHEMES) {
  if (only.size && !only.has(id)) continue;
  const f = JSON.parse(readFileSync(join(ROOT, 'fixtures', `${id}.json`), 'utf8'));
  const good: Signed = { publicKey: fromHex(f.publicKey), message: fromHex(f.message), signature: fromHex(f.signature) };
  const ok = await tryVerify(id, good);
  if (ok.err) {
    console.log(`${id}: valid signature did not verify on-chain: ${ok.err}\n    ${ok.logs.slice(-5).join('\n    ')}`);
    continue;
  }
  const t1 = await tryVerify(id, { ...good, signature: flip(good.signature, 100) });
  const t2 = await tryVerify(id, { ...good, message: flip(good.message, 0) });
  const rejected = [t1, t2].every((t) => t.err?.includes('"Custom":1'));
  if (!rejected) bad++;
  console.log(`${id}: valid accepted; tampered sig/msg ${rejected ? 'rejected' : `NOT REJECTED (${t1.err} / ${t2.err})`}`);

  if (id === 'falcon512') continue; // fixture signer lives in Rust
  const key = id === 'xmss' ? xmssKeygen(expand('var/sk', 32), expand('var/pub', 32)) : null;
  const cus: number[] = [ok.cu]; // the fixture is one of the samples
  const signed = Array.from({ length: SAMPLES }, (_, i): Signed => {
    const message = sha256(u32be(i));
    return key ? { publicKey: key.publicKey, message, signature: xmssSign(key, i, message) } : signWith(id as Exclude<SchemeId, 'xmss'>, message, expand(`var/${id}/${i}`, 32));
  });
  // Each sample has its own staging account, so several can wait for confirmations side by side.
  for (const [i, r] of (await pooled(signed, (s) => tryVerify(id, s))).entries()) {
    if (r.err) { bad++; console.log(`  sample ${i} failed: ${r.err}`); } else cus.push(r.cu);
  }
  cus.sort((a, b) => a - b);
  variance[id] = { samples: cus.length, min: cus[0]!, median: cus[cus.length >> 1]!, max: cus.at(-1)! };
  console.log(`  ${cus.length} messages: min ${cus[0]}  median ${cus[cus.length >> 1]}  max ${cus.at(-1)} CU`);
}
// Store the ranges net of the same no-op baseline the runner measured for the buffer strategy.
const resPath = join(ROOT, 'results', 'results.json');
if (existsSync(resPath)) {
  const res = JSON.parse(readFileSync(resPath, 'utf8')) as Results;
  for (const s of res.schemes) {
    const v = variance[s.id];
    const m = s.strategies.find((x) => x.id === 'buffer')?.verify;
    if (!v || m?.baselineCu == null || m.netCu == null) continue;
    s.cuRange = {
      samples: v.samples, median: v.median - m.baselineCu,
      min: v.min - m.baselineCu, max: v.max - m.baselineCu,
    };
  }
  writeFileSync(resPath, JSON.stringify(res, null, 2) + '\n');
  const pub = join(ROOT, 'web', 'public');
  if (existsSync(pub)) copyFileSync(resPath, join(pub, 'results.json'));
}
process.exit(bad ? 1 : 0);
