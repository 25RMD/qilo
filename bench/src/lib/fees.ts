/**
 * Solana fee model used by both the devnet runner and the dashboard calculator.
 * Everything here is arithmetic on protocol constants; CU numbers come from measurements.
 */
export const LAMPORTS_PER_SOL = 1_000_000_000;
/** Base fee per transaction signature. */
export const LAMPORTS_PER_SIGNATURE = 5_000;
/** Account overhead counted by rent. */
export const ACCOUNT_STORAGE_OVERHEAD = 128;
/**
 * Rent-exempt lamports per byte on mainnet and devnet since SIMD-0437-3 (checked by RPC, December 2026).
 * It was 6,960 before SIMD-0437, further cuts (1,322 then 696) are gated but not active, and a local
 * test validator still reports 6,960 because it activates the reset feature too.
 */
export const LAMPORTS_PER_BYTE_EXEMPT = 2_575;
/** Maximum serialized size of legacy and v0 transactions. */
export const MAX_TX_SIZE = 1_232;
/** Maximum serialized size of v1 transactions (SIMD-0385, active on mainnet and devnet). */
export const MAX_TX_SIZE_V1 = 4_096;
/** Maximum compute units per transaction. */
export const MAX_TX_CU = 1_400_000;
/** Default compute-unit limit per instruction when none is requested. */
export const DEFAULT_IX_CU = 200_000;
/** Max heap frame a transaction may request. */
export const MAX_HEAP_BYTES = 256 * 1024;

export const rentExempt = (dataBytes: number) =>
  (dataBytes + ACCOUNT_STORAGE_OVERHEAD) * LAMPORTS_PER_BYTE_EXEMPT;

/** Prioritisation fee = ceil(cuLimit * microLamportsPerCu / 1e6). Charged on the requested limit, not CU used. */
export const priorityFee = (cuLimit: number, microLamportsPerCu: number) =>
  Math.ceil((cuLimit * microLamportsPerCu) / 1_000_000);

export const baseFee = (signatures: number) => signatures * LAMPORTS_PER_SIGNATURE;

/** Recommended CU limit from a simulation: measured + 5% headroom, floor 1,000. */
export const recommendedCuLimit = (measured: number) => Math.min(MAX_TX_CU, Math.max(1_000, Math.ceil(measured * 1.05)));

export const lamportsToSol = (l: number) => l / LAMPORTS_PER_SOL;

/** Reference point: a native Ed25519 transfer costs one base-fee signature and ~150 CU of compute-budget overhead. */
export const ED25519_BASELINE = {
  signatureBytes: 64,
  publicKeyBytes: 32,
  transactions: 1,
  feeLamports: LAMPORTS_PER_SIGNATURE,
  computeUnits: 0,
} as const;
