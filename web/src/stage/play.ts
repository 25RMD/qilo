import type { Stage } from './stage.ts';

/** Lets people play with the set: move to stir the parts, click or tap to burst them, drag to spin. */
export function createPlay(canvas: HTMLElement, area: HTMLElement, still: boolean) {
  let x = 0, y = 0, lastX = 0, lastY = 0, over = false, held = false, burst = false, fresh = true, downX = 0, downY = 0, downAt = 0;
  const play = { turn: 0, energy: 0, get held() { return held; }, get over() { return over; }, get x() { return x; }, get y() { return y; }, tick, onBurst: () => {} };
  const at = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); x = ((e.clientX - r.left) / r.width) * 2 - 1; y = 1 - ((e.clientY - r.top) / r.height) * 2; };
  let dragX = 0;
  canvas.addEventListener('pointerdown', (e) => { held = true; at(e); fresh = true; dragX = downX = e.clientX; downY = e.clientY; downAt = e.timeStamp; canvas.setPointerCapture(e.pointerId); });
  area.addEventListener('pointermove', (e) => {
    at(e); if (!over) fresh = true; over = e.pointerType !== 'touch' || held;
    if (held) { play.turn = (e.clientX - dragX) * 0.009; spun += play.turn; dragX = e.clientX; }
  });
  canvas.addEventListener('pointerup', (e) => {
    held = false;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) < 7 && e.timeStamp - downAt < 350) { at(e); burst = true; if (!still) play.onBurst(); }
    if (e.pointerType === 'touch') over = false;
  });
  canvas.addEventListener('pointercancel', () => { held = over = false; });
  area.addEventListener('pointerleave', () => { over = false; });
  let spun = 0;
  /** Advances the play by one frame and returns how far the sculpture should turn. */
  function tick(stage: Stage, seconds: number) {
    const step = Math.min(4, seconds * 60);
    if (!held) { play.turn *= Math.pow(0.94, step); spun += play.turn * step; }
    if (fresh) { lastX = x; lastY = y; fresh = false; }
    if (!still) play.energy = stage.stir(over || burst ? { x, y, dx: x - lastX, dy: y - lastY } : null, burst, play.turn, seconds);
    burst = false; lastX = x; lastY = y;
    const t = spun; spun = 0; return t;
  }
  return play;
}
