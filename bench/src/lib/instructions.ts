/**
 * Instruction builders for the pq-program benchmark verifier.
 * The wire format here must match crates/pq-program/src/lib.rs.
 *
 *   [0] Write            : tag(1) | offset u32 LE | bytes...        accounts: [buffer (w)]
 *   [1] VerifyBuffer     : tag(1)                                   accounts: [buffer]       buffer = pk | msg(32) | sig
 *   [2] VerifyInline     : tag(1) | pk | msg(32) | sig              accounts: []
 *   [3] Noop             : tag(1) | anything                        accounts: any (baseline for CU / size overhead)
 *   [4] Close            : tag(1)                                   accounts: [buffer (w), destination (w)]
 *   [5] VerifyPkAccount  : tag(1) | msg(32) | sig                   accounts: [pk account]   account data = pk
 *
 * The program has no authority checks. It is a measurement tool, not a wallet.
 */
import { ComputeBudgetProgram, PublicKey, TransactionInstruction } from '@solana/web3.js';
import { concat, u32le } from './bytes.ts';

export const TAG = { Write: 0, VerifyBuffer: 1, VerifyInline: 2, Noop: 3, Close: 4, VerifyPkAccount: 5 } as const;

const ix = (programId: PublicKey, keys: TransactionInstruction['keys'], data: Uint8Array) =>
  new TransactionInstruction({ programId, keys, data: Buffer.from(data) });

export const writeIx = (programId: PublicKey, account: PublicKey, offset: number, bytes: Uint8Array) =>
  ix(
    programId,
    [{ pubkey: account, isSigner: false, isWritable: true }],
    concat(new Uint8Array([TAG.Write]), u32le(offset), bytes),
  );

export const verifyBufferIx = (programId: PublicKey, buffer: PublicKey) =>
  ix(programId, [{ pubkey: buffer, isSigner: false, isWritable: false }], new Uint8Array([TAG.VerifyBuffer]));

export const verifyInlineIx = (programId: PublicKey, pk: Uint8Array, msg: Uint8Array, sig: Uint8Array) =>
  ix(programId, [], concat(new Uint8Array([TAG.VerifyInline]), pk, msg, sig));

export const verifyPkAccountIx = (programId: PublicKey, pkAccount: PublicKey, msg: Uint8Array, sig: Uint8Array) =>
  ix(
    programId,
    [{ pubkey: pkAccount, isSigner: false, isWritable: false }],
    concat(new Uint8Array([TAG.VerifyPkAccount]), msg, sig),
  );

/** Same accounts and payload size as a verify instruction, but does nothing. */
export const noopLike = (verify: TransactionInstruction) =>
  new TransactionInstruction({
    programId: verify.programId,
    keys: verify.keys,
    data: Buffer.concat([Buffer.from([TAG.Noop]), verify.data.subarray(1)]),
  });

export const closeIx = (programId: PublicKey, account: PublicKey, destination: PublicKey) =>
  ix(
    programId,
    [
      { pubkey: account, isSigner: false, isWritable: true },
      { pubkey: destination, isSigner: false, isWritable: true },
    ],
    new Uint8Array([TAG.Close]),
  );

/** Compute budget instructions used for every verify transaction. Heap request is 256 KiB for the lattice schemes. */
export function computeBudgetIxs(cuLimit: number, heapBytes?: number): TransactionInstruction[] {
  const out = [ComputeBudgetProgram.setComputeUnitLimit({ units: cuLimit })];
  if (heapBytes) out.push(ComputeBudgetProgram.requestHeapFrame({ bytes: heapBytes }));
  return out;
}
