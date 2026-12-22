import { fmt, type World } from './worlds.ts';
import type { StageState } from './state.ts';
import type { Stage } from './stage.ts';

/** The scale's display, set as real text over the 3D so it stays sharp at any render resolution. */
export function createReading(canvas: HTMLCanvasElement) {
  const el = document.createElement('div'), num = document.createElement('b'), unit = document.createElement('span');
  el.className = 'lcd'; el.setAttribute('aria-hidden', 'true'); el.append(num, unit); canvas.after(el);
  let id = '';
  return {
    /** Seats the text on the display. Whole pixels keep the type crisp. */
    place(stage: Stage, cam: StageState['cam'], W: number, H: number) {
      const d = stage.display(cam), h = Math.round(d.h * H), px = (n: number) => `${Math.round(n)}px`;
      Object.assign(el.style, { left: px(d.x * W), top: px(d.y * H), width: px(d.w * W), height: px(h), fontSize: px(h * 0.74), transformOrigin: `${px(W / 2 - Math.round(d.x * W))} ${px(H * 0.69 - Math.round(d.y * H))}` });
    },
    show(w: World, share: number, bytes = false) {
      const cu = !bytes && w.cu !== null, text = fmt((cu ? w.cu! : w.sig) * Math.min(1, Math.max(0, share)));
      if (num.textContent !== text) num.textContent = text;
      const key = w.id + cu;
      if (key !== id) { id = key; el.style.color = w.lcdInk; unit.textContent = cu ? 'CU' : 'bytes'; }
    },
  };
}
