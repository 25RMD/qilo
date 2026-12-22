/**
 * Benchmark runner.
 *
 *   npm run bench -- --dry            offline: plan transactions, check sizes, write results with status "not_run"
 *   npm run bench                     live: measure on the cluster in RPC_URL (default devnet)
 *   npm run bench -- falcon512 xmss   only the named schemes
 *
 * Live mode needs: programs.json (scheme -> deployed program id, see scripts/deploy-all.sh) and a funded
 * payer keypair (KEYPAIR env, default bench/.keys/payer.json; generated and airdropped on devnet if missing).
 * Everything it sends is a real transaction; signatures are recorded so anyone can look them up.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Connection,
  Keypair,
  PublicKey,
  VersionedTransaction,
} from '@solana/web3.js';
import { fromHex } from './lib/bytes.ts';
import { SCHEMES, type SchemeId } from './lib/schemes.ts';
import { STRATEGIES, planStrategy, type Plan, type Step } from './lib/planner.ts';
import { LAMPORTS_PER_SOL, MAX_TX_CU, baseFee, recommendedCuLimit, rentExempt } from './lib/fees.ts';
import type {
  Fixture,
  Results,
  SchemeResult,
  StrategyResult,
  StrategyStatus,
  TxMeasurement,
} from './lib/types.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const DRY = args.includes('--dry');
const only = new Set(args.filter((a) => !a.startsWith('--')));
const RPC = process.env.RPC_URL ?? 'https://api.devnet.solana.com';
const LOCAL = /\/\/(127\.0\.0\.1|localhost)[:/]?/.test(RPC);
const CLUSTER = DRY ? 'offline' : LOCAL ? 'local test validator' : RPC.includes('devnet') ? 'devnet' : new URL(RPC).host;
const BIG_HEAP: SchemeId[] = ['falcon512', 'mldsa44'];

const fixture = (id: SchemeId): Fixture => JSON.parse(readFileSync(join(ROOT, 'fixtures', `${id}.json`), 'utf8'));

function programIds(): Partial<Record<SchemeId, string>> {
  const p = join(ROOT, 'programs.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
}

function soSize(id: SchemeId): number | null {
  const p = join(ROOT, 'out', `${id}.so`);
  return existsSync(p) ? statSync(p).size : null;
}

const DUMMY = (n: number) => new PublicKey(new Uint8Array(32).fill(n));

/* ------------------------------ planning-only ------------------------------ */

function plannedTx(step: Step): TxMeasurement {
  const signers = 1 + step.extraSigners;
  return {
    role: step.role,
    oneTime: step.oneTime,
    sizeBytes: step.sizeBytes,
    signers,
    computeUnits: null,
    cuLimit: null,
    feeLamports: baseFee(signers),
    signature: null,
    error: null,
  };
}

function totalsOf(plan: Plan, txs: TxMeasurement[]): StrategyResult['totals'] {
  const counted = txs.filter((t) => t.role !== 'noop-baseline');
  const per = counted.filter((t) => !t.oneTime);
  const setup = counted.filter((t) => t.oneTime && t.role !== 'close');
  const sum = (xs: TxMeasurement[], f: (t: TxMeasurement) => number) => xs.reduce((a, t) => a + f(t), 0);
  return {
    perVerify: {
      transactions: per.length,
      bytesOnWire: sum(per, (t) => t.sizeBytes),
      baseFeeLamports: sum(per, (t) => t.feeLamports ?? baseFee(t.signers)),
    },
    setup: {
      transactions: setup.length,
      baseFeeLamports: sum(setup, (t) => t.feeLamports ?? baseFee(t.signers)),
      refundableRentLamports: plan.stagingAccountBytes > 0 ? rentExempt(plan.stagingAccountBytes) : 0,
    },
  };
}

/* ------------------------------ live execution ------------------------------ */

interface Live {
  conn: Connection;
  payer: Keypair;
}

async function loadPayer(conn: Connection): Promise<Keypair> {
  const path = process.env.KEYPAIR ?? join(ROOT, 'bench', '.keys', 'payer.json');
  if (existsSync(path)) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, 'utf8'))));
  const kp = await Keypair.generate();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify([...kp.secretKey]));
  console.log(`generated payer ${kp.publicKey.toBase58()} -> ${path}`);
  return kp;
}

async function ensureFunds(live: Live, minLamports: number) {
  const bal = Number(await live.conn.getBalance(live.payer.publicKey, 'confirmed'));
  if (bal >= minLamports) return;
  if (!RPC.includes('devnet') && !LOCAL) throw new Error(`payer ${live.payer.publicKey.toBase58()} has ${bal} lamports; fund it`);
  console.log(`payer has ${(bal / LAMPORTS_PER_SOL).toFixed(3)} SOL, requesting airdrop on ${CLUSTER} ...`);
  try {
    const sig = await live.conn.requestAirdrop(live.payer.publicKey, LAMPORTS_PER_SOL);
    await live.conn.confirmTransaction(sig, 'confirmed');
  } catch (e) {
    throw new Error(
      `airdrop failed (${(e as Error).message}). Fund ${live.payer.publicKey.toBase58()} with ~0.1 SOL via https://faucet.solana.com and re-run.`,
    );
  }
}

/** Largest stack frame the SBF linker complained about for this scheme, from the build log. */
function oversizedFrame(id: SchemeId): number | null {
  const p = join(ROOT, 'out', `${id}.log`);
  if (!existsSync(p)) return null;
  const frames = [...readFileSync(p, 'utf8').matchAll(/Estimated function frame size: (\d+) bytes/g)].map((m) => Number(m[1]));
  return frames.length ? Math.max(...frames) : null;
}

function classify(id: SchemeId, err: unknown, logs: string[] | null): { status: StrategyStatus; note: string } {
  const frame = oversizedFrame(id);
  if (frame) {
    const last = (logs ?? []).at(-1) ?? '';
    return {
      status: 'stack_exceeded',
      note: `The compiled verifier needs a ${frame.toLocaleString('en-US')}-byte stack frame; the limit is 4,096. It then failed at runtime (${last.replace(/^Program \S+ /, '')}). This shows the crate cannot run on-chain as is, not what the scheme costs.`,
    };
  }
  const text = (logs ?? []).join('\n');
  const tail = (logs ?? []).slice(-4).join(' | ');
  if (/exceeded CUs meter|ComputationalBudgetExceeded/i.test(text) || /ComputationalBudgetExceeded/.test(JSON.stringify(err, (_, v) => (typeof v === 'bigint' ? v.toString() : v))))
    return { status: 'cu_exceeded', note: `exceeded the compute budget. ${tail}` };
  if (/custom program error: 0x1\b|Custom\(1\)|"Custom":\s*1\b/.test(text + JSON.stringify(err, (_, v) => (typeof v === 'bigint' ? v.toString() : v))))
    return { status: 'invalid_signature', note: `program returned "signature invalid": harness bug. ${tail}` };
  return { status: 'program_error', note: `${JSON.stringify(err, (_, v) => (typeof v === 'bigint' ? v.toString() : v))} ${tail}` };
}

interface Executed {
  m: TxMeasurement;
  err: unknown;
  logs: string[] | null;
}

async function execute(live: Live, step: Step, stage: Keypair, cuLimit: number, send: boolean): Promise<Executed> {
  const { conn, payer } = live;
  const bh = await conn.getLatestBlockhash('confirmed');
  const tx = new VersionedTransaction(step.compile(bh.blockhash, cuLimit));
  await tx.sign(step.extraSigners ? [payer, stage] : [payer], { lastValidBlockHeight: BigInt(bh.lastValidBlockHeight) });
  const m: TxMeasurement = {
    role: step.role,
    oneTime: step.oneTime,
    sizeBytes: tx.serialize().length,
    signers: 1 + step.extraSigners,
    computeUnits: null,
    cuLimit,
    feeLamports: null,
    signature: null,
    error: null,
  };
  if (!send) {
    const sim = await conn.simulateTransaction(tx, { sigVerify: false, commitment: 'confirmed' });
    m.computeUnits = sim.value.unitsConsumed !== undefined ? Number(sim.value.unitsConsumed) : null;
    if (sim.value.err) m.error = 'simulation failed';
    return { m, err: sim.value.err, logs: sim.value.logs };
  }
  try {
    const sig = await conn.sendTransaction(tx, { preflightCommitment: 'confirmed' });
    await conn.confirmTransaction(sig, 'confirmed');
    m.signature = sig;
    const t = await conn.getTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 1 });
    if (t?.meta) {
      m.feeLamports = Number(t.meta.fee);
      m.computeUnits = t.meta.computeUnitsConsumed !== undefined ? Number(t.meta.computeUnitsConsumed) : null;
      if (t.meta.err) m.error = JSON.stringify(t.meta.err, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
    }
    return { m, err: m.error, logs: t?.meta?.logMessages ?? null };
  } catch (e) {
    m.error = (e as Error).message;
    return { m, err: e, logs: null };
  }
}

async function runStrategyLive(live: Live, id: SchemeId, programId: PublicKey, strategy: (typeof STRATEGIES)[number]): Promise<StrategyResult> {
  const fx = fixture(id);
  const stage = await Keypair.generate();
  const pk = fromHex(fx.publicKey), msg = fromHex(fx.message), sig = fromHex(fx.signature);
  const spaceCache = new Map<number, number>();
  for (const space of [pk.length, pk.length + msg.length + sig.length]) {
    spaceCache.set(space, Number(await live.conn.getMinimumBalanceForRentExemption(space)));
  }
  const plan = planStrategy({
    strategy, programId, payer: live.payer.publicKey, stage: stage.publicKey, pk, msg, sig,
    bigHeap: BIG_HEAP.includes(id), rent: (b) => spaceCache.get(b) ?? rentExempt(b),
  });
  const base = { id: strategy, stagedBytes: plan.stagedBytes, stagingAccountBytes: plan.stagingAccountBytes };
  if (!plan.feasible) {
    return { ...base, status: 'tx_too_large', note: plan.reason, txs: plan.steps.map(plannedTx), verify: null, totals: null };
  }

  const done: TxMeasurement[] = [];
  let status: StrategyStatus = 'ok';
  let note = '';
  let verify: StrategyResult['verify'] = null;

  for (const step of plan.steps) {
    if (step.role === 'close') {
      // Always clean up the staging account, even after a failure.
      done.push((await execute(live, step, stage, 0, true)).m);
      continue;
    }
    if (status !== 'ok') continue;
    if (step.role === 'noop-baseline') continue; // handled with verify
    if (step.role === 'verify') {
      const sim = await execute(live, step, stage, MAX_TX_CU, false);
      if (sim.err) {
        const c = classify(id, sim.err, sim.logs);
        status = c.status;
        note = c.note;
        done.push(sim.m);
        continue;
      }
      const baselineStep = plan.steps.find((s) => s.role === 'noop-baseline')!;
      const baseSim = await execute(live, baselineStep, stage, MAX_TX_CU, false);
      const total = sim.m.computeUnits, baseline = baseSim.m.computeUnits;
      const limit = recommendedCuLimit(total ?? MAX_TX_CU);
      const real = await execute(live, step, stage, limit, true);
      done.push(real.m);
      done.push({ ...baseSim.m, signature: null, feeLamports: baseFee(1) });
      if (real.err) {
        const c = classify(id, real.err, real.logs);
        status = c.status;
        note = c.note;
      }
      verify = { totalCu: real.m.computeUnits ?? total, baselineCu: baseline, netCu: total !== null && baseline !== null ? total - baseline : null, cuLimit: limit };
      continue;
    }
    const r = await execute(live, step, stage, 0, true);
    done.push(r.m);
    if (r.m.error) {
      status = 'program_error';
      note = `${step.role} failed: ${r.m.error}`;
    }
  }

  return {
    ...base, status, note, txs: done, verify,
    // On failure keep the planned tx count, bytes and base fee: they hold for any working verifier of the scheme.
    totals: totalsOf(plan, status === 'ok' ? done : plan.steps.map(plannedTx)),
  };
}

/* ------------------------------ main ------------------------------ */

async function main() {
  const ids = SCHEMES.map((s) => s.id).filter((id) => only.size === 0 || only.has(id));
  const programs = programIds();
  const notes: string[] = [];
  const schemes: SchemeResult[] = [];
  let live: Live | null = null;
  let solanaCore: string | null = null;

  if (!DRY) {
    const conn = new Connection(RPC, 'confirmed');
    live = { conn, payer: await loadPayer(conn) };
    solanaCore = (await conn.getVersion())['solana-core'] ?? null;
    await ensureFunds(live, Math.round(0.05 * LAMPORTS_PER_SOL));
    console.log(`cluster ${RPC}  solana-core ${solanaCore}  payer ${live.payer.publicKey.toBase58()}`);
  } else {
    notes.push('DRY RUN: transaction counts and sizes are computed offline. No compute units or fees were measured.');
  }

  if (LOCAL && !DRY) notes.push('Measured on a local test validator, which enables every runtime feature. Devnet and mainnet may meter differently.');

  for (const id of ids) {
    const programIdStr = programs[id];
    const size = soSize(id);
    let program: SchemeResult['program'] = null;
    if (programIdStr || size) {
      let deployRent: number | null = null;
      if (size) deployRent = rentExempt(45 + size) + rentExempt(36); // mainnet rate, not the local validator's
      program = { programId: programIdStr ?? '', sizeBytes: size, deployRentLamports: deployRent };
    }
    const strategies: StrategyResult[] = [];
    for (const strategy of STRATEGIES) {
      if (DRY || !live) {
        const fx = fixture(id);
        const plan = planStrategy({
          strategy, programId: programIdStr ? new PublicKey(programIdStr) : DUMMY(1), payer: DUMMY(2), stage: DUMMY(3),
          pk: fromHex(fx.publicKey), msg: fromHex(fx.message), sig: fromHex(fx.signature), bigHeap: BIG_HEAP.includes(id),
        });
        const txs = plan.steps.map(plannedTx);
        strategies.push({
          id: strategy, status: plan.feasible ? 'not_run' : 'tx_too_large', note: plan.reason, txs, verify: null,
          stagedBytes: plan.stagedBytes, stagingAccountBytes: plan.stagingAccountBytes,
          totals: plan.feasible ? totalsOf(plan, txs) : null,
        });
      } else {
        if (!programIdStr) throw new Error(`no program id for ${id} in programs.json (run scripts/deploy-all.sh)`);
        console.log(`${id} / ${strategy} ...`);
        const r = await runStrategyLive(live, id, new PublicKey(programIdStr), strategy);
        console.log(`  ${r.status}${r.verify ? `  verify CU total=${r.verify.totalCu} net=${r.verify.netCu}` : ''} ${r.note ? '- ' + r.note.slice(0, 160) : ''}`);
        strategies.push(r);
      }
    }
    schemes.push({ id, program, strategies });
  }

  const results: Results = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    cluster: CLUSTER,
    solanaCore,
    dryRun: DRY,
    notes,
    schemes,
  };
  mkdirSync(join(ROOT, 'results'), { recursive: true });
  const out = join(ROOT, 'results', DRY ? 'results.dry.json' : 'results.json');
  writeFileSync(out, JSON.stringify(results, null, 2) + '\n');
  console.log(`wrote ${out}`);
  const pub = join(ROOT, 'web', 'public');
  if (existsSync(pub)) {
    copyFileSync(out, join(pub, DRY ? 'results.dry.json' : 'results.json'));
    console.log(`copied to web/public/`);
  }
  if (DRY) printTable(results);
}

function printTable(r: Results) {
  console.log('\nscheme       strategy       feasible  tx/verify  wire bytes/verify   largest tx');
  for (const s of r.schemes) {
    for (const st of s.strategies) {
      const big = Math.max(...st.txs.map((t) => t.sizeBytes));
      const t = st.totals?.perVerify;
      console.log(
        `${s.id.padEnd(12)} ${st.id.padEnd(14)} ${st.status === 'tx_too_large' ? 'NO ' : 'yes'}       ${String(t?.transactions ?? '-').padEnd(10)} ${String(t?.bytesOnWire ?? '-').padEnd(19)} ${big}`,
      );
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
