// The coin teaser: an 8 s seamless loop. Every time the coin turns edge-on, the next Qilo colour opens from behind it.
// node teaser.mjs square|wide [--sheet]   (needs `npm run dev` in ../web)
import { chromium } from 'playwright-core';
import ffmpeg from 'ffmpeg-static';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const wide = process.argv[2] === 'wide', sheet = process.argv.includes('--sheet');
const W = wide ? 1920 : 1080, H = 1080, FPS = 60, TURN = 1.6, DUR = 5 * TURN;
mkdirSync('tmp', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:5173/poster.html'); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 });
const WO = await p.evaluate(() => window.WORLDS);
const frame = (t) => {
  const u = t / TURN, k = Math.floor(u) % 5, q = u - Math.floor(u);
  // half a turn per beat: lingers face-on, whips through the edge. Both faces match, so five half turns loop.
  const spin = Math.PI * (k + q) - 0.36 * Math.sin(2 * Math.PI * q);
  const a = WO[k], n = WO[(k + 1) % 5], o = Math.min(1, Math.max(0, (q - 0.5) / 0.3)), open = 50 * (1 - Math.pow(1 - o, 3));
  const wall = `linear-gradient(90deg, ${a.wall} ${50 - open}%, ${n.wall} ${50 - open}% ${50 + open}%, ${a.wall} ${50 + open}%)`;
  const s = Math.sin((2 * Math.PI * t) / DUR);
  return { w: W, h: H, world: 0, hz: 0, word: null, wall, gl: { i: 0, coin: 1, base: 0, drop: 1, spin, tilt: 0.1 + 0.05 * s, cam: { x: 0, y: 1.3, z: 5.6, ty: 1.12 } },
    items: [{ k: 'd', s: 'Soon', x: W / 2, y: H - 118, size: 60, a: 'c', c: q < 0.53 ? a.ink : n.ink }] };
};
const snap = async (t, o) => { await p.evaluate((s) => window.poster(s), frame(t)); return p.screenshot({ type: 'jpeg', quality: 95, ...o }); };
if (sheet) for (let i = 0; i < 12; i++) await snap([0, 0.4, 0.7, 0.8, 0.9, 1.05, 1.6, 2.5, 3.2, 4.8, 6.4, 7.98][i], { path: `tmp/c${String(i).padStart(2, '0')}.jpg` });
else {
  execFileSync('python', ['teaser-sound.py'], { stdio: 'inherit' });
  mkdirSync('../launch/video', { recursive: true });
  const file = `../launch/video/qilo-teaser-${wide ? '16x9' : '1x1'}.mp4`;
  const ff = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-i', 'tmp/teaser.wav', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '256k', '-t', String(DUR), '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = 0; f < FPS * DUR; f++) { const buf = await snap(f / FPS); if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r)); }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); console.log('done', file);
}
await b.close();
