import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { WORLDS, fmt, type World } from './worlds.ts';

/**
 * One 3D set for everything: the site, the stills and the teaser all call render(state).
 * It is a pure function of its state, so a video frame can be reproduced exactly.
 */
import { DEFAULT, type StageState } from './state.ts';
export { DEFAULT, type StageState };
import { Chaos, type Stir } from './chaos.ts';
import { bake, base, createShade, ground, pan as steelPan, type Ghost } from './realism.ts';
import { dome, follow, isRound, pulse, seed, type Kind } from './alive.ts';
import { Job } from './job.ts';
import type { Lights } from './light.ts';

let lite = false; // the live page uses lighter meshes; stills and films use the full ones
const GA = Math.PI * (3 - Math.sqrt(5));
const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), C = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

interface Part { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; order: number }
interface Sculpture { group: THREE.Group; assemble: (t: number) => void; loose: Chaos[] }

/** What a part is made of: its kind decides how it moves and what its surface does. */
interface Life { kind: Kind; of?: (i: number) => [number, number, number, number]; glow?: string; drawn?: THREE.BufferGeometry }
/** Instances that fly in from a scattered cloud as t goes 0..1. */
function swarm(geo: THREE.BufferGeometry, mat: THREE.Material, parts: Part[], color: (i: number) => THREE.Color, life: Life, spread = 2.4, floor = true) {
  mat.userData.kind = life.kind; if (life.glow) mat.userData.glow = new THREE.Color(life.glow);
  const mesh = new THREE.InstancedMesh(geo, mat, parts.length);
  parts.forEach((_, i) => mesh.setColorAt(i, color(i)));
  mesh.frustumCulled = false;
  geo.setAttribute('aLive', seed(mesh, life.of)); if (isRound(life.kind)) mesh.userData.drawn = life.drawn ?? dome(lite ? 9 : 24, !lite);
  mesh.customDepthMaterial = follow(new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking }), life.kind);
  const chaos = new Chaos(mesh, floor);
  let last = -1;
  const assemble = (t: number) => {
    if (t === last) return;
    last = t;
    parts.forEach((a, i) => {
      const k = smooth((t * 1.6 - a.order * 0.6));
      const h1 = hash(i + 1) - 0.5, h2 = hash(i + 77) - 0.5, h3 = hash(i + 191) - 0.5;
      P.copy(a.p);
      if (k < 1) {
        const r = (1 - k) * spread;
        P.x += h1 * r * 3.4; P.y += (h2 * 2 + 0.35) * r; P.z += h3 * r * 2.4;
      }
      Q.copy(a.q);
      if (k < 1) Q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(h1 * 6 * (1 - k), h2 * 6 * (1 - k), 0)));
      S.copy(a.s).multiplyScalar(0.25 + 0.75 * k);
      M.compose(P, Q, S).toArray(chaos.home, i * 16);
    });
    chaos.settle();
  };
  return { mesh, assemble, chaos };
}
const gloss = (o: THREE.MeshPhysicalMaterialParameters = {}) =>
  new THREE.MeshPhysicalMaterial({ roughness: 0.28, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1, ...o });

/* ---------- Falcon: 512 feathers in a phyllotaxis plume ---------- */
function falcon(w: World): Sculpture {
  const L = 0.6, W = 0.15;
  const g = new THREE.PlaneGeometry(1, 1, 6, 14);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2, v = pos.getY(i) + 0.5;
    // barbs part here and there along the edge, differently on each side
    const split = Math.abs(u) > 0.9 && v > 0.3 && v < 0.95 ? [0, 0.26, 0, 0.1][(Math.round(v * 14) + (u > 0 ? 1 : 0)) % 4]! : 0;
    const width = W * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, 0.1 + v * 0.9))), 0.55) * (1 - 0.25 * v) * (1 - split);
    // a shallow keel along the quill and an outward curl at the tip
    pos.setXYZ(i, u * width, v * L, 0.16 * v * v * v * L - Math.abs(u) * width * 0.4);
  }
  g.computeVertexNormals();
  const N = 512, parts: Part[] = [], cols = w.obj.map((c) => new THREE.Color(c));
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1), y = 0.04 + f * 1.62;
    const prof = 0.86 * Math.pow(Math.sin(Math.PI * (0.2 + 0.78 * Math.pow(f, 0.8))), 0.85);
    const a = i * GA;
    const open = 0.66 - f * 0.5; // feathers open at the base and close toward the crown
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const dir = out.clone().multiplyScalar(Math.sin(open)).addScaledVector(UP, Math.cos(open)).normalize();
    const nrm = out.clone().multiplyScalar(Math.cos(open)).addScaledVector(UP, -Math.sin(open)).normalize();
    const side = new THREE.Vector3().crossVectors(dir, nrm).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, dir, nrm));
    const s = 0.72 + 0.42 * Math.sin(Math.PI * Math.min(1, f * 1.05)) + 0.5 * Math.pow(f, 5);
    parts.push({ p: out.multiplyScalar(prof * 0.72).setY(y), q, s: new THREE.Vector3(s, s, s), order: f });
  }
  const sw = swarm(g, gloss({ side: THREE.DoubleSide, roughness: 0.5, clearcoat: 0, envMapIntensity: 1.1 }), parts, (i) => {
    const f = i / N;
    return f < 0.4 ? C.copy(cols[3]!).lerp(cols[2]!, f / 0.4) : f < 0.72 ? C.copy(cols[2]!).lerp(cols[1]!, Math.pow((f - 0.4) / 0.32, 1.6)) : C.copy(cols[1]!).lerp(cols[0]!, (f - 0.72) / 0.28);
  }, { kind: 'feather' });
  (sw.mesh.material as THREE.Material).userData.sheer = 0.55; // thin enough for the key light to glow through
  const group = new THREE.Group(); group.add(sw.mesh);
  return { group, assemble: sw.assemble, loose: [sw.chaos] };
}

/* ---------- ML-DSA-44: a 4 x 4 x 4 crystal standing on its corner ---------- */
function lattice(w: World): Sculpture {
  const n = 4, d = 0.44, parts: Part[] = [], rods: Part[] = [], group = new THREE.Group(), inner = new THREE.Group();
  const at = (x: number, y: number, z: number) => new THREE.Vector3((x - 1.5) * d, (y - 1.5) * d, (z - 1.5) * d);
  const idq = new THREE.Quaternion();
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) {
    const s = 0.128 + ((x + y + z) % 2 ? 0 : 0.034);
    parts.push({ p: at(x, y, z), q: idq.clone(), s: new THREE.Vector3(s, s, s), order: (x + y + z) / 9 });
    for (const [dx, dy, dz] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) {
      if (x + dx >= n || y + dy >= n || z + dz >= n) continue;
      const q = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(dx, dy, dz));
      rods.push({ p: at(x + dx / 2, y + dy / 2, z + dz / 2), q, s: new THREE.Vector3(1, d, 1), order: (x + y + z) / 9 });
    }
  }
  const cols = w.obj.map((c) => new THREE.Color(c));
  const a = swarm(new THREE.SphereGeometry(1, 32, 24), gloss({ roughness: 0.07, clearcoat: 0, ior: 1.52, envMapIntensity: 1.25 }), parts, (i) => {
    const x = Math.floor(i / 16), y = Math.floor(i / 4) % 4, z = i % 4;
    return C.copy((x + y + z) % 3 === 0 ? cols[0]! : (x + y + z) % 3 === 1 ? cols[1]! : cols[2]!);
  }, { kind: 'atom' }, 2.4, false);
  const b = swarm(new THREE.CylinderGeometry(0.026, 0.026, 1, 12), gloss({ metalness: 1, roughness: 0.2, clearcoat: 0 }), rods, () => C.copy(cols[3]!), { kind: 'rod' }, 2.4, false);
  inner.add(a.mesh, b.mesh);
  inner.quaternion.setFromUnitVectors(new THREE.Vector3(1, 1, 1).normalize(), UP);
  inner.position.y = 1.43;
  group.add(inner);
  return { group, assemble: (t) => { a.assemble(t); b.assemble(t); }, loose: [a.chaos, b.chaos] };
}

/* ---------- Winternitz 16: 67 chains of 16 links ---------- */
function chain(w: World, digits: number[]): Sculpture {
  const parts: Part[] = [], lit: boolean[] = [], N = 67, K = 16;
  for (let c = 0; c < N; c++) for (let k = 0; k < K; k++) {
    const f = (k + 0.5) / K, a = (c / N) * Math.PI * 2 + f * 1.15;
    const r = 0.66 + 0.3 * Math.pow(Math.abs(f - 0.46) * 2, 1.9);
    const q = new THREE.Quaternion().setFromAxisAngle(UP, -a + Math.PI / 2).multiply(new THREE.Quaternion().setFromAxisAngle(UP, k % 2 ? 0.95 : -0.5));
    parts.push({ p: new THREE.Vector3(Math.cos(a) * r, 0.08 + f * 2.1, Math.sin(a) * r), q, s: new THREE.Vector3(0.82, 1.5, 0.82), order: f });
    lit.push(k === digits[c]! % K);
  }
  const cols = w.obj.map((c) => new THREE.Color(c));
  const a = swarm(new THREE.TorusGeometry(0.04, 0.0145, lite ? 5 : 8, lite ? 12 : 20), gloss({ metalness: 0.92, roughness: 0.22, clearcoat: 0, envMapIntensity: 1.45 }), parts, (i) => {
    const k = i % K, c = Math.floor(i / K);
    if (lit[i]) return C.copy(cols[2]!);
    return k < digits[c]! % K ? C.copy(cols[1]!) : C.copy(cols[0]!);
  }, { kind: 'link', glow: w.obj[2], of: (i) => { const c = Math.floor(i / K); return [hash(c + 11), (i % K) / K, (digits[c]! % K) / K, hash(i + 401)]; } });
  // a bright bead threaded on the link where each chain of the real signature stops
  const beads = swarm(new THREE.SphereGeometry(0.047, 14, 10), gloss({ roughness: 0.15, emissive: new THREE.Color(w.obj[2]!), emissiveIntensity: 0.25 }), parts.filter((_, i) => lit[i]).map((p) => ({ ...p, s: new THREE.Vector3(1, 1, 1) })), () => C.copy(cols[2]!), { kind: 'link', glow: w.obj[2], of: (c) => { const d = (digits[c]! % K) / K; return [hash(c + 11), d, d, 0.5]; } });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.975, 0.036, 16, 96), gloss({ color: w.obj[3], roughness: 0.2 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 2.2;
  const foot = rim.clone(); foot.position.y = 0.06; foot.scale.setScalar(0.94);
  const group = new THREE.Group(); group.add(a.mesh, beads.mesh, rim, foot);
  return { group, assemble: (t) => { a.assemble(t); beads.assemble(t); const s = smooth(t * 2 - 1); rim.scale.setScalar(Math.max(0.001, s)); foot.scale.setScalar(Math.max(0.001, 0.94 * s)); }, loose: [a.chaos, beads.chaos] };
}

/* ---------- Winternitz 256: 34 strands of 256 beads wound into a ring ---------- */
function strand(w: World): Sculpture {
  const parts: Part[] = [], N = 34, K = 256, R = 0.78, idq = new THREE.Quaternion();
  for (let s = 0; s < N; s++) for (let k = 0; k < K; k++) {
    const u = (k / K) * Math.PI * 2, v = (s / N) * Math.PI * 2 + u * 3;
    const r = 0.33 + 0.035 * Math.sin((s / N) * Math.PI * 2 * 3);
    const b = 0.0215 * (0.82 + 0.5 * (s % 2));
    parts.push({ p: new THREE.Vector3(Math.cos(u) * (R + r * Math.cos(v)), 1.14 + Math.sin(u) * (R + r * Math.cos(v)), r * Math.sin(v)), q: idq, s: new THREE.Vector3(b, b, b), order: k / K });
  }
  const cols = w.obj.map((c) => new THREE.Color(c));
  const a = swarm(lite ? new THREE.SphereGeometry(1, 7, 5) : new THREE.IcosahedronGeometry(1, 2), gloss({ roughness: 0.16, clearcoat: 0, ior: 1.55 }), parts, (i) => {
    const s = Math.floor(i / K), g = s % 6;
    return C.copy(g < 2 ? cols[1]! : g === 2 ? cols[0]! : g < 5 ? cols[2]! : cols[3]!);
  }, { kind: 'bead', of: (i) => { const s = Math.floor(i / K); return [hash(s + 5), (i % K) / K, s % 6 === 2 || s % 6 === 5 ? 1 : 0, 0]; } }, 1.8);
  a.mesh.userData.noCast = lite; // live: the core casts the shadow for all 8,704 beads
  const core = new THREE.Mesh(new THREE.TorusGeometry(R, 0.315, 24, 96), new THREE.MeshStandardMaterial({ color: '#7a0030', roughness: 0.9 }));
  core.position.y = 1.14;
  const group = new THREE.Group(); group.add(a.mesh, core);
  return { group, assemble: (t) => { a.assemble(t); core.visible = t > 0.97; }, loose: [a.chaos] };
}

/* ---------- XMSS: a binary hash tree, ten levels, 1,024 leaves ---------- */
function tree(w: World): Sculpture {
  const H = 10, leaves: Part[] = [], twigs: Part[] = [], root = new THREE.Vector3(0, 0.02, 0);
  const signed = 338; // the leaf the fixture-style path is drawn for
  const pathTwig: boolean[] = [], levelOf: number[] = [];
  const node = (d: number, idx: number): THREE.Vector3 => {
    if (d === 0) return new THREE.Vector3(0, 0.62, 0);
    // interleaved bits: even levels split azimuth, odd levels split elevation
    let a0 = 0, a1 = 1, e0 = 0, e1 = 1;
    for (let b = 0; b < d; b++) {
      const bit = (idx >> (d - 1 - b)) & 1;
      if (b % 2 === 0) { const m = (a0 + a1) / 2; if (bit) a0 = m; else a1 = m; } else { const m = (e0 + e1) / 2; if (bit) e0 = m; else e1 = m; }
    }
    const az = ((a0 + a1) / 2) * Math.PI * 2 + d * 0.07, z = 1 - ((e0 + e1) / 2) * 1.5;
    // each ancestor nudges its whole bough, so the canopy clumps the way a real tree does
    let jr = 0, jx = 0, jy = 0, jz = 0;
    for (let b = 1; b <= d; b++) {
      const id = (1 << b) + (idx >> (d - b)), amp = 0.2 * Math.pow(0.8, b);
      jr += (hash(id) - 0.5) * amp * 2; jx += (hash(id + 31) - 0.5) * amp * 2; jy += (hash(id + 67) - 0.5) * amp * 1.4; jz += (hash(id + 113) - 0.5) * amp * 2;
    }
    const ph = Math.acos(Math.max(-1, Math.min(1, z))), r = 0.88 * Math.pow(d / H, 0.72) * (1 + jr);
    const k = d / H;
    return new THREE.Vector3(Math.sin(ph) * Math.cos(az) * r * 1.12 + jx * k, 0.62 + 0.62 * k + Math.cos(ph) * r * 0.86 + jy * k, Math.sin(ph) * Math.sin(az) * r * 1.12 + jz * k);
  };
  const link = (a: THREE.Vector3, b: THREE.Vector3, rad: number, d: number, on: boolean) => {
    const v = b.clone().sub(a);
    twigs.push({ p: a.clone().add(b).multiplyScalar(0.5), q: new THREE.Quaternion().setFromUnitVectors(UP, v.clone().normalize()), s: new THREE.Vector3(rad, v.length(), rad), order: (d / H) * 0.8 });
    pathTwig.push(on); levelOf.push(d);
  };
  link(root, node(0, 0), 0.085, 0, true);
  for (let d = 1; d <= H; d++) for (let i = 0; i < 1 << d; i++) {
    const on = signed >> (H - d) === i;
    link(node(d - 1, i >> 1), node(d, i), (on ? 0.016 : 0.006) + 0.05 * Math.pow(1 - d / H, 1.7), d, on);
  }
  for (let i = 0; i < 1 << H; i++) {
    const s = i === signed ? 0.1 : 0.036 + 0.034 * Math.pow(hash(i + 9), 2);
    leaves.push({ p: node(H, i), q: new THREE.Quaternion(), s: new THREE.Vector3(s, s, s), order: 0.6 + 0.4 * hash(i) });
  }
  const cols = w.obj.map((c) => new THREE.Color(c));
  const a = swarm(new THREE.CylinderGeometry(0.82, 1, 1, lite ? 6 : 10, 1, true), gloss({ roughness: 0.55, clearcoat: 0 }), twigs, (i) => C.copy(pathTwig[i] ? cols[2]! : cols[3]!), { kind: 'twig', glow: w.obj[0], of: (i) => [hash(i + 21), levelOf[i]! / H, pathTwig[i] ? 1 : 0, 0] }, 1.2);
  const b = swarm(new THREE.SphereGeometry(1, lite ? 10 : 16, lite ? 8 : 12), gloss({ roughness: 0.12, clearcoat: 0, emissive: new THREE.Color('#ff9d00'), emissiveIntensity: 0.07 }), leaves, (i) => (i === signed ? C.copy(cols[2]!) : C.copy(cols[0]!).lerp(cols[1]!, hash(i + 3))), { kind: 'fruit', of: (i) => [hash(i + 71), 1, i === signed ? 1 : 0, 0], drawn: dome(lite ? 12 : 32, true) });
  const group = new THREE.Group(); group.add(a.mesh, b.mesh);
  return { group, assemble: (t) => { a.assemble(t); b.assemble(t); }, loose: [a.chaos, b.chaos] };
}

/* ---------- the coin: reeded edge, raised rim, the mark in relief ---------- */
function makeCoin(): THREE.Group {
  const g = new THREE.Group(), R = 1.1, D = 0.2;
  const gold = gloss({ color: '#ffb02e', metalness: 0.35, roughness: 0.22, envMapIntensity: 1.5 });
  const deep = gloss({ color: '#ff8408', metalness: 0.4, roughness: 0.3, envMapIntensity: 2, emissive: new THREE.Color('#ff8408'), emissiveIntensity: 0.1 });
  const pale = gloss({ color: '#fff6e2', metalness: 0, roughness: 0.2, envMapIntensity: 1.5, emissive: new THREE.Color('#fff6e2'), emissiveIntensity: 0.14 }); // a fill card for the side turned away from the key
  const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, D, 160), deep); body.rotation.x = Math.PI / 2; g.add(body);
  // struck faces swell slightly, so the softboxes slide across them as the coin turns
  const swell = new THREE.LatheGeometry(Array.from({ length: 25 }, (_, i) => { const x = i / 24; return new THREE.Vector2((1 - x) * (R - 0.06) + 1e-4, 0.045 * (1 - (1 - x) ** 2)); }), 160);
  for (const side of [1, -1]) { const m = new THREE.Mesh(swell, deep); m.rotation.x = side * Math.PI / 2; m.position.z = side * (D / 2 + 0.001); g.add(m); }
  for (const z of [1, -1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R - 0.05, 0.062, 20, 160), gold); rim.position.z = (z * D) / 2; g.add(rim);
  }
  const n = 120, reeds = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.023, 0.023, D, 8), gold, n);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    reeds.setMatrixAt(i, M.compose(P.set(Math.cos(a) * R, Math.sin(a) * R, 0), Q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2), S.set(1, 1, 1)));
  }
  g.add(reeds);
  const k = 0.0142, X = (x: number) => (x - 52) * k, Y = (y: number) => (50 - y) * k;
  const ring = new THREE.Shape().absarc(X(46), Y(44), 38 * k, 0, Math.PI * 2, false);
  ring.holes.push(new THREE.Path().absarc(X(46), Y(44), 17 * k, 0, Math.PI * 2, true));
  const bar = new THREE.Shape([[44, 74], [96, 74], [96, 94], [44, 94]].map(([x, y]) => new THREE.Vector2(X(x!), Y(y!))));
  const geo = new THREE.ExtrudeGeometry([ring, bar], { depth: 0.07, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.014, bevelSegments: 4, curveSegments: 64 });
  for (const side of [0, 1]) { const m = new THREE.Mesh(geo, pale), h = new THREE.Group(); m.position.z = D / 2; h.add(m); h.rotation.y = side * Math.PI; g.add(h); }
  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

/* ---------- the studio: softboxes in a painted room ---------- */
/** How brightly the painted walls and floor shine back, in linear light. */
export function room(w: World) {
  const tone = (hex: string, k: number) => { const c = new THREE.Color(hex), l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; return c.lerp(new THREE.Color(l, l, l), 0.6).multiplyScalar(k); };
  return { lamp: new THREE.Color(1, 1, 1), wall: tone(w.wall, w.id === 'xmss' ? 2.6 : 1), floor: tone(w.floor, w.id === 'xmss' ? 2.4 : 0.8) };
}
/** Renders the room as light. `studio/light.mjs` calls it with pure red, green and blue, so one picture can be tinted for every world. */
export function studioEnv(renderer: THREE.WebGLRenderer, c: ReturnType<typeof room>) {
  const s = new THREE.Scene();
  const mat = (color: THREE.Color, k: number, frag: string) => new THREE.ShaderMaterial({
    side: THREE.DoubleSide, depthWrite: true, uniforms: { c: { value: color }, f: { value: c.floor }, k: { value: k } },
    vertexShader: 'varying vec2 u; varying vec3 p; void main(){ u = uv; p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 c; uniform vec3 f; uniform float k; varying vec2 u; varying vec3 p; void main(){ ${frag} }`,
  });
  // the wall is lit from above and falls off toward the corners; the floor is brightest around the set
  s.add(new THREE.Mesh(new THREE.SphereGeometry(40, 48, 32), mat(c.wall, 1, `vec3 d = normalize(p);
    float up = smoothstep(-0.1, 0.05, d.y); vec3 wall = c * (0.62 + 0.5 * smoothstep(-0.2, 0.8, d.y) - 0.22 * smoothstep(0.2, 1.0, d.z));
    gl_FragColor = vec4(mix(f * (0.55 + 0.45 * smoothstep(-0.05, -0.8, d.y)), wall, up), 1.0);`)));
  const box = (x: number, y: number, z: number, w: number, h: number, k: number) => {
    // a lamp behind diffusion cloth: hot in the middle, softer toward the frame
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat(c.lamp, k, 'vec2 q = u * 2.0 - 1.0; gl_FragColor = vec4(c * k * (0.45 + 0.75 * exp(-dot(q, q) * 1.4)), 1.0);'));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  box(-6.5, 7, 3.6, 6.5, 6.5, 9); // key, upper left, where the sun-like light stands
  box(1.5, 9.5, -1.5, 8, 4, 3.6); // overhead
  box(8.5, 3.2, 1.8, 1.5, 8, 6); // strip, right
  box(-7, 3, -6.5, 1.6, 7, 7); box(6.5, 4.5, -6.5, 3, 5, 7); // two behind, to draw the edges
  box(1.5, 3.2, 10, 7, 4, 2.4); // weak fill beside the camera
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.02);
  pm.dispose();
  return rt;
}

export function createStage(canvas: HTMLCanvasElement, opts: { digits?: number[]; preserve?: boolean; shadow?: number; live?: boolean; light?: Lights } = {}) {
  lite = !!opts.live;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: !!opts.preserve, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // asking for the error log makes the page wait for the graphics chip
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const rooms: THREE.Texture[] = [], light = (i: number) => (rooms[i] ??= opts.light?.now(WORLDS[i]!) ?? studioEnv(renderer, room(WORLDS[i]!)).texture);
  const shade = createShade(), ghosts = new Map<unknown, Ghost>();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  const key = new THREE.DirectionalLight('#fff3e2', 2.7);
  key.position.set(-5.2, 6.4, 3.0); key.castShadow = true;
  const sz = opts.shadow ?? 2048;
  key.shadow.mapSize.set(sz, sz); key.shadow.radius = 7; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.025;
  Object.assign(key.shadow.camera, { left: -3.4, right: 3.4, top: 3.6, bottom: -2.4, near: 1, far: 20 });
  scene.add(key); // every other light is in the room itself

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 9.4), new THREE.ShadowMaterial({ opacity: 0.28 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(1.2, -0.62, -1); floor.receiveShadow = true; scene.add(floor);
  ground(floor.material as THREE.ShadowMaterial);

  // The scale: body, pan, display.
  const scaleG = new THREE.Group(); scene.add(scaleG);
  const bodyMat = gloss({ roughness: 0.3, clearcoat: 0, ior: 1.55 }); base(bodyMat);
  const body = new THREE.Mesh(new RoundedBoxGeometry(3.0, 0.5, 2.1, 10, 0.2), bodyMat);
  body.position.y = -0.36; body.castShadow = body.receiveShadow = true;
  const steel = new THREE.MeshPhysicalMaterial({ color: '#f3f4f6', metalness: 1, roughness: 0.26, envMapIntensity: 1.2 }); steelPan(steel, shade);
  const panG = new THREE.Group();
  const pts = [[0, -0.02], [1.0, -0.02], [1.13, 0.005], [1.17, 0.035], [1.15, 0.055], [1.08, 0.032], [0.98, 0.018], [0, 0.018]].map(([x, y]) => new THREE.Vector2(x, y));
  const pan = new THREE.Mesh(new THREE.LatheGeometry(pts, 128), steel);
  pan.castShadow = pan.receiveShadow = true;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.14, 48), steel); neck.position.y = -0.07;
  panG.add(pan, neck);
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 352;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const lcd = new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.32, 0.04, 6, 0.02), new THREE.MeshBasicMaterial({ color: '#000' }));
  lcd.position.set(0, -0.36, 1.045);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.31), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  face.position.set(0, -0.36, 1.0672);
  scaleG.add(body, panG, lcd, face);
  face.visible = !opts.live; // live pages set the number as real text over the display

  let lastText = '';
  function drawLcd(w: World, st: StageState) {
    const bytes = st.mode === 'bytes' || w.cu === null;
    const num = fmt((bytes ? w.sig : w.cu!) * clamp(st.reading)), unit = bytes ? 'bytes' : 'CU';
    const keyStr = w.id + num + unit;
    if (keyStr === lastText) return;
    lastText = keyStr;
    const g = cv.getContext('2d')!;
    g.fillStyle = w.lcd; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = w.lcdInk; g.textBaseline = 'middle';
    g.font = `800 264px "Anybody Variable", sans-serif`; g.textAlign = 'right';
    const uw = 500; g.fillText(num, cv.width - uw - 40, 192);
    g.font = `600 128px "Anybody Variable", sans-serif`; g.textAlign = 'left'; g.globalAlpha = 0.8;
    g.fillText(unit, cv.width - uw + 12, 224); g.globalAlpha = 1;
    tex.needsUpdate = true;
  }

  const digits = opts.digits ?? Array.from({ length: 67 }, (_, i) => Math.floor(hash(i + 5) * 16));
  const makers = [falcon, lattice, (w: World) => chain(w, digits), strand, tree];
  const made: (Sculpture | undefined)[] = [];
  function* make(i: number): Generator<void, Sculpture> {
      const s = makers[i]!(WORLDS[i]!);
      s.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = !o.userData.noCast; o.receiveShadow = true; } });
      yield;
      s.assemble(1); ghosts.set(s, yield* bake(s.group, shade)); s.assemble(0);
      if (i === 0) { // feathers overlap many deep: lay down their depth first, so only the front one is ever shaded
        const m = s.group.children[0] as THREE.InstancedMesh, first = new THREE.InstancedMesh(m.geometry, follow(new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }), 'feather'), m.count);
        first.instanceMatrix = m.instanceMatrix; first.frustumCulled = false; first.renderOrder = -1; s.group.add(first);
      }
      s.group.visible = false; scene.add(s.group); made[i] = s;
      return s;
  }
  const jobs: Job<Sculpture>[] = [], job = (i: number) => (jobs[i] ??= new Job(make(i))), get = (i: number) => job(i).now();
  const ray = new THREE.Raycaster(), tip = new THREE.Vector3(), was = new THREE.Vector3(), ndc = new THREE.Vector2(), centre = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const stirring: Stir = { from: null, dir: new THREE.Vector3(), move: new THREE.Vector3(), speed: 0, burst: false, spin: 0 };
  let pace = 0, shown = -1, loose = 0;
  /** Lets the pointer loose on the current sculpture. Positions are -1..1 across the canvas. Returns how disturbed it is. */
  function stir(at: { x: number; y: number; dx: number; dy: number } | null, burst: boolean, spin: number, seconds: number) {
    const sc = made[shown];
    if (!sc) return 0;
    stirring.from = null; stirring.burst = burst; stirring.spin = spin;
    if (at) {
      ray.setFromCamera(ndc.set(at.x - at.dx, at.y - at.dy), camera); ray.ray.intersectPlane(centre, was);
      ray.setFromCamera(ndc.set(at.x, at.y), camera); ray.ray.intersectPlane(centre, tip);
      stirring.move.subVectors(tip, was);
      pace = Math.max(pace * Math.exp(-seconds * 12), stirring.move.length() / Math.max(0.004, seconds));
      stirring.from = ray.ray.origin; stirring.dir.copy(ray.ray.direction); stirring.speed = pace;
      if (stirring.move.lengthSq() < 1e-10) stirring.move.set(0, 0, 0); else stirring.move.normalize();
    } else pace = 0;
    const steps = Math.min(4, Math.ceil(seconds / 0.017)), dt = Math.min(seconds, 0.068) / steps;
    let energy = 0;
    for (let k = 0; k < steps; k++) { for (const c of sc.loose) c.step(dt, stirring); stirring.burst = false; }
    for (const c of sc.loose) energy = Math.max(energy, c.energy);
    loose = energy;
    return energy;
  }
  const pivot = { y: 0 };
  let coin: THREE.Group | null = null, drawn = -1, odd = false;

  function render(st: StageState) {
    const w = WORLDS[st.i]!;
    made.forEach((m, k) => { if (m) m.group.visible = k === st.i; });
    const sc = get(st.i);
    if (shown !== st.i) { made[shown]?.loose.forEach((c) => c.calm()); shown = st.i; loose = 0; }
    sc.group.visible = st.build > 0.001 && st.scale > 0.001 && !st.coin;
    if (st.coin && !coin) { coin = makeCoin(); ghosts.set(coin, new Job(bake(coin, shade)).now()); scene.add(coin); }
    if (coin) coin.visible = !!st.coin;
    sc.assemble(st.build);
    scene.environment = light(st.i);
    const ghost = ghosts.get(st.coin ? coin : sc)!;
    shade.ghost.value = ghost.texture; shade.open.value = ghost.open;
    shade.whole.value = st.coin ? 1 : smooth((st.build - 0.62) / 0.38) * (1 - smooth(loose * 1.6)) * (st.scale > 0.5 ? 1 : 0);
    const press = 0.055 * (st.drop >= 1 ? 1 : 0) + st.press;
    panG.position.y = -press;
    pivot.y = (1 - st.drop) * 5.2 - press + 0.03;
    shade.lift.value = pivot.y + (coin && st.coin ? 1.2 * st.coin - 1.2 : 0);
    if (coin && st.coin) { coin.position.set(0, pivot.y + 1.2 * st.coin, 0); coin.rotation.set(st.tilt, st.spin, 0); coin.scale.setScalar(st.coin); }
    pulse.time.value = (st.time ?? 0) % 3600; pulse.wind.value = st.time === undefined ? 0 : clamp(loose * 1.5); pulse.twist.value = st.twist ?? 0; pulse.whole.value = shade.whole.value;
    sc.group.position.set(0, pivot.y, 0);
    sc.group.rotation.set(st.tilt * 0.25 + (st.lean?.x ?? 0), st.spin, st.tilt * 0.4 + (st.lean?.z ?? 0), 'ZXY');
    sc.group.scale.setScalar(st.scale);
    bodyMat.color.set(w.body); (lcd.material as THREE.MeshBasicMaterial).color.set(w.lcd);
    const under = floor.material as THREE.ShadowMaterial;
    under.color.set(w.floor).multiplyScalar(0.16); under.opacity = 0.66; // a shadow is the floor with less light on it
    scaleG.visible = st.base > 0.001; floor.visible = scaleG.visible;
    if (!opts.live) drawLcd(w, st);
    camera.fov = st.cam.fov; camera.position.set(st.cam.x, st.cam.y, st.cam.z); camera.lookAt(st.cam.tx, st.cam.ty, 0);
    camera.updateProjectionMatrix();
    // at rest the shadow moves far too slowly to need drawing on every frame
    const calm = !!opts.live && drawn === st.i && st.drop === 1 && st.build === 1 && !st.press && loose < 0.02 && !st.coin;
    renderer.shadowMap.autoUpdate = !calm; if (calm && (odd = !odd)) renderer.shadowMap.needsUpdate = true;
    drawn = st.i;
    renderer.render(scene, camera);
  }
  return {
    render, stir,
    /** Where the display sits on the canvas, as fractions of its width and height. */
    display(cam: StageState['cam']) {
        camera.fov = cam.fov; camera.position.set(cam.x, cam.y, cam.z); camera.lookAt(cam.tx, cam.ty, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        const a = new THREE.Vector3(-0.9, -0.205, 1.067).project(camera), b = new THREE.Vector3(0.9, -0.515, 1.067).project(camera);
        return { x: (a.x + 1) / 2, y: (1 - a.y) / 2, w: (b.x - a.x) / 2, h: (a.y - b.y) / 2 };
    },
    /** Builds a sculpture and compiles its materials off the main thread where the browser can. */
    async warm(i: number) {
      await opts.light?.soon(WORLDS[i]!);
      const g = (await job(i).soon()).group, was = g.visible; g.visible = true; scene.environment ??= light(i);
      const ready = renderer.compileAsync(scene, camera); g.visible = was;
      await ready;
    },
    /** Resolves once the graphics chip has finished everything asked of it so far (or after three seconds). */
    async settled() {
      const gl = renderer.getContext() as WebGL2RenderingContext, sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), by = performance.now() + 3000;
      if (!sync) return;
      gl.flush();
      do await new Promise((r) => setTimeout(r, 16)); while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() < by);
      gl.deleteSync(sync);
    },
    resize(width: number, height: number, dpr: number) { renderer.setPixelRatio(dpr); renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); },
    redrawText() { lastText = ''; },
    /** Screen y (0..1 from the top) of the floor line far behind the set, so the page can align its horizon. */
    camera, renderer,
    dispose() { renderer.dispose(); },
  };
}
export type Stage = ReturnType<typeof createStage>;
