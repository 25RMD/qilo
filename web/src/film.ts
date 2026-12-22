/**
 * The pinned video: 45 s, 24 bars at 128 beats per minute. One dot is one byte from the first shot to the last.
 * Every frame is a pure function of time. CUES lists every sound against the same beat clock the picture uses.
 */
import '@fontsource-variable/anybody/standard.css';
import '@fontsource-variable/instrument-sans/wght.css';
import { DEFAULT, createStage, type StageState } from './stage/stage.ts';
import { WORLDS, fmt } from './stage/worlds.ts';
import { digitsOf } from './weave.ts';

const W = 1920, H = 1080, B = 60 / 128, DUR = 96 * B;
/* ------------------------------------------------ easing, one family: arrive hard, leave hard */
const c01 = (x: number) => Math.min(1, Math.max(0, x)), lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const bez = (x1: number, y1: number, x2: number, y2: number) => (x: number) => {
  if (x <= 0) return 0; if (x >= 1) return 1;
  let lo = 0, hi = 1, u = x;
  for (let i = 0; i < 18; i++) { const q = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u ** 3; if (q < x) lo = u; else hi = u; u = (lo + hi) / 2; }
  return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u ** 3;
};
const arrive = bez(0.16, 1, 0.3, 1), leave = bez(0.7, 0, 0.84, 0), move = bez(0.76, 0, 0.24, 1);
/** Progress of beat `b` from `a`, lasting `n` beats. */
const on = (b: number, a: number, n: number, e = arrive) => e(c01((b - a) / n));
const ring = (b: number, a: number, f = 9, d = 3.2) => (b < a ? 0 : Math.exp(-(b - a) * d) * Math.sin((b - a) * f));
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/* ------------------------------------------------ canvas and type */
const cv = document.getElementById('c') as HTMLCanvasElement, screen = cv.getContext('2d', { alpha: false })!;
const layer = document.createElement('canvas'); layer.width = W; layer.height = H;
const g = layer.getContext('2d', { alpha: false })!;
const fill = (col: string, x = 0, y = 0, w = W, h = H) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
const disc = (x: number, y: number, r: number, col: string) => { if (r <= 0) return; g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
interface Type { wt?: number; col?: string; a?: CanvasTextAlign; o?: number; body?: boolean; ls?: number; k?: number }
/** Sets one line on its baseline. `k` 0..1 lifts it out of a mask. */
function type(s: string, x: number, y: number, size: number, { wt = 800, col = '#000', a = 'left', o = 1, body, ls = body ? -0.01 : -0.035, k = 1 }: Type = {}) {
  if (k <= 0 || o <= 0) return;
  g.save(); g.globalAlpha *= o; g.fillStyle = col; g.textAlign = a; g.textBaseline = 'alphabetic';
  g.font = `${Math.round(wt)} ${size}px "${body ? 'Instrument Sans' : 'Anybody'} Variable"`; g.letterSpacing = `${(ls * size).toFixed(2)}px`;
  if (k < 1) { g.beginPath(); g.rect(-W, y - size * 0.95, W * 3, size * 1.2); g.clip(); }
  g.fillText(s, x, y + (1 - k) * size * 1.15); g.restore();
}
const wide = (s: string, size: number, wt = 800) => { g.save(); g.font = `${Math.round(wt)} ${size}px "Anybody Variable"`; g.letterSpacing = `${-0.035 * size}px`; const w = g.measureText(s).width; g.restore(); return w; };
/** Words of a line arriving one after another. */
function words(s: string, x: number, y: number, size: number, b: number, at: number, o: Type & { gap?: number } = {}) {
  let cx = x; const list = s.split(' ');
  if (o.a === 'center') cx -= wide(s, size, o.wt) / 2;
  list.forEach((w, i) => { type(w, cx, y, size, { ...o, a: 'left', k: on(b, at + i * (o.gap ?? 0.25), 0.9) }); cx += wide(`${w} `, size, o.wt); });
}
const MARK = new Path2D('M44 74h52v20H44z');

/* ------------------------------------------------ the 3D set */
await Promise.all([...[100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => `${w} 100px "Anybody Variable"`), '500 40px "Instrument Sans Variable"', '600 40px "Instrument Sans Variable"'].map((f) => document.fonts.load(f)));
const gl = document.createElement('canvas'), stage = createStage(gl, { preserve: true, shadow: 2048, digits: digitsOf('Qilo') });
let size = '', tick = 0;
function set3d(st: Partial<Omit<StageState, 'cam'>> & { cam?: Partial<StageState['cam']> }, w = W, h = H) {
  if (size !== `${w}x${h}`) { size = `${w}x${h}`; stage.resize(w, h, 1); }
  stage.render({ ...DEFAULT, mode: 'bytes', ...st, cam: { ...DEFAULT.cam, ...st.cam } });
  return gl;
}
/** The back wall word, fitted to the frame. */
function wallWord(s: string, col: string, y: number, h: number, k = 1, dx = 0) {
  g.save(); g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = `900 ${h}px "Anybody Variable"`; g.letterSpacing = `${-0.035 * h}px`;
  const f = (W * 0.97) / g.measureText(s).width;
  g.beginPath(); g.rect(0, 0, W, y); g.clip(); g.translate(W / 2 + dx, y + (1 - k) * h * 0.8); g.scale(f, 1); g.fillText(s, 0, 0); g.restore();
}
/** Camera shake after a hit, in pixels. */
const shake = (b: number, at: number, amp: number): [number, number] => (b < at || b > at + 1.6 ? [0, 0] : [Math.sin((b - at) * 41) * amp * Math.exp(-(b - at) * 3.6), Math.cos((b - at) * 53) * amp * Math.exp(-(b - at) * 3.6)]);

/* ------------------------------------------------ shots. b is the beat, counted from the start of the film */
const [SUN, SKY, LEAF, ROSE, NIGHT] = WORLDS as [typeof WORLDS[0], typeof WORLDS[0], typeof WORLDS[0], typeof WORLDS[0], typeof WORLDS[0]];
const GOLD = '#ffe45c', DARK = '#2b1300';
const ROW = 672, COL = (i: number, step: number) => W / 2 + (i - 31.5) * step;

/** Beats 0-8. A signature today: one dot falls, 63 follow. */
function sixtyFour(b: number) {
  fill(SKY.wall);
  const pull = on(b, 1.15, 1.7, move), z = lerp(17, 1, pull), hit = 0.75;
  // the first dot travels from the middle of the picture to its place in the line
  const fx = COL(0, 26) - (lerp(W / 2, COL(0, 26), pull) - W / 2) / z, fy = ROW - (lerp(846, ROW, pull) - H / 2) / z;
  g.save(); g.translate(W / 2, H / 2); g.scale(z, z); g.translate(-fx, -fy);
  g.fillStyle = SKY.floor; g.fillRect(-W, ROW + 10, W * 3, H);
  const line = on(b, 7.1, 0.9, leave);
  for (let i = 0; i < 64; i++) {
    const land = i === 0 ? hit : 2 + (i / 63) * 2, f = c01((b - land + 0.62) / 0.62);
    if (f <= 0) continue;
    const drop = i === 0 ? 46 : 760, bounce = b > land ? Math.abs(Math.sin((b - land) * 5.2)) * Math.exp(-(b - land) * 3.4) * (i === 0 ? 13 : 46) : 0;
    const y = ROW - (1 - f * f) * drop - bounce, sq = b > land ? 1 - 0.3 * Math.exp(-(b - land) * 11) : 1 + 0.12 * f * (f < 1 ? 1 : 0);
    g.fillStyle = SKY.ink; g.beginPath(); g.ellipse(COL(i, 26), y + (1 - sq) * 10, 10 / Math.sqrt(sq), 10 * sq, 0, 0, 7); g.fill();
  }
  g.restore();
  const up = -line * 520;
  g.save(); g.translate(0, up);
  const n = Math.round(1 + 63 * c01((tick - 2) / 2));
  type(`${n} byte${n > 1 ? 's' : ''}`, 118, 390, 330, { wt: 300, col: SKY.ink, k: on(b, 1.9, 1) });
  words('sign a Solana transaction', 124, 580, 122, b, 4, { wt: 300, col: SKY.ink });
  g.restore();
}

/** Dots of the QUANTUM stencil, sampled once from the real letters. */
const GX = 128, GY = 72, S = 15;
const stencil = (() => {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const q = c.getContext('2d')!;
  q.font = '900 372px "Anybody Variable"'; q.letterSpacing = '-9px'; q.textAlign = 'center'; const f = 1740 / q.measureText('QUANTUM').width;
  q.translate(W / 2, 672); q.scale(f, 1.12); q.fillText('QUANTUM', 0, 0);
  const d = q.getImageData(0, 0, W, H).data;
  return Float32Array.from({ length: GX * GY }, (_, n) => { let a = 0; const x = (n % GX) * S, y = Math.floor(n / GX) * S; for (let j = 2; j < S; j += 5) for (let i = 2; i < S; i += 5) a += d[((y + j) * W + x + i) * 4 + 3]!; return a / 2295; });
})();
/** Beats 8-16. The line starts to wave and the wave fills the frame. */
function quantum(b: number) {
  const iris = on(b, 8, 1.1, move);
  if (iris < 1) sixtyFour(Math.min(b, 7.1));
  g.save(); g.beginPath(); g.ellipse(W / 2, ROW, iris * 1300, iris * 1100, 0, 0, 7); g.clip(); fill(NIGHT.wall);
  const open = on(b, 8.2, 1.8), t = b - 8, word = on(b, 9.4, 1.2, move), out = on(b, 15.3, 0.7, leave);
  const calm = new Path2D(), crest = new Path2D(), lit = new Path2D();
  const ax = W * (0.5 - 0.36 * open), bx = W * (0.5 + 0.36 * open), mid = 44;
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const n = j * GX + i; if (open < 0.02 && (j !== mid || i % 2)) continue;
    let x = (i + 0.5) * S, y = lerp(ROW, (j + 0.5) * S, j === mid ? 1 : open);
    const r1 = Math.hypot(x - ax, y - 1180), r2 = Math.hypot(x - bx, y - 1180);
    const v = (Math.sin(r1 * 0.021 - t * 3.6) + Math.sin(r2 * 0.021 - t * 3.6)) / 2, s = stencil[n]! * word;
    if (out > 0) { const dx = x - W / 2, dy = y - H / 2; x = W / 2 + dx * (1 + out * 2.6); y = H / 2 + dy * (1 + out * 2.6); }
    y += v * 9 * (1 - s);
    const r = s > 0.35 ? lerp(3, 7.3, s) * (1 + v * 0.1) : (1.1 + 3.6 * c01(v * 0.5 + 0.5) ** 2) * (1 - 0.35 * word) * c01(open * 1.6);
    const p = s > 0.35 ? lit : v > 0.35 ? crest : calm;
    p.moveTo(x + r, y); p.arc(x, y, r * (1 + out * 1.6), 0, 7);
  }
  g.fillStyle = '#35588f'; g.fill(calm); g.fillStyle = '#86a8e8'; g.fill(crest); g.fillStyle = GOLD; g.fill(lit);
  g.restore();
  const o = 1 - on(b, 15.2, 0.5, leave);
  if (b > 9.4) { type('The', 104, 236, 128, { wt: 500, col: '#fff', k: on(b, 9.6, 0.9), o }); }
  if (b > 11) {
    const k = on(b, 11.3, 0.8); g.fillStyle = NIGHT.wall; g.globalAlpha = o; g.fillRect(0, 742, W * k, 190); g.globalAlpha = 1;
    words('age needs a stronger signature', 104, 866, 101, b, 11.5, { wt: 700, col: '#fff', o, gap: 0.32 });
  }
}

/** Beats 16-24. The word takes the load: it fattens, sinks, and the ground sags. */
const HITS = [17, 18, 19, 20, 21, 22, 22.5, 23, 23.25, 23.5], LOADS = [64, 300, 666, 1088, 1420, 1800, 2000, 2144, 2300, 2420];
function heavier(b: number) {
  const slab = on(b, 15.6, 0.55, move);
  if (slab < 1) quantum(b);
  g.save(); g.beginPath(); g.rect(0, H * (1 - slab), W, H); g.clip(); fill(ROSE.wall);
  let load = 0, wt = 100, thud = 0;
  HITS.forEach((h, i) => { const k = on(b, h, 0.35), was = i ? LOADS[i - 1]! : 0; load += (LOADS[i]! - was) * k; wt += 80 * k; thud += ring(b, h, 15, 5) * (14 + i * 2.2); });
  const m = load / 2420, tip = -m * 0.062 - thud * 0.0011, sag = m * 118 + thud * 1.4, base = 760 + m * 74;
  g.save(); g.translate(W * 0.5, base); g.rotate(tip); g.scale(1 + m * 0.05, 1 + m * 0.05); g.translate(-W * 0.5, -base);
  g.fillStyle = ROSE.floor; g.beginPath(); g.moveTo(-400, base - 6); g.lineTo(80, base - 6); g.quadraticCurveTo(W / 2, base + sag * 2, W - 80, base - 6); g.lineTo(W + 400, base - 6); g.lineTo(W + 400, H + 500); g.lineTo(-400, H + 500); g.fill();
  // 2,420 bytes, each falling into the word
  const rain = new Path2D();
  for (let i = 0; i < 2420; i++) {
    let k = 0; while (LOADS[k]! <= i) k++;
    const at = HITS[k]! + (hash(i) - 0.62) * 0.9, f = (b - at + 1.5) / 1.5; if (f <= 0 || f >= 1) continue;
    const x = 130 + hash(i + 7) * 1660, y = lerp(-420 - hash(i + 3) * 500, base + sag - 200, f * f), r = 9;
    rain.moveTo(x + r, y); rain.arc(x, y, r, 0, 7);
  }
  g.fillStyle = ROSE.obj[2]!; g.fill(rain);
  const sq = 1 - c01(thud / 200) * 0.5, sz = 470, fit = 1700 / wide('heavier', sz, wt);
  g.save(); g.translate(W / 2, base + sag * 0.93); g.scale(fit, sq * lerp(0.92, 1, m)); type('heavier', 0, 0, sz, { wt, col: ROSE.ink, a: 'center', k: on(b, 16, 1) }); g.restore();
  g.restore();
  words('Stronger is', 110, 208, 128, b, 16.1, { wt: 500, col: ROSE.ink });
  let shown = 0; HITS.forEach((h, i) => { shown += (LOADS[i]! - (i ? LOADS[i - 1]! : 0)) * on(tick, h, 0.35); });
  type(`${fmt(shown)} bytes`, W - 110, 208, 128, { wt: lerp(100, 900, m), col: ROSE.ink, a: 'right', k: on(b, 16.6, 0.8) });
  g.restore();
}

/** Beats 24-32. Every byte is pulled into one ball. Two beats of near silence. */
function question(b: number) {
  const suck = on(b, 26.6, 3, leave), dark = on(b, 29.6, 0.5, move), slab = on(b, 23.75, 0.4, move);
  if (slab < 1) heavier(Math.min(b, 23.99));
  g.save(); g.beginPath(); g.rect(0, 0, W * slab, H); g.clip(); fill(ROSE.obj[2]!);
  const p = new Path2D(), cy = 540;
  if (b < 30) for (let i = 0; i < 2420; i++) {
    const own = c01(suck * 1.5 - hash(i) * 0.5), r0 = 120 + Math.sqrt(i / 2420) * 1080, r = r0 * (1 - own), a = i * 2.39996 + (b - 24) * 0.16 + own * own * 7 + (1 - on(b, 23.8, 1.4)) * 0.8, d = 6.5 * (1 - own * 0.3);
    const x = W / 2 + Math.cos(a) * r, y = cy + Math.sin(a) * r; p.moveTo(x + d, y); p.arc(x, y, d, 0, 7);
  }
  g.fillStyle = '#ff4f86'; g.fill(p);
  const lines: [string, number][] = [['How much', 24], ['heavier?', 25]];
  const gone = on(b, 27.6, 1.7, leave), jit = b > 27 && b < 30 ? (b - 27) * 2.6 : 0;
  g.save(); g.translate(W / 2 + Math.sin(b * 90) * jit, cy + Math.cos(b * 77) * jit); g.scale(1 - gone, 1 - gone); g.rotate(gone * 0.5);
  lines.forEach(([s, at], i) => { const k = on(b, at, 0.6), z = lerp(1.5, 1, k); if (b < at) return; g.save(); g.translate(0, -30 + i * 300); g.scale(z, z); type(s, 0, 0, 340, { wt: i ? 900 : 300, col: '#fff', a: 'center', o: c01((b - at) * 6) }); g.restore(); });
  g.restore();
  if (dark > 0) { g.beginPath(); g.arc(W / 2, cy, dark * 1150, 0, 7); g.fillStyle = DARK; g.fill(); }
  // The ball: still, then a small lift, then it falls. The next shot catches it.
  const lift = on(b, 30.5, 0.9, move), fall = c01((b - 31.45) / 0.55) ** 2, puls = 1 + 0.05 * Math.exp(-(((b * 2) % 2) / 2) * 5) * (b > 30 ? 1 : 0);
  const R = 118 * c01(suck * 1.15) ** 2 * puls, st = 1 + fall * 0.35 * (fall < 1 ? 1 : 0);
  g.fillStyle = SUN.wall; g.beginPath(); g.ellipse(W / 2, cy - lift * 150 + fall * 330, R / Math.sqrt(st), R * st, 0, 0, 7); g.fill();
  g.restore();
}

const SEAT = 0.31;
/** Beats 32-40. The drop: the ball lands on the scale and 512 feathers burst out of it. */
function drop(b: number) {
  if (b >= 36) return slamOne(0, b); // in close on the feathers
  const open = on(b, 32, 0.55), [sx, sy] = shake(b, 32, 26), w = SUN;
  fill(DARK);
  g.save(); g.beginPath(); g.arc(W / 2, 720, 60 + open * 1400, 0, 7); g.clip();
  g.translate(W / 2 + sx, H / 2 + sy); const punch = lerp(1.16, 1, on(b, 32, 1.4)); g.scale(punch, punch); g.translate(-W / 2, -H / 2);
  fill(w.wall, -60, -60, W + 120, H + 120); fill(w.floor, -60, H * (1 - SEAT), W + 120, H);
  wallWord('FALCON', w.big, H * (1 - SEAT), 640, on(b, 32.4, 1.1));
  const k = on(b, 32, 8, (x) => x), build = arrive((b - 32) / 3.4);
  g.drawImage(set3d({ i: 0, build, time: k * 3.75, press: 0.2 * Math.exp(-(b - 32) * 2.6) * Math.cos((b - 32) * 11), spin: -1.5 + arrive((b - 32) / 5) * 1.7 + (b - 32) * 0.05, reading: on(tick, 33, 2.6),
    cam: { x: lerp(-2.6, 0.7, move((b - 32) / 8)), y: lerp(1.1, 2.05, k), z: lerp(7.7, 8.2, k), ty: 1.04 } }), 0, 0);
  g.restore();
  if (open < 1) { const r = on(b, 32, 0.9); g.strokeStyle = '#fff6e6'; g.globalAlpha = 1 - r; g.lineWidth = 60 * (1 - r); g.beginPath(); g.ellipse(W / 2, 730, 120 + r * 1200, 40 + r * 420, 0, 0, 7); g.stroke(); g.globalAlpha = 1; }
  words('Qilo weighs it.', 84, 190, 132, b, 32.5, { wt: 900, col: w.ink, gap: 0.5 });
  type(fmt(666 * on(tick, 33, 2.6)), W - 84, 190, 150, { col: w.ink, a: 'right', k: on(b, 33, 0.8) });
  type('byte signature', W - 90, 256, 42, { body: true, wt: 600, col: w.ink, a: 'right', k: on(b, 33.3, 0.8) });
  type(w.name, 84, H - 72, 76, { col: w.ink, k: on(b, 33.6, 0.8) });
}

interface Cam { x: number; y: number; z: number; tx: number; ty: number; fov: number }
const mix = (a: Cam, c: Cam, k: number): Cam => ({ x: lerp(a.x, c.x, k), y: lerp(a.y, c.y, k), z: lerp(a.z, c.z, k), tx: lerp(a.tx, c.tx, k), ty: lerp(a.ty, c.ty, k), fov: 30 });
const C = (x: number, y: number, z: number, tx = 0, ty = 0.94): Cam => ({ x, y, z, tx, ty, fov: 30 });
const NEAR: [Cam, Cam][] = [[C(-0.6, 2.3, 3.6, 0.92, 1.45), C(1.3, 1.4, 3.3, 0.86, 1.25)], [C(1.7, 2.2, 3.9, 0.95, 1.3), C(1.0, 1.9, 3.6, 0.9, 1.4)], [C(0.2, 1.1, 3.6, 0.85, 1.2), C(0.9, 1.7, 3.4, 0.82, 1.3)], [C(0.7, 1.7, 3.7, 0.85, 1.45), C(1.4, 1.3, 3.4, 0.8, 1.3)], [C(0.4, 0.9, 4.2, 1.0, 1.5), C(1.2, 1.4, 3.9, 0.98, 1.62)]];
const WIDE: [Cam, Cam][] = [[C(0, 0, 0), C(0, 0, 0)], [C(3.2, 1.3, 7.9), C(1.9, 1.9, 7.5)], [C(-3.4, 2.6, 7.8), C(-2.0, 2.2, 7.5)], [C(2.4, 0.9, 7.7), C(1.0, 1.4, 7.4)], [C(-2.8, 1.0, 7.9), C(-1.5, 1.6, 7.6)]];
/** Beats 40-56. One signature a bar: it lands on the downbeat, then the camera goes in close on the material. */
function slam(b: number) {
  const i = Math.min(4, Math.floor((b + 0.62 - 40) / 4) + 1), at = 36 + i * 4, w = WORLDS[i]!, q = b - at;
  const slab = on(b, at - 0.62, 0.42, move), cut = q >= 2;
  if (slab < 1) { if (i === 1) drop(Math.min(b, 40)); else slamOne(i - 1, at - 4 + Math.min(q + 4, 3.99)); }
  g.save(); g.beginPath();
  if (i === 1) g.rect(0, H * (1 - slab), W, H); else if (i === 2) g.rect(0, 0, W * slab, H); else if (i === 3) g.rect(0, 0, W, H * slab); else g.rect(W * (1 - slab), 0, W, H);
  g.clip(); slamOne(i, b); g.restore();
  void w; void cut;
}
function slamOne(i: number, b: number) {
  const at = i ? 36 + i * 4 : 34, q = b - at, w = WORLDS[i]!, near = q >= 2, [sx, sy] = shake(b, at, 20), dir = i % 2 ? 1 : -1;
  g.save(); g.translate(sx, sy);
  const fall = c01((q + 0.62) / 0.62), press = q > 0 ? 0.17 * Math.exp(-q * 2.8) * Math.cos(q * 11) : 0, spin = 0.25 + dir * (q + 0.6) * 0.3;
  if (!near) {
    const k = (q + 0.62) / 2.62;
    fill(w.wall, -60, -60, W + 120, H + 120); fill(w.floor, -60, H * (1 - SEAT), W + 120, H);
    wallWord(w.word, w.big, H * (1 - SEAT), 640, on(b, at - 0.3, 0.9), -dir * (1 - k) * 90);
    g.drawImage(set3d({ i, time: b * B, drop: fall * fall, press, spin, reading: on(tick, at, 1.3), cam: mix(WIDE[i]![0], WIDE[i]![1], c01(k)) }), 0, 0);
  } else {
    const k = (q - 2) / (i ? 2 : 4); fill(w.wall, -60, -60, W + 120, H + 120);
    g.drawImage(set3d({ i, time: b * B, spin: spin + 0.5 * dir, cam: mix(NEAR[i]![0], NEAR[i]![1], c01(k)) }), 0, 0);
  }
  g.restore();
  const big = near ? 270 : 200, z = near ? lerp(1.12, 1, on(b, at + 2, 0.7)) : 1;
  g.save(); g.translate(W - 84, near ? 520 : 210); g.scale(z, z);
  type(fmt(w.sig * on(tick, at, 1.1)), 0, 0, big, { wt: lerp(200, 900, w.sig / 2500), col: w.ink, a: 'right', k: on(b, at, 0.5) });
  g.restore();
  type('byte signature', W - 90, near ? 596 : 274, near ? 58 : 44, { body: true, wt: 600, col: w.ink, a: 'right', k: on(b, at + 0.15, 0.6) });
  if (near) type(w.name, W - 84, 290, 104, { col: w.ink, a: 'right', k: on(b, at + 2, 0.6) }); else type(w.name, 84, 196, 104, { col: w.ink, k: on(b, at + 0.2, 0.6) });
}

/** Beats 56-64. The compute readings race; then the lightest and the heaviest face each other. */
const RACE = [2, 4, 3, 0, 1];
function race(b: number) {
  const top = Math.max(...WORLDS.map((w) => w.cu!)), h = H / 5, two = on(b, 59.75, 0.6, move);
  if (b < 56.5) slam(Math.min(b, 55.99));
  if (two < 1) RACE.forEach((i, r) => {
    const w = WORLDS[i]!, d = 55.55 + r * 0.16, y = r * h, inn = on(b, d, 0.5, move), k = on(b, 56 + r * 0.25, 1.7, (x) => 1 - (1 - x) ** 3), sz = 150;
    if (inn <= 0) return;
    const dirX = r % 2 ? W * (1 - inn) : -W * (1 - inn);
    g.save(); g.translate(dirX, 0); fill(w.wall, 0, y, W, h + 1); fill(i === 4 ? '#2c5296' : w.floor, 0, y, (W * w.cu! * k) / 1.4e6, h + 1);
    type(w.name, 70, y + h / 2 + 52, sz, { wt: lerp(100, 160 + 740 * (w.cu! / top), k), col: w.ink });
    type(fmt(w.cu! * on(tick, 56 + r * 0.25, 1.7, (x) => 1 - (1 - x) ** 3)), W - 70, y + h / 2 + 22, 88, { col: w.ink, a: 'right' });
    type('compute units', W - 72, y + h / 2 + 66, 34, { body: true, wt: 600, col: w.ink, a: 'right' });
    g.restore();
  });
  if (two > 0) { // areas are true to the readings
    const lo = LEAF.cu!, hi = SKY.cu!, R = 455, r = R * Math.sqrt(lo / hi), pop = on(b, 60, 0.9), pop2 = on(b, 60.5, 0.8), z = 1 + (b - 60) * 0.012;
    g.save(); g.beginPath(); g.rect(0, H * (1 - two), W, H); g.clip(); fill(SKY.wall); g.translate(W / 2, H / 2); g.scale(z, z); g.translate(-W / 2, -H / 2);
    const [sx, sy] = shake(b, 60, 16), gx = 1330 + sx, gy = 540 + sy;
    disc(gx, gy, R * pop, SKY.obj[2]!);
    disc(330, 330, r * lerp(0, 1, pop2) * (1 + 0.25 * ring(b, 60.5, 14, 4)), '#0c8a50');
    const n = Math.round(hi / lo);
    type(`${Math.round(lerp(1, n, on(tick, 60.4, 1.6)))}×`, gx, gy + 96, 420, { wt: 900, col: '#fff', a: 'center', k: on(b, 60.2, 0.7) });
    type('the compute', gx, gy + 196, 76, { wt: 500, col: '#fff', a: 'center', k: on(b, 60.7, 0.7) });
    type(LEAF.name, 118, 560, 84, { col: SKY.ink, k: on(b, 60.5, 0.7) }); type(`${fmt(lo)} units`, 122, 626, 50, { body: true, wt: 600, col: SKY.ink, k: on(b, 60.7, 0.7) });
    type(SKY.name, 118, 830, 118, { wt: 900, col: SKY.ink, k: on(b, 60.9, 0.7) }); type(`${fmt(hi)} units`, 122, 906, 60, { body: true, wt: 600, col: SKY.ink, k: on(b, 61.1, 0.7) });
    type('Measured on Solana devnet', 122, 1010, 32, { body: true, wt: 500, col: SKY.ink, k: on(b, 61.4, 0.7) });
    g.restore();
  }
}

/** Beats 64-72. 4,096 bytes of one transaction, filled by the heaviest signature. */
function transaction(b: number) {
  const w = SKY, inn = on(b, 63.6, 0.9, move), n = w.tx * on(b, 64.4, 5.4, bez(0.5, 0, 0.25, 1)), cols = 112, s = 1752 / cols, y0 = H - 84 - s * 37;
  if (inn < 1) race(Math.min(b, 63.99));
  g.save(); g.beginPath(); g.arc(1330, 540, inn * 1700, 0, 7); g.clip(); fill(LEAF.wall);
  const bank = [w.pk, w.pk + w.sig, w.pk + w.sig + 32, w.tx], cols2 = [LEAF.ink, '#0c8a50', '#ffffff', '#d9ff3d'], P = cols2.map(() => new Path2D()), empty = new Path2D();
  const boom = ring(b, 70, 13, 4) * 0.3;
  for (let k = 0; k < 4096; k++) {
    const full = k < n, near = full ? Math.max(0, 1 - (n - k) / 200) : 0, p = full ? P[bank.findIndex((e) => k < e)]! : empty, r = s * (full ? 0.41 + near * 0.5 + boom * hash(k) : 0.17) * on(b, 63.7 + (k % cols) / cols * 0.6, 0.6);
    const x = 84 + (k % cols + 0.5) * s, y = y0 + (Math.floor(k / cols) + 0.5) * s; p.moveTo(x + r, y); p.arc(x, y, r, 0, 7);
  }
  g.fillStyle = LEAF.floor; g.fill(empty); P.forEach((p, i) => { g.fillStyle = cols2[i]!; g.fill(p); });
  words('Even the heaviest fits', 84, 182, 104, b, 64, { wt: 800, col: LEAF.ink, gap: 0.35 });
  words('in one transaction', 84, 294, 104, b, 65.6, { wt: 800, col: LEAF.ink, gap: 0.35 });
  type(fmt(w.tx * on(tick, 64.4, 5.4, bez(0.5, 0, 0.25, 1))), W - 84, 186, 142, { wt: lerp(200, 900, n / w.tx), col: LEAF.ink, a: 'right', k: on(b, 64.4, 0.8) });
  type('of 4,096 bytes', W - 88, 250, 46, { body: true, wt: 600, col: LEAF.ink, a: 'right', k: on(b, 64.7, 0.8) });
  g.restore();
}

/** Beats 72-84. All five side by side, each opening for its own strength. */
const BEST = ['Smallest signature', 'The NIST standard', 'Lightest compute', 'Smallest transaction', '1,024 signatures a key'], BIG = ['666 bytes', '2,420 bytes', '', '1,335 bytes', '2,500 bytes'];
const CW = 820;
function five(b: number) {
  if (b < 72.7) transaction(Math.min(b, 71.99));
  const share = WORLDS.map((_, i) => 1 + 5.4 * on(b, 71.9 + i * 2 - (i ? 0.2 : 0), 0.6, move) * (1 - on(b, 73.8 + i * 2, 0.6, move))), sum = share.reduce((a, c) => a + c, 0);
  let x = 0; const squash = on(b, 83.4, 0.6, leave);
  if (squash > 0) fill(SUN.wall);
  WORLDS.forEach((w, i) => {
    const cw = (W * share[i]!) / sum, up = on(b, 71.4 + i * 0.12, 0.7, move), open = c01((share[i]! - 1) / 5.4), hz = H * 0.735, at = 71.9 + i * 2;
    g.save(); g.beginPath(); g.rect(x, (i % 2 ? -1 : 1) * H * (1 - up) * 1.02, cw + 1, H); g.clip();
    fill(w.wall, x, 0, cw + 1, H); fill(w.floor, x, hz, cw + 1, H - hz);
    const cx = x + cw / 2, hop = b > 81.8 ? Math.abs(Math.sin((b - 82) * Math.PI)) * 0.1 : 0;
    const im = set3d({ i, base: 0, time: b * B + i * 2, drop: 1 + hop, spin: 0.4 + (b - 72) * 0.13 * (i % 2 ? -1 : 1) + open * 0.9, cam: { x: 0, y: 1.6, z: lerp(9.2, 7.9, open), ty: lerp(0.86, 0.95, open) } }, CW, H);
    g.drawImage(im, cx - CW / 2, lerp(-30, 22, open));
    if (open > 0.02) {
      type(w.name, x + 64, 140, 88, { col: w.ink, k: on(b, at + 0.1, 0.7), o: open });
      type(BEST[i]!, x + 64, H - 150, 84, { col: w.ink, k: on(b, at + 0.25, 0.7), o: open });
      type(i === 2 ? `${fmt(w.cu!)} compute units` : BIG[i]!, x + 66, H - 84, 48, { body: true, wt: 600, col: w.ink, k: on(b, at + 0.4, 0.7), o: open });
    }
    g.restore(); x += cw;
  });
  if (b > 81.7) { // one phrase across all five colours, each letter in its column's own ink
    const s = 'Pick yours', sz = 300, fit = 1700 / wide(s, sz, 900), k = on(b, 82, 0.6), z = lerp(1.35, 1, k); let cx = 0;
    WORLDS.forEach((w, i) => { const cw = (W * share[i]!) / sum; g.save(); g.beginPath(); g.rect(cx, 0, cw + 1, H); g.clip(); g.translate(W / 2, H - 92); g.scale(fit * z, z); type(s, 0, 0, sz, { wt: 900, col: i === 4 ? '#fff' : w.ink, a: 'center', o: c01((b - 81.95) * 5) }); g.restore(); cx += cw; });
  }
}

/** Beats 84-96. Back to one dot, and the dot becomes the Q. */
function sign(b: number) {
  const inn = on(b, 83.55, 0.5, move);
  if (inn < 1) five(Math.min(b, 83.99));
  const col = DARK;
  g.save(); g.beginPath(); g.rect(0, H * (1 - inn), W, H); g.clip(); fill(SUN.wall);
  const out = on(b, 87.2, 0.7, leave), L = ['Every', 'signature', 'has a weight.'];
  if (b < 88) L.forEach((s, i) => { const at = 83.9 + i * 0.8, k = on(b, at, 0.8); type(s, 110 - out * (2300 + i * 200) * (i % 2 ? -1 : 1), 360 + i * 250, 226, { wt: lerp(100, [300, 600, 900][i]!, on(b, at, 1.6)), col, k }); });
  // The mark: 100 units across in its own drawing, centred with its word
  const U = 4.2, tw = wide('Qilo', 382, 800), full = 100 * U + 30 + tw, x0 = (W - full) / 2, y0 = 160, land = 88;
  if (b > 87.3) {
    const f = c01((b - 87.4) / 0.6) ** 2, y = y0 - (1 - f) * 900, sq = b > land ? 1 - 0.22 * Math.exp(-(b - land) * 5) * Math.cos((b - land) * 9) : 1.12, hole = on(b, land, 0.7), plate = on(b, land + 0.1, 0.6);
    const [sx, sy] = shake(b, land, 18), slide = lerp((full - 100 * U) / 2, 0, on(b, 88.7, 0.9, move));
    g.save(); g.translate(x0 + slide + sx, y + sy); g.scale(U, U);
    g.save(); g.translate(46, 82); g.scale(1 / Math.sqrt(sq), sq); g.translate(-46, -82);
    g.fillStyle = col; g.beginPath(); g.arc(46, 44, 38, 0, Math.PI * 2); g.moveTo(46 + 17 * hole, 44); g.arc(46, 44, 17 * hole, 0, Math.PI * 2); g.fill('evenodd'); g.restore();
    g.save(); g.translate(70, 0); g.scale(plate, 1); g.translate(-70, 0); g.fillStyle = col; g.fill(MARK); g.restore();
    g.restore();
    g.save(); g.beginPath(); g.rect(x0 + 100 * U + 10 + slide * 2, 0, W, H); g.clip();
    type('Qilo', x0 + 100 * U + 30 - (1 - on(b, 88.7, 0.9, move)) * (tw + 60), y0 + 94 * U, 382, { wt: lerp(200, 800, on(b, 88.7, 1.6)), col }); g.restore();
  }
  words('Post-quantum signatures, weighed.', W / 2, 764, 92, b, 89.6, { wt: 600, col, a: 'center', gap: 0.18 });
  const pill = on(b, 90.6, 0.8), pw = 420 * pill;
  g.fillStyle = col; g.beginPath(); g.roundRect(W / 2 - pw / 2, 838, pw, 124, 62); g.fill();
  type('$QILO', W / 2, 923, 78, { wt: 800, col: '#ffc766', a: 'center', k: on(b, 90.9, 0.8) });
  g.restore();
}

/* ------------------------------------------------ the cut */
const SHOTS: [number, (b: number) => void][] = [[0, sixtyFour], [8, quantum], [15.6, heavier], [23.75, question], [32, drop], [39.38, slam], [55.55, race], [63.6, transaction], [71.4, five], [83.55, sign]];
function draw(t: number, now = t) {
  tick = Math.min(now, DUR - 1e-4) / B;
  const b = Math.min(t, DUR - 1e-4) / B; let f = SHOTS[0]![1];
  for (const [at, s] of SHOTS) if (b >= at) f = s;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; f(b);
}
/** Stretches where things move fast enough to need motion blur. */
const FAST = [[0, 5], [7, 9.6], [15.2, 24.6], [26.6, 30], [31.4, 33.4], [39.3, 40.8], [43.3, 44.8], [47.3, 48.8], [51.3, 52.8], [55.4, 61.2], [63.5, 65], [71.3, 72.8], [73.6, 74.4], [75.6, 76.4], [77.6, 78.4], [79.6, 80.4], [81.6, 82.8], [83.3, 85.5], [87.1, 89.8]];
/** One finished frame: several moments of an open shutter, averaged. */
function frame(t: number, n = 0) {
  const b = t / B, heavy = b >= 71.4 && b < 84, many = n || (FAST.some(([a, z]) => b >= a! && b <= z!) ? (heavy ? 4 : 6) : 1);
  for (let k = 0; k < many; k++) { draw(t + (many > 1 ? (k / many - 0.5) * (1 / 60) * 0.62 : 0), t); screen.globalAlpha = 1 / (k + 1); screen.drawImage(layer, 0, 0); }
}

/** [beat, sound, gain, pan] */
const CUES: [number, string, number, number?][] = [];
const cue = (b: number, s: string, v = 1, pan = 0) => CUES.push([b * B, s, v, pan] as never);
cue(0.75, 'ball', 1); for (let i = 1; i < 64; i += 2) cue(2 + (i / 63) * 2, 'pop', 0.35 + 0.4 * hash(i), (i / 63) * 1.4 - 0.7);
cue(1.3, 'air', 0.5); cue(4, 'tick', 0.7); cue(8, 'wave', 0.9); cue(9.4, 'glitter', 0.5); cue(11.4, 'air2', 0.6);
cue(15.8, 'sweep', 0.8); HITS.forEach((h, i) => { cue(h, 'thud', 0.5 + i * 0.05); if (i % 2 === 0) cue(h, 'pour', 0.35 + i * 0.05, hash(i) - 0.5); }); cue(19, 'creak', 0.6); cue(21.5, 'creak2', 0.7); cue(23, 'creak', 0.8);
cue(24, 'knock', 0.9); cue(25, 'knock', 1); cue(29.8, 'riser', 1); cue(29.9, 'suck', 1); cue(31.2, 'air', 0.35);
cue(32, 'boom', 1); cue(32, 'sub', 1); cue(32, 'metal', 0.6); cue(32.3, 'feather', 0.8);
for (let i = 0; i < 12; i++) cue(33 + (i / 12) ** 0.7 * 2.2, 'gear', 0.35 + i * 0.02, 0.1); cue(35.4, 'lock', 0.9); cue(36, 'cut', 0.8); cue(36, 'feather', 0.7);
(['glass', 'keys', 'beads', 'planks'] as const).forEach((m, i) => { const at = 40 + i * 4; cue(at - 0.35, 'whoosh', 0.8, i % 2 ? 0.4 : -0.4); cue(at, 'body', 0.95); cue(at, m, 1); cue(at + 1.2, 'lock', 0.45); cue(at + 2, 'cut', 0.7, i % 2 ? -0.3 : 0.3); });
RACE.forEach((_, r) => { cue(55.65 + r * 0.16, 'dagger', 0.6, r % 2 ? 0.6 : -0.6); cue(57.7 + r * 0.25, 'gear', 0.6 + r * 0.1); }); cue(59.95, 'sweep', 0.7); cue(60, 'body', 1); cue(60, 'sub', 0.7); cue(60.5, 'pop', 1, -0.6); cue(62, 'lock', 0.6);
cue(63.8, 'air2', 0.6); for (let i = 0; i < 30; i++) cue(64.6 + (i / 30) * 5.1, 'pop', 0.25 + i * 0.012, (i % 6) / 3 - 0.8); cue(70, 'lock', 1); cue(70, 'thud', 0.8);
cue(71.6, 'whoosh', 0.9); cue(72, 'boom', 0.55); (['feather', 'glass', 'keys', 'beads', 'planks'] as const).forEach((m, i) => { cue(72 + i * 2, m, 0.7, i * 0.3 - 0.6); if (i) cue(72 + i * 2, 'dagger', 0.6); }); cue(82, 'body', 1); cue(82, 'sub', 0.6);
cue(83.7, 'sweep', 0.8); [0, 1, 2].forEach((i) => cue(84 + i * 0.8, 'thud', 0.6 + i * 0.2)); cue(87.4, 'air', 0.9); cue(88, 'boom', 1); cue(88, 'sub', 1); cue(88, 'end', 0.8); cue(88.8, 'feather', 0.5); cue(90.8, 'air2', 0.4); cue(91.1, 'lock', 0.6);

Object.assign(window, { frame, draw, CUES, DUR, B, WORLDS });
if (location.search.includes('play')) { const t0 = performance.now(), tick = () => { frame(((performance.now() - t0) / 1000) % DUR, 1); requestAnimationFrame(tick); }; tick(); }
document.title = 'ready';
