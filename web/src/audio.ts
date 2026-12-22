/**
 * Qilo's sound, synthesised in the browser: no audio files to download.
 *  - a warm ambient chord that glides to a new chord for each sculpture, with a little room air under it
 *  - the parts of each sculpture rustle in their own material when stirred: feathers, glass, chain, beads, leaves
 *  - the scale: a lift of air, a thud and the ring of the steel pan, a bell when the reading settles
 *  - quiet ticks for controls, and a short melody spun from the letters of a woven name
 */
const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
// one chord per sculpture, all near A major so every glide sounds intended
const CHORDS = [[45, 52, 57, 61, 64], [42, 49, 54, 57, 64], [38, 45, 50, 54, 62], [40, 47, 52, 56, 59], [37, 44, 49, 52, 59]];
const BELLS = [74, 78, 81, 85, 81]; // the coin teaser's bells, one per colour
const RUSTLE = [4200, 2600, 3300, 5200, 2100]; // where each material's rustle sits
const PENTA = [0, 2, 4, 7, 9];

export type Engine = ReturnType<typeof createEngine>;

export function createEngine(first: number) {
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  let w = first, live = false, quietTimer = 0;

  /* ---------- the mix: everything feeds a gentle compressor; a generated room adds a tail ---------- */
  const master = ctx.createGain(); master.gain.value = 0;
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -20; glue.knee.value = 12; glue.ratio.value = 3; glue.attack.value = 0.01; glue.release.value = 0.25;
  master.connect(glue).connect(ctx.destination);
  const room = ctx.createConvolver(), wet = ctx.createGain(); wet.gain.value = 0.3;
  room.buffer = impulse(2.6); wet.connect(room).connect(master);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  function impulse(sec: number) {
    const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
    return b;
  }
  /** Sends a sound to the mix, placed left or right, with some of it into the room. */
  function out(node: AudioNode, pan = 0, send = 0.3) {
    const p = ctx.createStereoPanner(); p.pan.value = pan; node.connect(p); p.connect(master);
    if (send) { const s = ctx.createGain(); s.gain.value = send; p.connect(s).connect(wet); }
  }
  /** A gain that rises in `a` seconds to `peak` and dies away with time constant `tau`. */
  function env(t: number, peak: number, a: number, tau: number) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setTargetAtTime(0, t + a, tau);
    return g;
  }
  function tone(type: OscillatorType, f: number, t: number, len: number) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(t + len); return o;
  }
  function hiss(t: number, len: number) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.start(t, Math.random() * 1.5, len); return s;
  }

  /* ---------- the bed: five glided voices through a slowly breathing filter, plus air ---------- */
  const bed = ctx.createGain(); bed.gain.value = 0;
  const warm = ctx.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 520; warm.Q.value = 0.6;
  const lfo = ctx.createOscillator(), depth = ctx.createGain(); lfo.frequency.value = 0.06; depth.gain.value = 200; lfo.connect(depth).connect(warm.frequency); lfo.start();
  bed.connect(warm); out(warm, 0, 0.5);
  const voices = CHORDS[w]!.map((m, k) => ['sawtooth', 'triangle'].map((type, j) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type as OscillatorType; o.frequency.value = mtof(m); o.detune.value = (j ? -1 : 1) * (5 + k * 1.5);
    g.gain.value = (j ? 0.2 : 0.07) / (1 + k * 0.25); o.connect(g).connect(bed); o.start();
    return o;
  }));
  const air = ctx.createBufferSource(); air.buffer = noise; air.loop = true;
  const airF = ctx.createBiquadFilter(); airF.type = 'bandpass'; airF.frequency.value = 900; airF.Q.value = 0.35;
  const airG = ctx.createGain(); airG.gain.value = 0.09; air.connect(airF).connect(airG).connect(bed); air.start();

  /* ---------- the rustle: a band of noise that follows how stirred the parts are, plus little grains ---------- */
  const rustF = ctx.createBiquadFilter(); rustF.type = 'bandpass'; rustF.frequency.value = RUSTLE[w]!; rustF.Q.value = 0.9;
  const rustG = ctx.createGain(); rustG.gain.value = 0;
  const rust = ctx.createBufferSource(); rust.buffer = noise; rust.loop = true; rust.connect(rustF).connect(rustG); out(rustG, 0, 0.25); rust.start();
  let level = 0, then = 0;

  /** One small sound of the current sculpture's material. */
  function grain(t: number, v: number) {
    const pan = Math.random() * 1.4 - 0.7;
    if (w === 0) { // feathers: a soft flutter of air
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3000 + Math.random() * 3500; f.Q.value = 1.4;
      const g = env(t, v * 0.5, 0.004, 0.018); hiss(t, 0.06).connect(f).connect(g); out(g, pan, 0.2);
    } else if (w === 1) { // glass beads: a high plink with a glassy overtone
      const m = CHORDS[1]![Math.floor(Math.random() * 5)]! + 36, g = env(t, v * 0.16, 0.002, 0.05);
      tone('sine', mtof(m), t, 0.3).connect(g); const g2 = env(t, v * 0.05, 0.002, 0.025); tone('sine', mtof(m) * 2.76, t, 0.2).connect(g2);
      out(g, pan, 0.45); out(g2, pan, 0.45);
    } else if (w === 2) { // chain: a bright inharmonic clink
      const f0 = 1900 + Math.random() * 1400;
      for (const [r, a, d] of [[1, 0.1, 0.05], [2.41, 0.06, 0.035], [3.93, 0.035, 0.02]] as const) { const g = env(t, v * a, 0.001, d); tone('sine', f0 * r, t, 0.25).connect(g); out(g, pan, 0.3); }
    } else if (w === 3) { // strung beads: a dry click
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2400; const g = env(t, v * 0.35, 0.001, 0.006);
      hiss(t, 0.03).connect(f).connect(g); out(g, pan, 0.15);
      const b = env(t, v * 0.06, 0.001, 0.012); tone('sine', 1500 + Math.random() * 900, t, 0.08).connect(b); out(b, pan, 0.15);
    } else { // leaves: a low, papery rustle
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 1500; f.Q.value = 0.7;
      const g = env(t, v * 0.32, 0.01, 0.035); hiss(t, 0.15).connect(f).connect(g); out(g, pan, 0.2);
    }
  }

  /* ---------- the pieces of the scale ---------- */
  function bell(m: number, t: number, v: number, pan = 0) {
    for (const [r, a, q] of [[1, 0.3, 2], [2.01, 0.12, 3], [2.76, 0.1, 4.5], [5.4, 0.05, 8]] as const) {
      const g = env(t, v * a, 0.003, 1 / q); tone('sine', mtof(m) * r, t, 3).connect(g); out(g, pan, 0.5);
    }
  }
  function whoosh(t: number, len: number, f0: number, f1: number, v: number, pan = 0) {
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.1;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + len * 0.55); g.gain.linearRampToValueAtTime(0, t + len);
    hiss(t, len + 0.05).connect(f).connect(g); out(g, pan, 0.35);
  }
  function thud(t: number, v: number) {
    const o = tone('sine', 130, t, 0.6); o.frequency.exponentialRampToValueAtTime(44, t + 0.22);
    const g = env(t, v, 0.004, 0.11); o.connect(g); out(g, 0, 0.1);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; const n = env(t, v * 0.5, 0.002, 0.03); hiss(t, 0.15).connect(f).connect(n); out(n, 0, 0.1);
  }
  function ting(t: number, v: number) { // the steel pan rings
    for (const [r, a, d] of [[1, 0.1, 0.5], [1.59, 0.05, 0.35], [2.14, 0.04, 0.25], [2.92, 0.025, 0.16]] as const) { const g = env(t, v * a, 0.002, d); tone('sine', 1180 * r, t, 2).connect(g); out(g, 0.1, 0.4); }
  }
  function pluck(m: number, t: number, v: number, pan: number) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(4000, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.35);
    const g = env(t, v, 0.003, 0.18); tone('triangle', mtof(m), t, 1).connect(f).connect(g); out(g, pan, 0.45);
  }

  const now = () => ctx.currentTime + 0.005;
  function cue(name: string, arg: number | string) {
    if (!live || ctx.state !== 'running') return;
    const t = now(), i = typeof arg === 'number' ? arg : w;
    switch (name) {
      case 'hover': { const g = env(t, 0.03, 0.001, 0.008); tone('sine', 2600, t, 0.06).connect(g); out(g, 0, 0); break; }
      case 'tap': { const o = tone('sine', 1100, t, 0.12); o.frequency.exponentialRampToValueAtTime(700, t + 0.05); const g = env(t, 0.09, 0.002, 0.025); o.connect(g); out(g, 0, 0.15); break; }
      case 'lift': whoosh(t, 0.34, 280, 1500, 0.11); break;
      case 'land': thud(t, 0.42); ting(t + 0.01, 1); break;
      case 'read': bell(BELLS[i]!, t, 0.2, 0.15); break;
      case 'burst': whoosh(t, 0.5, 2600, 380, 0.16); for (let k = 0; k < 16; k++) grain(t + Math.random() * 0.4, 0.9 - k * 0.03); break;
      case 'build': whoosh(t, 1.7, 180, 900, 0.07); for (let k = 0; k < 26; k++) grain(t + 1.6 * Math.pow(Math.random(), 0.7), 0.35 + Math.random() * 0.4); break;
      case 'flip': bell(76, t, 0.22, -0.2); bell(83, t + 0.11, 0.18, 0.2); break;
      case 'weave': { // sixteen notes spun from the name's letters, over the time the weave draws
        const s = String(arg) || 'satoshi', base = CHORDS[w]![2]! + 12;
        for (let k = 0; k < 16; k++) {
          const c = s.charCodeAt(k % s.length) * 31 + k * 7, m = base + PENTA[c % 5]! + 12 * (Math.floor(c / 5) % 2);
          pluck(m, t + k * 0.09, 0.08 + 0.04 * (k % 4 === 0 ? 1 : 0), Math.sin(k * 0.9) * 0.5);
        }
        break;
      }
    }
  }

  function setWorld(i: number) {
    if (i === w) return;
    w = i;
    const t = ctx.currentTime;
    CHORDS[i]!.forEach((m, k) => voices[k]!.forEach((o) => o.frequency.setTargetAtTime(mtof(m), t, 0.45)));
    rustF.frequency.setTargetAtTime(RUSTLE[i]!, t, 0.1);
  }
  function stir(energy: number) {
    if (!live || ctx.state !== 'running') return;
    const ms = performance.now(), dt = Math.min(0.1, (ms - then) / 1000); then = ms;
    const v = Math.min(1, Math.max(0, (energy - 0.02) / 0.5)) ** 0.7; // calm 0, a hand moving through about 0.7, a burst 1
    if (Math.abs(v - level) > 0.01) { level = v; rustG.gain.setTargetAtTime(v * 0.05, ctx.currentTime, 0.06); }
    const rate = v * 34; // grains per second
    if (Math.random() < rate * dt) grain(now() + Math.random() * 0.02, 0.25 + v * 0.6);
  }

  function start(chime: boolean) {
    clearTimeout(quietTimer); live = true;
    void ctx.resume().then(() => {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(0.9, t, 0.15);
      bed.gain.cancelScheduledValues(t); bed.gain.setValueAtTime(bed.gain.value, t); bed.gain.linearRampToValueAtTime(0.075, t + 3);
      if (chime) cue('flip', w);
    }).catch(() => undefined);
  }
  function stop() {
    live = false;
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(0, t, 0.12);
    bed.gain.cancelScheduledValues(t); bed.gain.setTargetAtTime(0, t, 0.3);
    quietTimer = window.setTimeout(() => void ctx.suspend(), 900); // nothing runs while sound is off
  }
  // a hidden tab makes no sound and uses no processor
  document.addEventListener('visibilitychange', () => { if (document.hidden) void ctx.suspend(); else if (live) void ctx.resume(); });

  return { start, stop, cue, stir, world: setWorld, wake: () => { if (live) start(false); } };
}
