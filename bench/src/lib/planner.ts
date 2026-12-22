/**
 * Plans the transactions each delivery strategy needs and checks them against the transaction size limit
 * (1,232 bytes for legacy, 4,096 for v1).
 * Pure and offline: the dry run and the live runner share it, so transaction counts and sizes are
 * identical in both.
 */
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  type VersionedMessage,
} from '@solana/web3.js';
import {
  closeIx,
  computeBudgetIxs,
  noopLike,
  verifyBufferIx,
  verifyInlineIx,
  verifyPkAccountIx,
  writeIx,
} from './instructions.ts';
import { MAX_HEAP_BYTES, MAX_TX_SIZE, MAX_TX_SIZE_V1, rentExempt } from './fees.ts';
import type { StrategyId, TxRole } from './types.ts';

export interface Step {
  role: TxRole;
  oneTime: boolean;
  /** Signatures beyond the fee payer (the staging account signs its own creation). */
  extraSigners: number;
  /** Compiles the message. cuLimit only matters for verify / baseline steps. */
  compile: (blockhash: string, cuLimit: number) => VersionedMessage;
  sizeBytes: number;
}

export interface Plan {
  strategy: StrategyId;
  feasible: boolean;
  reason: string;
  steps: Step[];
  stagedBytes: number;
  stagingAccountBytes: number;
}

export interface PlanInput {
  strategy: StrategyId;
  programId: PublicKey;
  payer: PublicKey;
  stage: PublicKey;
  pk: Uint8Array;
  msg: Uint8Array;
  sig: Uint8Array;
  /** Request a 256 KiB heap frame on the verify transaction (lattice schemes need more than 32 KiB). */
  bigHeap: boolean;
  /** Lamports for the staging account; defaults to the rent-exempt formula. */
  rent?: (bytes: number) => number | bigint;
}

type Blockhash = TransactionMessage['recentBlockhash'];
const DUMMY_BLOCKHASH = '11111111111111111111111111111111';
/** v1 budgets zero CU and zero loaded account data unless told otherwise, so both are always set. */
const SETUP_CU = 20_000;
const V1_LOADED_ACCOUNTS_BYTES = 1024 * 1024;

interface Compile {
  payer: PublicKey;
  ixs: TransactionInstruction[];
  v1: boolean;
  blockhash?: string;
  /** Present on verify / baseline transactions. */
  budget?: { cu: number; heap?: number };
}

/** Legacy messages carry limits as Compute Budget instructions; v1 messages carry them in the header config. */
function compileMessage(c: Compile): VersionedMessage {
  const recentBlockhash = (c.blockhash ?? DUMMY_BLOCKHASH) as Blockhash;
  if (c.v1) {
    return new TransactionMessage({ payerKey: c.payer, recentBlockhash, instructions: c.ixs }).compileToV1Message({
      computeUnitLimit: c.budget?.cu ?? SETUP_CU,
      loadedAccountsDataSizeLimit: V1_LOADED_ACCOUNTS_BYTES,
      ...(c.budget?.heap ? { heapSize: c.budget.heap } : {}),
    });
  }
  const instructions = c.budget ? [...computeBudgetIxs(c.budget.cu, c.budget.heap), ...c.ixs] : c.ixs;
  return new TransactionMessage({ payerKey: c.payer, recentBlockhash, instructions }).compileToLegacyMessage();
}

/** Serialized size with zeroed signatures. */
function messageTxSize(message: VersionedMessage): number {
  const n = message.header.numRequiredSignatures;
  return new VersionedTransaction(message, Array.from({ length: n }, () => new Uint8Array(64))).serialize().length;
}

/** Largest chunk such that a single-write transaction stays within the size limit. */
export function maxChunk(programId: PublicKey, payer: PublicKey, stage: PublicKey, v1 = false): number {
  // Probe with 200 bytes so the legacy instruction-data length prefix is already its 2-byte form (128..16383).
  const probe = messageTxSize(compileMessage({ payer, v1, ixs: [writeIx(programId, stage, 0, new Uint8Array(200))] }));
  return (v1 ? MAX_TX_SIZE_V1 : MAX_TX_SIZE) - (probe - 200);
}

export function planStrategy(p: PlanInput): Plan {
  const rent = p.rent ?? rentExempt;
  const v1 = p.strategy.endsWith('-v1');
  const kind = p.strategy.replace('-v1', '') as 'inline' | 'account-pk' | 'buffer';
  const limit = v1 ? MAX_TX_SIZE_V1 : MAX_TX_SIZE;
  const heap = p.bigHeap ? MAX_HEAP_BYTES : undefined;
  const steps: Step[] = [];
  const mk = (
    role: TxRole,
    oneTime: boolean,
    extraSigners: number,
    ixs: TransactionInstruction[],
    budgeted = false,
  ): Step => {
    const compile = (blockhash: string, cu: number) =>
      compileMessage({ payer: p.payer, ixs, v1, blockhash, budget: budgeted ? { cu, heap } : undefined });
    return { role, oneTime, extraSigners, compile, sizeBytes: messageTxSize(compile(DUMMY_BLOCKHASH, 1_400_000)) };
  };

  const staged = (data: Uint8Array) => {
    const chunk = maxChunk(p.programId, p.payer, p.stage, v1);
    const out: Step[] = [];
    for (let off = 0; off < data.length; off += chunk) {
      const part = data.subarray(off, Math.min(data.length, off + chunk));
      out.push(mk('write', kind === 'account-pk', 0, [writeIx(p.programId, p.stage, off, part)]));
    }
    return out;
  };
  const create = (space: number) =>
    mk('create', true, 1, [
      SystemProgram.createAccount({
        fromPubkey: p.payer,
        newAccountPubkey: p.stage,
        lamports: rent(space),
        space,
        programId: p.programId,
      }),
    ]);
  const close = () => mk('close', true, 0, [closeIx(p.programId, p.stage, p.payer)]);

  let verifyIx: TransactionInstruction;
  let stagingAccountBytes = 0;
  let stagedBytes = 0;

  if (kind === 'inline') {
    verifyIx = verifyInlineIx(p.programId, p.pk, p.msg, p.sig);
    stagedBytes = p.pk.length + p.msg.length + p.sig.length;
  } else if (kind === 'account-pk') {
    verifyIx = verifyPkAccountIx(p.programId, p.stage, p.msg, p.sig);
    stagedBytes = p.msg.length + p.sig.length;
    stagingAccountBytes = p.pk.length;
    steps.push(create(stagingAccountBytes), ...staged(p.pk));
  } else {
    verifyIx = verifyBufferIx(p.programId, p.stage);
    const all = new Uint8Array(p.pk.length + p.msg.length + p.sig.length);
    all.set(p.pk, 0);
    all.set(p.msg, p.pk.length);
    all.set(p.sig, p.pk.length + p.msg.length);
    stagedBytes = all.length;
    stagingAccountBytes = all.length;
    steps.push(create(stagingAccountBytes), ...staged(all));
  }

  const verify = mk('verify', false, 0, [verifyIx], true);
  const baseline = mk('noop-baseline', false, 0, [noopLike(verifyIx)], true);
  steps.push(verify, baseline);
  if (stagingAccountBytes > 0) steps.push(close());

  const tooBig = steps.find((s) => s.sizeBytes > limit);
  return {
    strategy: p.strategy,
    feasible: !tooBig,
    reason: tooBig ? `${tooBig.role} transaction is ${tooBig.sizeBytes} bytes, limit is ${limit}` : '',
    steps,
    stagedBytes,
    stagingAccountBytes,
  };
}

export const STRATEGIES: StrategyId[] = ['inline-v1', 'account-pk-v1', 'inline', 'account-pk', 'buffer'];
