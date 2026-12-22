// The pinned video, stepped frame by frame from web/film.html. Needs `npm run dev` in ../web.
// node pinned.mjs --sheet 0,2.5,8     stills at those beats, tiled into tmp/sheet.jpg
// node pinned.mjs --cues              writes the sound cues for pinned-sound.py
// node pinned.mjs --part 0/3          renders one third of the frames to tmp/pinned-0.mp4 (run the parts side by side)
// node pinned.mjs --join              joins the parts with tmp/pinned.wav (from pinned-sound.py)
import { chromium } from 'playwright-core';
import ffmpeg from 'ffmpeg-static';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? null : process.argv[i + 1] ?? ''; };
const FPS = 60, OUT = '../launch/video/qilo-pinned-16x9.mp4';
mkdirSync('tmp', { recursive: true }); mkdirSync('../launch/video', { recursive: true });
if (arg('join') !== null) {
  const n = Number(arg('join') || 3); writeFileSync('tmp/parts.txt', Array.from({ length: n }, (_, i) => `file 'pinned-${i}.mp4'`).join('\n'));
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'concat', '-i', 'tmp/parts.txt', '-i', 'tmp/pinned.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-t', '45', '-movflags', '+faststart', OUT], { stdio: 'inherit' });
  console.log(OUT); process.exit();
}
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('ERR', m.text().slice(0, 300)));
await p.routeWebSocket(/.*/, () => {}); // no live reload: an edit must not restart the page mid-render
await p.goto('http://localhost:5173/film.html'); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 });
const shot = async (t, n, q = 0.95) => Buffer.from((await p.evaluate(([t, n, q]) => { window.frame(t, n); return document.getElementById('c').toDataURL('image/jpeg', q); }, [t, n, q])).split(',')[1], 'base64');
writeFileSync('tmp/cues.json', JSON.stringify(await p.evaluate(() => window.CUES)));
if (arg('cues') !== null) console.log('tmp/cues.json');
else if (arg('sheet')) {
  const at = arg('sheet').split(',').map(Number), B = 60 / 128;
  for (const [i, x] of at.entries()) writeFileSync(`tmp/p${String(i).padStart(2, '0')}.jpg`, await shot(x * B, Number(arg('n') ?? 0), 0.85));
  const cols = Number(arg('cols') ?? 4);
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-start_number', '0', '-i', 'tmp/p%02d.jpg', '-frames:v', '1', '-vf', `trim=end_frame=${at.length},scale=${Math.floor(2000 / cols)}:-1,tile=${cols}x${Math.ceil(at.length / cols)}:padding=4`, 'tmp/sheet.jpg']);
} else {
  const [k, n] = arg('part').split('/').map(Number), total = FPS * 45, from = Math.round((total * k) / n), to = Math.round((total * (k + 1)) / n), t0 = Date.now();
  const ff = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', `tmp/pinned-${k}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = from; f < to; f++) { const buf = await shot(f / FPS, 0); if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r)); if ((f - from) % 120 === 0) console.log(`part ${k}: ${f - from}/${to - from}, ${((Date.now() - t0) / 1000).toFixed(0)}s`); }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); console.log('done part', k);
}
await b.close();
