// node pages.mjs <page> <width> <height> <out-prefix> [scrollY...] - screenshots for review
import { chromium } from 'playwright-core';
const [page, w, h, out, ...ys] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, isMobile: +w < 700, hasTouch: +w < 700 });
p.on('console', (m) => m.type() === 'error' && console.log('console:', m.text())); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto(`http://localhost:5173/${page}`, { waitUntil: 'load' }); await p.waitForTimeout(3800);
const H = await p.evaluate(() => [document.documentElement.scrollHeight, document.documentElement.scrollWidth]); console.log('height, width', H.join(' '));
let n = 0;
for (const y of ys) { const t = y.startsWith('#') ? await p.evaluate((s) => document.querySelector(s).getBoundingClientRect().top + scrollY, y) : +y; await p.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), t); await p.waitForTimeout(2300); await p.screenshot({ path: `${out}${n++}.png` }); }
await b.close();
