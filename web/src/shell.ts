import { gsap } from 'gsap';
import Lenis from 'lenis';
import './sound.ts';

/** Shared by every page: menu, current link, entrances, fitted words. */
document.documentElement.classList.add('js');
const menu = document.querySelector<HTMLButtonElement>('.menu');
menu?.addEventListener('click', () => {
  const open = menu.getAttribute('aria-expanded') !== 'true';
  menu.setAttribute('aria-expanded', String(open));
  menu.textContent = open ? 'Close' : 'Menu';
  document.body.classList.toggle('menu-open', open);
  if (open) scroller?.stop(); else scroller?.start();
});

export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Eased wheel scrolling on one shared clock with GSAP. Touch and reduced motion keep native scrolling. */
export const scroller = reduced ? null : new Lenis({ lerp: 0.14, anchors: true, prevent: (n) => n.tagName === 'PRE' || n.tagName === 'SELECT' });
gsap.ticker.lagSmoothing(0); // stay on real time, so a reading always lands on schedule even when frames are late
if (scroller) gsap.ticker.add((t) => scroller.raf(t * 1000));
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
export const watch = (root: ParentNode = document) => root.querySelectorAll('[data-in]').forEach((e) => io.observe(e));
watch();

/** Stretches a word along the font's width axis until it fills `target` pixels. */
export function fitWord(el: HTMLElement, target: number) {
  let lo = 50, hi = 150;
  for (let k = 0; k < 7; k++) {
    const mid = (lo + hi) / 2;
    el.style.fontStretch = `${mid}%`;
    if (el.getBoundingClientRect().width > target) hi = mid; else lo = mid;
  }
  el.style.fontStretch = `${lo}%`;
}
const foot = document.querySelector<HTMLElement>('.foot-word');
if (foot) document.fonts.load('900 100px "Anybody Variable"').then(() => {
  const fit = () => fitWord(foot, foot.parentElement!.clientWidth - 2 * parseFloat(getComputedStyle(foot.parentElement!).paddingLeft));
  fit(); addEventListener('resize', fit);
});
