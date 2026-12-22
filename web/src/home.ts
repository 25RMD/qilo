import { gsap } from 'gsap';
import { fitWord, reduced, scroller, watch } from './shell.ts';
import { CU_CAP, TX_LIMIT, WORLDS, fmt } from './stage/worlds.ts';
import { DEFAULT, type StageState } from './stage/state.ts';
import type { Stage } from './stage/stage.ts';
import { createPlay } from './stage/play.ts';
import { createReading } from './stage/reading.ts';
import { arriving, finish, progress, rolling } from './splash.ts';
import { cue, setWorld, stirred } from './sound.ts';
import { digitsOf, drawWeave, saveCanvas, weaveNote, weaver, worldFor } from './weave.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/* ------------------------------------------------------------ hero */
const worlds = $('worlds'), stageEl = $('stage'), back = $('back'), cv = $<HTMLCanvasElement>('set');
const nav = document.querySelector<HTMLElement>('.nav')!;
nav.classList.add('on-stage');
$('picker').innerHTML = WORLDS.map((w, i) => `<button type="button" data-i="${i}" aria-label="${w.name}" aria-pressed="false"><img src="./stills/${w.id}-chip.webp" alt="" width="200" height="232"></button>`).join('');

const reading = createReading(cv);
cv.style.visibility = 'hidden'; // the warm-up frame stays private; enter() shows the set

let ratio = 2, slow = 0, pace = 16, ready = false, cur = -1, stage: Stage | null = null, spin = 0.5, visible = true;
let swing = 0;
const st: StageState = { ...DEFAULT, time: 0, twist: 0, lean: { x: 0, z: 0 }, cam: { ...DEFAULT.cam }, build: 0, reading: 0, drop: 1, press: 0 };
const play = createPlay(cv, stageEl, reduced);
play.onBurst = () => cue('burst');
let act: gsap.core.Timeline | null = null; // whichever move the scale is playing

function paintLayer(i: number) {
  const w = WORLDS[i]!, l = document.createElement('div');
  l.className = back.childElementCount ? 'layer top' : 'layer';
  l.style.background = w.wall;
  l.innerHTML = `<i style="background:${w.floor}"></i><b style="color:${w.big}">${w.word}</b>`;
  back.append(l);
  fitWord(l.querySelector('b')!, stageEl.clientWidth * 0.95);
  // once the flood has covered the stage, everything beneath it can go
  setTimeout(() => { while (l.previousSibling) l.previousSibling.remove(); }, 900);
}
function go(i: number) {
  if (i === cur) return;
  const first = cur < 0, w = WORLDS[i]!;
  cur = i; setWorld(i);
  for (const el of [stageEl, nav]) {
    el.style.setProperty('--w-ink', w.ink); el.style.setProperty('--w-on', w.id === 'xmss' ? w.on : '#fff'); el.style.setProperty('--w-chip', w.big);
  }
  $('m-name').textContent = w.name; $('m-text').textContent = w.made; $('s-sig').textContent = fmt(w.sig);
  const share = w.cu ? w.cu / CU_CAP : w.tx / TX_LIMIT;
  $('s-pct').textContent = `${Math.round(share * 100)}%`;
  $('s-note').textContent = w.cu ? "of one transaction's compute" : "of one transaction's bytes";
  $('s-arc').style.strokeDashoffset = String(240 * (1 - share));
  document.querySelectorAll('#picker button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  if (first) { st.i = i; paintLayer(i); return; }
  act?.kill();
  if (reduced) { Object.assign(st, { i, build: 1, drop: 1, press: 0, reading: 1 }); paintLayer(i); cue('read', i); return; }
  // lift the old one away from wherever it is, drop the new one, let the pan settle, count the reading up
  act = gsap.timeline()
    .to(st, { drop: 0, reading: 0, press: 0, build: 1, duration: 0.3, ease: 'power3.in' })
    .call(paintLayer, [i], 0.21)
    .set(st, { i }, 0.3)
    .to(st, { drop: 1, duration: 0.42, ease: 'power2.in' }, 0.3)
    .fromTo(st, { press: 0.16 }, { press: 0, duration: 1.1, ease: 'elastic.out(1, 0.28)', immediateRender: false }, 0.72)
    .to(st, { reading: 1, duration: 0.9, ease: 'power4.out' }, 0.72)
    .call(cue, ['lift'], 0).call(cue, ['land'], 0.72).call(cue, ['read', i], 1.45);
}
/** First visit: the sculpture assembles itself on the scale. */
function enter() {
  act?.kill();
  Object.assign(st, { i: cur, drop: 1, press: 0, build: reduced ? 1 : 0, reading: reduced ? 1 : 0 });
  if (!reduced) act = gsap.timeline().call(cue, ['build']).to(st, { build: 1, duration: 1.9, ease: 'power3.out' }).to(st, { reading: 1, duration: 1.35, ease: 'power3.out' }, 0.55).call(cue, ['read', cur], 1.7);
  stage?.render({ ...st, spin }); cv.style.visibility = '';
  gsap.ticker.add(frame);
  if (reduced || !arriving || !document.getElementById('splash')) return; // also when the splash already handed over
  // the camera comes through the mark: the set rushes up and settles, then the words take their places
  gsap.fromTo(stageEl, { '--push': 0.34 }, { '--push': 1, duration: 1.75, ease: 'power3.out', onComplete: () => stageEl.style.removeProperty('--push') });
  gsap.from(stageEl.querySelectorAll('.nav, .copy h1, .copy p, .spec > *, .made'), { autoAlpha: 0, y: 26, duration: 0.9, ease: 'power3.out', stagger: 0.07, delay: 0.75, clearProps: 'all' });
  gsap.from('#picker img', { autoAlpha: 0, y: 34, scale: 0.6, duration: 0.8, ease: 'back.out(1.6)', stagger: 0.06, delay: 1.05, clearProps: 'all' });
}
function size() {
  const W = stageEl.clientWidth, H = stageEl.clientHeight;
  back.querySelectorAll<HTMLElement>('b').forEach((b) => fitWord(b, W * 0.95));
  if (!stage) return;
  const a = W / H, tan = Math.tan((15 * Math.PI) / 180);
  stage.resize(W, H, Math.min(devicePixelRatio, ratio));
  // keep the whole scale in frame on narrow screens, and seat it at a fixed height above the bottom edge
  let z = Math.max(9.9, (W > 760 && a < 1 ? 5.6 : 3.55) / (2 * tan * a)), seat = a < 0.8 ? 0.315 : 0.175;
  if (W <= 760) { // stacked layout: the set lives between the headline and the figures, however short the window
    const top = stageEl.getBoundingClientRect().top, from = stageEl.querySelector('.copy')!.getBoundingClientRect().bottom - top, to = stageEl.querySelector('.spec')!.getBoundingClientRect().top - top;
    z = Math.max(z, (3.5 * H) / Math.max(120, to - from - 16) / (2 * tan));
    seat = Math.max(seat, (H - to + 12) / H + 0.42 / (2 * z * tan));
  }
  const vh = 2 * z * tan;
  st.cam = { x: 0, y: 1.9, z, tx: 0, ty: -0.62 + vh * (0.5 - seat), fov: 30 };
  reading.place(stage, st.cam, W, H);
}
/** Sharp by default. While this machine misses 60 frames a second the 3D gets a little less dense, one small step at a time. */
const DENSITY = [2, 1.7, 1.45, 1.2, 1];
function tune(delta: number) {
  if (delta > 200 || play.energy > 0.02) return; // the tab was away, or parts are flying: that passes
  const now = Math.min(devicePixelRatio, ratio), next = DENSITY.find((d) => d < now - 0.01);
  pace += (Math.min(delta, 50) - pace) * 0.06;
  slow = pace > (next && next < 1.2 ? 29 : 20.5) ? slow + 1 : 0; // the softest step is for real trouble only
  if (slow < 45 || !next || (!ready && next < 1.7)) return; // other sculptures loading in the background slow things for a moment
  slow = 0; pace = 16; ratio = next; size();
}
function frame(_time: number, delta: number) {
  if (!stage || !visible) return;
  tune(delta);
  const sec = Math.min(0.1, delta / 1000), turned = play.tick(stage, sec) + (reduced || play.held ? 0 : 0.25 * sec);
  spin += turned;
  st.spin = spin + (1 - st.drop) * 1.4;
  if (!reduced) {
    st.time = (st.time ?? 0) + sec;
    // the top trails behind a turn and swings past when it stops; the whole thing leans a little toward the pointer
    const n = Math.ceil(sec / 0.017), h = sec / n, pull = clamp((turned / sec - 0.25) * 0.09, -0.55, 0.55), ease = 1 - Math.exp(-sec * 3.5);
    for (let k = 0; k < n; k++) { swing += ((pull - st.twist!) * 95 - swing * 5.5) * h; st.twist! += swing * h; }
    st.lean!.x += ((play.over ? -play.y * 0.03 : 0) - st.lean!.x) * ease; st.lean!.z += ((play.over ? -play.x * 0.04 : 0) - st.lean!.z) * ease;
  }
  // parts in the air weigh nothing: a real scatter lightens the reading until they land
  stirred(play.energy);
  const air = Math.min(0.9, Math.max(0, play.energy - 0.22) * 1.8);
  stage.render(air ? { ...st, press: st.press - air * 0.05 } : st);
  reading.show(WORLDS[st.i]!, st.reading * (1 - air));
}
let track = { top: 0, len: 1 }, moved = 0; // measured on resize, so scrolling never has to ask for layout
const measure = () => { track = { top: worlds.getBoundingClientRect().top + scrollY, len: Math.max(1, worlds.offsetHeight - innerHeight) }; };
measure(); addEventListener('resize', measure);
const spot = () => Math.round(clamp((scrollY - track.top) / track.len) * 4);
addEventListener('scroll', () => { moved = performance.now(); if (!reduced) go(spot()); }, { passive: true });
$('picker').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b) return;
  const i = Number(b.dataset.i);
  if (reduced) go(i);
  else scroller?.scrollTo(worlds.offsetTop + ((worlds.offsetHeight - innerHeight) * i) / 4, { immediate: Math.abs(i - cur) > 1, duration: 1 });
});
new IntersectionObserver(([e]) => (visible = e!.isIntersecting)).observe(stageEl);
addEventListener('resize', size);

/** Waits for a moment without scrolling, then for the browser to be idle. */
const quiet = async () => {
  while (performance.now() - moved < 250) await new Promise((r) => setTimeout(r, 120));
  await new Promise<void>((r) => ('requestIdleCallback' in window ? requestIdleCallback(() => r(), { timeout: 1000 }) : setTimeout(r, 60)));
};
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
(async () => {
  await rolling;
  await Promise.all([document.fonts.load('900 100px "Anybody Variable"'), document.fonts.load('600 16px "Instrument Sans Variable"')]);
  progress(25);
  go(reduced ? 0 : spot());
  stageEl.append(nav); // the nav rides along with the pinned stage
  try {
    const [{ createStage }, light] = await Promise.all([import('./stage/stage.ts'), import('./stage/light.ts').then((m) => m.loadLight())]); // three.js arrives as its own file
    progress(55); await nextFrame();
    stage = createStage(cv, { digits: digitsOf('Qilo'), shadow: 1024, live: true, light });
    size();
    await stage.warm(cur); progress(80);
    stage.render({ ...st, i: cur, build: 1, reading: 1 }); // the first frame does the slow work behind the splash
    await Promise.all([...document.querySelectorAll<HTMLImageElement>('#picker img')].map((im) => im.decode().catch(() => undefined)));
    await stage.settled(); performance.mark('set ready'); progress(92);
    await finish();
    enter();
    await new Promise((r) => setTimeout(r, 2600));
    // The rest get ready while the page is at rest: compiled, then drawn once out of sight (the frame that follows in the same task is the one shown).
    for (let k = 0; k < 5; k++) if (k !== st.i) { await stage.warm(k); await quiet(); const now = { ...st }; stage.render({ ...now, i: k, build: 1, drop: 1 }); stage.render(now); await stage.settled(); }
    ready = true;
  } catch { // the still stands in where WebGL is unavailable
    cv.hidden = true;
    const im = new Image(); im.alt = '';
    im.style.cssText = 'position:absolute;inset:8% 0 0;margin:auto;height:88%;object-fit:contain';
    cv.after(im);
    const set = () => (im.src = `./stills/${WORLDS[cur]!.id}-cut.webp`);
    set(); addEventListener('scroll', set, { passive: true });
    await finish();
  }
})();

/* ------------------------------------------------------------ 4,096 bytes */
{
  const c = $<HTMLCanvasElement>('dots'), g = c.getContext('2d')!, tabs = $('tx-tabs'), sec = $('tx');
  tabs.innerHTML = WORLDS.map((w, i) => `<button type="button" data-i="${i}">${w.name}</button>`).join('');
  let i = 0, start = 0, from: string[] = [], to: string[] = [], auto = !reduced, near = false, raf = 0, timer = 0;
  const cols = () => (innerWidth < 760 ? 64 : 128);
  const SIG = ['#d42c00', '#0a3fae', '#0c8a50', '#d4004f', '#ffe45c'];
  // The dots live in one block of pixels. Each frame stamps the few that changed into it and hands over just those rows.
  const STEPS = 10, sheet = document.createElement('canvas'), sg = sheet.getContext('2d', { willReadFrequently: true })!;
  let rows = new Map<string, number>(), cell = 0, last = new Int32Array(TX_LIMIT), done = new Uint8Array(TX_LIMIT), ink = new Uint32Array(0), img = g.createImageData(1, 1), px = new Uint32Array(1);
  /** The stamps: one row per colour, one column per size. */
  const stamp = () => {
    const s = c.width / cols(), floor = WORLDS[i]!.floor;
    cell = Math.floor(s); rows = new Map([...new Set([floor, ...from, ...to])].map((col, k) => [col, k]));
    sheet.width = cell * (STEPS + 1); sheet.height = cell * rows.size;
    for (const [col, y] of rows) for (let q = 0; q <= STEPS; q++) {
      const r = s * (0.36 - 0.26 * (q / STEPS)) * (col === floor ? 0.6 : 1.15);
      sg.fillStyle = col; sg.beginPath(); sg.arc((q + 0.5) * cell, (y + 0.5) * cell, r, 0, 6.3); sg.fill();
    }
    ink = new Uint32Array(sg.getImageData(0, 0, sheet.width, sheet.height).data.buffer);
    if (img.width !== c.width || img.height !== c.height) { img = g.createImageData(c.width, c.height); px = new Uint32Array(img.data.buffer); }
    last.fill(-1); done.fill(0);
  };
  const draw = (now: number) => {
    const n = cols(), s = c.width / n, t = (now - start) / 1000, W = c.width, SW = sheet.width, floor = WORLDS[i]!.floor;
    let busy = false, lo = c.height, hi = 0;
    for (let b = 0; b < TX_LIMIT; b++) {
      if (done[b]) continue;
      const k = reduced ? 1 : clamp((t - (b / TX_LIMIT) * 0.85) / 0.35);
      if (k < 1) busy = true; else done[b] = 1;
      const at = rows.get((k > 0.5 ? to[b] : from[b]) ?? floor)! * cell * SW + Math.round(Math.sin(k * Math.PI) * STEPS) * cell;
      if (last[b] === at) continue; // looks the same as it did a frame ago
      last[b] = at;
      const x = Math.round((b % n) * s), y = Math.round(Math.floor(b / n) * s), h = Math.min(cell, c.height - y);
      for (let v = 0; v < h; v++) for (let u = 0, q = at + v * SW, z = (y + v) * W + x; u < cell; u++) px[z + u] = ink[q + u]!;
      lo = Math.min(lo, y); hi = Math.max(hi, y + cell);
    }
    if (hi > lo) g.putImageData(img, 0, 0, 0, lo, W, hi - lo);
    raf = busy ? requestAnimationFrame(draw) : 0;
  };
  const restart = () => { if (!near) return; stamp(); start = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };
  const fit = () => {
    const n = cols();
    // one canvas pixel per screen pixel, so the dots stay crisp at any density
    c.width = Math.round(c.clientWidth * Math.min(devicePixelRatio, 2));
    c.height = Math.round((c.width / n) * (TX_LIMIT / n));
    restart();
  };
  const show = (k: number) => {
    from = to; i = k;
    const w = WORLDS[k]!, dark = w.id === 'xmss', env = w.tx - w.pk - w.sig - 32;
    const p = { key: dark ? '#86a8e8' : w.ink, sig: SIG[k]!, msg: '#ffffff', env: dark ? '#ff9f6b' : w.on };
    to = [...Array<string>(w.pk).fill(p.key), ...Array<string>(w.sig).fill(p.sig), ...Array<string>(32).fill(p.msg), ...Array<string>(env).fill(p.env)];
    sec.style.setProperty('--t-wall', w.wall); sec.style.setProperty('--t-ink', w.ink);
    tabs.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', String(j === k)));
    $('parts').innerHTML = ([['Public key', w.pk, p.key], ['Signature', w.sig, p.sig], ['Message', 32, p.msg], ['Envelope', env, p.env], ['Bytes in one transaction', w.tx, '']] as const)
      .map(([l, n, col]) => `<div><dt>${col ? `<i style="background:${col}"></i>` : ''}${l}</dt><dd>${fmt(n)}</dd></div>`).join('');
    restart();
  };
  tabs.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (b) { auto = false; clearInterval(timer); show(Number(b.dataset.i)); }
  });
  show(0);
  // nothing is drawn until the section is close, so page load and the splash have the machine to themselves
  new IntersectionObserver(([e], o) => { if (e!.isIntersecting) { o.disconnect(); near = true; new ResizeObserver(fit).observe(c); } }, { rootMargin: '900px' }).observe(c);
  new IntersectionObserver(([e]) => {
    clearInterval(timer);
    if (e!.isIntersecting && auto) { to = []; show(i); timer = window.setInterval(() => show((i + 1) % 5), 3800); }
  }, { threshold: 0.35 }).observe(c);
}

/* ------------------------------------------------------------ compute, as type weight */
{
  const order = [...WORLDS].sort((a, b) => (a.cu ?? 9e9) - (b.cu ?? 9e9)), max = Math.max(...WORLDS.map((w) => w.cu ?? 0));
  $('rows').innerHTML = order.map((w) => `<li data-in style="--r-wall:${w.wall};--r-floor:${w.id === 'xmss' ? '#2c5296' : w.floor};--r-ink:${w.ink};--share:${w.cu ? ((w.cu / CU_CAP) * 100).toFixed(2) : 0}%;--wt:${w.cu ? Math.round(150 + 750 * (w.cu / max)) : 450}"><b>${w.name}</b><span><strong>${w.cu ? fmt(w.cu) : 'Up next'}</strong>${w.cu ? 'compute units' : 'compute reading'}</span></li>`).join('');
  watch($('rows'));
}

/* ------------------------------------------------------------ the weave */
{
  const c = $<HTMLCanvasElement>('weave-cv'), input = $<HTMLInputElement>('weave-in'), sec = $('weave');
  const small = innerWidth < 760, full = { width: small ? 1200 : 2400, height: small ? 1200 : 1000 };
  // on screen, one canvas pixel per screen pixel; the download is drawn separately at full size
  const k = Math.min(1, (c.clientWidth * Math.min(devicePixelRatio, 2)) / full.width) || 1;
  c.width = Math.round(full.width * k); c.height = Math.round(full.height * k);
  let name = 'satoshi', s = 0, raf = 0, paint = (_t: number) => {};
  const tick = (now: number) => { const t = reduced ? 1 : clamp((now - s) / 1500); paint(t); raf = t < 1 ? requestAnimationFrame(tick) : 0; };
  const sign = (n: string) => {
    name = n.trim() || 'satoshi';
    const w = worldFor(name);
    sec.style.setProperty('--v-wall', w.wall); sec.style.setProperty('--v-ink', w.ink);
    $('weave-note').textContent = weaveNote(name);
    paint = weaver(c, name); cue('weave', name);
    s = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  };
  // set the scene while it is still off screen, then weave once it is in view
  const near = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { near.disconnect(); void document.fonts.load('800 100px "Anybody Variable"').then(() => { if (!s) weaver(c, name)(0); }); } }, { rootMargin: '900px' });
  near.observe(c); $('weave-note').textContent = weaveNote(name);
  new IntersectionObserver(([e], o) => { if (e!.isIntersecting) { o.disconnect(); if (!s) sign(name); } }, { threshold: 0.35 }).observe(c);
  $('weave-form').addEventListener('submit', (e) => { e.preventDefault(); sign(input.value); });
  $('weave-save').addEventListener('click', () => { const out = Object.assign(document.createElement('canvas'), full); drawWeave(out, name); saveCanvas(out, `qilo-${name.replace(/\W+/g, '-')}.png`); });
}
