import * as THREE from '../vendor/three.module.js?v=3';
import { EffectComposer } from '../vendor/addons/postprocessing/EffectComposer.js?v=3';
import { RenderPass } from '../vendor/addons/postprocessing/RenderPass.js?v=3';
import { ShaderPass } from '../vendor/addons/postprocessing/ShaderPass.js?v=3';
import { OutputPass } from '../vendor/addons/postprocessing/OutputPass.js?v=3';
import { mulberry32 } from './util.js?v=3';
import { Pass, FullScreenQuad } from '../vendor/addons/postprocessing/Pass.js?v=3';

// ---------------------------------------------------------------------------
// Atmosphere layer (L6) — BLUE HOUR tuning.
// Lingering firework smoke (dark blue-grey, faintly lit by burst color),
// embers/sparks, water splashes, far-distance mist, selective bloom and a
// dark-scene grade. Deterministic via mulberry32, driven by simulation time t.
// ---------------------------------------------------------------------------

const MAX_PUFFS_DESKTOP = 40;
const MAX_PUFFS_PHONE = 20;
const MAX_EMBERS_DESKTOP = 420;
const MAX_EMBERS_PHONE = 220;
const MAX_SPLASHES_DESKTOP = 48;
const MAX_SPLASHES_PHONE = 24;

const WIND = new THREE.Vector3(0.55, 0.22, 0.18); // gentle drift, mostly sideways + up
const SUN_DIR = new THREE.Vector3(-0.35, 0.16, -1.0).normalize(); // dawn sun near horizon

// ---------------------------------------------------------------------------
// Soft round puff shader (billboarded quads, normal blending)
// ---------------------------------------------------------------------------
const PUFF_VERT = /* glsl */`
  attribute vec3 iOffset;   // world position of puff center
  attribute float iSize;    // world size (radius-ish)
  attribute float iAlpha;   // 0..1 fade
  attribute vec3 iTint;     // base tint (dark blue-grey)
  attribute float iWarm;    // 0..1 warm horizon-side factor
  attribute vec3 iFlash;    // flash color contribution
  attribute float iSeed;

  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vTint;
  varying float vWarm;
  varying vec3 vFlash;
  varying float vSeed;

  void main() {
    vUv = uv;
    vAlpha = iAlpha;
    vTint = iTint;
    vWarm = iWarm;
    vFlash = iFlash;
    vSeed = iSeed;

    // Billboard: build view-space quad around the puff center.
    vec4 mvCenter = modelViewMatrix * vec4(iOffset, 1.0);
    vec3 right = vec3(modelViewMatrix[0][0], modelViewMatrix[1][0], modelViewMatrix[2][0]);
    vec3 up = vec3(modelViewMatrix[0][1], modelViewMatrix[1][1], modelViewMatrix[2][1]);
    vec3 pos = mvCenter.xyz + right * (position.x * iSize) + up * (position.y * iSize);
    gl_Position = projectionMatrix * vec4(pos, 1.0);
  }
`;

const PUFF_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vTint;
  varying float vWarm;
  varying vec3 vFlash;
  varying float vSeed;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 c = vUv - 0.5;
    float r = length(c) * 2.0;
    float n = fbm(vUv * 3.5 + vec2(vSeed * 17.0, vSeed * 9.0));
    float soft = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.55);
    float alpha = soft * vAlpha;
    if (alpha < 0.003) discard;

    // Dark blue-grey base; faint warm horizon tint; burst-colored flash.
    vec3 base = vTint;
    vec3 warm = vec3(0.55, 0.32, 0.22);
    vec3 col = mix(base, warm, vWarm * 0.35);
    col += vFlash;
    col *= 0.85 + 0.3 * n;

    gl_FragColor = vec4(col, alpha);
  }
`;

// ---------------------------------------------------------------------------
// Ember / spark points shader (GPU points, analytic motion)
// ---------------------------------------------------------------------------
const EMBER_VERT = /* glsl */`
  attribute vec3 iP0;
  attribute vec3 iVel;
  attribute float iAge;
  attribute float iLife;
  attribute float iSize;
  attribute vec3 iColor;
  attribute float iFizz;

  uniform float uPixelRatio;
  uniform float uTime;

  varying float vAlpha;
  varying vec3 vColor;
  varying float vFizz;

  void main() {
    float age = iAge;
    float life = max(iLife, 0.001);
    float k = clamp(age / life, 0.0, 1.0);

    vec3 p = iP0 + iVel * age;
    p.y -= 4.9 * age * age;

    if (iFizz > 0.0) {
      p.y = mix(p.y, 0.02, iFizz);
    }

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float size = iSize * (1.0 - 0.55 * k);
    gl_PointSize = size * uPixelRatio * (260.0 / max(-mv.z, 1.0));

    float fade = smoothstep(0.0, 0.05, k) * (1.0 - smoothstep(0.6, 1.0, k));
    float flicker = 1.0;
    if (iFizz > 0.0) {
      flicker = 0.55 + 0.45 * sin(uTime * 40.0 + iP0.x * 13.0 + iP0.z * 7.0);
      fade *= (1.0 - iFizz) * flicker;
    }
    vAlpha = fade;
    vColor = iColor;
    vFizz = iFizz;
  }
`;

const EMBER_FRAG = /* glsl */`
  precision highp float;
  varying float vAlpha;
  varying vec3 vColor;
  varying float vFizz;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c) * 2.0;
    float soft = smoothstep(1.0, 0.0, r);
    float core = smoothstep(0.35, 0.0, r);
    // HDR: push core well above 1.0 so selective bloom picks it up.
    vec3 col = vColor * (1.2 + 3.2 * core);
    float a = soft * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(col, a);
  }
`;

// ---------------------------------------------------------------------------
// Splash ring shader (expanding ring on the water surface)
// ---------------------------------------------------------------------------
const SPLASH_VERT = /* glsl */`
  attribute vec3 iCenter;
  attribute float iAge;
  attribute float iLife;
  attribute float iSize;
  attribute float iSeed;

  varying vec2 vUv;
  varying float vAlpha;
  varying float vSeed;

  void main() {
    vUv = uv;
    vSeed = iSeed;
    float k = clamp(iAge / max(iLife, 0.001), 0.0, 1.0);
    float radius = iSize * (0.15 + 0.85 * k);
    vAlpha = (1.0 - k) * (1.0 - k);

    vec3 world = iCenter + vec3(position.x * radius, 0.015, position.z * radius);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
  }
`;

const SPLASH_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vSeed;

  void main() {
    vec2 c = vUv - 0.5;
    float r = length(c) * 2.0;
    float ring = smoothstep(0.95, 0.78, r) * smoothstep(0.55, 0.78, r);
    float a = ring * vAlpha * 0.4;
    if (a < 0.004) discard;
    vec3 col = vec3(0.55, 0.72, 0.85);
    gl_FragColor = vec4(col, a);
  }
`;

// ---------------------------------------------------------------------------
// Mist plane shader (far-distance band only, very subtle, dark blue)
// ---------------------------------------------------------------------------
const MIST_VERT = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MIST_FRAG = /* glsl */`
  precision highp float;
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  uniform float uSeed;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.02;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    float band = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
    float side = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
    vec2 p = vec2(vUv.x * 3.0 + uTime * 0.012 + uSeed, vUv.y * 2.0 + uSeed * 3.1);
    float n = fbm(p);
    float alpha = band * side * (0.55 + 0.45 * n) * uOpacity;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

// ---------------------------------------------------------------------------
// Final grade shader — dark scene: real blacks, gentle S-curve, slight
// saturation, subtle vignette, very subtle grain. No lifted grey.
// ---------------------------------------------------------------------------
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.22 },
    uSaturation: { value: 1.12 },
    uGrain: { value: 0.022 },
    uEncode: { value: 0 }
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uSaturation;
    uniform float uGrain;
    uniform float uEncode;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec3 x = max(texture2D(tDiffuse, vUv).rgb, vec3(0.0));
      vec2 c = vUv - 0.5;
      x *= 1.0 - dot(c, c) * uVignette;

      // Hue-preserving rolloff keeps sparks saturated and black truly black.
      float m = max(x.r, max(x.g, x.b));
      float mapped = m < 0.7 ? m : 0.7 + 0.3 * (1.0 - exp(-(m - 0.7) / 0.3));
      vec3 col = x * (mapped / max(m, 0.00001));
      col = mix(col, vec3(mapped), smoothstep(4.0, 12.0, m) * 0.45);

      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = max(mix(vec3(l), col, uSaturation), vec3(0.0));
      col = clamp(col, 0.0, 1.0);
      vec3 enc = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), col));
      float g = hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 100.0) - 0.5;
      enc += g * 0.006 * smoothstep(0.0, 0.12, mapped);
      gl_FragColor = vec4(clamp(enc, 0.0, 1.0), 1.0);
    }
  `
};

// ---------------------------------------------------------------------------
// Selective soft bloom: bright-pass + separable blur at reduced res, added
// back. Threshold in linear HDR (~1.0) so only sparks/windows/lanterns bloom.
// Base image is not brightened or hazed.
// ---------------------------------------------------------------------------
function makeSelectiveBloom(renderer, size, pixelRatio, isPhone) {
  const scale = isPhone ? 0.25 : 0.35;
  const w = Math.max(2, Math.floor(size.x * pixelRatio * scale));
  const h = Math.max(2, Math.floor(size.y * pixelRatio * scale));
  const opt = {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter
  };
  const rtA = new THREE.WebGLRenderTarget(w, h, opt);
  const rtB = new THREE.WebGLRenderTarget(w, h, opt);
  const vert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const bright = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uThreshold: { value: 2.8 }, uKnee: { value: 0.5 } },
    vertexShader: vert,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uThreshold; uniform float uKnee; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = max(c.r, max(c.g, c.b));
      float k = smoothstep(uThreshold, uThreshold + uKnee, l); gl_FragColor = vec4(c * k, 1.0); }`,
    depthTest: false, depthWrite: false
  });
  const blur = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1 / w, 0) } },
    vertexShader: vert,
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
      c += (texture2D(tDiffuse, vUv + uDir * 1.3846).rgb + texture2D(tDiffuse, vUv - uDir * 1.3846).rgb) * 0.3162162;
      c += (texture2D(tDiffuse, vUv + uDir * 3.2308).rgb + texture2D(tDiffuse, vUv - uDir * 3.2308).rgb) * 0.0702703;
      gl_FragColor = vec4(c, 1.0); }`,
    depthTest: false, depthWrite: false
  });
  const add = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, tBloom: { value: rtA.texture }, uStrength: { value: isPhone ? 0.7 : 0.75 } },
    vertexShader: vert,
    fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D tBloom; uniform float uStrength; varying vec2 vUv;
      void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 b = texture2D(tBloom, vUv).rgb; gl_FragColor = vec4(c.rgb + b * uStrength, c.a); }`,
    depthTest: false, depthWrite: false
  });
  const quad = new FullScreenQuad(bright);
  const pass = new Pass();
  pass.needsSwap = true;
  pass.render = function (renderer, writeBuffer, readBuffer) {
    quad.material = bright; bright.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(rtA); quad.render(renderer);
    for (let i = 0; i < 3; i++) {
      const spread = 1 + i * 1.5;
      quad.material = blur;
      blur.uniforms.tDiffuse.value = rtA.texture; blur.uniforms.uDir.value.set(spread / w, 0);
      renderer.setRenderTarget(rtB); quad.render(renderer);
      blur.uniforms.tDiffuse.value = rtB.texture; blur.uniforms.uDir.value.set(0, spread / h);
      renderer.setRenderTarget(rtA); quad.render(renderer);
    }
    quad.material = add; add.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    quad.render(renderer);
  };
  pass.setSize = function (width, height) {
    const ww = Math.max(2, Math.floor(width * scale));
    const hh = Math.max(2, Math.floor(height * scale));
    rtA.setSize(ww, hh); rtB.setSize(ww, hh);
    blur.uniforms.uDir.value.set(1 / ww, 0);
  };
  return { pass };
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------
export function createAtmosphere(opts) {
  const {
    tier = 'desktop',
    renderer,
    scene,
    camera,
    waterLevel = 0
  } = opts || {};

  const isPhone = tier === 'phone' || tier === 'mobile' || tier === 'low';
  const rng = mulberry32(0x5eed2027);

  const maxPuffs = isPhone ? MAX_PUFFS_PHONE : MAX_PUFFS_DESKTOP;
  const maxEmbers = isPhone ? MAX_EMBERS_PHONE : MAX_EMBERS_DESKTOP;
  const maxSplashes = isPhone ? MAX_SPLASHES_PHONE : MAX_SPLASHES_DESKTOP;

  let enabled = true;
  let simTime = 0;

  // -------------------------------------------------------------------------
  // Composer: RenderPass -> selective bloom -> grade -> OutputPass
  // -------------------------------------------------------------------------
  const size = new THREE.Vector2();
  renderer.getSize(size);
  const pixelRatio = renderer.getPixelRatio();

  const renderTarget = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(size.x * pixelRatio)),
    Math.max(1, Math.floor(size.y * pixelRatio)),
    {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false
    }
  );
  renderTarget.texture.name = 'Atmosphere.rt';

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(size.x, size.y);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const selectiveBloom = makeSelectiveBloom(renderer, size, pixelRatio, isPhone);
  if (!new URLSearchParams(location.search).has('nobloom')) composer.addPass(selectiveBloom.pass);

  const gradePass = new ShaderPass(GradeShader);
  gradePass.uniforms.uVignette.value = 0.10;
  gradePass.uniforms.uSaturation.value = 1.12;
  gradePass.uniforms.uGrain.value = isPhone ? 0.018 : 0.022;
  if (!new URLSearchParams(location.search).has('nograde')) composer.addPass(gradePass);

  const outputPass = new OutputPass();
  // The final grade pass performs hue-preserving tone mapping and sRGB encoding.

  // -------------------------------------------------------------------------
  // Smoke puffs (instanced billboards)
  // -------------------------------------------------------------------------
  const puffGeo = new THREE.PlaneGeometry(1, 1);
  const puffMat = new THREE.ShaderMaterial({
    vertexShader: PUFF_VERT,
    fragmentShader: PUFF_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending
  });

  const puffOffsets = new Float32Array(maxPuffs * 3);
  const puffSizes = new Float32Array(maxPuffs);
  const puffAlphas = new Float32Array(maxPuffs);
  const puffTints = new Float32Array(maxPuffs * 3);
  const puffWarm = new Float32Array(maxPuffs);
  const puffFlash = new Float32Array(maxPuffs * 3);
  const puffSeeds = new Float32Array(maxPuffs);

  const puffGeoInst = new THREE.InstancedBufferGeometry();
  puffGeoInst.index = puffGeo.index;
  puffGeoInst.attributes.position = puffGeo.attributes.position;
  puffGeoInst.attributes.uv = puffGeo.attributes.uv;
  puffGeoInst.instanceCount = maxPuffs;

  puffGeoInst.setAttribute('iOffset', new THREE.InstancedBufferAttribute(puffOffsets, 3));
  puffGeoInst.setAttribute('iSize', new THREE.InstancedBufferAttribute(puffSizes, 1));
  puffGeoInst.setAttribute('iAlpha', new THREE.InstancedBufferAttribute(puffAlphas, 1));
  puffGeoInst.setAttribute('iTint', new THREE.InstancedBufferAttribute(puffTints, 3));
  puffGeoInst.setAttribute('iWarm', new THREE.InstancedBufferAttribute(puffWarm, 1));
  puffGeoInst.setAttribute('iFlash', new THREE.InstancedBufferAttribute(puffFlash, 3));
  puffGeoInst.setAttribute('iSeed', new THREE.InstancedBufferAttribute(puffSeeds, 1));

  const puffMesh = new THREE.Mesh(puffGeoInst, puffMat);
  puffMesh.frustumCulled = false;
  puffMesh.renderOrder = 10;
  scene.add(puffMesh);

  const puffs = [];
  for (let i = 0; i < maxPuffs; i++) {
    puffs.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      life: 10,
      size0: 1,
      size1: 4,
      alpha: 0,
      tint: new THREE.Color(0.16, 0.20, 0.28),
      warm: 0,
      flash: new THREE.Color(0, 0, 0),
      seed: rng()
    });
  }
  let puffCursor = 0;

  // -------------------------------------------------------------------------
  // Embers / sparks (GPU points)
  // -------------------------------------------------------------------------
  const emberGeo = new THREE.BufferGeometry();
  const emberP0 = new Float32Array(maxEmbers * 3);
  const emberVel = new Float32Array(maxEmbers * 3);
  const emberAge = new Float32Array(maxEmbers);
  const emberLife = new Float32Array(maxEmbers);
  const emberSize = new Float32Array(maxEmbers);
  const emberColor = new Float32Array(maxEmbers * 3);
  const emberFizz = new Float32Array(maxEmbers);
  const emberPositions = new Float32Array(maxEmbers * 3);

  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
  emberGeo.setAttribute('iP0', new THREE.BufferAttribute(emberP0, 3));
  emberGeo.setAttribute('iVel', new THREE.BufferAttribute(emberVel, 3));
  emberGeo.setAttribute('iAge', new THREE.BufferAttribute(emberAge, 1));
  emberGeo.setAttribute('iLife', new THREE.BufferAttribute(emberLife, 1));
  emberGeo.setAttribute('iSize', new THREE.BufferAttribute(emberSize, 1));
  emberGeo.setAttribute('iColor', new THREE.BufferAttribute(emberColor, 3));
  emberGeo.setAttribute('iFizz', new THREE.BufferAttribute(emberFizz, 1));

  const emberMat = new THREE.ShaderMaterial({
    vertexShader: EMBER_VERT,
    fragmentShader: EMBER_FRAG,
    uniforms: {
      uPixelRatio: { value: pixelRatio },
      uTime: { value: 0 }
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.frustumCulled = false;
  emberPoints.renderOrder = 11;
  scene.add(emberPoints);

  const embers = [];
  for (let i = 0; i < maxEmbers; i++) {
    embers.push({
      active: false,
      p0: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      life: 1,
      size: 1,
      color: new THREE.Color(1, 0.7, 0.3),
      fizz: 0,
      fizzTimer: 0,
      splashed: false
    });
  }
  let emberCursor = 0;

  // -------------------------------------------------------------------------
  // Splashes (instanced rings on water)
  // -------------------------------------------------------------------------
  const splashGeoBase = new THREE.PlaneGeometry(1, 1);
  splashGeoBase.rotateX(-Math.PI / 2);

  const splashCenters = new Float32Array(maxSplashes * 3);
  const splashAges = new Float32Array(maxSplashes);
  const splashLives = new Float32Array(maxSplashes);
  const splashSizes = new Float32Array(maxSplashes);
  const splashSeeds = new Float32Array(maxSplashes);

  const splashGeo = new THREE.InstancedBufferGeometry();
  splashGeo.index = splashGeoBase.index;
  splashGeo.attributes.position = splashGeoBase.attributes.position;
  splashGeo.attributes.uv = splashGeoBase.attributes.uv;
  splashGeo.instanceCount = maxSplashes;

  splashGeo.setAttribute('iCenter', new THREE.InstancedBufferAttribute(splashCenters, 3));
  splashGeo.setAttribute('iAge', new THREE.InstancedBufferAttribute(splashAges, 1));
  splashGeo.setAttribute('iLife', new THREE.InstancedBufferAttribute(splashLives, 1));
  splashGeo.setAttribute('iSize', new THREE.InstancedBufferAttribute(splashSizes, 1));
  splashGeo.setAttribute('iSeed', new THREE.InstancedBufferAttribute(splashSeeds, 1));

  const splashMat = new THREE.ShaderMaterial({
    vertexShader: SPLASH_VERT,
    fragmentShader: SPLASH_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide
  });

  const splashMesh = new THREE.Mesh(splashGeo, splashMat);
  splashMesh.frustumCulled = false;
  splashMesh.renderOrder = 9;
  scene.add(splashMesh);

  const splashes = [];
  for (let i = 0; i < maxSplashes; i++) {
    splashes.push({
      active: false,
      center: new THREE.Vector3(),
      age: 0,
      life: 1.2,
      size: 1.5,
      seed: rng()
    });
  }
  let splashCursor = 0;

  // -------------------------------------------------------------------------
  // Far-distance mist planes only (base of skyline). Very subtle, dark blue.
  // -------------------------------------------------------------------------
  const mistGroup = new THREE.Group();
  mistGroup.name = 'AtmosphereMist';
  scene.add(mistGroup);

  const mistPlanes = [];
  const mistConfigs = [
    { x: 0, y: 6, z: -118, w: 420, h: 26, opacity: 0.08, seed: 1.7 },
    { x: -60, y: 4, z: -104, w: 260, h: 18, opacity: 0.06, seed: 4.2 },
    { x: 70, y: 5, z: -108, w: 280, h: 20, opacity: 0.05, seed: 8.9 }
  ];

  for (const cfg of mistConfigs) {
    const geo = new THREE.PlaneGeometry(cfg.w, cfg.h, 1, 1);
    const mat = new THREE.ShaderMaterial({
      vertexShader: MIST_VERT,
      fragmentShader: MIST_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: cfg.opacity },
        uColor: { value: new THREE.Color(0.06, 0.10, 0.18) },
        uSeed: { value: cfg.seed }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cfg.x, cfg.y, cfg.z);
    mesh.renderOrder = 5;
    mistGroup.add(mesh);
    mistPlanes.push(mesh);
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------
  const _tmpVec = new THREE.Vector3();

  function spawnPuff(position, color, size) {
    const p = puffs[puffCursor];
    puffCursor = (puffCursor + 1) % maxPuffs;

    p.active = true;
    p.age = 0;
    p.life = 8 + rng() * 4; // 8..12 s
    p.pos.copy(position);
    p.pos.x += (rng() - 0.5) * 2.0;
    p.pos.y += (rng() - 0.5) * 1.5;
    p.pos.z += (rng() - 0.5) * 2.0;

    p.vel.set(
      WIND.x * (0.6 + rng() * 0.8) + (rng() - 0.5) * 0.3,
      WIND.y * (0.5 + rng() * 0.7) + 0.15,
      WIND.z * (0.4 + rng() * 0.6) + (rng() - 0.5) * 0.2
    );

    p.size0 = 12.0 * size;
    p.size1 = 30.0 * size;
    p.alpha = 0.0;
    p.seed = rng();

    // Dark blue-grey base tint.
    p.tint.setRGB(0.025 + rng() * 0.015, 0.035 + rng() * 0.015, 0.075 + rng() * 0.02);
    const toSun = _tmpVec.copy(position).normalize().dot(SUN_DIR);
    p.warm = THREE.MathUtils.clamp(toSun * 0.5 + 0.5, 0, 1);

    p.flash.setRGB(color.r, color.g, color.b);
  }

  function spawnEmber(position, color, size) {
    const e = embers[emberCursor];
    emberCursor = (emberCursor + 1) % maxEmbers;

    e.active = true;
    e.p0.copy(position);
    e.p0.x += (rng() - 0.5) * 1.2;
    e.p0.y += (rng() - 0.5) * 1.2;
    e.p0.z += (rng() - 0.5) * 1.2;

    const ang = rng() * Math.PI * 2;
    const speed = 1.5 + rng() * 3.5;
    e.vel.set(
      Math.cos(ang) * speed * 0.6,
      -1.0 - rng() * 2.5,
      Math.sin(ang) * speed * 0.6
    );

    e.age = 0;
    e.life = 2.5 + rng() * 4.0;
    e.size = (size || 1) * (0.6 + rng() * 0.8);
    e.color.copy(color);
    e.fizz = 0;
    e.fizzTimer = 0;
    e.splashed = false;
  }

  function spawnSplash(position) {
    const s = splashes[splashCursor];
    splashCursor = (splashCursor + 1) % maxSplashes;

    s.active = true;
    s.center.set(position.x, waterLevel, position.z);
    s.age = 0;
    s.life = 0.9 + rng() * 0.6;
    s.size = 0.6 + rng() * 1.2;
    s.seed = rng();
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------
  function onBurst(position, color, size) {
    if (!enabled) return;
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    const s = size || 6;

    spawnPuff(position, c, s);
    if (rng() < 0.5) {
      _tmpVec.copy(position);
      _tmpVec.x += (rng() - 0.5) * s * 0.4;
      _tmpVec.y += (rng() - 0.5) * s * 0.3;
      _tmpVec.z += (rng() - 0.5) * s * 0.4;
      spawnPuff(_tmpVec, c, s * 0.8);
    }

    const count = isPhone ? 4 : 8;
    for (let i = 0; i < count; i++) {
      _tmpVec.copy(position);
      _tmpVec.x += (rng() - 0.5) * s * 0.5;
      _tmpVec.y += (rng() - 0.5) * s * 0.5;
      _tmpVec.z += (rng() - 0.5) * s * 0.5;
      spawnEmber(_tmpVec, c, 1.0);
    }
  }

  function onSparkWater(position) {
    if (!enabled) return;
    spawnSplash(position);
  }

  function update(t, dt, flash) {
    simTime = t;
    const d = Math.min(dt, 0.05);

    // ---- Puffs ----
    for (let i = 0; i < maxPuffs; i++) {
      const p = puffs[i];
      const idx = i;
      if (!p.active) {
        puffAlphas[idx] = 0;
        continue;
      }
      p.age += d;
      if (p.age >= p.life) {
        p.active = false;
        puffAlphas[idx] = 0;
        continue;
      }

      p.pos.addScaledVector(p.vel, d);
      p.vel.y += 0.05 * d;

      const k = p.age / p.life;
      const expand = 1.0 - Math.pow(1.0 - k, 2.0);
      const size = p.size0 + (p.size1 - p.size0) * expand;

      const fadeIn = THREE.MathUtils.smoothstep(k, 0.0, 0.08);
      const fadeOut = 1.0 - THREE.MathUtils.smoothstep(k, 0.55, 1.0);
      const alpha = fadeIn * fadeOut * 0.16;

      puffOffsets[idx * 3 + 0] = p.pos.x;
      puffOffsets[idx * 3 + 1] = p.pos.y;
      puffOffsets[idx * 3 + 2] = p.pos.z;
      puffSizes[idx] = size;
      puffAlphas[idx] = alpha;
      puffTints[idx * 3 + 0] = p.tint.r;
      puffTints[idx * 3 + 1] = p.tint.g;
      puffTints[idx * 3 + 2] = p.tint.b;
      puffWarm[idx] = p.warm;
      puffSeeds[idx] = p.seed;

      let fl = 0;
      if (flash && flash.intensity > 0) {
        const dist = p.pos.distanceTo(flash.position);
        const falloff = 1.0 / (1.0 + dist * dist * 0.0025);
        fl = flash.intensity * falloff * 0.55;
      }
      fl *= (1.0 - k * 0.7);
      puffFlash[idx * 3 + 0] = p.flash.r * fl;
      puffFlash[idx * 3 + 1] = p.flash.g * fl;
      puffFlash[idx * 3 + 2] = p.flash.b * fl;
    }
    puffGeoInst.attributes.iOffset.needsUpdate = true;
    puffGeoInst.attributes.iSize.needsUpdate = true;
    puffGeoInst.attributes.iAlpha.needsUpdate = true;
    puffGeoInst.attributes.iTint.needsUpdate = true;
    puffGeoInst.attributes.iWarm.needsUpdate = true;
    puffGeoInst.attributes.iFlash.needsUpdate = true;
    puffGeoInst.attributes.iSeed.needsUpdate = true;

    // ---- Embers ----
    for (let i = 0; i < maxEmbers; i++) {
      const e = embers[i];
      if (!e.active) {
        emberAge[i] = 0;
        emberLife[i] = 0.001;
        emberSize[i] = 0;
        emberFizz[i] = 0;
        continue;
      }

      e.age += d;

      const age = e.age;
      const px = e.p0.x + e.vel.x * age;
      const py = e.p0.y + e.vel.y * age - 4.9 * age * age;
      const pz = e.p0.z + e.vel.z * age;

      if (!e.splashed && py <= waterLevel + 0.05) {
        e.splashed = true;
        e.fizz = 0.001;
        e.fizzTimer = 0;
        spawnSplash({ x: px, y: waterLevel, z: pz });
      }

      if (e.splashed) {
        e.fizzTimer += d;
        e.fizz = Math.min(1, e.fizzTimer / 0.9);
        if (e.fizz >= 1.0) {
          e.active = false;
        }
      } else if (e.age >= e.life) {
        e.active = false;
      }

      emberP0[i * 3 + 0] = e.p0.x;
      emberP0[i * 3 + 1] = e.p0.y;
      emberP0[i * 3 + 2] = e.p0.z;
      emberVel[i * 3 + 0] = e.vel.x;
      emberVel[i * 3 + 1] = e.vel.y;
      emberVel[i * 3 + 2] = e.vel.z;
      emberAge[i] = e.age;
      emberLife[i] = e.splashed ? Math.max(e.life, e.age + 0.9) : e.life;
      emberSize[i] = e.size;
      emberColor[i * 3 + 0] = e.color.r;
      emberColor[i * 3 + 1] = e.color.g;
      emberColor[i * 3 + 2] = e.color.b;
      emberFizz[i] = e.fizz;
    }
    emberGeo.attributes.iP0.needsUpdate = true;
    emberGeo.attributes.iVel.needsUpdate = true;
    emberGeo.attributes.iAge.needsUpdate = true;
    emberGeo.attributes.iLife.needsUpdate = true;
    emberGeo.attributes.iSize.needsUpdate = true;
    emberGeo.attributes.iColor.needsUpdate = true;
    emberGeo.attributes.iFizz.needsUpdate = true;
    emberMat.uniforms.uTime.value = simTime;

    // ---- Splashes ----
    for (let i = 0; i < maxSplashes; i++) {
      const s = splashes[i];
      if (!s.active) {
        splashAges[i] = 0;
        splashLives[i] = 0.001;
        splashSizes[i] = 0;
        continue;
      }
      s.age += d;
      if (s.age >= s.life) {
        s.active = false;
        splashAges[i] = 0;
        splashLives[i] = 0.001;
        splashSizes[i] = 0;
        continue;
      }
      splashCenters[i * 3 + 0] = s.center.x;
      splashCenters[i * 3 + 1] = s.center.y;
      splashCenters[i * 3 + 2] = s.center.z;
      splashAges[i] = s.age;
      splashLives[i] = s.life;
      splashSizes[i] = s.size;
      splashSeeds[i] = s.seed;
    }
    splashGeo.attributes.iCenter.needsUpdate = true;
    splashGeo.attributes.iAge.needsUpdate = true;
    splashGeo.attributes.iLife.needsUpdate = true;
    splashGeo.attributes.iSize.needsUpdate = true;
    splashGeo.attributes.iSeed.needsUpdate = true;

    // ---- Mist ----
    for (let i = 0; i < mistPlanes.length; i++) {
      mistPlanes[i].material.uniforms.uTime.value = simTime;
    }

    // ---- Grade ----
    gradePass.uniforms.uTime.value = simTime;
    gradePass.uniforms.uEncode.value = 0;
  }

  function render() {
    if (!enabled) {
      renderer.render(scene, camera);
      return;
    }
    composer.render();
  }

  function resize() {
    renderer.getSize(size);
    const pr = renderer.getPixelRatio();
    composer.setPixelRatio(pr);
    composer.setSize(size.x, size.y);
    selectiveBloom.pass.setSize(size.x, size.y);
    emberMat.uniforms.uPixelRatio.value = pr;
  }

  function setEnabled(b) {
    enabled = !!b;
    puffMesh.visible = enabled;
    emberPoints.visible = enabled;
    splashMesh.visible = enabled;
    mistGroup.visible = enabled;
  }

  return {
    update,
    onBurst,
    onSparkWater,
    render,
    resize,
    setEnabled
  };
}