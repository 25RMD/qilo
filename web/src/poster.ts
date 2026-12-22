import '@fontsource-variable/anybody/standard.css';
import '@fontsource-variable/instrument-sans/wght.css';
import { fitWord } from './shell.ts';
import { DEFAULT, createStage, type StageState } from './stage/stage.ts';
import { WORLDS } from './stage/worlds.ts';
import { digitsOf, drawWeave } from './weave.ts';

/** Text or shape on top of the set. Positions and sizes are in output pixels. */
interface Item { k: 'd' | 't' | 'box' | 'mark' | 'weave' | 'img' | 'dots'; n?: number; cols?: number; s?: string; x: number; y: number; size?: number; w?: number; h?: number; c?: string; bg?: string; wt?: number; st?: number; a?: 'l' | 'c' | 'r'; o?: number; r?: number; t?: number; clip?: string }
interface Poster { w: number; h: number; world: number; hz?: number; word?: string | null; wordSize?: number; wordFit?: number; wordY?: number; wordO?: number; gl?: Partial<StageState> | null; items?: Item[]; wall?: string; floor?: string }

const $ = (id: string) => document.getElementById(id)!;
const MARK = 'M46 6a38 38 0 1 0 0 76 38 38 0 0 0 0-76Zm0 21a17 17 0 1 1 0 34 17 17 0 0 1 0-34ZM44 74h52v20H44z';
await Promise.all([...['100', '300', '600', '800', '900'].map((w) => `${w} 100px "Anybody Variable"`), '550 40px "Instrument Sans Variable"'].map((f) => document.fonts.load(f)));
const gl = $('gl') as HTMLCanvasElement;
const stage = createStage(gl, { preserve: true, shadow: 4096, digits: digitsOf('Qilo') });
let dims = '', fitKey = '';

function poster(p: Poster) {
  const w = WORLDS[p.world]!, root = $('p'), hz = p.hz ?? 0.31;
  root.style.cssText = `width:${p.w}px;height:${p.h}px;background:${p.wall ?? w.wall}`;
  $('floor').style.cssText = `height:${hz * 100}%;background:${p.floor ?? w.floor}`;
  const word = $('word'), ws = p.wordSize ?? p.h * 0.5;
  word.hidden = p.word === null;
  word.textContent = p.word ?? w.word;
  word.style.color = w.big; word.style.fontSize = `${ws}px`; word.style.opacity = String(p.wordO ?? 1);
  word.style.bottom = `${p.h * hz - ws * 0.105 + (p.wordY ?? 0)}px`;
  const fk = `${word.textContent}${ws}${p.wordFit ?? 0.95}${p.w}`;
  if (fk !== fitKey) { fitKey = fk; fitWord(word, p.w * (p.wordFit ?? 0.95)); }
  gl.style.display = p.gl === null ? 'none' : 'block';
  if (p.gl !== null) {
    const d = `${p.w}x${p.h}`;
    if (d !== dims) { dims = d; stage.resize(p.w, p.h, 1); gl.style.width = `${p.w}px`; gl.style.height = `${p.h}px`; }
    stage.render({ ...DEFAULT, i: p.world, ...p.gl, cam: { ...DEFAULT.cam, ...(p.gl?.cam ?? {}) } });
  }
  const ui = $('ui'); ui.textContent = '';
  for (const it of p.items ?? []) {
    let e: HTMLElement | SVGSVGElement;
    const ax = it.a === 'c' ? 'translateX(-50%)' : it.a === 'r' ? 'translateX(-100%)' : '', col = it.c ?? w.ink;
    if (it.k === 'mark') {
      e = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      e.setAttribute('viewBox', '0 0 100 100'); e.innerHTML = `<path fill="${col}" fill-rule="evenodd" d="${MARK}"/>`;
      e.style.width = e.style.height = `${it.size}px`;
    } else if (it.k === 'weave') {
      const c = document.createElement('canvas'); c.width = it.w!; c.height = it.h!; drawWeave(c, it.s!, it.t ?? 1); e = c;
    } else if (it.k === 'dots') { // one dot per byte: key, signature, message, envelope of ML-DSA-44
      const c = document.createElement('canvas'), n = it.cols!, s = it.w! / n, g = c.getContext('2d')!; c.width = it.w!; c.height = it.h!;
      const b = [w.pk, w.pk + w.sig, w.pk + w.sig + 32, w.tx], col2 = [w.ink, '#0a3fae', '#ffffff', w.on];
      for (let k = 0; k < 4096; k++) {
        const on = k < it.n!, near = on ? Math.max(0, 1 - (it.n! - k) / 160) : 0;
        g.fillStyle = on ? col2[b.findIndex((e2) => k < e2)]! : w.floor;
        g.beginPath(); g.arc((k % n + 0.5) * s, (Math.floor(k / n) + 0.5) * s, s * (on ? 0.41 + near * 0.35 : 0.2), 0, 6.3); g.fill();
      }
      e = c;
    } else if (it.k === 'img') {
      const im = new Image(); im.src = it.s!; im.style.width = `${it.w}px`; e = im;
    } else {
      e = document.createElement('div');
      if (it.k !== 'box') { e.className = it.k; e.textContent = it.s ?? ''; e.style.fontSize = `${it.size}px`; e.style.color = col; e.style.textAlign = it.a === 'c' ? 'center' : it.a === 'r' ? 'right' : 'left'; }
      if (it.wt) e.style.fontWeight = String(it.wt);
      if (it.st) e.style.fontStretch = `${it.st}%`;
      if (it.k === 'box') { e.style.width = `${it.w}px`; e.style.height = `${it.h}px`; }
      if (it.bg) e.style.background = it.bg;
      if (it.r) e.style.borderRadius = `${it.r}px`;
    }
    Object.assign(e.style, { left: `${it.x}px`, top: `${it.y}px`, opacity: String(it.o ?? 1), clipPath: it.clip ?? '' });
    if (ax) e.style.transform = ax;
    ui.append(e);
  }
}
Object.assign(window, { poster, WORLDS });
document.title = 'ready';
