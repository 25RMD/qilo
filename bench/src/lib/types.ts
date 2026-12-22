import type { SchemeId } from './schemes.ts';

/**
 * How the public key, message and signature reach the verifier.
 *  inline     : pk + msg + sig all in one instruction. One transaction, if it fits.
 *  account-pk : pk lives in an account (set up once). Each verification sends msg + sig inline.
 *  buffer     : a reusable staging account is filled by chunked writes, then verified.
 * The -v1 variants use the v1 transaction format (SIMD-0385, 4,096 bytes); the others use legacy (1,232 bytes).
 */
export type StrategyId = 'inline-v1' | 'account-pk-v1' | 'inline' | 'account-pk' | 'buffer';

export type StrategyStatus =
  | 'ok'
  | 'tx_too_large' // cannot fit in the format's size limit, so the strategy is impossible
  | 'stack_exceeded' // the build needs a stack frame above 4,096 bytes and the run failed: says the crate cannot run, not what the scheme costs
  | 'cu_exceeded' // verify exceeded the 1.4M CU transaction cap
  | 'program_error' // program aborted (stack/heap fault, bad data, ...)
  | 'invalid_signature' // verification ran but returned false (a harness bug, not a cost result)
  | 'not_run'; // planned only (dry run), nothing measured on-chain

export type TxRole = 'create' | 'write' | 'verify' | 'noop-baseline' | 'close';

export interface TxMeasurement {
  role: TxRole;
  /** True for steps that happen once per key / staging account, not once per verification. */
  oneTime: boolean;
  /** Serialized size on the wire, signatures included. */
  sizeBytes: number;
  signers: number;
  computeUnits: number | null;
  cuLimit: number | null;
  feeLamports: number | null;
  /** Devnet transaction signature, when sent for real. */
  signature: string | null;
  error: string | null;
}

export interface StrategyResult {
  id: StrategyId;
  status: StrategyStatus;
  note: string;
  txs: TxMeasurement[];
  /** Verify tx compute units, and the same tx with a no-op program body. net = what the verification itself costs. */
  verify: { totalCu: number | null; baselineCu: number | null; netCu: number | null; cuLimit: number | null } | null;
  /** Bytes of pk/msg/sig that must be delivered to the program for one verification. */
  stagedBytes: number;
  /** Accounts the strategy needs to keep alive and their data size. */
  stagingAccountBytes: number;
  totals: {
    /** Recurring: transactions, wire bytes and base fees for each verification (writes + verify). */
    perVerify: { transactions: number; bytesOnWire: number; baseFeeLamports: number };
    /** One-time: creating the staging/pk account. Rent is refundable by closing the account. */
    setup: { transactions: number; baseFeeLamports: number; refundableRentLamports: number };
  } | null;
}

export interface SchemeResult {
  id: SchemeId;
  program: { programId: string; sizeBytes: number | null; deployRentLamports: number | null } | null;
  strategies: StrategyResult[];
  /** Net verify CU over several messages (npm run check). Hash-chain cost depends on the message. */
  cuRange?: { samples: number; min: number; median: number; max: number };
}

export interface Results {
  schemaVersion: 1;
  generatedAt: string;
  cluster: string;
  solanaCore: string | null;
  /** True when no on-chain measurement was made (dry run). */
  dryRun: boolean;
  /** Free-form notes for readers (toolchain versions, caveats). */
  notes: string[];
  schemes: SchemeResult[];
}

export interface Fixture {
  scheme: SchemeId;
  publicKey: string;
  message: string;
  signature: string;
  note: string;
}
