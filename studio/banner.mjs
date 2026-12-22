// X header, 3:1, saved at 3000x1000 (twice X's 1500x500) so it stays sharp. Needs `npm run dev` in ../web.
// X covers the lower left with the avatar and trims the top and bottom on phones, so the banner is
// wordless: the left stays plain and the sculptures sit in the middle band.
import { chromium } from 'playwright-core';
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('tmp', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const lab = await b.newPage({ viewport: { width: 520, height: 600 } });
await lab.goto('http://localhost:5173/lab.html'); await lab.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 });
const img = [];
for (let i = 0; i < 5; i++) {
  await lab.evaluate((s) => window.shot(520, 600, s), { i, spin: 0.5, base: 0, cam: { y: 1.5, z: 5.9, ty: 1.3 } });
  img.push('data:image/png;base64,' + (await lab.screenshot({ omitBackground: true })).toString('base64'));
}
const p = await b.newPage({ viewport: { width: 1500, height: 500 }, deviceScaleFactor: 2 });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:5173/poster.html'); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 });
const W = await p.evaluate(() => window.WORLDS), X0 = 225, PW = 210, HZ = 345, items = [];
// X crops differently by surface (full 3:1 on the profile, about 2.5:1 in hover cards, trimmed top and bottom on phones),
// so the five sculptures sit together in the middle 1000px and the outer colours simply run to the edges.
W.forEach((w, i) => {
  const x = i === 0 ? 0 : X0 + i * PW, wd = i === 0 ? X0 + PW : i === 4 ? 1500 - x : PW;
  items.push({ k: 'box', x, y: 0, w: wd + 1, h: 500, bg: w.wall }, { k: 'box', x, y: HZ, w: wd + 1, h: 500 - HZ, bg: w.floor }, { k: 'img', s: img[i], x: X0 + i * PW + PW / 2 - 103, y: 118, w: 206 });
});
await p.evaluate((s) => window.poster(s), { w: 1500, h: 500, world: 0, hz: 0, word: null, gl: null, items });
await p.waitForTimeout(500);
await p.screenshot({ path: '../web/public/brand/banner.png' });
for (const f of ['brand/banner.png', 'x-banner.png']) copyFileSync('../web/public/brand/banner.png', `../launch/${f}`);
await b.close();
