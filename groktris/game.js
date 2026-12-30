import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---------- constants ----------
const COLS = 10;
const ROWS = 20;          // visible rows, indexed 0 (bottom) .. 19 (top)
const CELL = 1;
const BLOCK = 0.9;

const COLORS = {
  I: 0x2fe6ff,
  O: 0xffd83d,
  T: 0xc04dff,
  S: 0x4dff6a,
  Z: 0xff3b4e,
  J: 0x3d6bff,
  L: 0xff9a2e,
};
const TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

// SRS shapes, offsets within the box, y downward as in the guideline, converted to y-up on use.
const SHAPES = {
  I: [
    [[0,1],[1,1],[2,1],[3,1]],
    [[2,0],[2,1],[2,2],[2,3]],
    [[0,2],[1,2],[2,2],[3,2]],
    [[1,0],[1,1],[1,2],[1,3]],
  ],
  O: [
    [[1,0],[2,0],[1,1],[2,1]],
    [[1,0],[2,0],[1,1],[2,1]],
    [[1,0],[2,0],[1,1],[2,1]],
    [[1,0],[2,0],[1,1],[2,1]],
  ],
  T: [
    [[1,0],[0,1],[1,1],[2,1]],
    [[1,0],[1,1],[2,1],[1,2]],
    [[0,1],[1,1],[2,1],[1,2]],
    [[1,0],[0,1],[1,1],[1,2]],
  ],
  S: [
    [[1,0],[2,0],[0,1],[1,1]],
    [[1,0],[1,1],[2,1],[2,2]],
    [[1,1],[2,1],[0,2],[1,2]],
    [[0,0],[0,1],[1,1],[1,2]],
  ],
  Z: [
    [[0,0],[1,0],[1,1],[2,1]],
    [[2,0],[1,1],[2,1],[1,2]],
    [[0,1],[1,1],[1,2],[2,2]],
    [[1,0],[0,1],[1,1],[0,2]],
  ],
  J: [
    [[0,0],[0,1],[1,1],[2,1]],
    [[1,0],[2,0],[1,1],[1,2]],
    [[0,1],[1,1],[2,1],[2,2]],
    [[1,0],[1,1],[0,2],[1,2]],
  ],
  L: [
    [[2,0],[0,1],[1,1],[2,1]],
    [[1,0],[1,1],[1,2],[2,2]],
    [[0,1],[1,1],[2,1],[0,2]],
    [[0,0],[1,0],[1,1],[1,2]],
  ],
};

// Kicks stored with y up. Key is "from>to".
const KICKS_JLSTZ = {
  '0>1': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  '1>0': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  '1>2': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  '2>1': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  '2>3': [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
  '3>2': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  '3>0': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  '0>3': [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
};
const KICKS_I = {
  '0>1': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
  '1>0': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
  '1>2': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
  '2>1': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
  '2>3': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
  '3>2': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
  '3>0': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
  '0>3': [[0,0],[-1,0],[2,0],[-1,-2],[2,1]],
};

function cellsOf(type, rot, px, py) {
  return SHAPES[type][rot].map(([x, y]) => [px + x, py - y]);
}

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const slot = $('board-slot');
const overlay = $('overlay');
const cards = { start: $('card-start'), pause: $('card-pause'), over: $('card-over') };

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04030c);
scene.fog = new THREE.FogExp2(0x04030c, 0.018);

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.45, 0.35);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// lights
scene.add(new THREE.AmbientLight(0x6a78b8, 0.55));
const key = new THREE.DirectionalLight(0xffffff, 1.6);
key.position.set(4, 8, 12);
scene.add(key);
const rimA = new THREE.PointLight(0xff3fd8, 40, 40);
rimA.position.set(-9, 6, 6);
scene.add(rimA);
const rimB = new THREE.PointLight(0x3fe8ff, 36, 40);
rimB.position.set(9, -6, 6);
scene.add(rimB);

// clipping: nothing from blocks may render above the inner top of the well.
const TOP_Y = ROWS / 2; // 10
const clipTop = new THREE.Plane(new THREE.Vector3(0, -1, 0), TOP_Y - 0.02);
const clipBottom = new THREE.Plane(new THREE.Vector3(0, 1, 0), ROWS / 2 - 0.02);
const clipLeft = new THREE.Plane(new THREE.Vector3(1, 0, 0), COLS / 2 - 0.02);
const clipRight = new THREE.Plane(new THREE.Vector3(-1, 0, 0), COLS / 2 - 0.02);
const WELL_CLIP = [clipTop, clipBottom, clipLeft, clipRight];

// ---------- background ----------
function makeStars() {
  const n = 900;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const palette = [new THREE.Color(0x9fd8ff), new THREE.Color(0xff9ae8), new THREE.Color(0xffffff), new THREE.Color(0xb6ff8a)];
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 90;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 70;
    pos[i * 3 + 2] = -8 - Math.random() * 40;
    const c = palette[(Math.random() * palette.length) | 0];
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size: 0.12, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false });
  return new THREE.Points(g, m);
}
const stars = makeStars();
scene.add(stars);

// neon horizon grid
const grid = new THREE.GridHelper(120, 60, 0xff3fd8, 0x2a3f8f);
grid.rotation.x = Math.PI / 2;
grid.position.set(0, -16, -6);
grid.material.transparent = true;
grid.material.opacity = 0.35;
scene.add(grid);

// floating rings
const rings = [];
for (let i = 0; i < 3; i++) {
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(7 + i * 2.4, 0.035, 8, 120),
    new THREE.MeshBasicMaterial({ color: i === 1 ? 0xff3fd8 : 0x3fe8ff, transparent: true, opacity: 0.35 })
  );
  ring.position.z = -10 - i * 2;
  ring.rotation.x = 0.8;
  rings.push(ring);
  scene.add(ring);
}

// ---------- well ----------
const well = new THREE.Group();
scene.add(well);

const backMat = new THREE.MeshStandardMaterial({
  color: 0x07091a, roughness: 0.85, metalness: 0.2,
  emissive: 0x0a1230, emissiveIntensity: 0.6,
});
const back = new THREE.Mesh(new THREE.PlaneGeometry(COLS, ROWS), backMat);
back.position.z = -0.55;
well.add(back);

// cell grid lines on the back wall
{
  const pts = [];
  for (let c = 0; c <= COLS; c++) {
    const x = c - COLS / 2;
    pts.push(x, -ROWS / 2, -0.53, x, ROWS / 2, -0.53);
  }
  for (let r = 0; r <= ROWS; r++) {
    const y = r - ROWS / 2;
    pts.push(-COLS / 2, y, -0.53, COLS / 2, y, -0.53);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x2c4a8a, transparent: true, opacity: 0.55 }));
  well.add(lines);
}

// frame: four neon bars just outside the playfield
const frameMat = new THREE.MeshStandardMaterial({
  color: 0x0b1030, emissive: 0x3fe8ff, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.6,
});
const frameGlow = new THREE.MeshBasicMaterial({ color: 0x7df3ff });
function bar(w, h, d, x, y) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frameMat);
  m.position.set(x, y, 0);
  well.add(m);
  return m;
}
const T = 0.28;
bar(COLS + T * 2, T, 0.9, 0, TOP_Y + T / 2);
bar(COLS + T * 2, T, 0.9, 0, -TOP_Y - T / 2);
bar(T, ROWS, 0.9, -COLS / 2 - T / 2, 0);
bar(T, ROWS, 0.9, COLS / 2 + T / 2, 0);

// thin bright edge lines on the inner lip
{
  const hw = COLS / 2, hh = ROWS / 2;
  const pts = [
    -hw, -hh, 0.46, hw, -hh, 0.46,
    hw, -hh, 0.46, hw, hh, 0.46,
    hw, hh, 0.46, -hw, hh, 0.46,
    -hw, hh, 0.46, -hw, -hh, 0.46,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  well.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xd8fbff })));
}

// side glass panels
const glassMat = new THREE.MeshPhysicalMaterial({
  color: 0x88c8ff, transparent: true, opacity: 0.06, roughness: 0.1, metalness: 0, side: THREE.DoubleSide, depthWrite: false,
});
for (const sx of [-1, 1]) {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(1.1, ROWS), glassMat);
  p.rotation.y = Math.PI / 2;
  p.position.set(sx * (COLS / 2 + 0.02), 0, 0);
  well.add(p);
}

// ---------- block meshes ----------
const blockGeo = new THREE.BoxGeometry(BLOCK, BLOCK, BLOCK, 1, 1, 1);
const edgeGeo = new THREE.EdgesGeometry(blockGeo);
const innerGeo = new THREE.BoxGeometry(BLOCK * 0.55, BLOCK * 0.55, BLOCK * 0.55);

function makeBlockMaterial(color, opts = {}) {
  return new THREE.MeshPhysicalMaterial({
    color,
    emissive: color,
    emissiveIntensity: opts.emissive ?? 0.55,
    roughness: 0.22,
    metalness: 0.15,
    clearcoat: 1,
    clearcoatRoughness: 0.15,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
    clippingPlanes: WELL_CLIP,
    clipShadows: true,
  });
}

const matCache = new Map();
function matFor(type) {
  if (!matCache.has(type)) matCache.set(type, makeBlockMaterial(COLORS[type]));
  return matCache.get(type);
}
const edgeMatCache = new Map();
function edgeMatFor(type) {
  if (!edgeMatCache.has(type)) {
    edgeMatCache.set(type, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, clippingPlanes: WELL_CLIP }));
  }
  return edgeMatCache.get(type);
}

function makeBlock(type) {
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(blockGeo, matFor(type));
  const edges = new THREE.LineSegments(edgeGeo, edgeMatFor(type));
  g.add(mesh);
  g.add(edges);
  g.userData.type = type;
  return g;
}

function setBlockType(group, type) {
  if (group.userData.type === type) return;
  group.userData.type = type;
  group.children[0].material = matFor(type);
  group.children[1].material = edgeMatFor(type);
}

function cellPos(cx, cy) {
  return [cx - COLS / 2 + 0.5, cy - ROWS / 2 + 0.5];
}

// locked cells
const lockedMeshes = [];
for (let i = 0; i < COLS * ROWS; i++) {
  const b = makeBlock('I');
  b.visible = false;
  well.add(b);
  lockedMeshes.push(b);
}

// active piece
const activeMeshes = [];
for (let i = 0; i < 4; i++) {
  const b = makeBlock('T');
  b.visible = false;
  well.add(b);
  activeMeshes.push(b);
}

// ghost
const ghostMat = new THREE.MeshBasicMaterial({
  color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false, clippingPlanes: WELL_CLIP,
});
const ghostEdgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, clippingPlanes: WELL_CLIP });
const ghostMeshes = [];
for (let i = 0; i < 4; i++) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(blockGeo, ghostMat));
  g.add(new THREE.LineSegments(edgeGeo, ghostEdgeMat));
  g.visible = false;
  well.add(g);
  ghostMeshes.push(g);
}

// clear flash
const flashMeshes = [];
const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, clippingPlanes: WELL_CLIP });
for (let i = 0; i < COLS * 4; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.98, 0.98), flashMat);
  m.visible = false;
  well.add(m);
  flashMeshes.push(m);
}

// particles
const MAXP = 240;
const pGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const particles = new THREE.InstancedMesh(pGeo, pMat, MAXP);
particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
particles.frustumCulled = false;
scene.add(particles);
const pState = [];
const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();
for (let i = 0; i < MAXP; i++) {
  pState.push({ life: 0, vx: 0, vy: 0, vz: 0, x: 0, y: 0, z: 0 });
  dummy.position.set(0, 0, -100);
  dummy.scale.setScalar(0.001);
  dummy.updateMatrix();
  particles.setMatrixAt(i, dummy.matrix);
  particles.setColorAt(i, tmpColor.set(0xffffff));
}

function burst(cx, cy, color, count) {
  let made = 0;
  for (let i = 0; i < MAXP && made < count; i++) {
    const p = pState[i];
    if (p.life > 0) continue;
    p.life = 0.5 + Math.random() * 0.5;
    p.x = cx; p.y = cy; p.z = 0.4;
    p.vx = (Math.random() - 0.5) * 6;
    p.vy = (Math.random() - 0.2) * 6;
    p.vz = Math.random() * 4;
    particles.setColorAt(i, tmpColor.set(color));
    made++;
  }
  if (particles.instanceColor) particles.instanceColor.needsUpdate = true;
}

function updateParticles(dt) {
  for (let i = 0; i < MAXP; i++) {
    const p = pState[i];
    if (p.life <= 0) {
      dummy.position.set(0, 0, -100);
      dummy.scale.setScalar(0.001);
    } else {
      p.life -= dt;
      p.vy -= 9 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.life * 6, p.life * 4, 0);
      dummy.scale.setScalar(Math.max(0.001, Math.min(1, p.life * 2)));
    }
    dummy.updateMatrix();
    particles.setMatrixAt(i, dummy.matrix);
  }
  particles.instanceMatrix.needsUpdate = true;
}

// hard drop trail
const trailMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, clippingPlanes: WELL_CLIP });
const trail = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.2), trailMat);
trail.visible = false;
well.add(trail);
let trailLife = 0;

// ---------- audio ----------
let audioCtx = null;
let soundOn = true;
try { soundOn = localStorage.getItem('groktris-sound') !== 'off'; } catch (e) {}
function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}
function beep(freq, dur, type = 'sine', gain = 0.05) {
  if (!soundOn || !audioCtx) return;
  const t = audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audioCtx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

// ---------- game state ----------
const board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));

const game = {
  mode: 'menu', // menu | play | pause | clear | over
  queue: [],
  bag: [],
  piece: null,
  hold: null,
  holdUsed: false,
  score: 0,
  best: 0,
  lines: 0,
  level: 1,
  combo: -1,
  backToBack: false,
  fallTimer: 0,
  lockTimer: 0,
  lockResets: 0,
  grounded: false,
  soft: false,
  clearRows: [],
  clearTimer: 0,
  elapsed: 0,
  lastActionRotate: false,
  lastKickIndex: 0,
};

try { game.best = Number(localStorage.getItem('groktris-best') || 0) || 0; } catch (e) {}

function refillBag() {
  const bag = TYPES.slice();
  for (let i = bag.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  game.bag.push(...bag);
}
function nextType() {
  if (game.bag.length < 7) refillBag();
  return game.bag.shift();
}
function fillQueue() {
  while (game.queue.length < 6) game.queue.push(nextType());
}

function collides(type, rot, px, py) {
  for (const [x, y] of cellsOf(type, rot, px, py)) {
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return true;
    if (board[y][x]) return true;
  }
  return false;
}

function spawn(type) {
  fillQueue();
  const t = type || game.queue.shift();
  fillQueue();
  // Place so the highest occupied cell sits on the top visible row (19).
  const shape = SHAPES[t][0];
  const minDown = Math.min(...shape.map((c) => c[1]));
  const py = (ROWS - 1) + minDown;
  const px = 3;
  const piece = { type: t, rot: 0, x: px, y: py };
  game.piece = piece;
  game.fallTimer = 0;
  game.lockTimer = 0;
  game.lockResets = 0;
  game.grounded = false;
  game.lastActionRotate = false;
  if (collides(t, 0, px, py)) {
    gameOver();
    return;
  }
  syncVisuals();
}

function gravityInterval() {
  const lvl = game.level;
  const sec = Math.pow(0.8 - (lvl - 1) * 0.007, lvl - 1);
  return Math.max(0.03, sec);
}

function ghostY() {
  const p = game.piece;
  let y = p.y;
  while (!collides(p.type, p.rot, p.x, y - 1)) y--;
  return y;
}

function tryMove(dx, dy) {
  const p = game.piece;
  if (!p) return false;
  if (collides(p.type, p.rot, p.x + dx, p.y + dy)) return false;
  p.x += dx;
  p.y += dy;
  if (dx !== 0) {
    game.lastActionRotate = false;
    if (game.grounded && game.lockResets < 15) { game.lockTimer = 0; game.lockResets++; }
  }
  syncVisuals();
  return true;
}

function tryRotate(dir) {
  const p = game.piece;
  if (!p || p.type === 'O') {
    if (p) { game.lastActionRotate = true; game.lastKickIndex = 0; }
    return;
  }
  const from = p.rot;
  const to = (from + dir + 4) % 4;
  const table = p.type === 'I' ? KICKS_I : KICKS_JLSTZ;
  const kicks = table[from + '>' + to] || [[0, 0]];
  for (let i = 0; i < kicks.length; i++) {
    const [kx, ky] = kicks[i];
    if (!collides(p.type, to, p.x + kx, p.y + ky)) {
      p.rot = to;
      p.x += kx;
      p.y += ky;
      game.lastActionRotate = true;
      game.lastKickIndex = i;
      if (game.grounded && game.lockResets < 15) { game.lockTimer = 0; game.lockResets++; }
      beep(520, 0.05, 'triangle', 0.03);
      syncVisuals();
      return;
    }
  }
}

function isGrounded() {
  const p = game.piece;
  return collides(p.type, p.rot, p.x, p.y - 1);
}

// T-spin detection: 3-corner rule
function detectTSpin() {
  const p = game.piece;
  if (!p || p.type !== 'T' || !game.lastActionRotate) return 0;
  // center of T is the cell that is the junction. In SRS, T center is box (1,1) y-down => offset (1, -1)
  const cx = p.x + 1;
  const cy = p.y - 1;
  const corners = [[-1, 1], [1, 1], [-1, -1], [1, -1]];
  let filled = 0;
  const occ = [];
  for (const [dx, dy] of corners) {
    const x = cx + dx, y = cy + dy;
    const hit = x < 0 || x >= COLS || y < 0 || y >= ROWS || !!board[y][x];
    occ.push(hit);
    if (hit) filled++;
  }
  if (filled < 3) return 0;
  // front corners depend on rotation: 0 points up, 1 right, 2 down, 3 left
  const front = {
    0: [0, 1],
    1: [1, 3],
    2: [2, 3],
    3: [0, 2],
  }[p.rot];
  const frontFilled = (occ[front[0]] ? 1 : 0) + (occ[front[1]] ? 1 : 0);
  if (frontFilled === 2 || game.lastKickIndex === 4) return 2; // full
  return 1; // mini
}

function lockPiece() {
  const p = game.piece;
  const spin = detectTSpin();
  const cells = cellsOf(p.type, p.rot, p.x, p.y);
  for (const [x, y] of cells) {
    if (y >= 0 && y < ROWS && x >= 0 && x < COLS) board[y][x] = p.type;
  }
  beep(180, 0.08, 'square', 0.035);
  game.holdUsed = false;

  const full = [];
  for (let y = 0; y < ROWS; y++) if (board[y].every((c) => c)) full.push(y);

  let gained = 0;
  const lvl = game.level;
  let label = '';
  if (spin) {
    const base = spin === 2 ? [400, 800, 1200, 1600] : [100, 200, 400];
    gained += (base[full.length] || 100) * lvl;
    label = spin === 2 ? (full.length ? 'T-SPIN ' + ['', 'SINGLE', 'DOUBLE', 'TRIPLE'][full.length] : 'T-SPIN') : 'T-SPIN MINI';
  }
  if (full.length) {
    if (!spin) gained += [0, 100, 300, 500, 800][full.length] * lvl;
    const difficult = full.length === 4 || spin > 0;
    if (difficult && game.backToBack) {
      gained = Math.floor(gained * 1.5);
      label = (label ? label + ' ' : '') + 'B2B';
    }
    game.backToBack = difficult;
    game.combo++;
    if (game.combo > 0) gained += 50 * game.combo * lvl;
    if (!label) label = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'GROKTRIS'][full.length];
    else if (!spin && full.length) label = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'GROKTRIS'][full.length];
    if (full.length === 4 && !spin) label = 'GROKTRIS';
    showToast(label);
    for (const y of full) {
      for (let x = 0; x < COLS; x++) {
        const [wx, wy] = cellPos(x, y);
        burst(wx, wy, COLORS[board[y][x]] || 0xffffff, 2);
      }
    }
    beep(full.length === 4 ? 880 : 660, 0.18, 'sawtooth', 0.04);
    game.clearRows = full;
    game.clearTimer = 0;
    game.mode = 'clear';
    game.pendingScore = gained;
    game.piece = null;
    syncVisuals();
    return;
  }
  game.combo = -1;
  if (spin) {
    showToast(label);
    game.backToBack = true;
  }
  addScore(gained);
  spawn();
}

function finishClear() {
  const rows = game.clearRows.slice().sort((a, b) => a - b);
  for (const y of rows) {
    board.splice(y, 1);
    board.push(Array(COLS).fill(null));
    // after splice, subsequent indices shift; handle by removing from top-most original? 
  }
  // The loop above is wrong if multiple rows because splice shifts. Redo properly.
}

function collapseRows(rows) {
  const set = new Set(rows);
  const kept = board.filter((_, y) => !set.has(y));
  while (kept.length < ROWS) kept.push(Array(COLS).fill(null));
  for (let y = 0; y < ROWS; y++) board[y] = kept[y];
}

function addScore(n) {
  if (!n) { updateHud(); return; }
  game.score += n;
  if (game.score > game.best) {
    game.best = game.score;
    try { localStorage.setItem('groktris-best', String(game.best)); } catch (e) {}
  }
  updateHud();
}

function hardDrop() {
  const p = game.piece;
  if (!p) return;
  const gy = ghostY();
  const dist = p.y - gy;
  const cells = cellsOf(p.type, p.rot, p.x, p.y);
  const [wx] = cellPos(p.x + 1, 0);
  trail.position.set((Math.min(...cells.map(c => c[0])) + Math.max(...cells.map(c => c[0]))) / 2 - COLS / 2 + 0.5, (p.y + gy) / 2 - ROWS / 2 + 0.5, 0.2);
  trail.scale.set(Math.max(...cells.map(c => c[0])) - Math.min(...cells.map(c => c[0])) + 0.8, Math.max(0.2, dist + 1), 1);
  trail.visible = dist > 0;
  trailLife = 0.18;
  trailMat.color.set(COLORS[p.type]);
  p.y = gy;
  addScore(dist * 2);
  game.lastActionRotate = false;
  beep(240, 0.06, 'square', 0.04);
  lockPiece();
}

function holdPiece() {
  if (game.mode !== 'play' || game.holdUsed || !game.piece) return;
  const cur = game.piece.type;
  const swap = game.hold;
  game.hold = cur;
  game.holdUsed = true;
  beep(400, 0.06, 'triangle', 0.03);
  if (swap) spawn(swap);
  else spawn();
  game.holdUsed = true;
  drawPreviews();
}

function showToast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(showToast._id);
  showToast._id = setTimeout(() => t.classList.remove('show'), 900);
}

function updateHud() {
  $('score').textContent = game.score.toLocaleString();
  $('best').textContent = game.best.toLocaleString();
  $('level').textContent = String(game.level);
  $('lines').textContent = String(game.lines);
  const s = Math.floor(game.elapsed);
  $('time').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function showCard(name) {
  overlay.classList.remove('hidden');
  for (const k of Object.keys(cards)) cards[k].classList.toggle('hidden', k !== name);
}
function hideOverlay() { overlay.classList.add('hidden'); }

function startGame() {
  ensureAudio();
  for (let y = 0; y < ROWS; y++) board[y].fill(null);
  game.queue = [];
  game.bag = [];
  game.hold = null;
  game.holdUsed = false;
  game.score = 0;
  game.lines = 0;
  game.level = 1;
  game.combo = -1;
  game.backToBack = false;
  game.elapsed = 0;
  game.clearRows = [];
  game.soft = false;
  game.mode = 'play';
  fillQueue();
  hideOverlay();
  spawn();
  updateHud();
  drawPreviews();
  beep(660, 0.12, 'sine', 0.04);
}

function gameOver() {
  game.mode = 'over';
  game.piece = null;
  const isNew = game.score >= game.best && game.score > 0;
  $('final-score').textContent = game.score.toLocaleString();
  $('final-best').textContent = game.best.toLocaleString();
  $('new-best').hidden = !isNew;
  showCard('over');
  syncVisuals();
  beep(140, 0.4, 'sawtooth', 0.05);
}

function pauseGame() {
  if (game.mode !== 'play' && game.mode !== 'clear') return;
  game.prevMode = game.mode;
  game.mode = 'pause';
  $('btn-sound').textContent = 'SOUND: ' + (soundOn ? 'ON' : 'OFF');
  showCard('pause');
}
function resumeGame() {
  if (game.mode !== 'pause') return;
  game.mode = game.prevMode || 'play';
  hideOverlay();
}
function togglePause() {
  if (game.mode === 'pause') resumeGame();
  else pauseGame();
}

// ---------- visuals sync ----------
function syncVisuals() {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const m = lockedMeshes[y * COLS + x];
      const t = board[y][x];
      if (!t) { m.visible = false; continue; }
      m.visible = true;
      setBlockType(m, t);
      const [wx, wy] = cellPos(x, y);
      m.position.set(wx, wy, 0);
      const clearing = game.mode === 'clear' && game.clearRows.includes(y);
      m.scale.setScalar(clearing ? 1 : 1);
    }
  }
  const p = game.piece;
  const showActive = !!p && game.mode !== 'menu';
  for (let i = 0; i < 4; i++) {
    activeMeshes[i].visible = false;
    ghostMeshes[i].visible = false;
  }
  if (showActive && p) {
    const cells = cellsOf(p.type, p.rot, p.x, p.y);
    const gy = ghostY();
    const gcells = cellsOf(p.type, p.rot, p.x, gy);
    cells.forEach(([x, y], i) => {
      if (y < 0 || y >= ROWS) return;
      const m = activeMeshes[i];
      setBlockType(m, p.type);
      const [wx, wy] = cellPos(x, y);
      m.position.set(wx, wy, 0);
      m.visible = true;
      m.scale.setScalar(1);
    });
    if (gy !== p.y) {
      gcells.forEach(([x, y], i) => {
        if (y < 0 || y >= ROWS) return;
        const g = ghostMeshes[i];
        const [wx, wy] = cellPos(x, y);
        g.position.set(wx, wy, 0);
        g.visible = true;
        g.children[0].material.color.set(COLORS[p.type]);
        g.children[1].material.color.set(COLORS[p.type]);
      });
    }
  }
  // flash
  let fi = 0;
  for (const m of flashMeshes) m.visible = false;
  if (game.mode === 'clear') {
    for (const y of game.clearRows) {
      for (let x = 0; x < COLS; x++) {
        const m = flashMeshes[fi++];
        if (!m) break;
        const [wx, wy] = cellPos(x, y);
        m.position.set(wx, wy, 0.05);
        m.visible = true;
      }
    }
  }
  drawPreviews();
}

// ---------- previews (2D) ----------
function drawMini(ctx, type, cx, cy, size) {
  if (!type) return;
  const shape = SHAPES[type][0];
  const xs = shape.map((c) => c[0]);
  const ys = shape.map((c) => c[1]);
  const minx = Math.min(...xs), maxx = Math.max(...xs);
  const miny = Math.min(...ys), maxy = Math.max(...ys);
  const w = (maxx - minx + 1) * size;
  const h = (maxy - miny + 1) * size;
  const ox = cx - w / 2;
  const oy = cy - h / 2;
  const col = '#' + COLORS[type].toString(16).padStart(6, '0');
  for (const [x, y] of shape) {
    const px = ox + (x - minx) * size;
    const py = oy + (y - miny) * size;
    ctx.fillStyle = col;
    ctx.shadowColor = col;
    ctx.shadowBlur = size * 0.45;
    roundRect(ctx, px + 1, py + 1, size - 2, size - 2, size * 0.18);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1;
    roundRect(ctx, px + 1.5, py + 1.5, size - 3, size - 3, size * 0.16);
    ctx.stroke();
  }
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function prepCanvas(c) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, c.clientWidth);
  const h = Math.max(1, c.clientHeight);
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function drawPreviews() {
  const hold = $('hold-canvas');
  const next = $('next-canvas');
  {
    const { ctx, w, h } = prepCanvas(hold);
    const size = Math.min(w / 5, h / 3.2);
    ctx.globalAlpha = game.holdUsed ? 0.4 : 1;
    drawMini(ctx, game.hold, w / 2, h / 2, size);
    ctx.globalAlpha = 1;
  }
  {
    const { ctx, w, h } = prepCanvas(next);
    const horizontal = w > h * 1.4;
    const count = horizontal ? 3 : 5;
    for (let i = 0; i < count; i++) {
      const type = game.queue[i];
      if (horizontal) {
        const size = Math.min(h / 3.1, w / (count * 4.4));
        drawMini(ctx, type, (i + 0.5) * (w / count), h / 2, size);
      } else {
        const size = Math.min(w / 5, h / (count * 3.1));
        drawMini(ctx, type, w / 2, (i + 0.5) * (h / count), size * (i === 0 ? 1 : 0.86));
      }
    }
  }
}

// ---------- camera framing ----------
const frameCorners = [];
function wellBoundsPoints() {
  const hw = COLS / 2 + T + 0.15;
  const hh = ROWS / 2 + T + 0.15;
  const zs = [-0.7, 0.7];
  const pts = [];
  for (const x of [-hw, hw]) for (const y of [-hh, hh]) for (const z of zs) pts.push(new THREE.Vector3(x, y, z));
  return pts;
}
const boundPts = wellBoundsPoints();

function fitCamera() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();

  const rect = slot.getBoundingClientRect();
  const targetCx = (rect.left + rect.right) / 2;
  const targetCy = (rect.top + rect.bottom) / 2;
  const pad = 6;
  const availW = Math.max(40, rect.width - pad * 2);
  const availH = Math.max(40, rect.height - pad * 2);

  // slight 3/4 view
  const tiltX = 0.0;
  const tiltY = 0.06;
  camera.rotation.set(0, 0, 0);

  let dist = 36;
  const look = new THREE.Vector3(0, 0, 0);
  function place(d, lx, ly) {
    camera.position.set(lx + tiltX * d, ly + tiltY * d, d);
    camera.lookAt(lx, ly, 0);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
  }
  function projectedBox() {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of boundPts) {
      const v = p.clone().project(camera);
      const sx = (v.x * 0.5 + 0.5) * w;
      const sy = (-v.y * 0.5 + 0.5) * h;
      minX = Math.min(minX, sx); maxX = Math.max(maxX, sx);
      minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
    }
    return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY };
  }

  let lx = 0, ly = 0;
  for (let iter = 0; iter < 14; iter++) {
    place(dist, lx, ly);
    const b = projectedBox();
    const scale = Math.max(b.w / availW, b.h / availH);
    dist *= scale;
    // shift look target so projected center moves toward slot center
    place(dist, lx, ly);
    const b2 = projectedBox();
    const dxPx = targetCx - b2.cx;
    const dyPx = targetCy - b2.cy;
    // approximate world units per pixel
    const worldPerPxX = (b2.w > 1 ? (COLS + 1) / b2.w : 0.02);
    const worldPerPxY = (b2.h > 1 ? (ROWS + 1) / b2.h : 0.02);
    lx -= dxPx * worldPerPxX;
    ly += dyPx * worldPerPxY;
  }
  place(dist, lx, ly);
  drawPreviews();
}

// ---------- input ----------
const keys = { left: false, right: false, soft: false };
const das = { dir: 0, timer: 0, charged: false };
const DAS_DELAY = 0.16;
const ARR = 0.035;

function act(name) {
  if (name === 'pause') { togglePause(); return; }
  if (name === 'restart') { startGame(); return; }
  if (game.mode === 'menu' || game.mode === 'over') {
    if (name === 'start') startGame();
    return;
  }
  if (game.mode === 'pause') return;
  if (game.mode !== 'play') return;
  if (name === 'left') { tryMove(-1, 0); beep(300, 0.03, 'sine', 0.02); }
  else if (name === 'right') { tryMove(1, 0); beep(300, 0.03, 'sine', 0.02); }
  else if (name === 'cw') tryRotate(1);
  else if (name === 'ccw') tryRotate(-1);
  else if (name === 'hard') hardDrop();
  else if (name === 'hold') holdPiece();
  else if (name === 'soft') game.soft = true;
}

window.addEventListener('keydown', (e) => {
  if (e.repeat && !['ArrowLeft', 'ArrowRight', 'ArrowDown'].includes(e.code)) return;
  const code = e.code;
  if (['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Space'].includes(code)) e.preventDefault();
  if (code === 'Enter' && (game.mode === 'menu' || game.mode === 'over')) { startGame(); return; }
  if (code === 'KeyP' || code === 'Escape') { togglePause(); return; }
  if (code === 'KeyR') { if (game.mode !== 'menu') startGame(); return; }
  if (code === 'KeyM') { soundOn = !soundOn; try { localStorage.setItem('groktris-sound', soundOn ? 'on' : 'off'); } catch (err) {} $('btn-sound').textContent = 'SOUND: ' + (soundOn ? 'ON' : 'OFF'); return; }
  if (game.mode !== 'play') return;
  if (code === 'ArrowLeft') { if (!keys.left) { keys.left = true; das.dir = -1; das.timer = 0; das.charged = false; act('left'); } }
  else if (code === 'ArrowRight') { if (!keys.right) { keys.right = true; das.dir = 1; das.timer = 0; das.charged = false; act('right'); } }
  else if (code === 'ArrowDown') { keys.soft = true; game.soft = true; }
  else if (code === 'ArrowUp' || code === 'KeyX') act('cw');
  else if (code === 'KeyZ' || code === 'ControlLeft' || code === 'ControlRight') act('ccw');
  else if (code === 'Space') act('hard');
  else if (code === 'KeyC' || code === 'ShiftLeft' || code === 'ShiftRight') act('hold');
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft') { keys.left = false; if (das.dir === -1) das.dir = keys.right ? 1 : 0; }
  if (e.code === 'ArrowRight') { keys.right = false; if (das.dir === 1) das.dir = keys.left ? -1 : 0; }
  if (e.code === 'ArrowDown') { keys.soft = false; game.soft = false; }
});

// touch buttons
const touchHeld = { left: false, right: false, soft: false };
document.querySelectorAll('#touch .tb').forEach((btn) => {
  const name = btn.dataset.act;
  const down = (e) => {
    e.preventDefault();
    btn.classList.add('down');
    ensureAudio();
    if (name === 'left' || name === 'right') {
      touchHeld[name] = true;
      das.dir = name === 'left' ? -1 : 1;
      das.timer = 0;
      das.charged = false;
      act(name);
    } else if (name === 'soft') {
      touchHeld.soft = true;
      game.soft = true;
    } else {
      act(name);
    }
  };
  const up = (e) => {
    e.preventDefault();
    btn.classList.remove('down');
    if (name === 'left' || name === 'right') {
      touchHeld[name] = false;
      if (!touchHeld.left && !touchHeld.right) das.dir = 0;
      else das.dir = touchHeld.left ? -1 : 1;
    }
    if (name === 'soft') { touchHeld.soft = false; game.soft = false; }
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('pointerleave', up);
});

$('btn-start').addEventListener('click', () => startGame());
$('btn-again').addEventListener('click', () => startGame());
$('btn-resume').addEventListener('click', () => resumeGame());
$('btn-restart-pause').addEventListener('click', () => startGame());
$('btn-pause-top').addEventListener('click', () => { ensureAudio(); togglePause(); });
$('btn-sound').addEventListener('click', () => {
  soundOn = !soundOn;
  try { localStorage.setItem('groktris-sound', soundOn ? 'on' : 'off'); } catch (e) {}
  $('btn-sound').textContent = 'SOUND: ' + (soundOn ? 'ON' : 'OFF');
});

// swipe on board for phones as extra control
let swipe = null;
canvas.addEventListener('pointerdown', (e) => {
  if (game.mode !== 'play') return;
  swipe = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
});
canvas.addEventListener('pointermove', (e) => {
  if (!swipe || game.mode !== 'play') return;
  const dx = e.clientX - swipe.x;
  const dy = e.clientY - swipe.y;
  if (Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy)) {
    act(dx > 0 ? 'right' : 'left');
    swipe.x = e.clientX;
    swipe.moved = true;
  } else if (dy > 36 && Math.abs(dy) > Math.abs(dx)) {
    game.soft = true;
    swipe.y = e.clientY;
    swipe.moved = true;
  }
});
canvas.addEventListener('pointerup', (e) => {
  if (!swipe) return;
  const dt = performance.now() - swipe.t;
  const dx = e.clientX - swipe.x;
  const dy = e.clientY - swipe.y;
  if (!swipe.moved && dt < 250 && Math.abs(dx) < 12 && Math.abs(dy) < 12) act('cw');
  if (dy < -50 && Math.abs(dy) > Math.abs(dx)) act('hard');
  game.soft = touchHeld.soft || keys.soft;
  swipe = null;
});

// ---------- loop ----------
const LOCK_DELAY = 0.5;
const CLEAR_TIME = 0.28;
let last = performance.now();

function updateDAS(dt) {
  if (game.mode !== 'play' || !das.dir) return;
  das.timer += dt;
  if (!das.charged) {
    if (das.timer >= DAS_DELAY) { das.charged = true; das.timer = 0; tryMove(das.dir, 0); }
  } else {
    while (das.timer >= ARR) { das.timer -= ARR; if (!tryMove(das.dir, 0)) break; }
  }
}

function step(dt) {
  const t = performance.now() / 1000;
  stars.rotation.z = t * 0.01;
  rings.forEach((r, i) => { r.rotation.z = t * (0.08 + i * 0.03) * (i % 2 ? -1 : 1); });
  grid.position.y = -16 + Math.sin(t * 0.3) * 0.2;

  if (trailLife > 0) {
    trailLife -= dt;
    trailMat.opacity = Math.max(0, trailLife / 0.18) * 0.35;
    if (trailLife <= 0) trail.visible = false;
  }
  updateParticles(dt);

  if (game.mode === 'play' || game.mode === 'clear') {
    game.elapsed += dt;
    if (Math.floor(game.elapsed * 2) !== step._sec) { step._sec = Math.floor(game.elapsed * 2); updateHud(); }
  }

  updateDAS(dt);

  if (game.mode === 'clear') {
    game.clearTimer += dt;
    const k = Math.min(1, game.clearTimer / CLEAR_TIME);
    flashMat.opacity = 0.35 + 0.65 * Math.abs(Math.sin(k * Math.PI * 3));
    if (game.clearTimer >= CLEAR_TIME) {
      collapseRows(game.clearRows);
      const n = game.clearRows.length;
      game.lines += n;
      const newLevel = Math.floor(game.lines / 10) + 1;
      if (newLevel > game.level) {
        game.level = newLevel;
        showToast('LEVEL ' + game.level);
        beep(980, 0.2, 'triangle', 0.04);
      }
      addScore(game.pendingScore || 0);
      game.pendingScore = 0;
      game.clearRows = [];
      game.mode = 'play';
      spawn();
      updateHud();
    }
    syncVisuals();
    return;
  }

  if (game.mode !== 'play' || !game.piece) return;

  const p = game.piece;
  const interval = game.soft ? Math.min(0.045, gravityInterval() / 12) : gravityInterval();
  game.fallTimer += dt;
  while (game.fallTimer >= interval) {
    game.fallTimer -= interval;
    if (!tryMove(0, -1)) break;
    if (game.soft) addScore(1);
  }

  if (isGrounded()) {
    if (!game.grounded) { game.grounded = true; game.lockTimer = 0; }
    game.lockTimer += dt;
    if (game.lockTimer >= LOCK_DELAY) lockPiece();
  } else {
    game.grounded = false;
    game.lockTimer = 0;
  }
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  step(dt);
  composer.render();
  requestAnimationFrame(frame);
}

window.addEventListener('resize', fitCamera);
window.addEventListener('orientationchange', () => setTimeout(fitCamera, 150));

// debug / verification hook
window.groktris = {
  state() {
    const p = game.piece;
    return {
      mode: game.mode,
      score: game.score,
      lines: game.lines,
      level: game.level,
      hold: game.hold,
      queue: game.queue.slice(0, 5),
      piece: p ? { type: p.type, rot: p.rot, x: p.x, y: p.y, cells: cellsOf(p.type, p.rot, p.x, p.y) } : null,
      board: board.map((r) => r.map((c) => c ? c : '.').join('')).reverse(),
      activeVisible: activeMeshes.filter((m) => m.visible).map((m) => ({ y: m.position.y, top: m.position.y + BLOCK / 2, type: m.userData.type })),
    };
  },
  start: startGame,
};

fitCamera();
showCard('start');
updateHud();
drawPreviews();
syncVisuals();
requestAnimationFrame(frame);
