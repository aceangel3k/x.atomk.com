// Fireworks gameplay: shells, bursts, GPU particle ring buffer.
// All motion is computed analytically in the vertex shader from uTime,
// so the CPU only writes attributes at spawn time.
//
// Blue-hour art direction: additive HDR sparks (values well above 1),
// hot core + colored halo, long thin trails via a dedicated trail Points
// system, real blacks, no alpha blending.

import * as THREE from '../vendor/three.module.js?v=3';
import { mulberry32, clamp, lerp, smoothstep } from './util.js?v=3';

// ---- particle kinds (must match shader) ----
const KIND_STAR = 0;      // main burst star
const KIND_TRAIL = 1;     // trail spark (chrysanthemum / willow)
const KIND_SHELL = 2;     // rising shell trail (short, dim)
const KIND_CRACKLE = 3;   // secondary crackle pop

// ---- shell types ----
const TYPES = ['peony', 'chrysanthemum', 'willow', 'ring', 'crackle'];

// ---- palettes: [inner, outer] colors, saturated ----
const PALETTES = [
  [0xfff2c0, 0xffa000], // warm gold
  [0xd8fbff, 0x19b8dc], // cyan
  [0xd8e4ff, 0x416cff], // electric blue
  [0xffd0b0, 0xff3b1f], // coral / vermilion
  [0xffd6f0, 0xff2f9a], // magenta-pink
  [0xeaffc0, 0x6fd420], // lime
  [0xe6dcff, 0x8a5cff], // violet
];

const MAX_PARTICLES_DESKTOP = 24000;
const MAX_PARTICLES_PHONE = 9000;

// HDR intensity multipliers (survive ACES as bright saturated points)
const HDR_STAR = 6.0;
const HDR_TRAIL = 4.0;
const HDR_SHELL = 2.2;
const HDR_CRACKLE = 5.0;

// Vertex shader: closed-form motion under exponential drag + gravity.
// p(age) = p0 + v0*(1 - exp(-k*age))/k + 0.5*g*age^2 (g as vec3, negative y)
const VERT = /* glsl */ `
precision highp float;

attribute vec3 aP0;
attribute vec3 aV0;
attribute float aBirth;
attribute float aLife;
attribute vec3 aColor;
attribute float aSize;
attribute float aDrag;
attribute float aGrav;
attribute float aKind;
attribute float aSeed;

uniform float uTime;
uniform float uPixelRatio;
uniform float uLayer; // 0..6
uniform float uViewH;

varying vec3 vColor;
varying float vAlpha;
varying float vKind;
varying float vTwinkle;
varying float vHot;

void main() {
  float age = uTime - aBirth;
  float life = max(aLife, 0.0001);
  float u = age / life;

  // dead or not yet born -> push offscreen
  if (age < 0.0 || u > 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vColor = vec3(0.0);
    vAlpha = 0.0;
    vKind = aKind;
    vTwinkle = 0.0;
    vHot = 0.0;
    return;
  }

  float k = max(aDrag, 0.0001);
  float e = exp(-k * age);
  vec3 p = aP0 + aV0 * ((1.0 - e) / k);
  // gravity (not dragged) — simple ballistic term
  p.y += -0.5 * aGrav * age * age;

  // slight wobble for shell trail particles
  if (aKind > 1.5 && aKind < 2.5) {
    float w = sin(age * 9.0 + aSeed * 6.2831) * 0.15;
    p.x += w;
    p.z += cos(age * 7.0 + aSeed * 4.0) * 0.12;
  }

  if (p.y < 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  // size attenuation by distance
  float dist = max(-mv.z, 0.001);
  float size = aSize * (uViewH * 0.5) / dist;
  // clamp point size: crisp, few px to ~12 px on 1280x800
  gl_PointSize = clamp(size * 0.68, 2.5, 20.0) * uPixelRatio;

  // fade: quick in, long out
  float fadeIn = smoothstep(0.0, 0.04, u);
  float fadeOut = 1.0 - smoothstep(0.55, 1.0, u);
  float alpha = fadeIn * fadeOut;

  if (aKind < 0.5) {
    alpha *= mix(0.28, 1.0, smoothstep(0.0, 0.45, age));
  }

  // twinkle near end of life
  float tw = 0.0;
  if (u > 0.6) {
    tw = 0.5 + 0.5 * sin(age * 40.0 + aSeed * 31.0);
    alpha *= mix(1.0, 0.35 + 0.65 * tw, smoothstep(0.6, 1.0, u));
  }

  // color shift to ember orange as it dies
  vec3 ember = vec3(1.0, 0.35, 0.08);
  vec3 col = aColor;

  // hot white core early
  float hot = 1.0 - smoothstep(0.0, 0.25, u);

  vColor = col;
  vAlpha = alpha;
  vKind = aKind;
  vTwinkle = tw;
  vHot = hot;
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform float uLayer;
varying vec3 vColor;
varying float vAlpha;
varying float vKind;
varying float vTwinkle;
varying float vHot;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float core = 1.0 - smoothstep(0.05, 0.36, d);
  float halo = exp(-d * d * 5.5) * (1.0 - smoothstep(0.65, 1.0, d));
  float intensity = 1.0;
  if (vKind > 1.5 && vKind < 2.5) intensity = 0.22;
  vec3 base = pow(max(vColor, vec3(0.0)), vec3(1.15));
  vec3 outCol = base * (core * 5.5 + halo * 1.35) + base * vec3(1.0) * core * core * 0.5;
  outCol += vec3(1.0) * pow(core, 5.0) * 0.65;
  gl_FragColor = vec4(outCol * vAlpha * intensity, vAlpha);
}
`;

// ---- Trail shader: stretched billboards along velocity ----
// Each trail particle is a quad stretched along its velocity direction.
// We use a separate Points system for trails, but Points cannot stretch.
// Instead we use instanced quads via a custom BufferGeometry with per-instance
// attributes: aP0, aV0, aBirth, aLife, aColor, aSize, aDrag, aGrav, aSeed.
// The quad is built in the vertex shader from the analytic position and velocity.
const TRAIL_VERT = /* glsl */ `
precision highp float;
attribute vec3 aP0;
attribute vec3 aV0;
attribute float aBirth;
attribute float aLife;
attribute vec3 aColor;
attribute float aSize;
attribute float aDrag;
attribute float aGrav;
attribute float aSeed;
attribute vec2 aCorner;
uniform float uTime;
uniform float uPixelRatio;
uniform float uViewH;
varying vec3 vColor;
varying float vAlpha;
varying float vAcross;

vec3 pathAt(float a) {
  a = max(a, 0.0);
  float k = max(aDrag, 0.0001);
  vec3 p = aP0 + aV0 * ((1.0 - exp(-k * a)) / k);
  p.y -= 0.5 * aGrav * a * a;
  return p;
}

void main() {
  float age = uTime - aBirth;
  float u = age / max(aLife, 0.0001);
  if (age < 0.0 || u > 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vColor = vec3(0.0); vAlpha = 0.0; vAcross = 0.0;
    return;
  }
  // aSize encodes trail duration for burst trails.
  float along = aCorner.x * 0.5 + 0.5;
  float segment = floor(aSeed * 0.5);
  const float segments = 2.0;
  float lag = aSize * 0.5;
  float a0 = age - lag * segment;
  float a1 = age - lag * (segment + 1.0);
  vec3 head = pathAt(a0);
  vec3 tail = pathAt(a1);
  vec3 p = mix(head, tail, along);
  vec3 delta = head - tail;
  float len = length(delta);
  if (len < 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vColor = vec3(0.0); vAlpha = 0.0; vAcross = 0.0;
    return;
  }
  vec3 dir = delta / len;
  vec3 toCam = normalize(cameraPosition - p);
  vec3 side = normalize(cross(dir, toCam));
  float dist = distance(cameraPosition, p);
  float globalAlong = (segment + along) / segments;
  float width = abs(dist / (projectionMatrix[1][1] * uViewH)) * 3.0;
  width *= mix(1.0, 0.35, globalAlong);
  vec3 pos = p + side * aCorner.y * max(width, 0.06);
  gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
  float fade = smoothstep(0.0, 0.35, age) * (1.0 - smoothstep(0.55, 1.0, u));
  vColor = aColor;
  vAlpha = fade * pow(1.0 - globalAlong, 1.35);
  vAcross = aCorner.y;
}
`;

const TRAIL_FRAG = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vAlpha;
varying float vAcross;
void main() {
  float a = (1.0 - smoothstep(0.15, 1.0, abs(vAcross))) * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(pow(max(vColor, vec3(0.0)), vec3(1.15)) * 4.2 * a, a);
}
`;

export class Fireworks {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.layer = opts.layer ?? 0;
    this.tier = opts.tier ?? 'desktop';
    this.seed = opts.seed ?? 1337;
    this.launchPoints = (opts.launchPoints && opts.launchPoints.length)
      ? opts.launchPoints
      : [new THREE.Vector3(-18, 1.5, 22), new THREE.Vector3(6, 1.5, 26), new THREE.Vector3(24, 1.5, 20)];

    this.rng = mulberry32(this.seed);

    // counters
    this._launched = 0;
    this._burst = 0;
    this._alive = 0;

    // active shells (CPU-side flight state)
    this.shells = [];
    // pending crackle pops
    this.crackles = [];
    this.finaleStartedAt = -1;

    // flash accumulation
    this._flashColor = new THREE.Color(0xffffff);
    this._flashIntensity = 0;
    this._flashPos = new THREE.Vector3(0, 40, -120);
    this._flashDecay = 0.4;

    // callbacks
    this.onBurst = null;
    this.onSplash = null;

    // particle capacity
    this.maxParticles = this.tier === 'phone' ? MAX_PARTICLES_PHONE : MAX_PARTICLES_DESKTOP;
    this._writeIdx = 0;

    // per-particle attribute arrays
    const N = this.maxParticles;
    this._aP0 = new Float32Array(N * 3);
    this._aV0 = new Float32Array(N * 3);
    this._aBirth = new Float32Array(N);
    this._aLife = new Float32Array(N);
    this._aColor = new Float32Array(N * 3);
    this._aSize = new Float32Array(N);
    this._aDrag = new Float32Array(N);
    this._aGrav = new Float32Array(N);
    this._aKind = new Float32Array(N);
    this._aSeed = new Float32Array(N);

    // trail capacity (separate system)
    this.maxTrails = Math.floor(this.maxParticles * 0.6);
    this._tWriteIdx = 0;
    const TN = this.maxTrails;
    this._tP0 = new Float32Array(4 * (TN * 3));
    this._tV0 = new Float32Array(4 * (TN * 3));
    this._tBirth = new Float32Array(4 * (TN));
    this._tLife = new Float32Array(4 * (TN));
    this._tColor = new Float32Array(4 * (TN * 3));
    this._tSize = new Float32Array(4 * (TN));
    this._tDrag = new Float32Array(4 * (TN));
    this._tGrav = new Float32Array(4 * (TN));
    this._tSeed = new Float32Array(4 * (TN));

    // track which particles are "bright" for splash detection (CPU mirror)
    this._liveStars = []; // { idx, birth, life, p0, v0, drag, grav, color, bright }

    this._buildGeometry();
    this._buildMaterial();
    this._buildPoints();
    this._buildTrailGeometry();
    this._buildTrailMaterial();
    this._buildTrailPoints();

    // simulation time
    this._time = 0;
    this._lastT = 0;

    // type rotation counter
    this._typeCounter = 0;
    this._paletteCounter = 0;

    // finale scheduling
    this._finaleQueue = [];
  }

  _buildGeometry() {
    const g = new THREE.BufferGeometry();
    const N = this.maxParticles;
    const pos = new Float32Array(N * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aP0', new THREE.BufferAttribute(this._aP0, 3));
    g.setAttribute('aV0', new THREE.BufferAttribute(this._aV0, 3));
    g.setAttribute('aBirth', new THREE.BufferAttribute(this._aBirth, 1));
    g.setAttribute('aLife', new THREE.BufferAttribute(this._aLife, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(this._aColor, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this._aSize, 1));
    g.setAttribute('aDrag', new THREE.BufferAttribute(this._aDrag, 1));
    g.setAttribute('aGrav', new THREE.BufferAttribute(this._aGrav, 1));
    g.setAttribute('aKind', new THREE.BufferAttribute(this._aKind, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(this._aSeed, 1));
    g.setDrawRange(0, N);
    for (const k of ['aP0', 'aV0', 'aBirth', 'aLife', 'aColor', 'aSize', 'aDrag', 'aGrav', 'aKind', 'aSeed']) {
      g.getAttribute(k).setUsage(THREE.DynamicDrawUsage);
    }
    this.geometry = g;
  }

  _buildMaterial() {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uLayer: { value: this.layer },
        uViewH: { value: window.innerHeight || 800 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      toneMapped: true,
    });
  }

  _buildPoints() {
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    this.scene.add(this.points);
  }

  _buildTrailGeometry() {
    const g = new THREE.BufferGeometry();
    const TN = this.maxTrails;
    // 4 vertices per trail quad, 2 triangles
    const vertsPerTrail = 4;
    const totalVerts = TN * vertsPerTrail;
    const pos = new Float32Array(totalVerts * 3);
    const corner = new Float32Array(totalVerts * 2);
    // corners: (-1,-1), (1,-1), (1,1), (-1,1)
    const corners = [
      [-1, -1], [1, -1], [1, 1], [-1, 1],
    ];
    for (let i = 0; i < TN; i++) {
      for (let j = 0; j < 4; j++) {
        const vi = i * 4 + j;
        corner[vi * 2] = corners[j][0];
        corner[vi * 2 + 1] = corners[j][1];
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
    g.setAttribute('aP0', new THREE.BufferAttribute(this._tP0, 3));
    g.setAttribute('aV0', new THREE.BufferAttribute(this._tV0, 3));
    g.setAttribute('aBirth', new THREE.BufferAttribute(this._tBirth, 1));
    g.setAttribute('aLife', new THREE.BufferAttribute(this._tLife, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(this._tColor, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this._tSize, 1));
    g.setAttribute('aDrag', new THREE.BufferAttribute(this._tDrag, 1));
    g.setAttribute('aGrav', new THREE.BufferAttribute(this._tGrav, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(this._tSeed, 1));

    // index buffer: 2 triangles per quad
    const indices = new Uint32Array(TN * 6);
    for (let i = 0; i < TN; i++) {
      const b = i * 4;
      const o = i * 6;
      indices[o] = b; indices[o + 1] = b + 1; indices[o + 2] = b + 2;
      indices[o + 3] = b; indices[o + 4] = b + 2; indices[o + 5] = b + 3;
    }
    g.setIndex(new THREE.BufferAttribute(indices, 1));
    g.setDrawRange(0, TN * 6);

    for (const k of ['aP0', 'aV0', 'aBirth', 'aLife', 'aColor', 'aSize', 'aDrag', 'aGrav', 'aSeed']) {
      g.getAttribute(k).setUsage(THREE.DynamicDrawUsage);
    }
    this.trailGeometry = g;
  }

  _buildTrailMaterial() {
    this.trailMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uViewH: { value: window.innerHeight || 800 },
      },
      vertexShader: TRAIL_VERT,
      fragmentShader: TRAIL_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      toneMapped: true,
      side: THREE.DoubleSide,
    });
  }

  _buildTrailPoints() {
    this.trailMesh = new THREE.Mesh(this.trailGeometry, this.trailMaterial);
    this.trailMesh.frustumCulled = false;
    this.trailMesh.renderOrder = 9;
    this.scene.add(this.trailMesh);
  }

  setLayer(n) {
    this.layer = n;
    this.material.uniforms.uLayer.value = n;
  }

  // ---- spawn a single particle into the ring buffer ----
  _spawn(p0, v0, birth, life, color, size, drag, grav, kind, seed) {
    const i = this._writeIdx;
    this._writeIdx = (this._writeIdx + 1) % this.maxParticles;

    const i3 = i * 3;
    this._aP0[i3] = p0.x; this._aP0[i3 + 1] = p0.y; this._aP0[i3 + 2] = p0.z;
    this._aV0[i3] = v0.x; this._aV0[i3 + 1] = v0.y; this._aV0[i3 + 2] = v0.z;
    this._aBirth[i] = birth;
    this._aLife[i] = life;
    this._aColor[i3] = color.r; this._aColor[i3 + 1] = color.g; this._aColor[i3 + 2] = color.b;
    this._aSize[i] = size;
    this._aDrag[i] = drag;
    this._aGrav[i] = grav;
    this._aKind[i] = kind;
    this._aSeed[i] = seed;

    this.geometry.getAttribute('aP0').needsUpdate = true;
    this.geometry.getAttribute('aV0').needsUpdate = true;
    this.geometry.getAttribute('aBirth').needsUpdate = true;
    this.geometry.getAttribute('aLife').needsUpdate = true;
    this.geometry.getAttribute('aColor').needsUpdate = true;
    this.geometry.getAttribute('aSize').needsUpdate = true;
    this.geometry.getAttribute('aDrag').needsUpdate = true;
    this.geometry.getAttribute('aGrav').needsUpdate = true;
    this.geometry.getAttribute('aKind').needsUpdate = true;
    this.geometry.getAttribute('aSeed').needsUpdate = true;

    return i;
  }

  // ---- spawn a trail quad into the trail ring buffer ----
  _spawnTrail(p0, v0, birth, life, color, size, drag, grav, seed) {
    const i = this._tWriteIdx;
    this._tWriteIdx = (this._tWriteIdx + 1) % this.maxTrails;

    const i3 = i * 12;
    for (let q = 1; q < 4; q++) {
      // filled below after writing vertex 0
    }
    this._tP0[i3] = p0.x; this._tP0[i3 + 1] = p0.y; this._tP0[i3 + 2] = p0.z;
    this._tV0[i3] = v0.x; this._tV0[i3 + 1] = v0.y; this._tV0[i3 + 2] = v0.z;
    this._tBirth[i * 4] = birth;
    this._tLife[i * 4] = life;
    this._tColor[i3] = color.r; this._tColor[i3 + 1] = color.g; this._tColor[i3 + 2] = color.b;
    this._tSize[i * 4] = size;
    this._tDrag[i * 4] = drag;
    this._tGrav[i * 4] = grav;
    this._tSeed[i * 4] = seed;

    for (let q = 1; q < 4; q++) {
      const j3 = i3 + q * 3;
      for (let c = 0; c < 3; c++) {
        this._tP0[j3 + c] = this._tP0[i3 + c];
        this._tV0[j3 + c] = this._tV0[i3 + c];
        this._tColor[j3 + c] = this._tColor[i3 + c];
      }
      const j = i * 4 + q, i0 = i * 4;
      this._tBirth[j] = this._tBirth[i0];
      this._tLife[j] = this._tLife[i0];
      this._tSize[j] = this._tSize[i0];
      this._tDrag[j] = this._tDrag[i0];
      this._tGrav[j] = this._tGrav[i0];
      this._tSeed[j] = this._tSeed[i0];
    }
    this.trailGeometry.getAttribute('aP0').needsUpdate = true;
    this.trailGeometry.getAttribute('aV0').needsUpdate = true;
    this.trailGeometry.getAttribute('aBirth').needsUpdate = true;
    this.trailGeometry.getAttribute('aLife').needsUpdate = true;
    this.trailGeometry.getAttribute('aColor').needsUpdate = true;
    this.trailGeometry.getAttribute('aSize').needsUpdate = true;
    this.trailGeometry.getAttribute('aDrag').needsUpdate = true;
    this.trailGeometry.getAttribute('aGrav').needsUpdate = true;
    this.trailGeometry.getAttribute('aSeed').needsUpdate = true;

    return i;
  }

  // ---- choose launch point nearest to target x ----
  _nearestLaunch(target) {
    let best = this.launchPoints[0];
    let bd = Infinity;
    for (const lp of this.launchPoints) {
      const d = Math.abs(lp.x - target.x);
      if (d < bd) { bd = d; best = lp; }
    }
    return best;
  }

  // ---- public: launch a shell toward target ----
  launch(target, power = 0.5) {
    power = clamp(power, 0, 1);
    const rng = this.rng;

    const lp = this._nearestLaunch(target);
    const ty = clamp(target.y, 18, 70);

    // flight time 1.1..1.8s, longer for higher targets
    const flight = lerp(1.1, 1.8, clamp((ty - 18) / 52, 0, 1)) * lerp(0.9, 1.1, power);

    // shell type rotation, deterministic
    const type = TYPES[this._typeCounter % TYPES.length];
    this._typeCounter++;

    // palette rotation
    const pal = PALETTES[this._paletteCounter % PALETTES.length];
    this._paletteCounter++;
    const twoTone = rng() < 0.15;
    const innerPal = twoTone ? PALETTES[(this._paletteCounter + 2) % PALETTES.length] : pal;

    const shell = {
      p0: lp.clone(),
      target: new THREE.Vector3(target.x, ty, target.z),
      birth: this._time,
      flight,
      power,
      type,
      pal,
      innerPal,
      twoTone,
      burstDone: false,
      trailAcc: 0,
      seed: rng(),
    };

    this.shells.push(shell);
    this._launched++;
    this._alive++;
    return shell;
  }

  // ---- public: finale volley ----
  finale() {
    const rng = this.rng;
    const count = 16;
    const dur = 5.0;
    const t0 = this._time;
    this.finaleStartedAt = t0;
    for (let i = 0; i < count; i++) {
      const frac = i / (count - 1);
      const when = t0 + frac * dur + rng() * 0.15;
      const portrait = this.tier === 'phone';
      const slots = [0.0, -0.72, 0.72, -0.36, 0.36];
      const slot = slots[i % slots.length];
      const x = (portrait ? [0, -0.85, 0.85, -0.65, 0.65][i % 5] : slot) * (portrait ? 38 : 105) + (rng() - 0.5) * 10;
      const y = (portrait ? [70, 40, 45, 62, 64][i % 5] : [51, 42, 47, 62, 57][i % 5]) + (rng() - 0.5) * 6;
      const z = lerp(-103, -92, rng());
      const power = rng() < 0.4 ? lerp(0.75, 1.0, rng()) : lerp(0.4, 0.7, rng());
      this._finaleQueue.push({ when, target: new THREE.Vector3(x, y, z), power });
    }
  }

  // ---- burst logic ----
  _doBurst(shell) {
    const rng = this.rng;
    const pos = shell.target.clone();
    const power = shell.power;
    const type = shell.type;
    const pal = shell.pal;
    const innerPal = shell.innerPal;
    const twoTone = shell.twoTone;

    const outerCol = new THREE.Color(pal[1]);
    const innerCol = new THREE.Color(innerPal[1]);
    const whiteCol = new THREE.Color(0xffffff);

    const scale = lerp(0.7, 1.35, power) * (this.tier === 'phone' ? 0.82 : 1.0);
    const countBase = this.tier === 'phone' ? 0.55 : 1.0;

    let starCount = 0;
    let speed = 0;
    let life = 0;
    let drag = 1.6;
    let grav = 9.0;
    let size = 8.8;

    switch (type) {
      case 'peony':
        starCount = Math.floor(180 * scale * countBase);
        speed = 46 * scale;
        life = 1.8 + rng() * 0.3;
        drag = 1.8;
        grav = 8.0;
        size = 8.0;
        break;
      case 'chrysanthemum':
        starCount = Math.floor(220 * scale * countBase);
        speed = 50 * scale;
        life = 2.2 + rng() * 0.4;
        drag = 1.7;
        grav = 7.5;
        size = 8.4;
        break;
      case 'willow':
        starCount = Math.floor(160 * scale * countBase);
        speed = 32 * scale;
        life = 3.5 + rng() * 0.6;
        drag = 1.1;
        grav = 6.5;
        size = 8.0;
        break;
      case 'ring':
        starCount = Math.floor(140 * scale * countBase);
        speed = 44 * scale;
        life = 1.9 + rng() * 0.3;
        drag = 1.8;
        grav = 7.0;
        size = 8.4;
        break;
      case 'crackle':
        starCount = Math.floor(140 * scale * countBase);
        speed = 40 * scale;
        life = 1.2 + rng() * 0.2;
        drag = 2.0;
        grav = 8.0;
        size = 7.6;
        break;
    }

    // ring orientation
    let ringNormal = null;
    if (type === 'ring') {
      const tilt = rng() * Math.PI;
      const yaw = rng() * Math.PI * 2;
      ringNormal = new THREE.Vector3(
        Math.cos(tilt) * 0.48,
        Math.sin(tilt) * 0.48,
        1.0
      ).normalize();
    }

    const birth = this._time;

    // spawn stars
    for (let i = 0; i < starCount; i++) {
      let dir;
      if (type === 'ring') {
        const ang = (i / starCount) * Math.PI * 2 + rng() * 0.05;
        const n = ringNormal;
        const a = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
        const u = new THREE.Vector3().crossVectors(n, a).normalize();
        const v = new THREE.Vector3().crossVectors(n, u).normalize();
        dir = new THREE.Vector3()
          .addScaledVector(u, Math.cos(ang))
          .addScaledVector(v, Math.sin(ang))
          .normalize();
        dir.x += (rng() - 0.5) * 0.08;
        dir.y += (rng() - 0.5) * 0.08;
        dir.z += (rng() - 0.5) * 0.08;
        dir.normalize();
      } else {
        const u = rng() * 2 - 1;
        const th = rng() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        dir = new THREE.Vector3(s * Math.cos(th), u, s * Math.sin(th));
      }

      const sp = speed * lerp(0.75, 1.05, rng());
      const v0 = dir.clone().multiplyScalar(sp);

      let col = outerCol;
      if (twoTone && rng() < 0.35) col = innerCol;
      const c = col.clone();

      const lf = life * lerp(0.8, 1.15, rng());
      const sz = size * lerp(0.8, 1.2, rng());

      const idx = this._spawn(
        pos, v0, birth, lf, c, sz, drag, grav, KIND_STAR, rng()
      );

      this._liveStars.push({
        idx, birth, life: lf, p0: pos.clone(), v0: v0.clone(),
        drag, grav, color: c, bright: true, splashed: false,
      });

      // Two connected segments follow each spark's curved path.
      if (type !== 'crackle' || i % 3 === 0) {
        const duration = type === 'willow' ? 0.95 : type === 'chrysanthemum' ? 0.62 : type === 'peony' ? 0.30 : type === 'ring' ? 0.18 : 0.12;
        if (this.tier !== 'phone' || i % 2 === 0 || type === 'chrysanthemum' || type === 'willow') {
          const trailColor = type === 'willow' ? c.clone().lerp(new THREE.Color(0xffa820), 0.45) : c;
          for (let j = 0; j < 2; j++) {
            this._spawnTrail(pos, v0, birth, lf, trailColor, duration, drag, grav, j * 2.0 + rng());
          }
        }
      }
    }

    // ring: small core
    if (type === 'ring' && rng() < 0.7) {
      const coreN = Math.floor(18 * scale * countBase);
      for (let i = 0; i < coreN; i++) {
        const u = rng() * 2 - 1;
        const th = rng() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        const dir = new THREE.Vector3(s * Math.cos(th), u, s * Math.sin(th));
        const v0 = dir.multiplyScalar(speed * 0.35 * lerp(0.7, 1.0, rng()));
        const c = innerCol.clone().lerp(whiteCol, 0.2);
        const lf = life * 0.7;
        this._spawn(pos, v0, birth, lf, c, size * 0.9, drag, grav, KIND_STAR, rng());
      }
    }

    // crackle: schedule secondary pops
    if (type === 'crackle') {
      const pops = Math.floor(lerp(6, 14, power) * (this.tier === 'phone' ? 0.6 : 1));
      for (let i = 0; i < pops; i++) {
        const delay = 0.15 + rng() * 0.85;
        const off = new THREE.Vector3(
          (rng() - 0.5) * 14 * scale,
          (rng() - 0.5) * 12 * scale,
          (rng() - 0.5) * 14 * scale
        );
        this.crackles.push({
          when: birth + delay,
          pos: pos.clone().add(off),
          color: outerCol.clone().lerp(whiteCol, 0.3),
          scale: scale * lerp(0.4, 0.7, rng()),
        });
      }
    }

    // flash: intensity ~1 for normal, up to ~1.6 for big shells
    this._flashColor.copy(outerCol);
    this._flashPos.copy(pos);
    const flashAdd = lerp(0.7, 1.6, power);
    this._flashIntensity = flashAdd;

    this._burst++;
    if (this.onBurst) {
      this.onBurst(pos.clone(), outerCol.clone(), scale);
    }
  }

  _doCrackle(c) {
    const rng = this.rng;
    const n = Math.floor(lerp(10, 20, rng()) * (this.tier === 'phone' ? 0.6 : 1));
    const birth = this._time;
    for (let i = 0; i < n; i++) {
      const u = rng() * 2 - 1;
      const th = rng() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const dir = new THREE.Vector3(s * Math.cos(th), u, s * Math.sin(th));
      const v0 = dir.multiplyScalar(lerp(6, 12, rng()) * c.scale);
      const col = c.color.clone().lerp(new THREE.Color(0xffffff), rng() * 0.4);
      const lf = lerp(0.25, 0.5, rng());
      this._spawn(c.pos, v0, birth, lf, col, 6.0, 2.2, 9.0, KIND_CRACKLE, rng());
    }
    // Crackle pops stay local and do not replace the main burst flash.
  }

  // ---- rising shell trail emission ----
  // Thin, short, quickly fading trail. No tall vertical streaks.
  _emitShellTrail(shell, age) {
    const rng = this.rng;
    const u = clamp(age / shell.flight, 0, 1);
    const ease = 1 - Math.pow(1 - u, 2.2);
    const p = new THREE.Vector3().lerpVectors(shell.p0, shell.target, ease);
    const wob = Math.sin(age * 8 + shell.seed * 6.28) * 0.25 * (1 - u);
    p.x += wob;
    p.z += Math.cos(age * 6 + shell.seed * 4.0) * 0.2 * (1 - u);

    // emit a few small dim trail particles, lifetime < 0.35s
    const n = this.tier === 'phone' ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const jitter = new THREE.Vector3(
        (rng() - 0.5) * 0.3,
        (rng() - 0.5) * 0.3,
        (rng() - 0.5) * 0.3
      );
      const v0 = new THREE.Vector3(
        (rng() - 0.5) * 1.2,
        -lerp(1, 2.5, rng()),
        (rng() - 0.5) * 1.2
      );
      const col = new THREE.Color(0xffa940);
      // small size, short life, dim
      this._spawn(
        p.clone().add(jitter), v0, this._time, lerp(0.12, 0.22, rng()),
        col, 1.0, 2.5, 4.0, KIND_SHELL, rng()
      );
    }
  }

  // ---- update ----
  update(t, dt) {
    this._time = t;
    this.material.uniforms.uTime.value = t;
    this.material.uniforms.uLayer.value = this.layer;
    this.material.uniforms.uViewH.value = window.innerHeight || 800;
    this.trailMaterial.uniforms.uTime.value = t;
    this.trailMaterial.uniforms.uViewH.value = window.innerHeight || 800;

    // process finale queue
    if (this._finaleQueue.length) {
      for (let i = this._finaleQueue.length - 1; i >= 0; i--) {
        const q = this._finaleQueue[i];
        if (t >= q.when) {
          this.launch(q.target, q.power);
          this._finaleQueue.splice(i, 1);
        }
      }
    }

    // advance shells
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      const age = t - s.birth;
      if (age < 0) continue;

      if (!s.burstDone) {
        s.trailAcc += dt;
        const emitInterval = 0.02;
        while (s.trailAcc >= emitInterval && age < s.flight) {
          s.trailAcc -= emitInterval;
          this._emitShellTrail(s, age);
        }
        if (age >= s.flight) {
          s.burstDone = true;
          this._doBurst(s);
          this.shells.splice(i, 1);
        }
      }
    }

    // process crackles
    for (let i = this.crackles.length - 1; i >= 0; i--) {
      const c = this.crackles[i];
      if (t >= c.when) {
        this._doCrackle(c);
        this.crackles.splice(i, 1);
      }
    }

    // flash decay over ~0.4s
    if (this._flashIntensity > 0) {
      this._flashIntensity *= Math.exp(-dt / this._flashDecay);
      if (this._flashIntensity < 0.001) this._flashIntensity = 0;
    }

    // splash detection: check live stars that have fallen below y=0
    for (let i = this._liveStars.length - 1; i >= 0; i--) {
      const s = this._liveStars[i];
      const age = t - s.birth;
      if (age < 0) continue;
      if (age > s.life) {
        this._liveStars.splice(i, 1);
        continue;
      }
      if (s.splashed) continue;
      const k = Math.max(s.drag, 0.0001);
      const e = Math.exp(-k * age);
      const px = s.p0.x + s.v0.x * ((1 - e) / k);
      const py = s.p0.y + s.v0.y * ((1 - e) / k) - 0.5 * s.grav * age * age;
      const pz = s.p0.z + s.v0.z * ((1 - e) / k);
      if (py <= 0.0) {
        s.splashed = true;
        const u = age / s.life;
        if (u < 0.75) {
          if (this.onSplash) {
            this.onSplash(new THREE.Vector3(px, 0, pz));
          }
        }
        this._liveStars.splice(i, 1);
      }
    }

    // alive count: shells in flight + live stars
    this._alive = this.shells.length + this._liveStars.length;
  }

  get flash() {
    return {
      color: this._flashColor,
      intensity: this._flashIntensity,
      position: this._flashPos,
    };
  }

  get stats() {
    return {
      launched: this._launched,
      burst: this._burst,
      alive: this._alive,
    };
  }
}