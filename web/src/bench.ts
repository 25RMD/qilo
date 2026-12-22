import './shell.ts';
import { SCHEMES, type SchemeId } from '@bench/schemes.ts';
const STRATEGIES: StrategyId[] = ['inline-v1', 'account-pk-v1', 'inline', 'account-pk', 'buffer'];
import { ED25519_BASELINE, MAX_TX_CU, MAX_TX_SIZE, MAX_TX_SIZE_V1 } from '@bench/fees.ts';
import type { SchemeResult, StrategyId, StrategyResult } from '@bench/types.ts';
import { barChart, type BarItem } from './charts.ts';
import {
  SLOT, STRATEGY_LABEL, feePerVerify, fmt, rows, sol, withData,
  type Loaded, type Pick,
} from './data.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const swatch = (id: SchemeId) => `<span class="sw" style="background:var(--series-${SLOT[id]})"></span>`;

/** Solana Explorer, for readings taken on the public test cluster. */
const explore = (kind: 'tx' | 'address', id: string | null | undefined, text: string) =>
  id && state.data.results?.cluster === 'devnet' ? `<a href="https://explorer.solana.com/${kind}/${esc(id)}?cluster=devnet" target="_blank" rel="noopener">${text}</a>` : text;
/** The reading above it is a median, so the link carries the total its own transaction shows. */
const proof = (st?: StrategyResult) => {
  const tx = st?.txs.find((t) => t.role === 'verify');
  return tx?.signature && tx.computeUnits && state.data.results?.cluster === 'devnet' ? `<div style="font-size:12px">${explore('tx', tx.signature, `one transaction: ${fmt(tx.computeUnits)}`)}</div>` : '';
};

const state = { data: null as unknown as Loaded, pick: 'inline-v1' as Pick, mu: 0, perDay: 100_000, usd: 0 };

/* ----------------------------- helpers ----------------------------- */
function statusCell(st: StrategyResult | undefined, dry: boolean): string {
  if (!st) return `<span class="muted">—</span>`;
  const big = Math.max(...st.txs.map((t) => t.sizeBytes));
  switch (st.status) {
    case 'ok': return `<span class="cell ok"><b>${st.totals!.perVerify.transactions}</b> tx</span>`;
    case 'not_run': return `<span class="cell ok">✓ <span>${st.totals!.perVerify.transactions} tx${dry ? ' · fits' : ''}</span></span>`;
    case 'tx_too_large': return `<span class="cell soft">${fmt(big)} B, use v1</span>`;
    case 'stack_exceeded': return `<span class="cell soft">compute next</span>`;
    case 'cu_exceeded': return `<span class="cell no">✗ <span>over 1.4M CU</span></span>`;
    case 'invalid_signature': return `<span class="cell wn">! <span>harness bug</span></span>`;
    default: return `<span class="cell no">✗ <span>program error</span></span>`;
  }
}

/** Spread across messages, shown under the fixture value. */
const range = (r?: SchemeResult) =>
  r?.cuRange ? `<div class="muted" style="font-size:12px">${fmt(r.cuRange.min)}–${fmt(r.cuRange.max)}</div>` : '';

/* ----------------------------- render ----------------------------- */
function renderBanner() {
  const { mode, results } = state.data;
  const el = $('banner');
  el.className = `banner ${mode}`;
  const when = results ? new Date(results.generatedAt).toLocaleString() : '';
  el.innerHTML = {
    live: `<b>Measured on ${esc(results?.cluster ?? '')}</b>Solana ${esc(results?.solanaCore ?? '?')} · ${esc(when)}. ${results?.cluster === 'devnet' ? 'Under each compute reading is a link to one of its transactions on Solana Explorer. The transaction shows total compute; the reading subtracts the empty twin.' : 'Real programs, real transactions. Devnet readings come next.'}`,
    dry: `<b>Offline plan — compute readings up next.</b> Sizes, transaction counts and base fees below are exact; compute figures appear once the benchmark has run on devnet.`,
    sample: `<b>SYNTHETIC SAMPLE (dev only).</b> Compute numbers are placeholders used to test the layout. They are not measurements.`,
    none: `<b>No results found.</b> Run <code>npm run bench -- --dry</code> in <code>bench/</code> to generate the offline plan, then reload.`,
  }[mode];
}

function renderSummary() {
  const dry = state.data.mode !== 'live' && state.data.mode !== 'sample';
  const rs = rows(state.data, state.pick);
  $('pick-hint').textContent =
    state.pick === 'best'
      ? 'Picks the route with the fewest transactions per verification. Compute moves by under 50 units between routes.'
      : 'v1 transactions hold 4,096 bytes; legacy ones hold 1,232. Compute moves by under 50 units between routes, and the headline medians come from the buffer route.';
  const body = rs
    .map(({ info, result, strategy: st }) => {
      const fee = feePerVerify(st, state.mu);
      const cu = st?.verify?.netCu;
      return `<tr>
        <td>${swatch(info.id)}<strong>${esc(info.name)}</strong><div class="muted" style="font-size:12px">${esc(info.basis)}</div></td>
        <td class="n">${fmt(info.publicKeyBytes)} B</td>
        <td class="n">${fmt(info.signatureBytes)} B</td>
        <td>${st ? esc(STRATEGY_LABEL[st.id]) : '—'}</td>
        <td class="n">${st?.totals ? st.totals.perVerify.transactions : '—'}</td>
        <td class="n">${st?.totals ? fmt(st.totals.perVerify.bytesOnWire) + ' B' : '—'}</td>
        <td class="n">${cu != null ? `${fmt(cu)}${range(result)}${proof(st)}` : `<span class="muted">${dry || st?.status === 'stack_exceeded' ? 'up next' : '—'}</span>`}</td>
        <td class="n">${fee ? `${fmt(fee.lamports)}${fee.partial ? '+' : ''} <span class="muted">lamports</span>` : '—'}</td>
        <td>${statusCell(st, dry)}</td></tr>`;
    })
    .join('');
  $('summary').innerHTML = `<table>
    <thead><tr><th>Scheme</th><th class="n">Public key</th><th class="n">Signature</th><th>Route</th><th class="n">Tx / verify</th><th class="n">Wire bytes</th><th class="n">Verify CU (net)</th><th class="n">Fee / verify</th><th>Delivery</th></tr></thead>
    <tbody>${body}</tbody></table>`;
}

function renderCharts() {
  const rs = rows(state.data, state.pick);
  const dry = state.data.mode === 'dry' || state.data.mode === 'none';
  const items = (f: (r: (typeof rs)[number]) => { value: number | null; display: string; tip: string }, missing: (r: (typeof rs)[number]) => string): BarItem[] =>
    rs.map((r) => {
      const v = r.strategy?.totals ? f(r) : { value: null, display: '', tip: '' };
      const reason = missing(r);
      return {
        id: r.info.id, label: r.info.name, slot: SLOT[r.info.id], value: v.value, display: v.display, missing: reason,
        tip: v.value === null ? `<b>${esc(r.info.name)}</b>${esc(reason)}` : v.tip,
      };
    });
  const noFit = (r: (typeof rs)[number]) => (r.strategy ? 'too big for one transaction' : 'no data');

  barChart($('c-bytes'), {
    title: 'Bytes delivered per verification', unit: 'bytes', sub: 'Key, message and signature data the program must receive.',
    refs: [{ value: MAX_TX_SIZE, label: 'legacy limit 1,232' }, { value: MAX_TX_SIZE_V1, label: 'v1 limit 4,096' }],
    items: items(
      (r) => ({ value: r.strategy!.stagedBytes, display: `${fmt(r.strategy!.stagedBytes)} B`, tip: `<b>${esc(r.info.name)}</b>${fmt(r.strategy!.stagedBytes)} B via ${esc(STRATEGY_LABEL[r.strategy!.id])}` }),
      noFit,
    ),
  });

  barChart($('c-tx'), {
    title: 'Transactions per verification', unit: 'transactions', sub: 'Chunked writes plus the verify transaction (one-time setup excluded).',
    items: items(
      (r) => {
        const t = r.strategy!.totals!.perVerify;
        return { value: t.transactions, display: `${t.transactions}`, tip: `<b>${esc(r.info.name)}</b>${t.transactions} tx · ${fmt(t.bytesOnWire)} B on the wire` };
      },
      noFit,
    ),
  });

  barChart($('c-cu'), {
    title: 'Verification compute (net CU)', unit: 'compute units', sub: 'Verify transaction minus an identical no-op transaction.',
    refs: [{ value: MAX_TX_CU, label: '1.4M tx cap' }, { value: 200_000, label: '200K default' }],
    items: rs.map((r) => {
      const st = r.strategy;
      const net = st?.verify?.netCu;
      const failed = st && ['cu_exceeded', 'program_error', 'stack_exceeded'].includes(st.status);
      return {
        id: r.info.id, label: r.info.name, slot: SLOT[r.info.id], value: net ?? null,
        display: net != null ? fmt(net) : '',
        missing: failed ? ({ cu_exceeded: 'exceeded the 1.4M cap', stack_exceeded: 'reading up next' } as Record<string, string>)[st!.status] ?? 'program error' : !st?.totals ? 'does not fit' : dry ? 'not measured yet' : 'no data',
        tip: net != null ? `<b>${esc(r.info.name)}</b>${fmt(net)} CU net · ${fmt(st!.verify!.totalCu ?? 0)} total${r.result?.cuRange ? `<br>${fmt(r.result.cuRange.min)}–${fmt(r.result.cuRange.max)} across ${r.result.cuRange.samples} messages` : ''}` : `<b>${esc(r.info.name)}</b>${st?.status === 'stack_exceeded' ? 'Compact verifier in progress. Byte reading is final.' : esc(st?.note || 'Reading up next')}`,
      };
    }),
  });

  barChart($('c-fee'), {
    title: 'Fee per verification (lamports)', unit: 'lamports', sub: state.mu ? `Base fees + ${fmt(state.mu)} µ-lamports/CU on the verify tx.` : 'Base fees only (5,000 lamports per signature).',
    refs: [{ value: ED25519_BASELINE.feeLamports, label: 'Ed25519: 5,000' }],
    items: items(
      (r) => {
        const f = feePerVerify(r.strategy, state.mu)!;
        return { value: f.lamports, display: `${fmt(f.lamports)}${f.partial ? '+' : ''}`, tip: `<b>${esc(r.info.name)}</b>${fmt(f.lamports)} lamports (${sol(f.lamports)} SOL)${f.partial ? '<br>base fee shown; priority fee joins with the compute reading' : ''}` };
      },
      noFit,
    ),
  });
}

function renderMatrix() {
  const dry = state.data.mode === 'dry';
  const ids = STRATEGIES;
  const body = rows(state.data, 'best')
    .map(({ info, result }) => `<tr><td>${swatch(info.id)}<strong>${esc(info.name)}</strong></td>${ids
      .map((id) => `<td>${statusCell(result?.strategies.find((s) => s.id === id), dry)}</td>`)
      .join('')}</tr>`)
    .join('');
  $('matrix').innerHTML = `<table><thead><tr><th>Scheme</th>${ids.map((i) => `<th>${STRATEGY_LABEL[i]}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;

  const one = rows(state.data, 'best')
    .map(({ info, result }) => {
      const st = result?.strategies.find((s) => s.id === 'buffer');
      const p = result?.program;
      return `<tr><td>${swatch(info.id)}<strong>${esc(info.name)}</strong></td>
        <td class="n">${p?.sizeBytes ? explore('address', p.programId, fmt(p.sizeBytes) + ' B') : '<span class="muted">not built</span>'}</td>
        <td class="n">${p?.deployRentLamports ? sol(p.deployRentLamports) + ' SOL' : '—'}</td>
        <td class="n">${st?.totals ? fmt(st.stagingAccountBytes) + ' B' : '—'}</td>
        <td class="n">${st?.totals ? sol(st.totals.setup.refundableRentLamports) + ' SOL' : '—'}</td></tr>`;
    })
    .join('');
  $('onetime').innerHTML = `<table><thead><tr><th>Scheme</th><th class="n">Verifier program</th><th class="n">Deploy rent</th><th class="n">Staging account</th><th class="n">Staging rent (refundable)</th></tr></thead><tbody>${one}</tbody></table>`;
}

function renderCalc() {
  const rs = rows(state.data, state.pick);
  const base = ED25519_BASELINE.feeLamports * state.perDay;
  const usd = (l: number) => (state.usd ? ` <span class="muted">· $${((l / 1e9) * state.usd).toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>` : '');
  const line = (name: string, sw: string, lam: number | null, mult: string, note = '') =>
    `<tr><td>${sw}<strong>${name}</strong></td><td class="n">${lam === null ? '—' : fmt(lam)}</td><td class="n">${lam === null ? '<span class="muted">does not fit</span>' : sol(lam) + ' SOL' + usd(lam)}</td><td class="n">${lam === null ? '—' : sol(lam * 365) + ' SOL'}</td><td class="n">${mult}</td><td>${note}</td></tr>`;
  const body = rs
    .map(({ info, strategy: st }) => {
      const f = feePerVerify(st, state.mu);
      const lam = f ? f.lamports * state.perDay : null;
      return line(esc(info.name), swatch(info.id), lam, lam === null ? '—' : `${f!.partial ? '≥ ' : ''}${(lam / base).toFixed(1)}×`, f?.partial ? '<span class="soft">base fee shown, compute reading next</span>' : '');
    })
    .join('');
  $('calc-out').innerHTML = `<table><thead><tr><th>Scheme</th><th class="n">Lamports / day</th><th class="n">Per day</th><th class="n">Per year</th><th class="n">vs Ed25519</th><th></th></tr></thead><tbody>
    ${line('Ed25519 (native)', '<span class="sw" style="background:var(--text-secondary)"></span>', base, '1.0×')}${body}</tbody></table>`;
}

/* ----------------------------- wiring ----------------------------- */
function renderAll() {
  renderBanner();
  renderSummary();
  renderCharts();
  renderMatrix();
  renderCalc();
}

withData((data) => {
  state.data = data;
  $<HTMLSelectElement>('pick').addEventListener('change', (e) => { state.pick = (e.target as HTMLSelectElement).value as Pick; renderAll(); });
  $<HTMLInputElement>('mu').addEventListener('input', (e) => { state.mu = Math.max(0, Number((e.target as HTMLInputElement).value) || 0); renderAll(); });
  $<HTMLInputElement>('perday').addEventListener('input', (e) => { state.perDay = Math.max(1, Number((e.target as HTMLInputElement).value) || 1); renderCalc(); });
  $<HTMLInputElement>('usd').addEventListener('input', (e) => { state.usd = Math.max(0, Number((e.target as HTMLInputElement).value) || 0); renderCalc(); });
  renderAll();
});
