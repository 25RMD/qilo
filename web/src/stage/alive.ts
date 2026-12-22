import * as THREE from 'three';

/**
 * What the sculptures are made of and how they move when nobody touches them. All of it runs on the graphics chip:
 * the processor only hands over the time, so a sculpture at rest costs it nothing.
 *
 * Every motion is a smooth field over the sculpture's own space. Parts that touch read the same field at the same
 * place, so rods stay joined to atoms and twigs to leaves, and the shadow pass reads it too.
 */
export const pulse = { time: { value: 0 }, wind: { value: 0 }, twist: { value: 0 }, whole: { value: 1 } };

/** feather, atom and rod (crystal), link (chain), bead (strand), twig and fruit (tree) */
export type Kind = 'feather' | 'atom' | 'rod' | 'link' | 'bead' | 'twig' | 'fruit';
/** Small round parts are drawn as shallow discs that face the viewer and are shaded as perfect spheres. */
const ROUND: Kind[] = ['bead', 'fruit'];
export const isRound = (k?: Kind) => !!k && ROUND.includes(k);

/** A dome of `n` sides seen from the front; `mid` adds a ring, for spheres large enough to cut into each other visibly. */
export function dome(n: number, mid: boolean) {
  const g = new THREE.BufferGeometry(), p = [0, 0, 1], ix: number[] = [], rings = mid ? [0.72, 1] : [1], fit = 1 / Math.sqrt(Math.cos(Math.PI / n));
  for (const r of rings) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, q = r === 1 ? fit : r; p.push(Math.cos(a) * q, Math.sin(a) * q, Math.sqrt(1 - r * r)); }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; ix.push(0, 1 + i, 1 + j);
    if (mid) ix.push(1 + i, 1 + n + i, 1 + n + j, 1 + i, 1 + n + j, 1 + j);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
  return g;
}

const FIELD: Record<Kind, string> = {
  // the plume breathes from the ground up, and now and then a shiver runs through it
  feather: `
    float feel( float y, float seed ) {
      float run = ( y - fract( uTime * 0.11 ) * 4.5 + 0.8 ) * 3.2;
      return 0.17 * sin( uTime * 1.25 - y * 1.9 ) + 0.07 * sin( uTime * 2.3 + seed * 6.283 + y * 3.0 )
        + 0.3 * exp( - run * run ) * sin( uTime * 17.0 + seed * 6.283 ) + uWind * 0.5 * sin( uTime * 13.0 + seed * 40.0 );
    }
    vec3 field( vec3 p ) { float k = p.y * p.y * 0.25; p.xz *= 1.0 + 0.014 * sin( uTime * 1.25 - p.y * 1.9 ); p.x += k * 0.022 * sin( uTime * 0.7 ); p.z += k * 0.018 * sin( uTime * 0.53 + 1.0 ); return turn( p, k ); }`,
  // a sound wave crossing a crystal
  atom: `vec3 field( vec3 p ) {
      float a = 1.0 + uWind * 2.0; p *= 1.0 + 0.013 * sin( uTime * 1.1 );
      return p + a * ( 0.026 * sin( dot( p, vec3( 1.9, 1.1, 0.6 ) ) - uTime * 1.7 ) * vec3( -0.4, 0.9, -0.3 ) + 0.02 * sin( dot( p, vec3( -0.9, 0.7, 2.3 ) ) + uTime * 1.27 ) * vec3( 0.7, 0.2, 0.5 ) );
    }`,
  rod: '',
  // hung between two rings: the middle sways, the ends hold
  link: `vec3 field( vec3 p ) {
      float h = sin( 3.1416 * clamp( ( p.y - 0.08 ) / 2.1, 0.0, 1.0 ) ), a = atan( p.z, p.x );
      float s = h * ( 0.045 + 0.05 * uWind ) * sin( uTime * 1.15 + a * 2.0 + p.y * 2.2 ) + h * uTwist * 0.8, c = cos( s ), d = sin( s );
      p.xz = mat2( c, d, - d, c ) * p.xz * ( 1.0 + h * 0.032 * sin( uTime * 0.9 + a * 3.0 - p.y * 3.0 ) );
      p.y += h * 0.012 * sin( uTime * 1.9 + a * 5.0 ); return p;
    }`,
  // beads run along their strands. One bead's travel, repeated, is endless: the next bead has the same colour
  bead: `vec3 field( vec3 p ) {
      float go = fract( uTime * 2.6 ) * 0.0245437 * uWhole; p.y -= 1.14;
      float l = max( 1e-3, length( p.xy ) ), c = cos( go * 3.0 ), s = sin( go * 3.0 ); vec2 q = mat2( c, s, - s, c ) * vec2( l - 0.78, p.z ); vec2 e = p.xy / l;
      float u = atan( e.y, e.x ); q *= 1.0 + 0.035 * sin( u * 3.0 - uTime * 1.4 ) + 0.02;
      p = vec3( e * ( 0.78 + q.x ), q.y ); c = cos( go ); s = sin( go ); p.xy = mat2( c, s, - s, c ) * p.xy;
      p.z += 0.05 * uTwist * p.x; p.y += 1.14; return p;
    }`,
  // wind: the trunk holds, the boughs lean, the twigs shake
  twig: `vec3 field( vec3 p ) {
      float k = smoothstep( 0.35, 2.3, p.y ), out1 = length( p.xz ); k = k * ( 0.6 + out1 );
      float gust = 0.6 + 0.4 * sin( uTime * 0.37 ) + uWind * 1.5;
      p.x += k * gust * ( 0.075 * sin( uTime * 0.95 + p.x * 0.8 + p.y * 0.5 ) + 0.022 * sin( uTime * 2.7 + p.z * 3.1 + p.y * 2.0 ) );
      p.z += k * gust * ( 0.05 * sin( uTime * 0.8 + 1.3 + p.z * 0.9 ) + 0.02 * sin( uTime * 3.1 + p.x * 2.7 ) );
      p.y += k * gust * 0.022 * sin( uTime * 1.6 + p.x * 2.2 + p.z * 1.7 ); return turn( p, k );
    }`,
  fruit: '',
};
FIELD.rod = FIELD.atom; FIELD.fruit = FIELD.twig;

const PARS = (k: Kind) => /* glsl */`
  attribute vec4 aLive; varying vec4 vLive; uniform float uTime; uniform float uWind; uniform float uTwist; uniform float uWhole;
  vec3 turn( vec3 p, float k ) { float a = uTwist * k, c = cos( a ), s = sin( a ); p.xz = mat2( c, s, - s, c ) * p.xz; return p; }
  ${FIELD[k]}`;
/** Sets `livePos`, the vertex in the sculpture's space. Atoms move whole; everything else bends with the field. */
const PLACE = (k: Kind) => k === 'atom'
  ? 'vec3 mid0 = instanceMatrix[ 3 ].xyz; vec3 livePos = field( mid0 ) + mat3( instanceMatrix ) * transformed;'
  : 'vec3 livePos = field( ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz );';
const BEND = `float vane = uv.y * uv.y, lift = feel( instanceMatrix[ 3 ].y, aLive.x ); transformed.z += lift * 0.24 * vane; transformed.y -= abs( lift ) * 0.05 * vane;`;
const DISC = (hide: string) => /* glsl */`
  vec3 mid0 = field( instanceMatrix[ 3 ].xyz ); float size0 = length( instanceMatrix[ 0 ].xyz ) * length( modelMatrix[ 0 ].xyz );
  vec4 mvPosition = modelViewMatrix * vec4( mid0, 1.0 );
  vec3 fwd = projectionMatrix[ 2 ][ 3 ] == 0.0 ? vec3( 0.0, 0.0, 1.0 ) : normalize( - mvPosition.xyz ), rgt = normalize( vec3( fwd.z, 0.0, - fwd.x ) ), upw = cross( fwd, rgt );
  vec3 side0 = ( rgt * position.x + upw * position.y ), shift = ( side0 + fwd * position.z ) * size0;
  mvPosition.xyz += shift; gl_Position = projectionMatrix * mvPosition; ${hide}`;

function vertex(src: string, k: Kind, depth: boolean) {
  const round = isRound(k);
  let v = src.replace('#include <common>', `#include <common>\n${PARS(k)}\n${round ? 'varying vec3 vSide; varying vec3 vFwd;' : ''}${k === 'feather' || k === 'twig' ? 'varying vec2 vAcross;' : ''}`);
  if (round) {
    // beads on the far side of the ring's own tube are behind its core: drop them before they cost a pixel
    v = v.replace('#include <project_vertex>', DISC(k === 'bead' && !depth ? `
      vec2 e0 = normalize( mid0.xy - vec2( 0.0, 1.14 ) ); vec3 out0 = normalize( mat3( modelViewMatrix ) * ( mid0 - vec3( e0 * 0.78 + vec2( 0.0, 1.14 ), 0.0 ) ) );
      if ( uWhole > 0.995 && dot( out0, fwd ) < - 0.3 ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );` : ''));
    if (depth) return v.replace('varying vec3 vSide; varying vec3 vFwd;', '');
    return v.replace('#include <worldpos_vertex>', 'vec4 worldPosition = modelMatrix * vec4( mid0, 1.0 ); worldPosition.xyz += transpose( mat3( viewMatrix ) ) * shift; transformedNormal = fwd; vSide = side0; vFwd = fwd; vLive = aLive;');
  }
  v = v.replace('#include <project_vertex>', `${k === 'feather' ? BEND : ''}
    ${PLACE(k)} vec4 mvPosition = modelViewMatrix * vec4( livePos, 1.0 ); gl_Position = projectionMatrix * mvPosition; vLive = aLive;
    ${k === 'feather' ? 'vAcross = uv * vec2( 2.0, 1.0 ) - vec2( 1.0, 0.0 );' : k === 'twig' ? 'vAcross = vec2( atan( position.z, position.x ), position.y * length( instanceMatrix[ 1 ].xyz ) );' : ''}`);
  if (depth) return v;
  if (k === 'feather') v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal.y -= feel( instanceMatrix[ 3 ].y, aLive.x ) * 0.8 * uv.y * objectNormal.z;');
  return v.replace('#include <worldpos_vertex>', 'vec4 worldPosition = modelMatrix * vec4( livePos, 1.0 );');
}

const NOISE = /* glsl */`
  float h31( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
  // a pattern fades to its average once it is finer than a pixel, so nothing shimmers
  float ripple( float x ) { return sin( x ) * ( 1.0 - smoothstep( 1.0, 2.6, fwidth( x ) ) ); }`;
const GLASS = (depth: string) => /* glsl */`
  // light enters the ball, bends, loses colour on the way through and leaves at the back
  vec3 in0 = refract( - geometryViewDir, geometryNormal, 0.68 ); float path = - 2.0 * dot( geometryNormal, in0 ); vec3 back0 = geometryNormal + in0 * path;
  vec3 out0 = refract( in0, - back0, 1.47 );
  vec3 seen = textureLod( envMap, envMapRotation * transformDirectionByInverseViewMatrix( out0, viewMatrix ), 2.6 ).rgb;
  vec3 dye = pow( max( diffuseColor.rgb, vec3( 0.004 ) ), vec3( path * ${depth} ) );
  float lens = pow( saturate( dot( back0, - directionalLights[ 0 ].direction ) * -1.0 ), 6.0 );`;

const SURFACE: Record<Kind, { pars?: string; color?: string; rough?: string; glow?: string; final?: string }> = {
  feather: {
    pars: 'varying vec2 vAcross;',
    color: /* glsl */`
      float edge = abs( vAcross.x ), quill = 1.0 - smoothstep( 0.03, 0.1, edge );
      float barb = ripple( ( vAcross.y * 46.0 - edge * 15.0 + vLive.x * 3.0 ) * 3.1416 ), clump = ripple( ( vAcross.y * 9.0 - edge * 3.5 + vLive.x * 9.0 ) * 3.1416 );
      diffuseColor.rgb *= ( 0.86 + 0.28 * vLive.y ) * ( 0.7 + 0.42 * smoothstep( 0.1, 0.95, vAcross.y ) ) * ( 1.0 + 0.13 * barb + 0.09 * clump * edge );
      diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3( 0.42, 0.34, 0.26 ) * ( 0.35 + diffuseColor.g ), quill * 0.75 * ( 1.0 - vAcross.y * 0.6 ) );`,
    rough: 'roughnessFactor = clamp( roughnessFactor + 0.1 * barb - 0.14 * quill, 0.2, 1.0 );',
    // fine barbs catch light at a grazing angle
    final: 'float graze = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ); outgoingLight += diffuseColor.rgb * graze * graze * graze * 0.75 * aoD;',
  },
  atom: {
    final: `${GLASS('0.92')}
      float clearly = 0.88 * ( 1.0 - min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) ) );
      vec3 inside = seen * dye * ( 0.35 + 0.65 * aoD ) + lens * diffuseColor.rgb * directionalLights[ 0 ].color * 0.7;
      outgoingLight = mix( outgoingLight, inside + totalSpecular + totalDiffuse * 0.22, clearly );`,
  },
  rod: { rough: 'roughnessFactor = clamp( roughnessFactor + 0.1 * ( vLive.y - 0.5 ), 0.08, 1.0 );' },
  link: {
    color: 'diffuseColor.rgb *= 0.86 + 0.28 * vLive.w;',
    rough: 'roughnessFactor = clamp( roughnessFactor + 0.22 * ( fract( vLive.w * 7.3 ) - 0.4 ), 0.12, 1.0 );',
    // hashing at work: a light climbs each chain and stops at the link the signature stops at
    glow: `float front = fract( uTime * 0.13 + vLive.x ) * 1.7, at0 = ( vLive.y - front ) * 15.0; totalEmissiveRadiance += uGlow * uWhole * exp( - at0 * at0 ) * step( vLive.y, vLive.z + 0.01 ) * 0.75;
      if ( vLive.y > vLive.z - 0.01 && vLive.y < vLive.z + 0.01 ) totalEmissiveRadiance += uGlow * uWhole * step( vLive.z, front ) * exp( ( vLive.z - front ) * 5.0 ) * 0.6;`,
  },
  bead: {
    glow: 'float ring0 = fract( vLive.y * 1.0 - uTime * 0.09 + vLive.x * 3.0 ); totalEmissiveRadiance += diffuseColor.rgb * uWhole * exp( - ring0 * 22.0 ) * vLive.z * 0.55;',
    final: `float lens = pow( saturate( - dot( geometryNormal, directionalLights[ 0 ].direction ) * 0.8 + 0.35 ), 2.0 ); outgoingLight += diffuseColor.rgb * diffuseColor.rgb * directionalLights[ 0 ].color * lens * 0.3 * aoD;`,
  },
  twig: {
    pars: 'varying vec2 vAcross;',
    color: /* glsl */`
      float grain = ripple( vAcross.x * 7.0 + 2.2 * sin( vAcross.y * 9.0 + vLive.x * 20.0 ) ), band = ripple( vAcross.y * 74.0 + 1.1 * sin( vAcross.x + vLive.x * 9.0 ) );
      diffuseColor.rgb *= ( 0.8 + 0.4 * vLive.x ) * ( 1.0 + 0.16 * grain ) * ( 1.0 - 0.1 * vLive.z * smoothstep( 0.7, 1.0, band ) );`,
    rough: 'roughnessFactor = clamp( roughnessFactor + 0.14 * grain, 0.2, 1.0 );',
    // the signed path: light runs from the leaf down to the root
    glow: 'float down = ( vLive.y - ( 1.25 - fract( uTime * 0.16 ) * 1.6 ) ) * 6.5; totalEmissiveRadiance += uGlow * uWhole * vLive.z * exp( - down * down ) * 0.9;',
  },
  fruit: {
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * uWhole * vLive.z * ( 0.3 + 0.5 * exp( - fract( uTime * 0.16 ) * 5.0 ) );',
    final: `${GLASS('0.62')} seen = mix( seen, vec3( dot( seen, vec3( 0.34 ) ) + 0.22 ), 0.85 ); // amber keeps its own colour, even in a blue room
      outgoingLight = mix( outgoingLight, seen * dye * 1.15 * ( 0.3 + 0.7 * aoD ) + lens * diffuseColor.rgb * directionalLights[ 0 ].color * 0.8 + totalSpecular + totalDiffuse * 0.35, 0.72 * ( 1.0 - vLive.z ) );`,
  },
};

const uniforms = (glow: THREE.Color) => ({ uTime: pulse.time, uWind: pulse.wind, uTwist: pulse.twist, uWhole: pulse.whole, uGlow: { value: glow } });

/** Adds motion and surface to a part's shaders. `realism.ts` calls it while it adds the baked shading. */
export function enliven(mat: THREE.Material, v: string, f: string): [string, string] {
  const k = mat.userData.kind as Kind | undefined;
  if (!k) return [v, f];
  const s = SURFACE[k];
  f = f.replace('#include <common>', `#include <common>\nvarying vec4 vLive; uniform float uTime; uniform vec3 uGlow; ${s.pars ?? ''}${isRound(k) ? 'varying vec3 vSide; varying vec3 vFwd;' : ''}\n${NOISE}`)
    .replace('#include <color_fragment>', `#include <color_fragment>\n${s.color ?? ''}`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${s.rough ?? ''}`)
    .replace('#include <emissivemap_fragment>', s.glow ?? '')
    .replace('#include <opaque_fragment>', `${s.final ?? ''}\n#include <opaque_fragment>`);
  if (isRound(k)) f = f.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vSide + vFwd * sqrt( max( 0.0, 1.0 - dot( vSide, vSide ) ) ) ); vec3 nonPerturbedNormal = normal;');
  return [vertex(v, k, false), f];
}
export const lifeOf = (mat: THREE.Material) => (mat.userData.kind ? uniforms((mat.userData.glow as THREE.Color) ?? new THREE.Color(0, 0, 0)) : {});

/** The same motion for passes that only need depth: the shadow, and laying down depth ahead of colour. */
export function follow(mat: THREE.Material, k: Kind) {
  mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniforms(new THREE.Color())); s.vertexShader = vertex(s.vertexShader, k, true); };
  mat.customProgramCacheKey = () => `follow-${k}`;
  return mat;
}

/** Gives every part its own numbers. By default four random ones. */
export function seed(mesh: THREE.InstancedMesh, of?: (i: number) => [number, number, number, number]) {
  const h = (n: number) => { const s = Math.sin(n * 78.233) * 43758.5453; return s - Math.floor(s); }, a = new Float32Array(mesh.count * 4);
  for (let i = 0; i < mesh.count; i++) a.set(of ? of(i) : [h(i + 1), h(i + 2003), h(i + 4001), h(i + 6007)], i * 4);
  return new THREE.InstancedBufferAttribute(a, 4);
}
