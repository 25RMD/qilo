// Renders every still the site and brand kit use from the live 3D stage. Needs `npm run dev` in ../web.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const OUT = '../web/public/stills', BR = '../web/public/brand', TMP = 'tmp';
mkdirSync(TMP, { recursive: true });
const W = [['falcon512', '#ffa51f', '#f58204'], ['mldsa44', '#9fd0fb', '#6fb0f0'], ['wots16', '#8fdcae', '#55bd84'], ['wots256', '#ffa9c8', '#f2719f'], ['xmss', '#17305c', '#0e2146']];
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1600, height: 1600 }, deviceScaleFactor: 1 });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:5173/lab.html'); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 });
const py = (code, ...a) => execFileSync('python', ['-c', code, ...a], { stdio: 'inherit' });
async function shot(out, w, h, o, bg) { if (process.env.ONLY && !process.env.ONLY.split(',').some((x) => out.includes(x))) return; // rendered 2x on tall/wide stills, then downsampled for clean edges
  const k = Math.min(2, 2400 / Math.max(w, h)), vw = Math.round(w * k), vh = Math.round(h * k);
  await p.setViewportSize({ width: vw, height: vh });
  await p.evaluate(([a, c, s]) => window.shot(a, c, s), [vw, vh, o]);
  await p.screenshot({ path: `${TMP}/s.png`, omitBackground: true });
  py(`import sys
from PIL import Image
src,out,w,h,wall,floor,hz=sys.argv[1:8]; w=int(w);h=int(h)
im=Image.open(src).convert('RGBA').resize((w,h),Image.LANCZOS)
if wall!='-':
    b=Image.new('RGBA',(w,h),wall); b.paste(Image.new('RGBA',(w,h),floor),(0,int(h*float(hz)))); b.alpha_composite(im); im=b.convert('RGB')
im.save(out,quality=90)`, `${TMP}/s.png`, out, String(w), String(h), ...(bg ?? ['-', '-', '0']).map(String));
  console.log(out);
}
for (let i = 0; i < 5; i++) {
  await shot(`${OUT}/${W[i][0]}-chip.webp`, 200, 232, { i, spin: 0.5, base: 0, cam: { y: 1.5, z: 5.6, ty: 1.18 } });
  await shot(`${OUT}/${W[i][0]}-cut.webp`, 1200, 1200, { i, spin: 0.5, cam: { y: 1.9, z: 7.6, ty: 0.95 } });
}
await shot(`${OUT}/place.webp`, 1600, 1000, { i: 0, drop: 0.86, spin: 0.9, reading: 0, cam: { x: -3.6, y: 2.3, z: 7, ty: 1.2 } }, [W[0][1], W[0][2], 0.62]);
await shot(`${OUT}/zero.webp`, 1600, 1000, { i: 2, build: 0, drop: 0, reading: 0, cam: { x: 2.2, y: 1.5, z: 4.5, ty: -0.12 } }, [W[2][1], W[2][2], 0.45]);
await shot(`${OUT}/read.webp`, 1600, 1000, { i: 3, spin: 0.35, cam: { x: -1.9, y: 0.9, z: 5.2, ty: 0.42 } }, [W[3][1], W[3][2], 0.66]);
await shot(`${BR}/coin.webp`, 1000, 1000, { i: 0, coin: 1, base: 0, drop: 1, spin: -0.42, tilt: 0.12, cam: { y: 1.25, z: 5.1, ty: 1.2 } });
await shot(`${BR}/coin.png`, 1000, 1000, { i: 0, coin: 1, base: 0, drop: 1, spin: -0.2, tilt: 0.06, cam: { y: 1.25, z: 4.9, ty: 1.2 } }, ['#ffa51f', '#ffa51f', 1]);
await b.close();
