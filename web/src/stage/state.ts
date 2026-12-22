export interface StageState {
  i: number;        // which world
  drop: number;     // 0 = high above the pan, 1 = resting on it
  press: number;    // extra pan travel, for the landing bounce
  spin: number;     // radians
  tilt: number;
  reading: number;  // 0..1 of the final number on the display
  mode: 'cu' | 'bytes';
  build: number;    // 0..1, the sculpture assembling from its parts
  cam: { x: number; y: number; z: number; tx: number; ty: number; fov: number };
  scale: number;    // sculpture scale
  base: number;     // 0 hides the weighing scale
  time?: number;    // seconds; drives the sculpture's own life
  twist?: number;   // how far the top lags behind a turn, in radians
  lean?: { x: number; z: number }; // the whole sculpture tipping, in radians
  coin?: number;    // >0 shows the coin at this scale instead of a sculpture
}
export const DEFAULT: StageState = {
  i: 0, drop: 1, press: 0, spin: 0, tilt: 0, reading: 1, mode: 'cu', build: 1, scale: 1, base: 1,
  cam: { x: 0, y: 1.75, z: 9.2, tx: 0, ty: 1.28, fov: 30 },
};

