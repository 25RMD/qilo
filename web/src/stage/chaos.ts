import * as THREE from 'three';

/** What the pointer is doing this frame, in the sculpture's own space. */
export interface Stir {
  /** A ray from the eye through the pointer, or null when the pointer is elsewhere. */
  from: THREE.Vector3 | null; dir: THREE.Vector3;
  /** Pointer travel in units per second, and how fast that is. */
  move: THREE.Vector3; speed: number;
  /** Blow everything outward from where the ray meets the sculpture. */
  burst: boolean;
  /** Turn rate of the sculpture; hard spins throw parts outward. */
  spin: number;
}
const rnd = (n: number) => { const s = Math.sin(n * 91.7) * 47453.5453; return s - Math.floor(s); };
const REACH = 0.62, LIMIT = 2.5;
const inv = new THREE.Matrix4(), o = new THREE.Vector3(), d = new THREE.Vector3(), m = new THREE.Vector3(), hit = new THREE.Vector3();

/**
 * Loose-part physics for an instanced mesh. Every part hangs on its own spring, each with its own stiffness and
 * temper, so a shove scatters them unevenly and they find their way home at different times. Home is exact: at rest
 * the mesh holds its original matrices.
 */
export class Chaos {
  /** Matrices at home, written by the assembly animation. */
  readonly home: Float32Array;
  /** Average distance from home, in scene units. */
  energy = 0;
  private off: Float32Array; private vel: Float32Array; private own: Float32Array;
  private loose = 0; private awake = false;

  constructor(private mesh: THREE.InstancedMesh, private floor: boolean) {
    const n = mesh.count;
    this.home = new Float32Array(n * 16); this.off = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.own = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) { // a random axis, a temper and a stiffness for each part
      const z = rnd(i + 1) * 2 - 1, a = rnd(i + 5003) * 6.283, r = Math.sqrt(1 - z * z);
      this.own.set([r * Math.cos(a), z, r * Math.sin(a), 0.35 + 1.3 * rnd(i + 9001), 0.55 + 0.9 * rnd(i + 13007)], i * 5);
    }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  /** Put every part home at once. */
  calm() { this.off.fill(0); this.vel.fill(0); this.loose = 0; this.energy = 0; this.awake = false; this.settle(); }
  settle() { (this.mesh.instanceMatrix.array as Float32Array).set(this.home); this.mesh.instanceMatrix.needsUpdate = true; }

  step(dt: number, s: Stir) {
    const pushed = s.from !== null || s.burst || Math.abs(s.spin) > 0.06;
    if (!pushed && !this.awake) return;
    const { home, off, vel, own } = this, n = this.mesh.count, out = this.mesh.instanceMatrix.array as Float32Array;
    inv.copy(this.mesh.matrixWorld).invert();
    const on = s.from !== null;
    if (on) { o.copy(s.from!).applyMatrix4(inv); d.copy(s.dir).transformDirection(inv); m.copy(s.move).transformDirection(inv); }
    const speed = Math.min(14, s.speed), shove = 13 + speed * 15, drag = speed * 11;
    if (s.burst && on) { this.loose = 1; hit.copy(d).multiplyScalar(-o.dot(d)).add(o); }
    this.loose *= Math.exp(-dt * 1.5);
    const slack = 1 - 0.82 * this.loose, fling = Math.min(26, s.spin * s.spin * 900), damp = Math.exp(-dt * (3.1 - 1.6 * this.loose));
    let sum = 0, stir = 0;
    for (let i = 0; i < n; i++) {
      const a = i * 3, b = i * 16, c = i * 5;
      const ax = own[c]!, ay = own[c + 1]!, az = own[c + 2]!, temper = own[c + 3]!, k = 42 * own[c + 4]! * slack;
      let x = off[a]!, y = off[a + 1]!, z = off[a + 2]!, u = vel[a]!, v = vel[a + 1]!, w = vel[a + 2]!;
      const hx = home[b + 12]!, hy = home[b + 13]!, hz = home[b + 14]!;
      if (on) {
        let rx = hx + x - o.x, ry = hy + y - o.y, rz = hz + z - o.z;
        const t = rx * d.x + ry * d.y + rz * d.z;
        rx -= d.x * t; ry -= d.y * t; rz -= d.z * t;
        const r = Math.sqrt(rx * rx + ry * ry + rz * rz) + 1e-4;
        if (r < REACH) {
          const f = (1 - r / REACH) * temper * dt, p = f * shove / r, q = f * shove * 0.75, g = f * drag, e = p * (temper > 1 ? 0.8 : -0.8);
          // away from the pointer, along with it, around it, and somewhere of its own
          u += rx * p + m.x * g + ax * q + (d.y * rz - d.z * ry) * e;
          v += ry * p + m.y * g + ay * q + (d.z * rx - d.x * rz) * e;
          w += rz * p + m.z * g + az * q + (d.x * ry - d.y * rx) * e;
        }
        if (s.burst) {
          const bx = hx + x - hit.x, by = hy + y - hit.y, bz = hz + z - hit.z, l = Math.sqrt(bx * bx + by * by + bz * bz) + 0.05;
          const f = (4.5 + 7 * Math.exp(-l * 0.9)) * temper;
          u += (bx / l + ax * 0.6) * f; v += (by / l + ay * 0.6 + 0.35) * f; w += (bz / l + az * 0.6) * f;
        }
      }
      if (fling > 0.5) { const l = Math.sqrt(hx * hx + hz * hz) + 0.1, f = fling * temper * dt / l; u += hx * f; w += hz * f; v += ay * fling * 0.35 * dt; }
      u = (u - x * k * dt) * damp; v = (v - y * k * dt) * damp; w = (w - z * k * dt) * damp;
      x += u * dt; y += v * dt; z += w * dt;
      const far = x * x + y * y + z * z;
      if (far > LIMIT * LIMIT) { const q = LIMIT / Math.sqrt(far); x *= q; y *= q; z *= q; u *= 0.6; v *= 0.6; w *= 0.6; }
      if (this.floor && hy + y < 0.03 && hy >= 0.03) { y = 0.03 - hy; if (v < 0) v *= -0.45; } // bounces on the pan
      off[a] = x; off[a + 1] = y; off[a + 2] = z; vel[a] = u; vel[a + 1] = v; vel[a + 2] = w;
      const dist = Math.sqrt(x * x + y * y + z * z);
      sum += dist; stir += u * u + v * v + w * w;
      // tumble about its own axis in step with how far out it is, so it arrives home the right way up
      if (dist > 0.0015) {
        const g = dist * (temper > 1 ? 5.5 : -5.5), cs = Math.cos(g), sn = Math.sin(g), ic = 1 - cs;
        for (let j = 0; j < 12; j += 4) {
          const px = home[b + j]!, py = home[b + j + 1]!, pz = home[b + j + 2]!, dot = (ax * px + ay * py + az * pz) * ic;
          out[b + j] = px * cs + (ay * pz - az * py) * sn + ax * dot;
          out[b + j + 1] = py * cs + (az * px - ax * pz) * sn + ay * dot;
          out[b + j + 2] = pz * cs + (ax * py - ay * px) * sn + az * dot;
        }
      } else for (let j = 0; j < 12; j++) out[b + j] = home[b + j]!;
      out[b + 12] = hx + x; out[b + 13] = hy + y; out[b + 14] = hz + z;
    }
    this.energy = sum / n; this.awake = true;
    if (!pushed && this.energy < 0.0006 && stir / n < 0.0004) this.calm();
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
