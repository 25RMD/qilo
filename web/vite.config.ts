import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const bench = (p: string) => here(`../bench/${p}`);

/** Replaces <!--include:name--> with partials/name.html, and marks the current page in the header, so it is right from the first paint. */
const partials: Plugin = {
  name: 'partials',
  transformIndexHtml: { order: 'pre', handler: (html, ctx) => {
    const page = ctx.filename.split(/[\\/]/).pop()!;
    html = html.replace('<!--include:splash.js-->', () => readFileSync(here('partials/splash.js'), 'utf8').trim());
    html = html.replace(/<!--include:(\w+)-->/g, (_, n) => readFileSync(here(`partials/${n}.html`), 'utf8').trim());
    return page === 'index.html' ? html.replace('<header class="nav">', '<header class="nav on-stage">') : html.replace('<header class="nav">', '<header class="nav on-page">').replace(`<a href="./${page.replace('.html', '')}">`, `<a href="./${page.replace('.html', '')}" aria-current="page">`);
  } },
};
/** The bench appears complete: its first paint waits for the script that fills the tables. */
const complete: Plugin = {
  name: 'complete-first-paint', apply: 'build',
  transformIndexHtml: { order: 'post', handler: (html, ctx) => ctx.filename.endsWith('bench.html') ? html.replace('<script type="module"', '<script type="module" blocking="render"') : html },
};
/** The landing page carries its own styles, so the splash paints with the HTML, and fetches the 3D engine from the first moment. */
const instant: Plugin = {
  name: 'instant-landing', apply: 'build',
  transformIndexHtml: { order: 'post', handler: (html, ctx) => {
    if (!ctx.filename.endsWith('index.html') || !ctx.bundle) return html;
    const files = Object.keys(ctx.bundle), js = files.filter((f) => /assets\/(stage|light)-.*\.js$/.test(f)), light = files.find((f) => /assets\/light-.*\.webp$/.test(f));
    const early = [...js.map((f) => `<link rel="modulepreload" crossorigin href="./${f}">`), ...(light ? [`<link rel="preload" as="fetch" crossorigin href="./${light}">`] : [])].join('\n  ');
    return html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/g, (tag, file) => {
      const css = ctx.bundle![file];
      return css?.type === 'asset' ? `<style>${String(css.source).replaceAll('../fonts/', './fonts/')}</style>` : tag;
    }).replace('</head>', () => `  ${early}\n</head>`);
  } },
};
const pages = ['index', 'bench', 'weigh', 'method', 'token', 'brand'];

// The shared library lives in ../bench/src/lib and resolves its dependencies from ../bench/node_modules.
// Aliasing the same packages here keeps a single copy in the bundle.
export default defineConfig({
  base: './',
  appType: 'mpa', // an unknown path is a 404 here too, as it is on the live site
  plugins: [partials, complete, instant],
  resolve: {
    alias: {
      '@bench': bench('src/lib'),
      '@solana/web3.js': bench('node_modules/@solana/web3.js'),
    },
  },
  server: { fs: { allow: ['..'] } },
  build: {
    target: 'es2022', chunkSizeWarningLimit: 1500,
    rollupOptions: { input: Object.fromEntries(pages.map((p) => [p, here(`${p}.html`)])) },
  },
});
