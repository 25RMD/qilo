// Filters the studio lighting once and saves it as web/src/stage/light.webp. Run after changing studioEnv() in stage.ts.
// Needs the dev server: npm run dev in web, then `node light.mjs` here.
import { chromium } from 'playwright-core';
import { statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
await p.goto('http://localhost:5173/method');
const r = await p.evaluate(async () => {
  const { studioEnv, createStage, room } = await import('/src/stage/stage.ts'), { WORLDS } = await import('/src/stage/worlds.ts'), { LIGHT_MAX, LIGHT_SIZE, LIGHT_LEVELS } = await import('/src/stage/light.ts');
  const { renderer } = createStage(document.createElement('canvas')), C = room(WORLDS[0]).lamp.constructor, rt = studioEnv(renderer, { lamp: new C(1, 0, 0), wall: new C(0, 1, 0), floor: new C(0, 0, 1) }), gl = renderer.getContext();
  if (rt.width !== LIGHT_SIZE || rt.texture.mipmaps.length !== LIGHT_LEVELS) throw new Error(`three.js now uses ${rt.width}px and ${rt.texture.mipmaps.length} levels: update light.ts`);
  const f = (x) => { const e = (x >> 10) & 31, m = x & 1023; return e ? 2 ** (e - 15) * (1 + m / 1024) : (m / 1024) * 2 ** -14; };
  let w = LIGHT_SIZE * 6, h = 0, y = 0, max = [0, 0, 0];
  for (let l = 0; l < LIGHT_LEVELS; l++) h += LIGHT_SIZE >> l;
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = cv.getContext('2d');
  g.fillRect(0, 0, w, h);
  for (let l = 0; l < LIGHT_LEVELS; l++) {
    const s = LIGHT_SIZE >> l, half = new Uint16Array(s * s * 4);
    for (let face = 0; face < 6; face++) {
      renderer.setRenderTarget(rt, face, l); gl.readPixels(0, 0, s, s, gl.RGBA, gl.HALF_FLOAT, half);
      const im = g.createImageData(s, s);
      for (let i = 0; i < half.length; i++) { const v = f(half[i]); if (i % 4 === 3) im.data[i] = 255; else { const c = i % 4; max[c] = Math.max(max[c], v); im.data[i] = Math.round(Math.sqrt(Math.min(1, v / LIGHT_MAX[c])) * 255); } }
      g.putImageData(im, face * s, y);
    }
    y += s;
  }
  return { w, h, max, png: cv.toDataURL('image/png').split(',')[1] };
});
const buf = Buffer.from(r.png, 'base64');
const out = fileURLToPath(new URL('../web/src/stage/light.webp', import.meta.url));
execFileSync('python', ['-c', "import sys,io;from PIL import Image;Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB').save(sys.argv[1],lossless=True,quality=100,method=6)", out], { input: buf });
console.log(`${r.w}x${r.h}, brightest ${r.max.map((x) => x.toFixed(2))}, ${Math.round(statSync(out).size / 1024)} KB`);
await b.close();
