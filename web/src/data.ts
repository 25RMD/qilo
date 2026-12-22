import { SCHEMES, type SchemeId, type SchemeInfo } from '@bench/schemes.ts';
import { baseFee, priorityFee, recommendedCuLimit } from '@bench/fees.ts';
import type { Results, SchemeResult, StrategyId, StrategyResult } from '@bench/types.ts';

export type Mode = 'live' | 'dry' | 'sample' | 'none';
export interface Loaded {
  mode: Mode;
  results: Results | null;
  programs: Record<string, string>;
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Hash-chain cost depends on the message, and one fixture can sit at the edge of the range. Where a range was
 * measured, show the median, and size the CU limit (which priority fees are charged on) for the maximum.
 * The range was measured once, with the buffer strategy; the same shift is applied to the others, whose
 * fixture figures differ from it by under 50 CU.
 */
function useMedians(r: Results): Results {
  for (const s of r.schemes) {
    const base = s.strategies.find((x) => x.id === 'buffer')?.verify?.netCu;
    if (!s.cuRange || base == null) continue;
    for (const st of s.strategies) {
      if (st.status !== 'ok' || st.verify?.netCu == null) continue;
      const delta = s.cuRange.median - base;
      st.verify.netCu += delta;
      if (st.verify.totalCu != null) st.verify.totalCu += delta;
      const tx = st.txs.find((t) => t.role === 'verify');
      if (tx?.computeUnits) tx.cuLimit = recommendedCuLimit(tx.computeUnits + s.cuRange.max - base);
    }
  }
  return r;
}

// Readings ship inside the script, so tables are there on the first paint instead of after two more requests.
const built = import.meta.glob(['../../results/results.json', '../../programs.json'], { eager: true, import: 'default' }) as Record<string, unknown>;
const builtIn: Loaded | null = built['../../results/results.json']
  ? { mode: 'live', results: useMedians(built['../../results/results.json'] as Results), programs: (built['../../programs.json'] ?? {}) as Record<string, string> } : null;

/** Hands the readings to `start`: at once when they are built in, otherwise after fetching them. */
export function withData(start: (d: Loaded) => void) {
  if (builtIn && !(import.meta.env.DEV && location.search.includes('sample'))) start(builtIn); else void load().then(start);
}

async function load(): Promise<Loaded> {
  const programs = (await getJson<Record<string, string>>('./programs.json')) ?? {};
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('sample')) {
    const { makeSample } = await import('./dev-sample.ts');
    const dry = await getJson<Results>('./results.dry.json');
    if (dry) return { mode: 'sample', results: makeSample(dry), programs };
  }
  const live = await getJson<Results>('./results.json');
  if (live) return { mode: 'live', results: useMedians(live), programs };
  const dry = await getJson<Results>('./results.dry.json');
  if (dry) return { mode: 'dry', results: dry, programs };
  return { mode: 'none', results: null, programs };
}

export const STRATEGY_LABEL: Record<StrategyId, string> = {
  'inline-v1': 'v1 inline',
  'account-pk-v1': 'v1, key in account',
  inline: 'Legacy inline',
  'account-pk': 'Legacy, key in account',
  buffer: 'Legacy, chunked buffer',
};

/** Series slot per scheme: entity-stable colour, independent of any filter. */
export const SLOT: Record<SchemeId, number> = { falcon512: 1, mldsa44: 2, wots16: 3, wots256: 4, xmss: 5 };

export type Pick = StrategyId | 'best';

export const feasible = (s: StrategyResult) => s.status !== 'tx_too_large' && s.totals !== null;

export function strategyFor(r: SchemeResult | undefined, pick: Pick): StrategyResult | undefined {
  if (!r) return undefined;
  if (pick !== 'best') return r.strategies.find((s) => s.id === pick);
  const ok = r.strategies.filter((s) => s.totals && (s.status === 'ok' || s.status === 'not_run'));
  ok.sort(
    (a, b) =>
      a.totals!.perVerify.transactions - b.totals!.perVerify.transactions ||
      a.totals!.perVerify.bytesOnWire - b.totals!.perVerify.bytesOnWire,
  );
  return ok[0] ?? r.strategies.find((s) => s.id === 'inline-v1');
}

export interface Row {
  info: SchemeInfo;
  result?: SchemeResult;
  strategy?: StrategyResult;
}

export function rows(data: Loaded, pick: Pick): Row[] {
  return SCHEMES.map((info) => {
    const result = data.results?.schemes.find((s) => s.id === info.id);
    return { info, result, strategy: strategyFor(result, pick) };
  });
}

/** Cost of one verification in lamports: base fees of every recurring tx + priority fee on the verify tx. */
export function feePerVerify(st: StrategyResult | undefined, microLamportsPerCu: number) {
  if (!st?.totals) return null;
  let lamports = st.totals.perVerify.baseFeeLamports;
  let partial = false;
  if (microLamportsPerCu > 0) {
    const v = st.txs.find((t) => t.role === 'verify');
    // A failed run's CU is what it burned before aborting, not the cost of verifying.
    if (st.status === 'ok' && v?.computeUnits) lamports += priorityFee(v.cuLimit ?? recommendedCuLimit(v.computeUnits), microLamportsPerCu);
    else partial = true; // CU not measured, priority fee unknown
  }
  return { lamports, partial };
}

export const baseFeeOf = baseFee;

export const fmt = (n: number) => n.toLocaleString('en-US');
export const sol = (lamports: number) => {
  const s = lamports / 1e9;
  return s >= 0.01 ? s.toFixed(4) : s.toPrecision(3);
};
