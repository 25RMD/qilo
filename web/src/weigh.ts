import './polyfill.ts';
import { reduced } from './shell.ts';
import { PublicKey } from '@solana/web3.js';
import { SCHEMES, type SchemeId } from '@bench/schemes.ts';
import { signWith, verifyOffchain } from '@bench/signers.ts';
import { STRATEGIES, planStrategy } from '@bench/planner.ts';
import { fromHex, toHex } from '@bench/bytes.ts';
import { MAX_TX_SIZE, MAX_TX_SIZE_V1, baseFee, rentExempt } from '@bench/fees.ts';
import type { Fixture, SchemeResult } from '@bench/types.ts';
import { STRATEGY_LABEL, fmt, sol, withData, type Loaded } from './data.ts';
import { DEFAULT, createStage } from './stage/stage.ts';
import { loadLight } from './stage/light.ts';
import { createPlay } from './stage/play.ts';
import { cue, setWorld, stirred } from './sound.ts';
import { createReading } from './stage/reading.ts';
import { WORLDS } from './stage/worlds.ts';
import { digitsOf } from './weave.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const state = { data: null as unknown as Loaded };
const range = (r?: SchemeResult) => r?.cuRange ? `<div class="muted">${fmt(r.cuRange.min)} to ${fmt(r.cuRange.max)}</div>` : '';

/* ----------------------------- the sculpture follows the form ----------------------------- */
const cv = $<HTMLCanvasElement>('w-set'), box = $('w-stage');
const reading = createReading(cv), play = createPlay(cv, box, reduced);
play.onBurst = () => cue('burst');
let then = 0, light: Awaited<ReturnType<typeof loadLight>>;
let stage: ReturnType<typeof createStage> | null = null, idx = 2, at = 0, spin = 0.4;
function world(i: number) {
  idx = i; at = performance.now(); setWorld(i); cue('build', i);
  const w = WORLDS[i]!, r = document.documentElement.style;
  r.setProperty('--p-wall', w.wall); r.setProperty('--p-floor', w.floor); r.setProperty('--p-ink', w.ink);
}
const cam = () => ({ ...DEFAULT.cam, z: Math.max(8.6, 3.5 / (0.536 * (box.clientWidth / box.clientHeight))), ty: 0.95 });
function size() {
  if (!stage) return;
  const W = box.clientWidth, H = box.clientHeight;
  stage.resize(W, H, Math.min(devicePixelRatio, 1.5)); reading.place(stage, cam(), W, H);
}
function mount(text: string) {
  stage?.dispose();
  stage = createStage(cv, { digits: digitsOf(text), shadow: 1024, live: true, light });
  size();
}
function loop(now: number) {
  requestAnimationFrame(loop);
  const r = box.getBoundingClientRect();
  if (!stage || r.bottom < 0 || r.top > innerHeight) return;
  const k = reduced ? 1 : Math.min(1, (now - at) / 1500);
  const sec = Math.min(0.1, (now - then) / 1000); then = now;
  spin += play.tick(stage, sec) + (reduced || play.held ? 0 : 0.3 * sec); stirred(play.energy);
  const read = 1 - Math.pow(1 - k, 3);
  stage.render({ ...DEFAULT, i: idx, mode: 'bytes', spin, build: 1 - Math.pow(1 - k, 4), reading: read, cam: cam() });
  reading.show(WORLDS[idx]!, read, true);
}
addEventListener('resize', size);

/* ----------------------------- demo ----------------------------- */
function initDemo() {
  const sel = $<HTMLSelectElement>('d-scheme');
  sel.innerHTML = SCHEMES.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  sel.value = 'wots16';
  const msgEl = $<HTMLInputElement>('d-msg');
  sel.addEventListener('change', () => {
    msgEl.disabled = sel.value === 'xmss';
    if (sel.value === 'xmss') msgEl.title = 'XMSS signatures are single-use per leaf; this demo replays a pre-generated fixture.';
  });
  $('d-run').addEventListener('click', async () => {
    const out = $('d-out');
    const id = sel.value as SchemeId;
    const info = SCHEMES.find((s) => s.id === id)!;
    world(WORLDS.findIndex((w) => w.id === id));
    if (id === 'wots16' && stage) { try { mount(msgEl.value); } catch { /* the sculpture is optional */ } }
    await new Promise((r) => setTimeout(r, 20));
    try {
      let pk: Uint8Array, msg: Uint8Array, sig: Uint8Array, signMs = 0, verifyMs = 0, note = '';
      if (id === 'xmss') {
        const fx = (await (await fetch('./fixtures/xmss.json')).json()) as Fixture;
        pk = fromHex(fx.publicKey); msg = fromHex(fx.message); sig = fromHex(fx.signature);
        note = 'XMSS grows a tree of 1,024 single-use leaves, so this page replays one prepared signature from our open fixtures.';
      } else {
        msg = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(msgEl.value)));
        const t0 = performance.now();
        const s = signWith(id, msg);
        signMs = performance.now() - t0;
        const t1 = performance.now();
        if (!verifyOffchain(id, s)) throw new Error('off-chain verification failed');
        verifyMs = performance.now() - t1;
        pk = s.publicKey; sig = s.signature;
        if (id === 'falcon512') note = 'This page signs with round-3 Falcon; the bench measures the FN-DSA draft. Both share the same key and signature sizes.';
      }
      const k = (n: number) => new PublicKey(new Uint8Array(32).fill(n));
      const plans = STRATEGIES.map((strategy) => ({
        strategy,
        plan: planStrategy({ strategy, programId: k(1), payer: k(2), stage: k(3), pk, msg, sig, bigHeap: id === 'falcon512' || id === 'mldsa44' }),
      }));
      const prog = state.data.results?.schemes.find((s) => s.id === id);
      const rowsHtml = plans.map(({ strategy, plan }) => {
        const per = plan.steps.filter((s) => !s.oneTime && s.role !== 'noop-baseline');
        const fee = per.reduce((a, s) => a + baseFee(1 + s.extraSigners), 0);
        const m = prog?.strategies.find((s) => s.id === strategy);
        const cu = m?.verify?.netCu;
        return `<tr><td>${esc(STRATEGY_LABEL[strategy])}</td>
          <td>${plan.feasible ? '<span class="cell ok">fits</span>' : '<span class="cell soft">use v1</span>'}</td>
          <td class="n">${plan.feasible ? per.length : '—'}</td>
          <td class="n">${plan.feasible ? fmt(per.reduce((a, s) => a + s.sizeBytes, 0)) + ' B' : '—'}</td>
          <td class="n">${plan.feasible ? fmt(fee) + ' lamports' : '—'}</td>
          <td class="n">${plan.stagingAccountBytes ? sol(rentExempt(plan.stagingAccountBytes)) + ' SOL' : '—'}</td>
          <td class="n">${cu != null ? `${fmt(cu)}${range(prog)}` : '<span class="muted">up next</span>'}</td></tr>`;
      }).join('');
      out.innerHTML = `
        <div class="kv">
          <div><span>Public key</span><strong>${fmt(pk.length)} B</strong></div>
          <div><span>Signature</span><strong>${fmt(sig.length)} B</strong></div>
          ${id === 'xmss' ? '' : `<div><span>Sign (browser)</span><strong>${signMs.toFixed(0)} ms</strong></div><div><span>Verify (browser)</span><strong>${verifyMs.toFixed(0)} ms</strong></div>`}
          <div><span>Limit, legacy / v1</span><strong>${fmt(MAX_TX_SIZE)} / ${fmt(MAX_TX_SIZE_V1)} B</strong></div>
        </div>
        ${note ? `<p class="muted narrow">${esc(note)}</p>` : ''}
        <div class="tablewrap"><table><thead><tr><th>Route for ${esc(info.name)}</th><th>Delivery</th><th class="n">Tx / verify</th><th class="n">Wire bytes</th><th class="n">Base fee</th><th class="n">Account rent</th><th class="n">Verify CU (net)</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
        <details class="tv"><summary>Signature bytes (hex)</summary><pre>${toHex(sig)}</pre></details>
        <p class="muted narrow">Run it on a cluster yourself: <code>npm run bench -- ${id}</code> in <code>bench/</code>.</p>`;
    } catch (e) {
      out.innerHTML = `<p class="no">Failed: ${esc((e as Error).message)}</p>`;
    }
  });
}


world(2);
withData(async (data) => {
  state.data = data;
  [light] = await Promise.all([loadLight(), document.fonts.load('800 100px "Anybody Variable"')]);
  try { mount($<HTMLInputElement>('d-msg').value); requestAnimationFrame(loop); } catch { cv.hidden = true; }
  initDemo();
  $('d-run').click();
});
