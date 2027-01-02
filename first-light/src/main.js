import * as THREE from '../vendor/three.module.js?v=3';
import { mulberry32, clamp, lerp } from './util.js?v=3';
import { Fireworks } from './fireworks.js?v=3';
import { buildCity, applyMaterials, LAUNCH_POINTS } from './city.js?v=3';
import { createMaterials } from './materials.js?v=3';
import { createSky } from './sky.js?v=3';
import { createWater } from './water.js?v=3';
import { createAtmosphere } from './atmosphere.js?v=3';

const params = new URLSearchParams(location.search);
const LAYER = 6;
const CAPTURE = params.get('capture') === '1';
const SEED = parseInt(params.get('seed') ?? '20270101', 10);
const coarse = matchMedia('(pointer: coarse)').matches;
const TIER = params.get('tier') || ((coarse || Math.min(innerWidth, innerHeight) < 600) ? 'phone' : 'desktop');
const PHONE = TIER === 'phone';
if (params.get('ui') === '0' || (CAPTURE && params.get('ui') !== '1')) document.body.classList.add('clean');

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !PHONE, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, PHONE ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.8;

renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.environmentIntensity = 0.18;
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 5000);

function frameCamera() {
  const aspect = innerWidth / innerHeight;
  camera.aspect = aspect;
  if (aspect < 0.8) {
    // portrait: widen vertically so the skyline and bursts fit
    camera.fov = 62;
    camera.position.set(0, 22, 120);
    camera.lookAt(0, 22, -120);
  } else {
    camera.fov = 42;
    camera.position.set(10, 24, 118);
    camera.lookAt(-4, 12, -120);
  }
  camera.updateProjectionMatrix();
}
frameCamera();

// ---- lights ----
const hemi = new THREE.HemisphereLight(0xdfefff, 0x3a4a55, LAYER >= 3 ? 0.9 : 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, LAYER >= 3 ? 2.2 : 1.4);
sun.position.set(40, 60, 80);
scene.add(sun);
const flashLight = new THREE.PointLight(0xffffff, 0, 150, 1.0);
scene.add(flashLight);

// ---- sky ----
const sky = createSky({ layer: LAYER, tier: TIER, renderer, scene, camera });
scene.add(sky.mesh);

// ---- city ----
const city = buildCity({ layer: LAYER, tier: TIER, seed: SEED });
scene.add(city.group);
let materials = null;
if (LAYER >= 2) {
  materials = createMaterials({ tier: TIER, renderer });
  applyMaterials(city, materials.bySurface);
}

// Dark cyan glass with localized firework illumination.
const towerFx = {
  uTowerColor: { value: new THREE.Color(0xffffff) },
  uTowerPos: { value: new THREE.Vector3() },
  uTowerFlash: { value: 0 }
};
if (materials) {
  for (const key of ['glass', 'glassTint']) {
    const m = materials.bySurface[key];
    m.roughness = 0.3;
    m.clearcoat = 0.15;
    m.specularIntensity = 0.25;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, towerFx);
      shader.vertexShader = 'varying vec3 vTowerWorld;\nvarying vec3 vTowerNormal;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvTowerWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTowerNormal = normalize(mat3(modelMatrix) * normal);');
      shader.fragmentShader = 'varying vec3 vTowerWorld;\nvarying vec3 vTowerNormal;\nuniform vec3 uTowerColor;\nuniform vec3 uTowerPos;\nuniform float uTowerFlash;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n' +
        'float th = clamp(vTowerWorld.y / 110.0, 0.0, 1.0);\n' +
        'float sideTone = 0.35 + 0.65 * abs(vTowerNormal.z);\n' +
        'float panel = 0.82 + 0.18 * sin(vTowerWorld.y * 1.8);\n' +
        'totalEmissiveRadiance = mix(vec3(0.003, 0.018, 0.030), vec3(0.006, 0.065, 0.095), th) * sideTone * panel;\n' +
        'vec3 td = vTowerWorld - uTowerPos;\n' +
        'totalEmissiveRadiance += uTowerColor * uTowerFlash * 0.16 * exp(-dot(td, td) / 3600.0);\n');
    };
    m.customProgramCacheKey = () => 'blue-hour-glass';
  }
}

// ---- water ----
const water = createWater({ layer: LAYER, tier: TIER, renderer, scene, camera });
water.setSky && water.setSky(sky);

// ---- warm lantern kiosk on the pier (L5) ----
const kiosk = new THREE.Group();
{
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.6 });
  const roofM = new THREE.MeshStandardMaterial({ color: 0x2f6f78, roughness: 0.4, metalness: 0.3 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa640, emissiveIntensity: 1.05, roughness: 0.4 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.6, 3.6), wood); base.position.y = 1.3; kiosk.add(base);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 4.0), wood); counter.position.y = 2.7; kiosk.add(counter);
  for (const [px, pz] of [[-2.3, -1.6], [2.3, -1.6], [-2.3, 1.6], [2.3, 1.6]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.6, 8), wood); post.position.set(px, 4.0, pz); kiosk.add(post);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.4, 1.6, 4), roofM); roof.rotation.y = Math.PI / 4; roof.scale.z = 0.78; roof.position.y = 6.0; kiosk.add(roof);
  const eave = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.16, 4.6), roofM); eave.position.y = 5.25; kiosk.add(eave);
  for (const [lx, lz] of [[-1.6, 1.9], [1.6, 1.9], [0, 1.9]]) {
    const lan = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 10), glow); lan.scale.y = 1.25; lan.position.set(lx, 4.6, lz); kiosk.add(lan);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 8), roofM); cap.position.set(lx, 5.05, lz); kiosk.add(cap);
  }
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.0), glow); inner.position.set(0, 1.7, 1.81); kiosk.add(inner);
  kiosk.position.set(-34, 1.4, 19);
  kiosk.traverse(o => { if (o.isMesh) { o.castShadow = false; } });
  scene.add(kiosk);
}
const warm = new THREE.PointLight(0xffa24a, 55, 70, 1.8);
warm.position.set(-34, 5.6, 21.5);
scene.add(warm);
const warm2 = new THREE.PointLight(0xffb060, 25, 40, 1.8);
warm2.position.set(-34, 3.0, 21.0);
scene.add(warm2);

// ---- fireworks ----
const atmos = createAtmosphere({ tier: TIER, renderer, scene, camera });
const fw = new Fireworks(scene, { layer: LAYER, tier: TIER, seed: SEED, launchPoints: LAUNCH_POINTS });

// ---- sound (off by default) ----
const sfx = { on: false, ctx: null };
function ensureAudio() {
  if (!sfx.ctx) sfx.ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (sfx.ctx.state === 'suspended') sfx.ctx.resume();
}
function noiseBuffer(ctx, dur) {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function sndLaunch() {
  if (!sfx.on || !sfx.ctx) return;
  const ctx = sfx.ctx, t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(320, t);
  o.frequency.exponentialRampToValueAtTime(1400, t + 0.9);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.06, t + 0.08);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + 1.05);
}
function sndBoom(size = 1) {
  if (!sfx.on || !sfx.ctx) return;
  const ctx = sfx.ctx, t = ctx.currentTime + 0.05;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, 1.6);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, t);
  lp.frequency.exponentialRampToValueAtTime(80, t + 1.2);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.35 * size, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
  src.connect(lp).connect(g).connect(ctx.destination);
  src.start(t);
  const o = ctx.createOscillator(), og = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(90, t);
  o.frequency.exponentialRampToValueAtTime(38, t + 0.5);
  og.gain.setValueAtTime(0.25 * size, t);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
  o.connect(og).connect(ctx.destination);
  o.start(t); o.stop(t + 0.65);
}
const soundBtn = document.getElementById('soundBtn');
soundBtn.addEventListener('click', () => {
  sfx.on = !sfx.on;
  if (sfx.on) ensureAudio();
  soundBtn.setAttribute('aria-pressed', String(sfx.on));
  soundBtn.textContent = sfx.on ? 'Sound on' : 'Sound off';
});
document.getElementById('finaleBtn').addEventListener('click', () => { fw.finale(); sndLaunch(); });

// ---- input: click/tap launches, hold charges ----
const ray = new THREE.Raycaster();
const skyPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 120); // z = -120
const chargeEl = document.getElementById('charge');
let press = null;
function targetFromPointer(cx, cy) {
  const ndc = new THREE.Vector2((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const p = new THREE.Vector3();
  const hit = ray.ray.intersectPlane(skyPlane, p);
  if (!hit) {
    // pointing downward: burst high above the far bay in that direction
    p.copy(ray.ray.origin).addScaledVector(ray.ray.direction, 180);
  }
  p.z = clamp(p.z, -200, -90);
  p.y = clamp(p.y, 20, 70);
  p.x = clamp(p.x, -110, 110);
  return p;
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button !== 0) return;
  press = { x: e.clientX, y: e.clientY, t0: simTime, real0: performance.now(), id: e.pointerId };
  chargeEl.style.left = e.clientX + 'px';
  chargeEl.style.top = e.clientY + 'px';
});
canvas.addEventListener('pointermove', (e) => {
  if (!press) return;
  const held = (performance.now() - press.real0) / 1000;
  if (held > 0.25) {
    chargeEl.classList.add('on');
    chargeEl.style.setProperty('--p', String(clamp((held - 0.25) / 1.4, 0, 1)));
  }
});
function release(e) {
  if (!press) return;
  const held = (performance.now() - press.real0) / 1000;
  const power = held < 0.25 ? 0.45 : clamp(0.45 + (held - 0.25) / 1.4 * 0.55, 0.45, 1);
  const x = e.clientX ?? press.x, y = e.clientY ?? press.y;
  fw.launch(targetFromPointer(x, y), power);
  sndLaunch();
  press = null;
  chargeEl.classList.remove('on');
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', () => { press = null; chargeEl.classList.remove('on'); });
addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') fw.finale();
});

// ---- resize ----
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  frameCamera();
  water.resize && water.resize();
  atmos.resize();
});

// ---- simulation ----
let simTime = 0;
const pendingBooms = [];
fw.onBurst = (pos, color, size) => { sndBoom(size); atmos.onBurst(pos, color, size); };
fw.onSplash = (pos) => { atmos.onSparkWater(pos); };

function step(dt) {
  runDue();
  simTime += dt;
  const t = simTime;
  sky.update(t, fw.flash);
  fw.update(t, dt);
  const fl = fw.flash;
  if (LAYER >= 3) {
    hemi.color.copy(sky.ambientSky);
    hemi.groundColor.copy(sky.ambientGround);
    sun.color.setRGB(0.20, 0.36, 0.65);
    sun.position.set(-80, 150, 100);
    if (LAYER >= 3 && scene.environment === null || LAYER >= 3) {
      const env = sky.getEnvironment(renderer);
      if (env && scene.environment !== env) scene.environment = env;
    }
    flashLight.color.copy(fl.color);
    flashLight.intensity = fl.intensity * 12;
    flashLight.position.set(fl.position.x, fl.position.y + 15, fl.position.z + 35);
  }
  towerFx.uTowerColor.value.copy(fl.color);
  towerFx.uTowerPos.value.copy(fl.position);
  towerFx.uTowerFlash.value = Math.min(1.6, fl.intensity);
  if (fw.finaleStartedAt >= 0) {
    const elapsed = t - fw.finaleStartedAt;
    sky.setDawn(Math.min(1, Math.max(0, (elapsed - 4) / 7)));
  }
  city.update(t, LAYER >= 3 ? fl : null);
  water.update(t, fl);
  if (materials) materials.update(t);
  atmos.update(t, dt, fl);
}

function render() {
  renderer.setRenderTarget(null);
  { const q=new URLSearchParams(location.search); /*DBGFLAGS*/ if(q.has('notrail')) fw.trailMesh.visible=false; if(q.has('nopoints')) fw.points.visible=false; if(q.has('noflash')) flashLight.intensity=0; if(q.has('nowf')) scene.getObjectByName('water').material.uniforms.uFlashIntensity.value=0; if(q.has('nosf')) sky.uniforms.uFlashIntensity.value=0; if(q.has('norefl')) { const w=scene.getObjectByName('water'); w.material.uniforms.uHasReflection.value=0; } if(q.has('tm')) scene.getObjectByName('water').material.toneMapped=true; if(q.has('nowater')) scene.getObjectByName('water').visible=false; if(q.has('nomist')) { const m=scene.getObjectByName('AtmosphereMist'); if(m) m.visible=false; } if(q.has('noinst')) scene.traverse(o=>{ if(o.geometry && o.geometry.type==='InstancedBufferGeometry') o.visible=false; }); if(q.has('noatmos')) scene.traverse(o=>{ if(o.isMesh && o!==sky.mesh && !city.group.getObjectById(o.id) && o.material && o.material.isShaderMaterial && o.parent!==city.group) { let a=o, inCity=false; while(a){ if(a===city.group) inCity=true; a=a.parent;} if(!inCity && o.geometry && o.geometry.type!=='SphereGeometry') o.visible=false; } }); }
  if (new URLSearchParams(location.search).has('nopost')) renderer.render(scene, camera); else atmos.render();
}

// ---- capture / test API ----
const script = [];
window.__FL = {
  layer: LAYER, tier: TIER,
  stats: () => fw.stats,
  time: () => simTime,
  launch: (x, y, z, power = 0.6) => fw.launch(new THREE.Vector3(x, y, z), power),
  finale: () => fw.finale(),
  stepTo: (target, dt = 1 / 60) => { while (simTime < target - 1e-6) step(Math.min(dt, target - simTime)); render(); },
  render,
  errors: [], scene,
};
window.addEventListener('error', (e) => window.__FL.errors.push(String(e.message)));

// deterministic opening for captures: a scripted show
window.__FL.runScript = (events) => { for (const ev of events) script.push(ev); };
let scriptIdx = 0;
function runDue() {
  while (scriptIdx < script.length && script[scriptIdx].t <= simTime) {
    const ev = script[scriptIdx++];
    fw.launch(new THREE.Vector3(ev.x, ev.y, ev.z), ev.p ?? 0.6);
  }
}

let last = performance.now();
let frames = 0, fpsT = 0, fps = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (CAPTURE) return; // capture mode is driven by stepTo
  step(dt);
  runDue();
  render();
  frames++; fpsT += dt;
  if (fpsT >= 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; window.__FL.fps = fps; }
}
if (CAPTURE) { step(0); render(); }
requestAnimationFrame(loop);
window.__FL.ready = true;
