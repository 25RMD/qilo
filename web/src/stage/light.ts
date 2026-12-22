import { CompressedCubeTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, RGBAFormat, type Texture } from 'three';
import url from './light.webp';
import { room } from './stage.ts';
import type { World } from './worlds.ts';
import { Job } from './job.ts';

/** The room's light for each world: at once, or prepared in short slices. */
export interface Lights { now(w: World): Texture; soon(w: World): Promise<Texture> }

/** The picture keeps lamps in red, wall in green and floor in blue. Each 8-bit value v means (v / 255)^2 times the channel's range. */
export const LIGHT_MAX = [11, 1.3, 1.1];
/** Six cube faces side by side, one row per level of blur, each row half the size of the one above. */
export const LIGHT_SIZE = 256, LIGHT_LEVELS = 6;

/**
 * The studio lighting, filtered ahead of time by `studio/light.mjs`. Filtering it in the browser took the graphics
 * chip about half a second, which froze everything else on screen. Returns undefined if the picture cannot be read,
 * and the stage then builds its own.
 */
export async function loadLight(): Promise<Lights | undefined> {
  try {
    const bmp = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const cv = Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height }), g = cv.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0); bmp.close();
    const px = g.getImageData(0, 0, cv.width, cv.height).data, W = cv.width, one = DataUtils.toHalfFloat(1);
    const level = LIGHT_MAX.map((max) => Float32Array.from({ length: 256 }, (_, v) => (v / 255) ** 2 * max)), done = new Map<string, Job<Texture>>();
    // half floats for every brightness the room can reach, so tinting is a lookup
    const TOP = 13, half = Uint16Array.from({ length: 8193 }, (_, v) => DataUtils.toHalfFloat((v / 8192) ** 2 * TOP));
    const code = (x: number) => half[Math.min(8192, Math.round(Math.sqrt(x / TOP) * 8192))]!;
    function* tint(w: World): Generator<void, Texture> {
      const c = room(w), L = c.lamp, A = c.wall, F = c.floor;
      const faces = Array.from({ length: 6 }, () => ({ width: LIGHT_SIZE, height: LIGHT_SIZE, mipmaps: [] as { data: Uint16Array; width: number; height: number }[] }));
      for (let l = 0, y = 0; l < LIGHT_LEVELS; l++) {
        const s = LIGHT_SIZE >> l;
        for (const [f, face] of faces.entries()) {
          const out = new Uint16Array(s * s * 4);
          for (let v = 0, o = 0; v < s; v++) { if (v % 48 === 47) yield; for (let u = 0, i = ((y + v) * W + f * s) * 4; u < s; u++, i += 4, o += 4) {
            const a = level[0]![px[i]!]!, b = level[1]![px[i + 1]!]!, d = level[2]![px[i + 2]!]!;
            out[o] = code(a * L.r + b * A.r + d * F.r); out[o + 1] = code(a * L.g + b * A.g + d * F.g); out[o + 2] = code(a * L.b + b * A.b + d * F.b); out[o + 3] = one;
          } }
          face.mipmaps.push({ data: out, width: s, height: s });
        }
        y += s;
      }
      // three.js's cube with every level supplied by hand; the numbers inside are plain, uncompressed half floats
      const tex = new CompressedCubeTexture(faces as never, RGBAFormat as never, HalfFloatType);
      Object.assign(tex, { colorSpace: LinearSRGBColorSpace, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
      Object.assign(tex, { isPMREMTexture: true, isRenderTargetTexture: true }); // already filtered, and laid out the way the renderer draws cubes
      tex.needsUpdate = true;
      return tex;
    }
    const job = (w: World) => { let t = done.get(w.id); if (!t) done.set(w.id, (t = new Job(tint(w)))); return t; };
    return { now: (w) => job(w).now(), soon: (w) => job(w).soon() };
  } catch { return undefined; }
}
