import * as THREE from './vendor/three.module.js';
import { EffectComposer } from './vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/addons/postprocessing/OutputPass.js';

const GRID = 20;
const CELL = 1;
const HALF = (GRID * CELL) / 2;

const canvas = document.getElementById('game-canvas');
const scoreEl = document.getElementById('score-value');
const bestEl = document.getElementById('best-value');
const finalScoreEl = document.getElementById('final-score');
const startOverlay = document.getElementById('start-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const gameoverOverlay = document.getElementById('gameover-overlay');
const pauseBtn = document.getElementById('pause-btn');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05060f);
scene.fog = new THREE.Fog(0x05060f, 34, 62);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
camera.position.set(0, 27, 19);
camera.lookAt(0, 0, 0);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.45, 0.2);
composer.addPass(bloom);
composer.addPass(new OutputPass());

scene.add(new THREE.AmbientLight(0x334466, 1.4));
const keyLight = new THREE.DirectionalLight(0x88ccff, 1.6);
keyLight.position.set(8, 20, 10);
scene.add(keyLight);
const rimLight = new THREE.PointLight(0x00ffcc, 60, 60);
rimLight.position.set(0, 12, 0);
scene.add(rimLight);

const floorGeo = new THREE.PlaneGeometry(GRID * CELL, GRID * CELL);
const floorMat = new THREE.MeshStandardMaterial({
  color: 0x0a1428,
  roughness: 0.85,
  metalness: 0.35,
});
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

const grid = new THREE.GridHelper(GRID * CELL, GRID, 0x00ffcc, 0x123a55);
grid.material.transparent = true;
grid.material.opacity = 0.35;
grid.position.y = 0.01;
scene.add(grid);

const wallMat = new THREE.MeshStandardMaterial({
  color: 0x0d1f3a,
  emissive: 0x00ffcc,
  emissiveIntensity: 0.35,
  roughness: 0.5,
  metalness: 0.6,
});
const wallH = 0.55;
const wallT = 0.35;
const walls = [
  [GRID * CELL + wallT, wallH, wallT, 0, wallH / 2, -HALF - wallT / 2],
  [GRID * CELL + wallT, wallH, wallT, 0, wallH / 2, HALF + wallT / 2],
  [wallT, wallH, GRID * CELL + wallT, -HALF - wallT / 2, wallH / 2, 0],
  [wallT, wallH, GRID * CELL + wallT, HALF + wallT / 2, wallH / 2, 0],
];
for (const [w, h, d, x, y, z] of walls) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  m.position.set(x, y, z);
  scene.add(m);
}

const snakeGroup = new THREE.Group();
scene.add(snakeGroup);

const segGeo = new THREE.BoxGeometry(CELL * 0.82, CELL * 0.82, CELL * 0.82);
const segMat = new THREE.MeshStandardMaterial({
  color: 0x00ffaa,
  emissive: 0x00ffaa,
  emissiveIntensity: 0.55,
  roughness: 0.3,
  metalness: 0.4,
});
const headMat = new THREE.MeshStandardMaterial({
  color: 0x66ffe0,
  emissive: 0x00ffd5,
  emissiveIntensity: 0.85,
  roughness: 0.25,
  metalness: 0.5,
});
const eyeGeo = new THREE.SphereGeometry(0.09, 10, 10);
const eyeMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  emissive: 0xffffff,
  emissiveIntensity: 1.1,
});

const foodGroup = new THREE.Group();
scene.add(foodGroup);
const foodGeo = new THREE.IcosahedronGeometry(0.36, 1);
const foodMat = new THREE.MeshStandardMaterial({
  color: 0xff3d7f,
  emissive: 0xff2a6d,
  emissiveIntensity: 1.8,
  roughness: 0.2,
  metalness: 0.3,
});
const foodMesh = new THREE.Mesh(foodGeo, foodMat);
foodGroup.add(foodMesh);
const foodLight = new THREE.PointLight(0xff3d7f, 8, 6);
foodGroup.add(foodLight);

function cellToWorld(cx, cz) {
  return new THREE.Vector3(
    (cx - GRID / 2 + 0.5) * CELL,
    CELL * 0.5,
    (cz - GRID / 2 + 0.5) * CELL
  );
}

let snake = [];
let dir = { x: 1, z: 0 };
let nextDir = { x: 1, z: 0 };
let food = { x: 0, z: 0 };
let score = 0;
let best = Number(localStorage.getItem('neon-snake-best') || 0);
let state = 'start';
let tickMs = 180;
let acc = 0;
let lastTime = performance.now();
let segMeshes = [];
let headEyes = [];

bestEl.textContent = best;

function buildSnakeMeshes() {
  for (const m of segMeshes) snakeGroup.remove(m);
  segMeshes = [];
  headEyes = [];
  for (let i = 0; i < snake.length; i++) {
    const isHead = i === 0;
    const mesh = new THREE.Mesh(segGeo, isHead ? headMat : segMat);
    mesh.position.copy(cellToWorld(snake[i].x, snake[i].z));
    if (isHead) {
      const e1 = new THREE.Mesh(eyeGeo, eyeMat);
      e1.position.set(0.22, 0.2, 0.28);
      const e2 = new THREE.Mesh(eyeGeo, eyeMat);
      e2.position.set(0.22, 0.2, -0.28);
      mesh.add(e1, e2);
      headEyes = [e1, e2];
    }
    snakeGroup.add(mesh);
    segMeshes.push(mesh);
  }
}

function placeFood() {
  const occupied = new Set(snake.map(s => `${s.x},${s.z}`));
  const free = [];
  for (let x = 0; x < GRID; x++)
    for (let z = 0; z < GRID; z++)
      if (!occupied.has(`${x},${z}`)) free.push({ x, z });
  if (free.length === 0) return;
  food = free[Math.floor(Math.random() * free.length)];
  foodGroup.position.copy(cellToWorld(food.x, food.z));
}

function resetGame() {
  snake = [
    { x: 9, z: 10 },
    { x: 8, z: 10 },
    { x: 7, z: 10 },
  ];
  dir = { x: 1, z: 0 };
  nextDir = { x: 1, z: 0 };
  score = 0;
  tickMs = 180;
  acc = 0;
  scoreEl.textContent = '0';
  buildSnakeMeshes();
  placeFood();
}

function startGame() {
  resetGame();
  state = 'playing';
  startOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  gameoverOverlay.classList.add('hidden');
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  pauseOverlay.classList.remove('hidden');
}

function resumeGame() {
  if (state !== 'paused') return;
  state = 'playing';
  pauseOverlay.classList.add('hidden');
  lastTime = performance.now();
}

function gameOver() {
  state = 'gameover';
  if (score > best) {
    best = score;
    localStorage.setItem('neon-snake-best', String(best));
    bestEl.textContent = best;
  }
  finalScoreEl.textContent = score;
  gameoverOverlay.classList.remove('hidden');
}

function setDirection(nx, nz) {
  if (state !== 'playing') return;
  if (nx === -dir.x && nz === -dir.z) return;
  if (nx === dir.x && nz === dir.z) return;
  nextDir = { x: nx, z: nz };
}

function tick() {
  dir = nextDir;
  const head = snake[0];
  const nx = head.x + dir.x;
  const nz = head.z + dir.z;

  if (nx < 0 || nx >= GRID || nz < 0 || nz >= GRID) {
    gameOver();
    return;
  }
  for (let i = 0; i < snake.length - 1; i++) {
    if (snake[i].x === nx && snake[i].z === nz) {
      gameOver();
      return;
    }
  }

  snake.unshift({ x: nx, z: nz });

  if (nx === food.x && nz === food.z) {
    score += 10;
    scoreEl.textContent = score;
    tickMs = Math.max(80, 180 - Math.floor(score / 10) * 4);
    placeFood();
  } else {
    snake.pop();
  }

  buildSnakeMeshes();
}

function updateSnakeVisuals(dt) {
  for (let i = 0; i < segMeshes.length; i++) {
    const target = cellToWorld(snake[i].x, snake[i].z);
    segMeshes[i].position.lerp(target, Math.min(1, dt * 18));
  }
  const head = segMeshes[0];
  if (head) {
    const angle = Math.atan2(dir.x, dir.z);
    head.rotation.y = angle;
  }
}

function onKey(e) {
  const k = e.key.toLowerCase();
  if (k === 'arrowup' || k === 'w') { setDirection(0, -1); e.preventDefault(); }
  else if (k === 'arrowdown' || k === 's') { setDirection(0, 1); e.preventDefault(); }
  else if (k === 'arrowleft' || k === 'a') { setDirection(-1, 0); e.preventDefault(); }
  else if (k === 'arrowright' || k === 'd') { setDirection(1, 0); e.preventDefault(); }
  else if (k === 'p' || k === 'escape') {
    if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();
  } else if (k === ' ' || k === 'enter') {
    if (state === 'start' || state === 'gameover') startGame();
  }
}

window.addEventListener('keydown', onKey);

document.getElementById('play-btn').addEventListener('click', startGame);
document.getElementById('resume-btn').addEventListener('click', resumeGame);
document.getElementById('again-btn').addEventListener('click', startGame);
pauseBtn.addEventListener('click', () => {
  if (state === 'playing') pauseGame();
  else if (state === 'paused') resumeGame();
});

document.getElementById('btn-up').addEventListener('click', () => setDirection(0, -1));
document.getElementById('btn-down').addEventListener('click', () => setDirection(0, 1));
document.getElementById('btn-left').addEventListener('click', () => setDirection(-1, 0));
document.getElementById('btn-right').addEventListener('click', () => setDirection(1, 0));

let touchStart = null;
canvas.addEventListener('touchstart', e => {
  if (e.touches.length === 1) {
    touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
}, { passive: true });

canvas.addEventListener('touchend', e => {
  if (!touchStart) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStart.x;
  const dy = t.clientY - touchStart.y;
  touchStart = null;
  if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
  if (Math.abs(dx) > Math.abs(dy)) {
    setDirection(dx > 0 ? 1 : -1, 0);
  } else {
    setDirection(0, dy > 0 ? 1 : -1);
  }
}, { passive: true });

// Tilted viewing angle: camera sits along +Z and +Y, looking at the origin.
const VIEW_TILT = 0.72; // z = y * VIEW_TILT

// The 8 corners of the wall box (board + walls), used for exact fitting.
const boxHalfX = HALF + wallT;
const boxHalfZ = HALF + wallT;
const boxTopY = wallH;
const boardCorners = [];
for (const sx of [-1, 1]) {
  for (const sy of [0, 1]) {
    for (const sz of [-1, 1]) {
      boardCorners.push(new THREE.Vector3(
        sx * boxHalfX,
        sy * boxTopY,
        sz * boxHalfZ
      ));
    }
  }
}

// Reusable scratch vectors.
const _proj = new THREE.Vector3();
const _view = new THREE.Vector3();

// Place the camera at a given distance along the tilted view direction.
function placeCamera(dist) {
  const tilt = Math.atan(VIEW_TILT); // angle from vertical toward +Z
  const y = dist * Math.cos(tilt);
  const z = dist * Math.sin(tilt);
  camera.position.set(0, y, z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
}

// Returns true if every board corner projects inside the viewport with margin.
// Margin is expressed as a fraction of the viewport on each side.
// Depth is tested in view space (in front of the camera) rather than against
// the far plane, so the search is independent of camera.far.
function cornersFit(marginX, marginTop, marginBottom) {
  for (const c of boardCorners) {
    // Reject corners behind the camera (view-space z >= 0 means behind).
    _view.copy(c).applyMatrix4(camera.matrixWorldInverse);
    if (_view.z >= -camera.near) return false;

    _proj.copy(c).project(camera);
    // NDC x,y in [-1,1].
    if (_proj.x < -1 + marginX || _proj.x > 1 - marginX) return false;
    if (_proj.y > 1 - marginTop || _proj.y < -1 + marginBottom) return false;
  }
  return true;
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;

  // Make the far plane huge during the search so depth never rejects corners.
  camera.far = 1e6;
  camera.updateProjectionMatrix();

  const portrait = h > w;
  const touchUI = portrait || window.matchMedia('(pointer: coarse)').matches || w <= 760;

  // Margin as a fraction of the viewport on each side.
  // Keep it modest so the board is as large as possible while fully visible.
  const marginX = 0.06;
  const marginTop = 0.08;
  const marginBottom = touchUI ? 0.16 : 0.08;

  // Search for the smallest camera distance where all 8 wall-box corners fit.
  // Start from a small lower bound and grow until it fits, then binary-search
  // down to the tightest fit.
  let lo = 1;
  let hi = 40;

  // Ensure hi is large enough to fit.
  placeCamera(hi);
  while (!cornersFit(marginX, marginTop, marginBottom) && hi < 4000) {
    hi *= 1.5;
    placeCamera(hi);
  }

  // Binary search for the smallest fitting distance.
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) * 0.5;
    placeCamera(mid);
    if (cornersFit(marginX, marginTop, marginBottom)) {
      hi = mid;
    } else {
      lo = mid;
    }
  }

  const dist = hi;
  placeCamera(dist);

  // Scale fog and rim light with camera distance so the board never fades
  // into fog and brightness stays consistent across viewports.
  // Reference distance is the desktop framing distance (~27-34 range).
  const refDist = 27;
  const fogNear = dist * 1.15;
  const fogFar = dist * 2.1;
  scene.fog.near = fogNear;
  scene.fog.far = fogFar;

  // Keep the rim light's effective reach proportional to the camera distance
  // so the board is lit the same way regardless of how far the camera is.
  rimLight.distance = Math.max(60, dist * 2.2);
  rimLight.intensity = 60 * Math.max(1, dist / refDist);

  // Keep the far plane comfortably beyond the fog.
  camera.far = Math.max(200, fogFar * 2);
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);
resize();

resetGame();
state = 'start';

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (state === 'playing') {
    acc += dt * 1000;
    while (acc >= tickMs && state === 'playing') {
      acc -= tickMs;
      tick();
    }
  }

  updateSnakeVisuals(dt);

  const t = now * 0.001;
  foodGroup.position.y = CELL * 0.5 + Math.sin(t * 3) * 0.12;
  foodMesh.rotation.y = t * 1.5;
  foodMesh.rotation.x = t * 0.8;
  const pulse = 1 + Math.sin(t * 4) * 0.08;
  foodMesh.scale.setScalar(pulse);
  foodLight.intensity = 8 + Math.sin(t * 4) * 3;

  rimLight.intensity = 55 + Math.sin(t * 2) * 10;

  composer.render();
}

requestAnimationFrame(animate);
