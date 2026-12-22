import * as THREE from 'three';
import { enliven, lifeOf } from './alive.ts';

/**
 * What makes the set sit in a real room, worked out once when a sculpture is built, so a frame costs almost nothing extra:
 * - every part learns which directions its neighbours block, and is shaded darker there (ambient occlusion)
 * - the steel pan reflects a blurred copy of whatever stands on it
 * - the shadow on the floor is crisp where it touches the scale and softens with distance
 */
export interface Shade {
  /** 1 while the sculpture is whole, 0 while its parts are flying. */
  whole: { value: number };
  /** How far the sculpture is above the pan. */
  lift: { value: number };
  /** Colour and density of the sculpture by distance from its axis and height, for the pan's reflection. */
  ghost: { value: THREE.DataTexture };
  /** How open the sky is above the pan, from its centre to its edge. */
  open: { value: Float32Array };
}
export const REACH = 1.6, TALL = 2.9, GR = 32, GH = 48, RINGS = 16;
export interface Ghost { texture: THREE.DataTexture; open: Float32Array }
const blank = () => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; };
export const createShade = (): Shade => ({ whole: { value: 1 }, lift: { value: 0 }, ghost: { value: blank() }, open: { value: new Float32Array(RINGS).fill(1) } });

const N = 52, HALF = 1.6, CELL = (HALF * 2) / N, LOW = -0.1;
const at = (x: number, y: number, z: number) => {
  const a = Math.floor((x + HALF) / CELL), b = Math.floor((y - LOW) / CELL), c = Math.floor((z + HALF) / CELL);
  return a < 0 || b < 0 || c < 0 || a >= N || b >= N || c >= N ? -1 : (b * N + c) * N + a;
};
const RAYS = 40, dirs = Array.from({ length: RAYS }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / RAYS, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(a) * r, y, Math.sin(a) * r] as const;
});

function area(g: THREE.BufferGeometry) {
  const p = g.attributes.position!, ix = g.index, n = ix ? ix.count : p.count, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let sum = 0;
  for (let i = 0; i < n; i += 3) {
    const v = (k: number) => (ix ? ix.getX(i + k) : i + k);
    a.fromBufferAttribute(p, v(0)); b.fromBufferAttribute(p, v(1)).sub(a); c.fromBufferAttribute(p, v(2)).sub(a);
    sum += b.cross(c).length() / 2;
  }
  return sum;
}

/** Measures a finished sculpture. Call with every part in its final place and the group at the origin. */
export function* bake(group: THREE.Group, shade: Shade): Generator<void, Ghost> {
  group.updateMatrixWorld(true);
  const solid = new Float32Array(N * N * N), tint = new Float32Array(GR * GH * 4);
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), w = new THREE.Vector3(), col = new THREE.Color(), s = new THREE.Vector3();
  const meshes: THREE.Mesh[] = [];
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });

  // 1. pour the surface of every part into a coarse grid
  for (const mesh of meshes) {
    const inst = mesh as THREE.InstancedMesh, n = inst.isInstancedMesh ? inst.count : 1, pos = mesh.geometry.attributes.position!;
    const step = Math.max(1, Math.floor((n * pos.count) / 160000)), each = (area(mesh.geometry) / pos.count) * step, mat = mesh.material as THREE.MeshStandardMaterial;
    for (let i = 0, k = 0; i < n; i++) {
      if (inst.isInstancedMesh) { inst.getMatrixAt(i, m); m.premultiply(mesh.matrixWorld); } else m.copy(mesh.matrixWorld);
      s.setFromMatrixScale(m);
      const e = [s.x, s.y, s.z].sort((a, b) => b - a), a = each * e[0]! * e[1]!;
      col.copy(mat.color); if (inst.instanceColor) { inst.getColorAt(i, col); col.multiply(mat.color); }
      for (; k < pos.count; k += step) {
        v.fromBufferAttribute(pos, k).applyMatrix4(m);
        const c = at(v.x, v.y, v.z); if (c >= 0) solid[c] = solid[c]! + a;
        const r = Math.floor((Math.hypot(v.x, v.z) / REACH) * GR), h = Math.floor((v.y / TALL) * GH);
        if (r < GR && h >= 0 && h < GH) { const q = (h * GR + r) * 4; tint[q] = tint[q]! + col.r * a; tint[q + 1] = tint[q + 1]! + col.g * a; tint[q + 2] = tint[q + 2]! + col.b * a; tint[q + 3] = tint[q + 3]! + a; }
      }
      k -= pos.count;
      if (i % 64 === 63) yield;
    }
  }
  for (let i = 0; i < solid.length; i++) solid[i] = Math.min(0.85, solid[i]! / (3 * CELL * CELL));

  // 2. look around from a point: how much light arrives from each direction
  const see = (x: number, y: number, z: number, off: number, d: readonly [number, number, number]) => {
    let light = 1;
    for (let t = off; t < 1.5 && light > 0.04; t += CELL * (t < 0.5 ? 1 : 1.7)) {
      const c = at(x + d[0] * t, y + d[1] * t, z + d[2] * t);
      if (c >= 0) light *= 1 - solid[c]!; else if (t > 0.5) break;
    }
    if (d[1] < -0.05) { const t = -y / d[1]; if (Math.hypot(x + d[0] * t, z + d[2] * t) < 1.17) light *= 0.55; } // the pan is down there
    return light;
  };
  const inv = new THREE.Matrix3(), b = new THREE.Vector3();
  const probe = (x: number, y: number, z: number, off: number, out: Float32Array, o: number) => {
    let a = 0; b.set(0, 0, 0);
    for (const d of dirs) { const l = see(x, y, z, off, d); a += l; b.x += l * d[0]; b.y += l * d[1]; b.z += l * d[2]; }
    b.multiplyScalar(3 / RAYS).applyMatrix3(inv);
    out[o] = a / RAYS; out[o + 1] = b.x; out[o + 2] = b.y; out[o + 3] = b.z;
  };
  for (const mesh of meshes) {
    const inst = mesh as THREE.InstancedMesh, many = inst.isInstancedMesh;
    if (!many) mesh.geometry = mesh.geometry.clone(); // a shared shape can stand in two places
    const geo = mesh.geometry, pos = geo.attributes.position!, nor = geo.attributes.normal!, n = many ? inst.count : pos.count;
    const A = new Float32Array(n * 4), B = new Float32Array(n * 4), axis = new THREE.Vector3(), mid = new THREE.Vector3();
    yield;
    inv.setFromMatrix4(m.copy(mesh.matrixWorld).invert());
    if (many) {
      geo.computeBoundingBox(); const size = geo.boundingBox!.getSize(new THREE.Vector3()); geo.boundingBox!.getCenter(mid);
      inst.getMatrixAt(0, m); s.setFromMatrixScale(m);
      const ext = [size.x * s.x, size.y * s.y, size.z * s.z], long = ext.indexOf(Math.max(...ext)), width = [...ext].sort((p, q) => p - q)[1]!;
      const stretched = ext[long]! > width * 1.6, len = size.getComponent(long), every = n > 4000 ? 4 : 1;
      if (stretched) axis.setComponent(long, 1 / len);
      for (let i = 0; i < n; i++) {
        if (i % every) { A.copyWithin(i * 4, (i - 1) * 4, i * 4); B.copyWithin(i * 4, (i - 1) * 4, i * 4); continue; } // beads next to each other see the same room
        if (i % 32 === 0) yield;
        inst.getMatrixAt(i, m); m.premultiply(mesh.matrixWorld);
        const reach = stretched ? 0.38 : 0, off = Math.min(0.2, width / 2) + CELL * 0.9;
        v.copy(mid); v.setComponent(long, mid.getComponent(long) - len * reach); v.applyMatrix4(m); probe(v.x, v.y, v.z, off, A, i * 4);
        if (stretched) { v.copy(mid); v.setComponent(long, mid.getComponent(long) + len * reach); v.applyMatrix4(m); probe(v.x, v.y, v.z, off, B, i * 4); } else B.set(A.subarray(i * 4, i * 4 + 4), i * 4);
      }
      geo.setAttribute('aoA', new THREE.InstancedBufferAttribute(A, 4)); geo.setAttribute('aoB', new THREE.InstancedBufferAttribute(B, 4));
      const drawn = mesh.userData.drawn as THREE.BufferGeometry | undefined; // measured as a solid, drawn as something lighter
      if (drawn) { for (const a of ['aoA', 'aoB', 'aLive']) if (geo.attributes[a]) drawn.setAttribute(a, geo.attributes[a]!); mesh.geometry = drawn; geo.dispose(); }
    } else {
      for (let i = 0; i < n; i++) {
        if (i % 48 === 47) yield;
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); w.fromBufferAttribute(nor, i).transformDirection(mesh.matrixWorld).multiplyScalar(CELL);
        probe(v.x + w.x, v.y + w.y, v.z + w.z, CELL * 1.2, A, i * 4);
      }
      geo.setAttribute('aoA', new THREE.BufferAttribute(A, 4)); geo.setAttribute('aoB', new THREE.BufferAttribute(A, 4));
    }
    part(mesh.material as THREE.MeshStandardMaterial, shade, axis, mid);
  }

  // 3. the pan's view of it
  const open = new Float32Array(RINGS);
  for (let k = 0; k < RINGS; k++) {
    const r = ((k + 0.5) / RINGS) * 1.2; let sum = 0, all = 0;
    for (let a = 0; a < 8; a++) for (const d of dirs) if (d[1] > 0) { const q = (a / 8) * Math.PI * 2; sum += d[1] * see(Math.cos(q) * r, 0.02, Math.sin(q) * r, CELL * 0.8, d); all += d[1]; }
    open[k] = sum / all; yield;
  }
  // soften it: steel this rough never shows a hard edge
  const soft = new Float32Array(tint.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let h = 0; h < GH; h++) for (let r = 0; r < GR; r++) for (let c = 0; c < 4; c++) {
      let sum = 0, all = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const R = r + a < 0 ? -(r + a) - 1 : r + a, H = h + b;
        if (R >= GR || H < 0 || H >= GH) continue;
        const k = (2 - Math.abs(a)) * (2 - Math.abs(b)), near = (r + 0.5) / (R + 0.5);
        sum += k * tint[(H * GR + R) * 4 + c]! * near; all += k;
      }
      soft[(h * GR + r) * 4 + c] = sum / all;
    }
    tint.set(soft);
  }
  const px = new Uint8Array(GR * GH * 4), dr = REACH / GR, dh = TALL / GH;
  for (let h = 0; h < GH; h++) for (let r = 0; r < GR; r++) {
    const q = (h * GR + r) * 4, a = tint[q + 3]!;
    if (a < 1e-6) continue;
    for (let c = 0; c < 3; c++) px[q + c] = 255 * Math.min(1, Math.sqrt(tint[q + c]! / a));
    px[q + 3] = 255 * Math.min(1, a / (2 * Math.PI * (r + 0.5) * dr * dh) / 1.6);
  }
  const texture = new THREE.DataTexture(px, GR, GH);
  texture.minFilter = texture.magFilter = THREE.LinearFilter; texture.needsUpdate = true;
  return { texture, open };
}

const BOUNCE = /* glsl */`
  // light that bounces between coloured parts stays coloured, so gaps go deep in colour before they go dark
  vec3 bounced( float v, vec3 c ) { return max( vec3( v ), ( ( v * ( 2.0404 * c - 0.3324 ) - ( 4.7951 * c - 0.6417 ) ) * v + ( 2.7552 * c + 0.6903 ) ) * v ); }
`;
const occlude = /* glsl */`
  reflectedLight.indirectDiffuse *= bounced( aoD, diffuseColor.rgb );
  reflectedLight.indirectSpecular *= aoS;
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= aoC;
  #endif
`;
function patch(mat: THREE.Material, key: string, uniforms: Record<string, { value: unknown }>, edit: (vertex: string, fragment: string) => [string, string]) {
  mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniforms); [s.vertexShader, s.fragmentShader] = edit(s.vertexShader, s.fragmentShader); };
  mat.customProgramCacheKey = () => key;
}

/** A part of a sculpture. Materials marked `userData.sheer` also let the key light glow through them. */
function part(mat: THREE.MeshStandardMaterial, shade: Shade, axis: THREE.Vector3, mid: THREE.Vector3) {
  const sheer = mat.userData.sheer as number | undefined;
  patch(mat, `part${sheer ? '-sheer' : ''}-${mat.userData.kind ?? 'still'}`, { ...lifeOf(mat), uWhole: shade.whole, uAxis: { value: axis }, uMid: { value: mid }, uSheer: { value: sheer ?? 0 } }, (v, f) => enliven(mat,
    v.replace('#include <common>', '#include <common>\nattribute vec4 aoA; attribute vec4 aoB; uniform vec3 uAxis; uniform vec3 uMid; varying vec4 vOpen;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 ao = mix( aoA, aoB, clamp( dot( position - uMid, uAxis ) * 1.3 + 0.5, 0.0, 1.0 ) );
        vOpen = vec4( ao.x, mat3( modelViewMatrix ) * ao.yzw / max( 1e-4, length( modelMatrix[ 0 ].xyz ) ) );`),
    f.replace('#include <common>', `#include <common>\nvarying vec4 vOpen; uniform float uWhole; uniform float uSheer;\n${BOUNCE}`)
      .replace('#include <aomap_fragment>', `
        vec3 outR = reflect( - geometryViewDir, geometryNormal );
        float aoD = mix( 1.0, clamp( vOpen.x + 0.667 * dot( vOpen.yzw, geometryNormal ), 0.03, 1.0 ), uWhole );
        float aoS = mix( 1.0, clamp( vOpen.x + dot( vOpen.yzw, outR ), 0.03, 1.0 ), uWhole ), aoC = aoS;
        ${occlude}`)
      .replace('#include <opaque_fragment>', `${sheer ? 'outgoingLight += diffuseColor.rgb * diffuseColor.rgb * directionalLights[ 0 ].color * uSheer * saturate( 0.15 - dot( geometryNormal, directionalLights[ 0 ].direction ) ) * mix( 1.0, vOpen.x * vOpen.x * 2.2, uWhole );' : ''}
        #include <opaque_fragment>`),
  ));
}

const WORLD_POS = (v: string) => v.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');

/** The steel pan: what stands on it blocks the room above and shows in the metal. */
export function pan(mat: THREE.MeshStandardMaterial, shade: Shade) {
  patch(mat, 'pan', { uWhole: shade.whole, uLift: shade.lift, uGhost: shade.ghost, uOpen: shade.open }, (v, f) => [WORLD_POS(v),
    f.replace('#include <common>', `#include <common>
      varying vec3 vAt; uniform float uWhole; uniform float uLift; uniform sampler2D uGhost; uniform float uOpen[ ${RINGS} ];\n${BOUNCE}`)
      .replace('#include <aomap_fragment>', `
        float ring = clamp( length( vAt.xz ) / 1.2 * ${RINGS}.0 - 0.5, 0.0, ${RINGS - 1}.0 ); int r0 = int( ring );
        float near = uWhole * exp( - max( 0.0, uLift ) * 3.0 );
        float up = saturate( inverseTransformDirection( geometryNormal, viewMatrix ).y );
        float aoD = mix( 1.0, mix( uOpen[ r0 ], uOpen[ min( r0 + 1, ${RINGS - 1} ) ], fract( ring ) ), near * up ), aoS = 1.0, aoC = 1.0;
        // follow the reflected ray up through the sculpture
        vec3 go = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
        vec3 ghost = vec3( 0.0 ); float clear = 1.0;
        if ( uWhole > 0.01 && go.y > 0.02 ) {
          float len = 0.09, t = len * ( 0.3 + 0.7 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) );
          for ( int i = 0; i < 18; i ++ ) {
            vec3 q = vAt + go * t; q.y -= uLift;
            vec4 g = texture2D( uGhost, vec2( length( q.xz ) / ${REACH.toFixed(2)}, q.y / ${TALL.toFixed(2)} ) );
            float hit = step( 0.0, q.y ) * step( q.y, ${TALL.toFixed(2)} ) * ( 1.0 - pow( 1.0 - min( g.a, 0.98 ), len / 0.07 ) );
            ghost += clear * hit * g.rgb * g.rgb * ( 0.55 + 0.45 * smoothstep( 0.0, 1.2, q.y ) ); clear *= 1.0 - hit; t += len; len *= 1.09;
            if ( clear < 0.03 || q.y > ${TALL.toFixed(2)} ) break;
          }
        }
        ${occlude}
        reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * mix( 1.0, clear, uWhole ) * mix( 0.6, 1.0, aoD ) + ghost * uWhole * diffuseColor.rgb * 0.8;`),
  ]);
}

/** The scale's body: shaded beneath the pan and where it meets the floor. */
export function base(mat: THREE.MeshStandardMaterial) {
  patch(mat, 'base', {}, (v, f) => [WORLD_POS(v), f.replace('#include <common>', `#include <common>\nvarying vec3 vAt;\n${BOUNCE}`)
    .replace('#include <aomap_fragment>', `
      float up = saturate( inverseTransformDirection( geometryNormal, viewMatrix ).y );
      float aoD = mix( mix( 0.5, 1.0, smoothstep( -0.62, -0.3, vAt.y ) ), mix( 0.12, 1.0, smoothstep( 1.02, 1.42, length( vAt.xz ) ) ), up ), aoS = mix( 0.5, 1.0, aoD ), aoC = aoS;
      ${occlude}`)]);
}

/** The floor: only its shadow is drawn, over the page's own colour. */
export function ground(mat: THREE.ShadowMaterial) {
  patch(mat, 'ground', {}, (v, f) => [WORLD_POS(v.replace('#include <common>', '#include <common>')), f.replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
    .replace('gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );', /* glsl */`
      vec2 e = abs( vAt.xz ) - vec2( 1.36, 0.91 );
      float d = max( 0.0, length( max( e, 0.0 ) ) - 0.14 ); // distance from the foot of the scale
      float touch = 0.58 * exp( - d * 10.0 ) + 0.2 * exp( - d * 2.4 );
      float shady = 0.0;
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        vec3 c = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w; c.z += directionalLightShadows[ 0 ].shadowBias;
        if ( c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0 && c.z < 1.0 ) {
          vec2 wide = ( 2.0 + 11.0 * smoothstep( 0.0, 2.6, d ) ) * ( directionalLightShadows[ 0 ].shadowMapSize / 1024.0 ) / directionalLightShadows[ 0 ].shadowMapSize;
          float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
          for ( int i = 8; i < 12; i ++ ) shady += 1.0 - texture( directionalShadowMap[ 0 ], vec3( c.xy + vogelDiskSample( i, 12, phi ) * wide, c.z ) );
          // the four outermost looks settle it wherever they agree; only the edge of a shadow needs the rest
          if ( shady > 0.01 && shady < 3.99 ) { for ( int i = 0; i < 8; i ++ ) shady += 1.0 - texture( directionalShadowMap[ 0 ], vec3( c.xy + vogelDiskSample( i, 12, phi ) * wide, c.z ) ); } else shady *= 3.0;
          vec2 edge = smoothstep( vec2( 0.0 ), vec2( 0.1 ), c.xy ) * smoothstep( vec2( 0.0 ), vec2( 0.1 ), 1.0 - c.xy );
          shady *= edge.x * edge.y / 12.0;
        }
      #endif
      gl_FragColor = vec4( color, 1.0 - ( 1.0 - opacity * shady * mix( 1.0, 0.72, smoothstep( 0.0, 3.0, d ) ) ) * ( 1.0 - touch ) );`)]);
}
