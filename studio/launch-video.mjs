// 30 s launch video, rendered frame by frame from the live 3D stage.
// node launch-video.mjs wide|tall [--sheet]   (needs `npm run dev` in ../web and tmp/launch.wav from soundtrack.py)
import { chromium } from 'playwright-core';
import ffmpeg from 'ffmpeg-static';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
const CU = Object.fromEntries(JSON.parse(readFileSync('../results/results.json', 'utf8')).schemes.map((s) => [s.id, s.cuRange?.median ?? s.strategies.find((x) => x.id === 'inline-v1').verify.netCu]));

const tall = process.argv[2] === 'tall', sheet = process.argv.includes('--sheet');
const W = tall ? 1080 : 1920, H = tall ? 1920 : 1080, FPS = 30, DUR = 30;
const c01 = (x) => Math.min(1, Math.max(0, x)), lerp = (a, b, k) => a + (b - a) * k;
const out = (x) => 1 - Math.pow(1 - c01(x), 4), inn = (x) => c01(x) ** 2, io = (x) => { x = c01(x); return x < 0.5 ? 8 * x ** 4 : 1 - Math.pow(-2 * x + 2, 4) / 2; };
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const bounce = (t) => (t > 0 ? 0.17 * Math.exp(-t * 6) * Math.cos(t * 24) : 0);
let WO = [];
const M = tall ? 64 : 84, seat = tall ? 0.36 : 0.31;

/** Text that rises out of a mask. */
const rise = (it, t, d = 0.45) => { const k = out(t / d); return { ...it, y: it.y + (1 - k) * it.size * 0.9, o: c01(t / (d * 0.5)), clip: `inset(0 -20% ${(1 - k) * 95}% -20%)` }; };
const logo = (c, o = 1) => [{ k: 'mark', x: M, y: M * 0.8, size: tall ? 70 : 64, c, o }, { k: 'd', s: 'Qilo', x: M + (tall ? 78 : 71), y: M * 0.8 + 6, size: tall ? 61 : 56, c, o }];
const cam = (o) => ({ x: 0, y: 1.9, z: tall ? 12.6 : 8.6, tx: 0, ty: tall ? 0.62 : 0.94, fov: 30, ...o });

function world(i, t, len) { // one signature drops, lands and is read
  const w = WO[i], fall = 0.34, land = t - fall, dirs = [0, -1, 1, -1, 1][i];
  const k = io(t / len), push = tall ? 1.1 : 0.9;
  const n = fmt(w.sig * out(land / 0.7));
  const S = tall ? 230 : 190;
  return {
    world: i, hz: seat, wordSize: H * (tall ? (i === 3 ? 0.245 : 0.29) : 0.52), // STRAND is the widest word
    wordY: tall ? H * 0.075 : (1 - out(t / 0.4)) * -60, wordFit: 0.96,
    gl: { i, time: 3 * i + t, drop: inn(t / fall), press: bounce(land), spin: 0.2 + t * 0.75 * (dirs || 1), reading: out(land / 0.7), mode: 'bytes', cam: cam({ x: dirs * lerp(2.6, 1.2, k), z: cam({}).z - k * push, y: lerp(1.3, 2.1, k) }) },
    items: [...logo(w.ink), rise({ k: 'd', s: n, x: W - M, y: M * 0.72, size: S, a: 'r', c: w.ink }, land), rise({ k: 't', s: 'byte signature', x: W - M, y: M * 0.72 + S * 0.96, size: tall ? 46 : 38, a: 'r', c: w.ink }, land - 0.1),
      rise({ k: 'd', s: w.name, x: M, y: H - M - (tall ? 100 : 58), size: tall ? 100 : 58, c: w.ink }, land - 0.06)],
  };
}
const blank = (p) => ({ word: null, gl: null, hz: 0, ...p });

const SCENES = [
  [0, 2.5, (t) => { // the line itself gains weight
    const g = (d) => Math.round(lerp(100, 900, io((t - d) / 1.15))), sz = tall ? 168 : 200, y = H / 2 - sz * (tall ? 1.9 : 0.98);
    const L = tall ? ['Every', 'signature', 'has a', 'weight.'] : ['Every signature', 'has a weight.'];
    return blank({ world: 0, items: L.map((s, k) => ({ k: 'd', s, x: M, y: y + k * sz * 0.96, size: sz, wt: g(0.12 + k * 0.17), st: 92, c: '#2b1300', o: c01((t - k * 0.1) / 0.12) })) });
  }],
  [2.5, 6, (t) => { // 512 feathers assemble
    const b = out(t / 1.9), w = WO[0], k = io(t / 3.5);
    return { world: 0, hz: seat, wordSize: H * (tall ? 0.29 : 0.52), wordY: tall ? H * 0.075 : 0, wordFit: 0.96, wordO: 1,
      gl: { i: 0, time: t, build: b, drop: 1, spin: -1.2 + t * 0.62, mode: 'bytes', reading: out((t - 0.9) / 1.1), cam: cam({ x: lerp(-3, 0, k), y: lerp(0.9, 2, k), z: cam({}).z - 0.9 + Math.sin(k * 3.14) * -0.8 }) },
      items: [...logo(w.ink), rise({ k: 'd', s: fmt(666 * out((t - 0.9) / 1.1)), x: W - M, y: M * 0.72, size: tall ? 230 : 190, a: 'r', c: w.ink }, t - 0.8), rise({ k: 't', s: 'byte signature', x: W - M, y: M * 0.72 + (tall ? 221 : 182), size: tall ? 46 : 38, a: 'r', c: w.ink }, t - 0.95), rise({ k: 'd', s: 'Falcon-512', x: M, y: H - M - (tall ? 100 : 58), size: tall ? 100 : 58, c: w.ink }, t - 1.1)] };
  }],
  [6, 8, (t) => world(1, t, 2)], [8, 10, (t) => world(2, t, 2)], [10, 12, (t) => world(3, t, 2)], [12, 14, (t) => world(4, t, 2)],
  [14, 17.5, (t) => { // 4,096 bytes
    const w = WO[1], k = io((t - 0.15) / 2.1), sz = tall ? 124 : 128, dw = W - 2 * M, cols = tall ? 64 : 112, dh = (dw / cols) * Math.ceil(4096 / cols);
    return blank({ world: 1, items: [rise({ k: 'd', s: tall ? 'All five travel\nin one\ntransaction' : 'All five travel in\none transaction', x: M, y: M * 0.85, size: sz, c: w.ink }, t), { k: 'dots', x: M, y: H - M - dh - (tall ? 170 : 0), w: dw, h: dh, n: 3951 * k, cols }, rise({ k: 'd', s: fmt(3951 * k), x: tall ? M : W - M, y: tall ? H - M - 130 : M * 0.85, size: tall ? 130 : 128, a: tall ? 'l' : 'r', c: w.ink }, t - 0.2), rise({ k: 't', s: 'of 4,096 bytes', x: W - M, y: tall ? H - M - 74 : M * 0.85 + 138, size: tall ? 46 : 40, a: 'r', c: w.ink }, t - 0.3)] });
  }],
  [17.5, 21, (t) => { // type weight is compute
    const R = [[2, CU.wots16], [4, CU.xmss], [3, CU.wots256], [0, CU.falcon512], [1, CU.mldsa44]], top = tall ? 400 : 190, foot = tall ? 150 : 74, h = (H - top - foot) / R.length;
    return blank({ world: 0, wall: '#10131a', items: [rise({ k: 'd', s: tall ? 'Heavier type,\nmore compute' : 'Heavier type, more compute', x: M, y: tall ? 130 : 62, size: tall ? 118 : 88, c: '#fff' }, t), ...R.flatMap(([i, cu], r) => {
      const w = WO[i], d = 0.12 + r * 0.12, k = io((t - d) / 1.15), y = top + r * h, sz = tall ? 112 : 128;
      return [{ k: 'box', x: 0, y, w: W * out((t - d * 0.6) / 0.4), h: h + 1, bg: w.wall }, { k: 'box', x: 0, y, w: (W * cu * k) / 1.4e6, h: h + 1, bg: i === 4 ? '#2c5296' : w.floor },
        { k: 'd', s: w.name, x: M, y: y + (tall ? h * 0.16 : (h - sz) / 2 + 6), size: sz, wt: Math.round(lerp(100, 150 + 750 * (cu / CU.mldsa44), k)), c: w.ink, o: c01((t - d) / 0.15) },
        { k: 'd', s: fmt(cu * k), x: tall ? M : W - M, y: tall ? y + h * 0.6 : y + h / 2 - 40, size: tall ? 80 : 72, a: tall ? 'l' : 'r', c: w.ink, o: c01((t - d) / 0.15) }];
    }), { k: 't', s: 'Net compute units per verification, measured on Solana devnet.', x: M, y: H - foot + (tall ? 46 : 18), size: tall ? 31 : 29, c: '#fff', o: c01((t - 0.5) / 0.3) }] });
  }],
  [21, 24, (t) => { // the weave
    const w = WO[3], s = 'satoshi', sz = tall ? 150 : 128, y = tall ? 560 : 300;
    return blank({ world: 3, items: [rise({ k: 'd', s: tall ? 'Sign your\nname, see\nits weave' : 'Sign your name, see its weave', x: M, y: M, size: tall ? sz : 100, c: w.ink }, t), { k: 'weave', s, x: M, y, w: W - 2 * M, h: H - y - M, t: io((t - 0.15) / 1.7) }] });
  }],
  [24, 27, (t) => { // the coin
    const land = t - 0.36, k = io(t / 3);
    return { world: 0, hz: seat, word: 'QILO', wordSize: H * (tall ? 0.29 : 0.55), wordY: tall ? H * 0.075 : 0, wordFit: 0.96,
      gl: { i: 0, coin: tall ? 1.25 : 1.08, base: 0, drop: lerp(0, 1, inn(t / 0.36)) - bounce(land) * 0.25, spin: -0.35 + (1 - out(t / 2.1)) * -13, tilt: 0.1, cam: cam({ y: 1.7, z: (tall ? 12.4 : 8) - k * 0.9, ty: tall ? 1.1 : 1.36 }) },
      items: [...logo('#2b1300'), rise({ k: 'd', s: 'Launching on\npump.fun', x: W - M, y: M * 0.8, size: tall ? 98 : 84, a: 'r', c: '#2b1300' }, land), rise({ k: 't', s: 'Funding hosting and development\nfor the open signature bench', x: M, y: H - M - (tall ? 110 : 92), size: tall ? 44 : 37, c: '#2b1300' }, land - 0.25)] };
  }],
  [27, 30, (t) => { // sign-off: ring lands on its plate
    const s = tall ? 250 : 270, tw = s * 2.02, x0 = (W - s * 1.1 - tw) / 2, y = H / 2 - s * 0.72, k = out(t / 0.5);
    return blank({ world: 0, items: [{ k: 'mark', x: x0, y: y - (1 - inn(t / 0.26)) * H * 0.7 + (t > 0.26 ? -Math.abs(Math.sin((t - 0.26) * 15)) * 34 * Math.exp(-(t - 0.26) * 7) : 0), size: s, c: '#2b1300' }, { k: 'd', s: 'Qilo', x: x0 + s * 1.1, y: y + s * 0.1, size: s * 0.86, c: '#2b1300', wt: Math.round(lerp(100, 800, io((t - 0.15) / 0.7))), o: c01((t - 0.15) / 0.1), clip: `inset(-20% ${(1 - k) * 100}% -20% 0)` },
      rise({ k: 'd', s: tall ? 'Post-quantum\nsignatures, weighed.' : 'Post-quantum signatures, weighed.', x: W / 2, y: y + s * 1.28, size: tall ? 72 : 62, a: 'c', c: '#2b1300' }, t - 0.6)] });
  }],
];
const WIPE = 0.17, nextCol = { 2.5: '#2b1300', 6: '#d2e9fe', 8: '#c8f3d7', 10: '#ffd3e3', 12: '#28497f', 14: '#04224a', 17.5: '#8fdcae', 21: '#42031f', 24: '#ffc766', 27: '#2b1300' };
function frame(t) {
  const [a, , f] = SCENES.find(([s, e]) => t >= s && t < e) ?? SCENES.at(-1), spec = { w: W, h: H, ...f(t - a) };
  for (const [cut, col] of Object.entries(nextCol)) { // a slab of the next world's colour sweeps across every cut
    const d = t - Number(cut);
    if (d >= -WIPE && d < 0) spec.items.push({ k: 'box', x: 0, y: H * (1 - io((d + WIPE) / WIPE)), w: W, h: H, bg: col });
    else if (d >= 0 && d < WIPE) spec.items.push({ k: 'box', x: 0, y: -H * io(d / WIPE), w: W, h: H, bg: col });
  }
  return spec;
}

mkdirSync('../launch/video', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.routeWebSocket(/.*/, () => {}); await p.goto('http://localhost:5173/poster.html'); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 });
WO = await p.evaluate(() => window.WORLDS);
const snap = async (t, o) => { await p.evaluate((s) => window.poster(s), frame(t)); return p.screenshot({ type: 'jpeg', quality: 95, ...o }); };
if (sheet) {
  const at = [1, 2.2, 3.3, 5.2, 6.9, 8.28, 9.2, 11, 13, 14.9, 16.8, 18.4, 20.3, 21.8, 23.5, 25, 26.5, 27.6, 29.5, 5.93];
  for (const [i, t] of at.entries()) await snap(t, { path: `tmp/t${String(i).padStart(2, '0')}.jpg` });
} else {
  const file = `../launch/video/qilo-launch-${tall ? '9x16' : '16x9'}.mp4`, t0 = Date.now();
  const ff = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-i', 'tmp/launch.wav', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '256k', '-t', String(DUR), '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = 0; f < FPS * DUR; f++) {
    const buf = await snap(f / FPS);
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (f % 150 === 0) console.log(`frame ${f}, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); console.log('done', file);
}
await b.close();
