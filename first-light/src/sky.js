// src/sky.js
// Blue-hour sky dome for First Light: deep navy-to-indigo gradient, thin warm
// horizon band, subtle dark clouds, sparse stars, firework flash response,
// optional smooth dawn lift. Supplies sun direction/colors, hemisphere ambient
// colors, and a PMREM environment map (dark blue-hour sky) for glass.

import * as THREE from '../vendor/three.module.js?v=3';
import { mulberry32 } from './util.js?v=3';

// ---------------------------------------------------------------------------
// Shared GLSL: value noise + fbm (cheap, smooth, deterministic)
// ---------------------------------------------------------------------------
const NOISE_GLSL = /* glsl */`
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(p);
    p = m * p * 2.02 + 17.3;
    a *= 0.5;
  }
  return v;
}
`;

// ---------------------------------------------------------------------------
// Sky dome shader
// ---------------------------------------------------------------------------
const VERT = /* glsl */`
varying vec3 vWorldDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */`
precision highp float;

varying vec3 vWorldDir;

uniform float uLayer;        // ignored: always blue-hour sky
uniform float uTime;         // seconds
uniform float uDawn;         // 0 = blue hour, 1 = just after sunrise
uniform vec3  uSunDir;       // normalized, toward sun (below horizon at dawn=0)
uniform vec3  uSunColor;
uniform vec3  uZenith;       // deep navy
uniform vec3  uMid;          // indigo/blue
uniform vec3  uHorizon;      // slightly lighter blue at horizon
uniform vec3  uWarm;         // amber horizon band
uniform vec3  uRose;         // rose horizon band
uniform vec3  uFlashColor;
uniform float uFlashIntensity;
uniform vec3  uFlashDir;     // normalized direction camera -> flash
uniform vec2  uResolution;

${NOISE_GLSL}

// Sparse stars: hash-based points on the dome, twinkling
float starField(vec3 d, float t) {
  // project onto a coarse grid in spherical-ish coords
  vec2 uv = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0)));
  uv *= 42.0;
  vec2 cell = floor(uv);
  vec2 f = fract(uv);
  float h = hash21(cell);
  // only a fraction of cells contain a star
  float present = step(0.86, h);
  // star position within cell
  vec2 sp = vec2(hash21(cell + 3.1), hash21(cell + 7.7));
  float dist = length(f - sp);
  float core = smoothstep(0.09, 0.0, dist);
  // twinkle
  float tw = 0.65 + 0.35 * sin(t * (1.5 + h * 3.0) + h * 40.0);
  // brightness varies
  float bright = 0.35 + 0.65 * hash21(cell + 11.3);
  return present * core * tw * bright;
}

// Painterly dark-edged clouds, dimly lit, warm near horizon
vec4 clouds(vec3 d, vec3 sunDir, vec3 sunCol, float t, float dawn) {
  if (d.y < 0.01) return vec4(0.0);
  vec2 uv = d.xz / (d.y + 0.12);
  uv *= 0.55;
  uv += vec2(t * 0.004, t * 0.0018);

  float n1 = fbm(uv * 1.2);
  float n2 = fbm(uv * 2.7 + 11.0);
  float n = n1 * 0.72 + n2 * 0.28;

  // coverage: sparse, painterly
  float cov = smoothstep(0.52, 0.84, n);
  // fade near horizon and zenith
  cov *= smoothstep(0.02, 0.16, d.y) * (1.0 - smoothstep(0.78, 1.0, d.y));

  // fake self-shadowing: sample noise offset toward sun
  vec2 sunUV = normalize(vec2(sunDir.x, sunDir.z) + 1e-5) * 0.35;
  float nSun = fbm((uv + sunUV) * 1.2) * 0.72 + fbm((uv + sunUV) * 2.7 + 11.0) * 0.28;
  float lit = clamp((n - nSun) * 3.0 + 0.5, 0.0, 1.0);

  // dark-edged: edges (where n is near threshold) are darker
  float edge = smoothstep(0.52, 0.62, n) * (1.0 - smoothstep(0.62, 0.78, n));
  float darkEdge = 1.0 - edge * 0.55;

  // sun-facing warm rim, cool dark undersides
  float sunFacing = pow(max(dot(d, sunDir), 0.0), 3.0);
  vec3 warmEdge = mix(uMid * 1.8, mix(uWarm, sunCol, 0.5), exp(-d.y * 22.0));
  vec3 coolUnder = mix(uMid, uZenith, 0.55) * 0.55;
  vec3 col = mix(coolUnder, warmEdge, lit * 0.75);

  // horizon tint (warm near horizon, stronger at dawn)
  float hz = smoothstep(0.30, 0.0, d.y);
  col = mix(col, mix(uHorizon, uWarm, 0.5 + 0.3 * dawn), exp(-d.y * 30.0) * 0.45);

  col *= darkEdge;

  // clouds dimmer at blue hour, brighter at dawn
  col *= mix(0.55, 1.0, dawn);

  return vec4(col, cov * 0.8);
}

void main() {
  vec3 d = normalize(vWorldDir);
  float h = clamp(d.y, 0.0, 1.0);
  float dawn = clamp(uDawn, 0.0, 1.0);

  // --- base gradient: deep navy zenith -> indigo mid -> blue horizon ---
  vec3 base = mix(uHorizon, uMid, smoothstep(0.0, 0.09, h));
  base = mix(base, uZenith, smoothstep(0.06, 0.36, h));

  float sunAz = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5),
                        normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + 1e-5)), 0.0);
  float az = 0.35 + 0.65 * pow(sunAz, 3.0);
  float roseBand = exp(-abs(d.y) * (32.0 - 18.0 * dawn)) * az;
  float amberBand = exp(-abs(d.y) * (75.0 - 35.0 * dawn)) * az;
  base = mix(base, uRose * 0.65, clamp(roseBand * 0.85, 0.0, 1.0));
  base = mix(base, uWarm * 1.1, clamp(amberBand * 0.95, 0.0, 1.0));
  if (d.y < 0.0) base = mix(base, uZenith, smoothstep(0.0, 0.06, -d.y));
  if (dawn > 0.001 && uSunDir.y > -0.005) {
    float disc = smoothstep(0.99985, 0.99992, dot(d, uSunDir)) * step(0.0, d.y);
    base += uSunColor * disc * 2.0;
  }

  // --- stars: sparse, faint, high in the sky, fade with dawn ---
  float starMask = smoothstep(0.15, 0.45, h) * (1.0 - smoothstep(0.85, 1.0, h));
  float stars = starField(d, uTime) * starMask * (1.0 - dawn * 0.9);
  base += vec3(0.75, 0.82, 1.0) * stars * 0.55;

  // --- clouds ---
  vec4 cl = clouds(d, uSunDir, uSunColor, uTime, dawn);
  base = mix(base, cl.rgb, cl.a * 0.75);

  // --- dawn lift: brighten sky toward soft blue with warm horizon ---
  if (dawn > 0.001) {
    vec3 dawnZenith = vec3(0.015, 0.045, 0.16);
    vec3 dawnMid    = vec3(0.04, 0.10, 0.28);
    vec3 dawnHorizon= vec3(0.55, 0.30, 0.20);
    vec3 dawnSky = mix(dawnHorizon, dawnMid, smoothstep(0.0, 0.30, h));
    dawnSky = mix(dawnSky, dawnZenith, smoothstep(0.22, 0.85, h));
    base = mix(base, dawnSky, dawn * 0.85);
  }

  // --- firework flash: brighten sky and clouds around flash direction ---
  if (uFlashIntensity > 0.001) {
    float fd = max(dot(d, uFlashDir), 0.0);
    float fdist = length(d - uFlashDir);
    float fglow = exp(-fdist * fdist / 0.006) * 0.30;
    // stronger on clouds
    float cloudBoost = 1.0;
    if (d.y > 0.01) {
      vec2 uv = d.xz / (d.y + 0.12) * 0.55 + vec2(uTime * 0.004, uTime * 0.0018);
      float n = fbm(uv * 1.2) * 0.72 + fbm(uv * 2.7 + 11.0) * 0.28;
      cloudBoost = 1.0 + smoothstep(0.52, 0.84, n) * 1.6;
    }
    base += uFlashColor * min(uFlashIntensity, 1.5) * fglow * cloudBoost * 0.16;
  }

  // --- dithering to prevent banding ---
  float dither = (hash21(gl_FragCoord.xy + fract(uTime) * 13.7) - 0.5) / 255.0;
  base += dither;

  gl_FragColor = vec4(max(base, 0.0), 1.0);
}
`;

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------
export function createSky(opts) {
  const { layer = 0, renderer, scene, camera } = opts || {};
  const rng = mulberry32(20270101);

  // Sun direction: below horizon at blue hour, azimuth slightly right of -Z.
  const sunDirection = new THREE.Vector3(0.22, -0.05, -1.0).normalize();
  const sunColor = new THREE.Color(0xffb070);
  const ambientSky = new THREE.Color(0x1a2a55);
  const ambientGround = new THREE.Color(0x05070f);

  const uniforms = {
    uLayer: { value: layer },
    uTime: { value: 0 },
    uDawn: { value: 0 },
    uSunDir: { value: sunDirection.clone() },
    uSunColor: { value: sunColor.clone() },
    uZenith: { value: new THREE.Color(0x03091f) },
    uMid: { value: new THREE.Color(0x0b1850) },
    uHorizon: { value: new THREE.Color(0x142d70) },
    uWarm: { value: new THREE.Color(0xff9a4a) },
    uRose: { value: new THREE.Color(0xe0677a) },
    uFlashColor: { value: new THREE.Color(0xffffff) },
    uFlashIntensity: { value: 0 },
    uFlashDir: { value: new THREE.Vector3(0, 0.2, -1).normalize() },
    uResolution: { value: new THREE.Vector2(1, 1) },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    toneMapped: true,
  });

  const geometry = new THREE.SphereGeometry(2000, 48, 32);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = 'SkyDome';

  // Camera reference for flash direction (camera looks from ~(0,6,60))
  const camPos = new THREE.Vector3(0, 6, 60);

  // --- Environment map (PMREM) ---
  let envRT = null;
  let envDirty = true;
  let lastEnvTime = -1e9;
  const ENV_INTERVAL = 2.0; // seconds between refreshes

  // Small scene used to bake the sky into an env map
  const envScene = new THREE.Scene();
  const envMesh = new THREE.Mesh(geometry, material);
  envMesh.frustumCulled = false;
  envScene.add(envMesh);

  function getEnvironment(rendererArg) {
    const r = rendererArg || renderer;
    if (!r) return null;
    if (!envRT) {
      envRT = new THREE.WebGLCubeRenderTarget(256, {
        type: THREE.HalfFloatType,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
      });
    }
    if (envDirty) {
      const cubeCam = new THREE.CubeCamera(1, 3000, envRT);
      cubeCam.position.set(0, 0, 0);
      const savedFlash = uniforms.uFlashIntensity.value;
      uniforms.uFlashIntensity.value = 0;
      cubeCam.update(r, envScene);
      uniforms.uFlashIntensity.value = savedFlash;
      envDirty = false;
    }
    return envRT.texture;
  }

  // --- update ---
  function update(t, flash) {
    uniforms.uTime.value = t;

    const dawn = uniforms.uDawn.value;

    // Sun elevation: below horizon at blue hour (~-3 to -1 deg), rising to
    // just above horizon at dawn=1.
    const elevDeg = -2.0 + dawn * 3.0; // -2 deg -> +1 deg
    const elev = Math.sin(elevDeg * Math.PI / 180.0);
    const azim = 0.22 + dawn * 0.05;
    sunDirection.set(Math.sin(azim), elev, -Math.cos(azim)).normalize();
    uniforms.uSunDir.value.copy(sunDirection);

    // Sun color: warm amber at blue hour, warmer/brighter at dawn
    sunColor.setRGB(1.0, 0.62 + 0.18 * dawn, 0.38 + 0.22 * dawn);
    uniforms.uSunColor.value.copy(sunColor);

    // Ambient colors follow the sky: deep blue at blue hour, lighter at dawn
    ambientSky.setRGB(
      0.10 + 0.12 * dawn,
      0.16 + 0.18 * dawn,
      0.33 + 0.22 * dawn
    );
    ambientGround.setRGB(
      0.02 + 0.03 * dawn,
      0.03 + 0.05 * dawn,
      0.06 + 0.08 * dawn
    );

    // Flash handling
    if (flash && flash.intensity > 0) {
      uniforms.uFlashIntensity.value = flash.intensity;
      if (flash.color) uniforms.uFlashColor.value.copy(flash.color);
      if (flash.position) {
        const dir = new THREE.Vector3().subVectors(flash.position, camPos).normalize();
        uniforms.uFlashDir.value.copy(camera ? flash.position.clone().sub(camera.position).normalize() : dir);
      }
    } else {
      uniforms.uFlashIntensity.value = 0;
    }

    // Refresh env map occasionally (cheap)
    if (t - lastEnvTime > ENV_INTERVAL) {
      envDirty = true;
      lastEnvTime = t;
    }

    // Resolution uniform (for dithering stability)
    if (renderer && renderer.getSize) {
      const size = renderer.getSize(new THREE.Vector2());
      uniforms.uResolution.value.copy(size);
    }
  }

  function setLayer(n) {
    // Ignored: always render blue-hour sky regardless of layer.
    uniforms.uLayer.value = n;
  }

  function setDawn(x) {
    const v = Math.max(0, Math.min(1, x));
    uniforms.uDawn.value = v;
    // Environment refreshes on its normal interval during the gradual dawn.
  }

  function getDawn() {
    return uniforms.uDawn.value;
  }

  // Initialize
  update(0, null);

  return {
    mesh,
    update,
    setLayer,
    setDawn,
    get dawn() { return uniforms.uDawn.value; },
    sunDirection,
    sunColor,
    ambientSky,
    ambientGround,
    getEnvironment,
    uniforms,
  };
}