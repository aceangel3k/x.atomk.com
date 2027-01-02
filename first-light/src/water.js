// src/water.js — blue-hour shader water with crisp planar reflection
import * as THREE from '../vendor/three.module.js?v=3';
import { mulberry32 } from './util.js?v=3';

// ---------------------------------------------------------------------------
// Shared constants (world layout anchors from the contract)
// ---------------------------------------------------------------------------
const SHORE_Z = -115;          // promenade / shoreline edge
const PIER_X0 = -60, PIER_X1 = 40;
const PIER_Z0 = 12, PIER_Z1 = 34;
const PILING_ROWS = [13, 33];
const PILING_SPACING = 6.0;

// ---------------------------------------------------------------------------
// Gentle ripple set. Calm bay at blue hour: small amplitudes, short wavelengths.
// Each: dir(x,z), wavelength, steepness, speed
// ---------------------------------------------------------------------------
function buildWaves(count, rng) {
  const waves = [];
  const base = [
    { dir: [1.0, 0.35], len: 22.0, steep: 0.010, speed: 0.9 },
    { dir: [0.7, -0.6], len: 13.0, steep: 0.009, speed: 1.05 },
    { dir: [-0.4, 0.9], len: 8.5, steep: 0.008, speed: 1.2 },
    { dir: [0.9, 0.15], len: 5.4, steep: 0.007, speed: 1.35 },
    { dir: [-0.8, -0.35], len: 3.6, steep: 0.006, speed: 1.5 },
    { dir: [0.25, 0.95], len: 2.4, steep: 0.005, speed: 1.65 }
  ];
  for (let i = 0; i < count; i++) {
    const b = base[i % base.length];
    const jitter = 0.92 + rng() * 0.16;
    const ang = Math.atan2(b.dir[1], b.dir[0]) + (rng() - 0.5) * 0.2;
    waves.push({
      dx: Math.cos(ang),
      dz: Math.sin(ang),
      wavelength: b.len * jitter,
      steepness: b.steep * (0.9 + rng() * 0.2),
      speed: b.speed
    });
  }
  return waves;
}

// ---------------------------------------------------------------------------
// GLSL: gentle ripple evaluation shared by vertex + fragment
// ---------------------------------------------------------------------------
const WAVE_GLSL = /* glsl */`
#define MAX_WAVES 6
uniform vec4 uWaveA[MAX_WAVES]; // xy = dir, z = wavelength, w = steepness
uniform vec4 uWaveB[MAX_WAVES]; // x = speed
uniform int  uWaveCount;

void gerstner(vec2 p, float t, out vec3 disp, out vec3 nrm, out float crest) {
  disp = vec3(0.0);
  vec3 tangent = vec3(1.0, 0.0, 0.0);
  vec3 binormal = vec3(0.0, 0.0, 1.0);
  float jac = 0.0;
  for (int i = 0; i < MAX_WAVES; i++) {
    if (i >= uWaveCount) break;
    vec2 d = uWaveA[i].xy;
    float L = uWaveA[i].z;
    float S = uWaveA[i].w;
    float speed = uWaveB[i].x;
    float k = 6.28318530718 / L;
    float A = S / k;
    float w = sqrt(9.81 * k) * speed;
    float ph = k * dot(d, p) - w * t;
    float c = cos(ph), s = sin(ph);
    disp.x += d.x * (A * c);
    disp.z += d.y * (A * c);
    disp.y += A * s;
    float kA = k * A;
    tangent  += vec3(-d.x * d.x * kA * s, d.x * kA * c, -d.x * d.y * kA * s);
    binormal += vec3(-d.x * d.y * kA * s, d.y * kA * c, -d.y * d.y * kA * s);
    jac += kA * s;
  }
  vec3 T = normalize(tangent);
  vec3 B = normalize(binormal);
  nrm = normalize(cross(B, T));
  if (nrm.y < 0.0) nrm = -nrm;
  crest = clamp(jac, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Vertex shader
// ---------------------------------------------------------------------------
const VERT = /* glsl */`
precision highp float;
uniform float uTime;
uniform mat4 uReflectMatrix;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec4 vReflectUV;
varying float vCrest;
varying float vViewDist;

${WAVE_GLSL}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 p = wp.xz;

  vec3 disp, nrm; float crest;
  gerstner(p, uTime, disp, nrm, crest);

  float dist = length(cameraPosition - wp.xyz);
  float atten = 1.0 - smoothstep(80.0, 700.0, dist);
  disp *= atten * 0.08;
  nrm = normalize(mix(vec3(0.0, 1.0, 0.0), nrm, atten));

  wp.xyz += disp;
  vWorldPos = wp.xyz;
  vNormal = nrm;
  vCrest = crest * atten;
  vViewDist = dist;

  // projective reflection UV (planar reflection across y=0)
  vec4 rp = uReflectMatrix * vec4(wp.x, 0.0, wp.z, 1.0);
  vReflectUV = rp;

  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// ---------------------------------------------------------------------------
// Fragment shader — blue hour, linear output, no tonemap
// ---------------------------------------------------------------------------
const FRAG = /* glsl */`
precision highp float;

uniform float uTime;
uniform sampler2D uReflection;
uniform float uHasReflection;
uniform vec3  uSunDir;
uniform vec3  uSunColor;
uniform vec3  uSkyTop;
uniform vec3  uSkyHorizon;
uniform vec3  uHazeColor;
uniform vec3  uDeepColor;
uniform vec3  uShallowColor;
uniform vec3  uFoamColor;
uniform vec3  uFlashPos;
uniform vec3  uFlashColor;
uniform float uFlashIntensity;
uniform vec2  uPilingRows;
uniform float uPilingSpacing;
uniform vec2  uPierX;
uniform float uShoreZ;
uniform float uQuality;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec4 vReflectUV;
varying float vCrest;
varying float vViewDist;

${WAVE_GLSL}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { v += a * vnoise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  vec2 p = vWorldPos.xz;
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 N = normalize(vNormal);

  // fine ripple detail in fragment (subtle)
  vec3 disp2, nrm2; float crest2;
  gerstner(p, uTime, disp2, nrm2, crest2);
  N = normalize(mix(N, nrm2, 0.25));

  // --- Fresnel ---
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  // bias so reflections dominate at grazing angles
  fres = clamp(mix(0.38, 0.86, fres), 0.0, 1.0);

  // --- sky reflection fallback ---
  vec3 R = reflect(-V, N);
  float skyT = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 skyRefl = mix(uSkyHorizon, uSkyTop, pow(skyT, 0.75));

  // --- planar reflection sample with GENTLE ripple distortion ---
  vec3 reflCol = skyRefl;
  if (uHasReflection > 0.5) {
    // distortion scaled by distance: small near, slightly more far
    float distScale = clamp(vViewDist / 400.0, 0.0, 1.0);
    float distortAmt = mix(0.0016, 0.0007, distScale);
    vec2 uv = vReflectUV.xy / max(vReflectUV.w, 1e-4);
    uv.x += (sin(p.y * 1.35 + p.x * 0.08 - uTime * 1.4) * 0.65 + sin(p.y * 2.7 - p.x * 0.21 + uTime) * 0.35) * distortAmt;
    uv.y += sin(p.y * 0.8 + p.x * 0.12 + uTime * 1.1) * distortAmt * 0.6;
    uv = clamp(uv, vec2(0.001), vec2(0.999));
    vec3 rt = texture2D(uReflection, uv).rgb;
    // RT is linear; blend with sky fallback for stability at edges
    reflCol = mix(skyRefl, rt, 0.92);
  }

  // --- body color: dark blue-teal, slightly lighter toward far shore ---
  float shoreDist = abs(vWorldPos.z - uShoreZ);
  float shallow = 1.0 - smoothstep(0.0, 70.0, shoreDist);
  float pierNear = 1.0 - smoothstep(0.0, 28.0, length(vec2(
    clamp(vWorldPos.x, uPierX.x, uPierX.y) - vWorldPos.x,
    clamp(vWorldPos.z, 12.0, 34.0) - vWorldPos.z)));
  shallow = max(shallow, pierNear * 0.7);
  // far shore lightening
  float farShore = smoothstep(200.0, 900.0, vViewDist);
  vec3 body = mix(uDeepColor, uShallowColor, shallow);
  body = mix(body, uShallowColor * 1.15, farShore * 0.35);
  body *= mix(0.82, 1.02, ndv);

  // --- subtle sun/horizon reflection path ---
  // horizon glow azimuth: sun dir projected to xz
  vec2 sunAz = normalize(uSunDir.xz + vec2(1e-5));
  vec2 viewAz = normalize(vWorldPos.xz - cameraPosition.xz + vec2(1e-5));
  float azAlign = max(dot(sunAz, viewAz), 0.0);
  float pathMask = pow(azAlign, 8.0) * smoothstep(0.0, 0.4, 1.0 - ndv);
  vec3 horizonPath = uSunColor * pathMask * 0.35;

  // --- sun specular (subtle at blue hour) ---
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), 260.0);
  float sparkle = pow(max(dot(N, H), 0.0), 1200.0) * (0.5 + 0.5 * vnoise(p * 4.0 + uTime * 0.6));
  vec3 sunSpec = uSunColor * (spec * 0.9 + sparkle * 1.4);

  // --- firework flash: colored specular + soft sheen ---
  vec3 Lf = normalize(uFlashPos - vWorldPos);
  vec3 Hf = normalize(Lf + V);
  float fspec = pow(max(dot(N, Hf), 0.0), 120.0);
  float fdiff = max(dot(N, Lf), 0.0);
  // sheen around reflection of burst: broad lobe
  float fsheen = pow(max(dot(N, Hf), 0.0), 12.0) * 0.35;
  // Align the colored reflection with the vertical line beneath the burst.
  vec2 flashDir = normalize(uFlashPos.xz - cameraPosition.xz + vec2(1e-5));
  vec2 waterDir = normalize(vWorldPos.xz - cameraPosition.xz + vec2(1e-5));
  float lateral = flashDir.x * waterDir.y - flashDir.y * waterDir.x;
  float ripple = 0.55 + 0.45 * sin(p.y * 2.4 + sin(p.x * 0.35) * 1.7 - uTime * 2.0);
  float glint = exp(-pow(lateral / 0.025, 2.0));
  float pool = exp(-pow(lateral / 0.12, 2.0));
  float nearFade = smoothstep(8.0, 35.0, vViewDist);
  vec3 flashSpec = uFlashColor * min(uFlashIntensity, 1.6) *
    (fdiff * 0.035 + (glint * (0.055 + 0.20 * ripple) + pool * 0.045) * nearFade + fspec * 0.25);

  // --- foam: subtle, shoreline + pilings only ---
  float foam = 0.0;
  // shoreline thin band
  float shoreBand = 1.0 - smoothstep(0.0, 2.2, abs(vWorldPos.z - uShoreZ));
  float shoreNoise = fbm(vec2(p.x * 0.7, p.y * 0.7 + uTime * 0.35));
  foam += shoreBand * smoothstep(0.55, 0.85, shoreNoise) * 0.35;

  // piling rings
  for (int r = 0; r < 2; r++) {
    float rz = uPilingRows[r];
    float dx = mod(p.x - uPierX.x, uPilingSpacing) - uPilingSpacing * 0.5;
    float dz = p.y - rz;
    float d = length(vec2(dx, dz));
    float ring = 1.0 - smoothstep(0.0, 1.1, d);
    float ringN = fbm(vec2(p.x * 1.8, p.y * 1.8 + uTime * 0.6));
    foam += ring * smoothstep(0.45, 0.8, ringN) * 0.3;
  }
  foam = clamp(foam, 0.0, 0.6);

  // --- combine ---
  vec3 col = mix(body, reflCol, fres);
  col += horizonPath * 0.06;
  col += sunSpec * 0.25;
  col += flashSpec;
  col = mix(col, uFoamColor, foam);

  // --- distance fade to far haze only very far ---
  float haze = smoothstep(600.0, 1800.0, vViewDist);
  col = mix(col, uHazeColor, haze);

  // linear output; renderer tonemaps
  gl_FragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------
// createWater
// ---------------------------------------------------------------------------
export function createWater(opts) {
  const { layer = 0, tier = 'desktop', renderer, scene, camera } = opts;
  const isPhone = tier === 'phone';
  const rng = mulberry32(0xC0FFEE);

  // ---- geometry: plane at y=0 ----
  const segs = isPhone ? 96 : 256;
  const size = 3000;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  // ---- waves ----
  const waveCount = isPhone ? 4 : 6;
  const waves = buildWaves(waveCount, rng);

  const waveA = [];
  const waveB = [];
  for (let i = 0; i < 6; i++) {
    if (i < waves.length) {
      const w = waves[i];
      waveA.push(new THREE.Vector4(w.dx, w.dz, w.wavelength, w.steepness));
      waveB.push(new THREE.Vector4(w.speed, 0, 0, 0));
    } else {
      waveA.push(new THREE.Vector4(0, 0, 1, 0));
      waveB.push(new THREE.Vector4(0, 0, 0, 0));
    }
  }

  // ---- uniforms (blue hour defaults, linear color space) ----
  const uniforms = {
    uTime: { value: 0 },
    uReflection: { value: null },
    uHasReflection: { value: 0 },
    uReflectMatrix: { value: new THREE.Matrix4() },
    uSunDir: { value: new THREE.Vector3(0.15, -0.05, -1).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.55, 0.32) },
    uSkyTop: { value: new THREE.Color(0x0a1230) },
    uSkyHorizon: { value: new THREE.Color(0x3a2a4a) },
    uHazeColor: { value: new THREE.Color(0x0c1630) },
    uDeepColor: { value: new THREE.Color(0x04121e) },
    uShallowColor: { value: new THREE.Color(0x0e3a44) },
    uFoamColor: { value: new THREE.Color(0x9fc4d4) },
    uFlashPos: { value: new THREE.Vector3(0, 40, -60) },
    uFlashColor: { value: new THREE.Color(1, 1, 1) },
    uFlashIntensity: { value: 0 },
    uWaveA: { value: waveA },
    uWaveB: { value: waveB },
    uWaveCount: { value: waveCount },
    uPilingRows: { value: new THREE.Vector2(PILING_ROWS[0], PILING_ROWS[1]) },
    uPilingSpacing: { value: PILING_SPACING },
    uPierX: { value: new THREE.Vector2(PIER_X0, PIER_X1) },
    uShoreZ: { value: SHORE_Z },
    uQuality: { value: isPhone ? 0 : 1 }
  };

  const shaderMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.FrontSide,
    depthWrite: true,
    toneMapped: true
  });

  // ---- mesh ----
  const mesh = new THREE.Mesh(geo, shaderMat);
  mesh.name = 'water';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);

  // ---- planar reflection RT ----
  let reflectRT = null;
  let reflectCam = null;
  let reflectEnabled = false;
  let reflectFrame = 0;

  function initReflection() {
    if (reflectRT) return;
    const scale = 1.0;
    const w = Math.max(2, Math.floor(renderer.domElement.width * scale));
    const h = Math.max(2, Math.floor(renderer.domElement.height * scale));
    const rtOpts = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      colorSpace: THREE.LinearSRGBColorSpace
    };
    reflectRT = new THREE.WebGLRenderTarget(w, h, rtOpts);
    reflectRT.texture.generateMipmaps = false;
    reflectRT.texture.colorSpace = THREE.LinearSRGBColorSpace;
    reflectCam = new THREE.PerspectiveCamera();
    reflectCam.matrixAutoUpdate = true;
    uniforms.uReflection.value = reflectRT.texture;
    uniforms.uHasReflection.value = 1;
    reflectEnabled = true;
  }

  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpFwd = new THREE.Vector3();
  const texMat = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0
  );

  function updateReflectionCamera() {
    camera.getWorldPosition(tmpPos);
    tmpPos.y = -tmpPos.y;

    tmpFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    tmpUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    tmpFwd.y = -tmpFwd.y;
    tmpUp.y = -tmpUp.y;

    tmpTarget.copy(tmpPos).add(tmpFwd);

    reflectCam.position.copy(tmpPos);
    reflectCam.up.copy(tmpUp);
    reflectCam.lookAt(tmpTarget);
    reflectCam.projectionMatrix.copy(camera.projectionMatrix);
    reflectCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    reflectCam.updateMatrixWorld(true);

    tmpMat.multiplyMatrices(texMat, reflectCam.projectionMatrix);
    tmpMat.multiply(reflectCam.matrixWorldInverse);
    uniforms.uReflectMatrix.value.copy(tmpMat);
  }

  // ---- layer state (always shader) ----
  let currentLayer = layer;
  function applyLayer() {
    mesh.material = shaderMat;
    initReflection();
  }
  applyLayer();

  // ---- sky binding ----
  let skyRef = null;
  function setSky(sky) {
    skyRef = sky;
    if (!sky) return;
    if (sky.uniforms) {
      const su = sky.uniforms;
      if (su.uSunDir) uniforms.uSunDir.value.copy(su.uSunDir.value);
      if (su.uSunColor) uniforms.uSunColor.value.copy(su.uSunColor.value);
      if (su.uSkyTop) uniforms.uSkyTop.value.copy(su.uSkyTop.value);
      if (su.uSkyHorizon) uniforms.uSkyHorizon.value.copy(su.uSkyHorizon.value);
      if (su.uHazeColor) uniforms.uHazeColor.value.copy(su.uHazeColor.value);
    }
    if (sky.sunDir) uniforms.uSunDir.value.copy(sky.sunDir);
    if (sky.sunColor) uniforms.uSunColor.value.copy(sky.sunColor);
    if (sky.skyTop) uniforms.uSkyTop.value.copy(sky.skyTop);
    if (sky.skyHorizon) uniforms.uSkyHorizon.value.copy(sky.skyHorizon);
    if (sky.hazeColor) uniforms.uHazeColor.value.copy(sky.hazeColor);
  }

  // ---- update ----
  function update(t, flash) {
    uniforms.uTime.value = t;

    if (flash) {
      if (flash.position) uniforms.uFlashPos.value.copy(flash.position);
      if (flash.color) uniforms.uFlashColor.value.copy(flash.color);
      uniforms.uFlashIntensity.value = flash.intensity || 0;
    } else {
      uniforms.uFlashIntensity.value = 0;
    }

    if (reflectEnabled && reflectRT && reflectCam) {
      reflectFrame++;
      const doRender = !isPhone || (reflectFrame % 2 === 0);
      if (doRender) {
        updateReflectionCamera();

        const prevTarget = renderer.getRenderTarget();
        const prevAutoClear = renderer.autoClear;
        const prevVisible = mesh.visible;
        const prevToneMapping = renderer.toneMapping;
        const prevOutputColorSpace = renderer.outputColorSpace;

        mesh.visible = false;
        renderer.autoClear = true;
        // render reflection in linear space, no tonemap
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
        renderer.setRenderTarget(reflectRT);
        renderer.clear();
        renderer.render(scene, reflectCam);
        renderer.setRenderTarget(prevTarget);
        renderer.toneMapping = prevToneMapping;
        renderer.outputColorSpace = prevOutputColorSpace;
        renderer.autoClear = prevAutoClear;
        mesh.visible = prevVisible;
      }
    }
  }

  // ---- setLayer ----
  function setLayer(n) {
    currentLayer = n;
    applyLayer();
  }

  // ---- resize ----
  function resize() {
    if (!reflectRT) return;
    const scale = 1.0;
    const w = Math.max(2, Math.floor(renderer.domElement.width * scale));
    const h = Math.max(2, Math.floor(renderer.domElement.height * scale));
    reflectRT.setSize(w, h);
  }

  return {
    mesh,
    update,
    setLayer,
    setSky,
    resize,
    uniforms
  };
}