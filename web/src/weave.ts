import { sha256 } from '@bench/sha.ts';
import { W16, wotsDigits } from '@bench/wots.ts';
import { WORLDS } from './stage/worlds.ts';

const bytes = (text: string) => sha256(new TextEncoder().encode(text));
/** The exact digits a Winternitz (w=16) signature of this text uses: 67 chains, each stopping at 0..15. */
export const digitsOf = (text: string) => wotsDigits(W16, bytes(text));
export const worldFor = (text: string) => WORLDS[bytes(text)[0]! % 5]!;

/** Prepares the weave of a text and returns a painter. Each call adds only the links that appeared since the last one. */
export function weaver(cv: HTMLCanvasElement, text: string) {
  const g = cv.getContext('2d')!, W = cv.width, H = cv.height, w = worldFor(text), d = digitsOf(text), dark = w.id === 'xmss';
  const px = W * 0.03, top = H * 0.07, bot = H * 0.8, cw = (W - px * 2) / 67, rh = (bot - top) / 16;
  const walked = dark ? '#ffe45c' : w.ink, ahead = dark ? '#4b70b0' : w.on;
  const bead = dark || w.id === 'falcon512' ? '#ffffff' : w.id === 'wots16' ? '#d9ff3d' : w.obj[1]!;
  const done = new Uint8Array(67);
  let ground = false;
  return (t: number) => {
    if (!ground) {
      ground = true;
      g.fillStyle = w.floor; g.fillRect(0, 0, W, H);
      g.fillStyle = w.ink; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
      let fs = H * 0.115;
      g.font = `800 ${fs}px "Anybody Variable"`;
      const wide = g.measureText(text).width;
      if (wide > W * 0.74) { fs = Math.max(20, (fs * W * 0.74) / wide); g.font = `800 ${fs}px "Anybody Variable"`; }
      g.fillText(text, px, H * 0.94);
      g.textAlign = 'right'; g.font = `800 ${H * 0.062}px "Anybody Variable"`; g.fillText('Qilo', W - px, H * 0.94);
    }
    const back = new Path2D(), front = new Path2D(), beads = new Path2D();
    for (let c = 0; c < 67; c++) {
      const prog = Math.min(1, Math.max(0, t * 1.7 - (c / 67) * 0.7)), upto = t >= 1 ? 16 : Math.min(16, Math.floor(prog * 15) + (prog > 0 ? 1 : 0)), x = px + cw * (c + 0.5), stop = d[c]!;
      for (let k = done[c]!; k < upto; k++) {
        const y = bot - rh * (k + 0.5), rx = k % 2 ? cw * 0.22 : cw * 0.33, p = k < stop ? back : front;
        p.moveTo(x + rx, y); p.ellipse(x, y, rx, rh * 0.52, 0, 0, Math.PI * 2);
        if (k === stop) { beads.moveTo(x + cw * 0.46, y); beads.arc(x, y, cw * 0.46, 0, Math.PI * 2); }
      }
      if (upto > done[c]!) done[c] = upto;
    }
    g.lineWidth = cw * 0.2;
    g.strokeStyle = walked; g.stroke(back); g.strokeStyle = ahead; g.stroke(front);
    g.fillStyle = bead; g.fill(beads);
  };
}
/** Draws the finished weave in one go. */
export const drawWeave = (cv: HTMLCanvasElement, text: string, t = 1) => weaver(cv, text)(t);
export const weaveNote = (text: string) => {
  const left = 67 * 15 - digitsOf(text).reduce((a, b) => a + b, 0);
  return `67 chains, 2,144 bytes. Each dot marks where a chain stops for “${text}”. Verifying it walks the remaining ${left} links to the public key.`;
};
export function saveCanvas(cv: HTMLCanvasElement, name: string) {
  cv.toBlob((b) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b!); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
}
