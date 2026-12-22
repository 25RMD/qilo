// Times one frame of each sculpture on this machine's graphics chip, and saves a contact sheet: node speed.mjs [name]
// Needs the dev server: npm run dev in web.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
const name = process.argv[2] ?? 'now'; mkdirSync('tmp', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 1500)); });
await p.goto('http://localhost:5173/method');
const r = await p.evaluate(async () => {
  const { createStage, DEFAULT } = await import('/src/stage/stage.ts'), { loadLight } = await import('/src/stage/light.ts'), { digitsOf } = await import('/src/weave.ts');
  const cv = document.createElement('canvas'), light = await loadLight(), s = createStage(cv, { digits: digitsOf('Qilo'), shadow: 1024, live: true, light, preserve: true });
  const gl = s.renderer.getContext(), px = new Uint8Array(4), done = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const cam = { x: 0, y: 1.9, z: 9.9, tx: 0, ty: 1.3, fov: 30 }, out = [], sheet = Object.assign(document.createElement('canvas'), { width: 3600, height: 1500 }), g = sheet.getContext('2d');
  const wall = ['#ffa51f', '#9fd0fb', '#8fdcae', '#ffa9c8', '#17305c'];
  for (let i = 0; i < 5; i++) {
    s.resize(1440, 900, 2); await s.warm(i);
    const f = (k) => s.render({ ...DEFAULT, i, cam, spin: 0.5 + k * 0.01, time: k / 60 });
    for (let k = 0; k < 20; k++) f(k); done();
    const runs = []; let cpu = 0;
    for (let q = 0; q < 5; q++) { const t = performance.now(); for (let k = 0; k < 40; k++) f(k); cpu += performance.now() - t; done(); runs.push((performance.now() - t) / 40); }
    runs.sort((a, c) => a - c);
    out.push({ i, frameMs: +runs[2].toFixed(2), cpuMs: +(cpu / 200).toFixed(2), tris: s.renderer.info.render.triangles });
    s.resize(720, 750, 2); s.render({ ...DEFAULT, i, spin: 0.5, time: 3, cam: { x: 0, y: 1.9, z: 7.4, tx: 0, ty: 1.02, fov: 30 } });
    g.fillStyle = wall[i]; g.fillRect(i * 720, 0, 720, 750); g.drawImage(cv, i * 720, 0, 720, 750);
    s.render({ ...DEFAULT, i, spin: 0.5, time: 3, cam: { x: 0, y: 1.7, z: 3.4, tx: 0.1, ty: 1.45, fov: 30 } });
    g.fillRect(i * 720, 750, 720, 750); g.drawImage(cv, i * 720, 750, 720, 750);
  }
  const d = gl.getExtension('WEBGL_debug_renderer_info');
  return { out, gpu: d && gl.getParameter(d.UNMASKED_RENDERER_WEBGL), png: sheet.toDataURL('image/webp', 0.92).split(',')[1] };
});
console.log(r.gpu); console.table(r.out); writeFileSync(`tmp/look-${name}.webp`, Buffer.from(r.png, 'base64'));
await b.close();
