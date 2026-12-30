import * as THREE from './vendor/three.module.js';
import { EffectComposer } from './vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/addons/postprocessing/OutputPass.js';

/* ============================================================
   CONSTANTS
   ============================================================ */
const COLS = 10;
const ROWS = 20;
const HIDDEN = 2;            // hidden spawn rows above visible well
const TOTAL_ROWS = ROWS + HIDDEN;
const CELL = 1;

const COLORS = {
  I: 0x00e5ff,
  O: 0xffd500,
  T: 0xb44dff,
  S: 0x3dff6e,
  Z: 0xff3d5a,
  J: 0x3d7bff,
  L: 0xff9a2e,
};

// SRS spawn orientations (4x4 or 3x3 matrices, 1 = filled)
const SHAPES = {
  I: [
    [0,0,0,0],
    [1,1,1,1],
    [0,0,0,0],
    [0,0,0,0],
  ],
  O: [
    [1,1],
    [1,1],
  ],
  T: [
    [0,1,0],
    [1,1,1],
    [0,0,0],
  ],
  S: [
    [0,1,1],
    [1,1,0],
    [0,0,0],
  ],
  Z: [
    [1,1,0],
    [0,1,1],
    [0,0,0],
  ],
  J: [
    [1,0,0],
    [1,1,1],
    [0,0,0],
  ],
  L: [
    [0,0,1],
    [1,1,1],
    [0,0,0],
  ],
};

// SRS wall kick data (offsets tested in order)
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
  '0>3': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
};

// Rotation matrices: rotate shape CW / CCW
function rotateMatrixCW(m) {
  const n = m.length;
  const out = Array.from({ length: n }, () => Array(n).fill(0));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      out[x][n - 1 - y] = m[y][x];
    }
  }
  return out;
}

function rotateMatrixCCW(m) {
  const n = m.length;
  const out = Array.from({ length: n }, () => Array(n).fill(0));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      out[n - 1 - x][y] = m[y][x];
    }
  }
  return out;
}

/* ============================================================
   GAME STATE
   ============================================================ */
const game = {
  board: [],            // TOTAL_ROWS x COLS, 0 or color hex
  active: null,         // { type, matrix, x, y, rot }
  holdType: null,
  holdUsed: false,
  bag: [],
  nextQueue: [],
  score: 0,
  level: 1,
  lines: 0,
  best: 0,
  state: 'start',       // start | playing | paused | gameover
  dropTimer: 0,
  lockTimer: 0,
  lockDelay: 0.5,
  lockResets: 0,
  maxLockResets: 15,
  gravity: 1.0,         // seconds per cell
  softDropActive: false,
  dasTimer: 0,
  dasDelay: 0.17,
  arrTimer: 0,
  arrInterval: 0.045,
  moveDir: 0,
  moveHeld: false,
  lineClearAnim: null,
  shakeTime: 0,
  shakeAmp: 0,
  particles: [],
  trails: [],
  flashRows: [],
  flashTimer: 0,
  flashMeshes: [],
  audioCtx: null,
  audioReady: false,
};

/* ============================================================
   THREE.JS SETUP
   ============================================================ */
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
// Local clipping lets block materials be cut at the top edge of the well.
renderer.localClippingEnabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05060f);
scene.fog = new THREE.FogExp2(0x05060f, 0.028);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 200);

// Camera looks at the well from slightly above and to the side
const CAM_BASE = new THREE.Vector3(6.2, 13.5, 19.5);
const CAM_TARGET = new THREE.Vector3(0, 9.2, 0);
camera.position.copy(CAM_BASE);
camera.lookAt(CAM_TARGET);

/* ---------- Lighting ---------- */
const hemi = new THREE.HemisphereLight(0x88ccff, 0x0a0a1a, 0.55);
scene.add(hemi);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
keyLight.position.set(8, 22, 14);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x5fa8ff, 0.7);
fillLight.position.set(-12, 8, 10);
scene.add(fillLight);

const rimLight = new THREE.PointLight(0x7d5cff, 2.2, 60, 1.6);
rimLight.position.set(-8, 16, -10);
scene.add(rimLight);

const cyanLight = new THREE.PointLight(0x00e5ff, 1.6, 50, 1.8);
cyanLight.position.set(9, 4, 8);
scene.add(cyanLight);

/* ---------- Well geometry ---------- */
const wellGroup = new THREE.Group();
scene.add(wellGroup);

// Center the well: x from -COLS/2 to COLS/2, y from 0 to ROWS
const WELL_W = COLS * CELL;
const WELL_H = ROWS * CELL;
const WELL_D = 1.1;

// Back wall (dark, slightly reflective)
const backMat = new THREE.MeshStandardMaterial({
  color: 0x0a1024,
  roughness: 0.55,
  metalness: 0.35,
  emissive: 0x040a18,
  emissiveIntensity: 0.6,
});
const backWall = new THREE.Mesh(new THREE.BoxGeometry(WELL_W + 0.6, WELL_H + 0.6, 0.25), backMat);
backWall.position.set(0, WELL_H / 2, -WELL_D / 2 - 0.15);
wellGroup.add(backWall);

// Floor
const floorMat = new THREE.MeshStandardMaterial({
  color: 0x0c1430,
  roughness: 0.4,
  metalness: 0.5,
  emissive: 0x081428,
  emissiveIntensity: 0.8,
});
const floor = new THREE.Mesh(new THREE.BoxGeometry(WELL_W + 0.6, 0.3, WELL_D + 0.4), floorMat);
floor.position.set(0, -0.15, 0);
wellGroup.add(floor);

// Side walls (thin, dark)
const sideMat = new THREE.MeshStandardMaterial({
  color: 0x0b1228,
  roughness: 0.5,
  metalness: 0.4,
  emissive: 0x061020,
  emissiveIntensity: 0.7,
});
const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, WELL_H + 0.6, WELL_D + 0.4), sideMat);
leftWall.position.set(-WELL_W / 2 - 0.15, WELL_H / 2, 0);
wellGroup.add(leftWall);
const rightWall = leftWall.clone();
rightWall.position.x = WELL_W / 2 + 0.15;
wellGroup.add(rightWall);

// Neon frame edges
const neonMat = new THREE.MeshBasicMaterial({ color: 0x3fe8ff });
const neonMat2 = new THREE.MeshBasicMaterial({ color: 0x7d5cff });

function addNeonEdge(x1, y1, x2, y2, z, mat, thickness = 0.06) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const geo = new THREE.BoxGeometry(len, thickness, thickness);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, z);
  mesh.rotation.z = Math.atan2(dy, dx);
  wellGroup.add(mesh);
  return mesh;
}

const hw = WELL_W / 2;
const zFront = WELL_D / 2 + 0.05;
const zBack = -WELL_D / 2 - 0.05;
// Vertical edges
addNeonEdge(-hw, 0, -hw, WELL_H, zFront, neonMat);
addNeonEdge(hw, 0, hw, WELL_H, zFront, neonMat);
addNeonEdge(-hw, 0, -hw, WELL_H, zBack, neonMat2);
addNeonEdge(hw, 0, hw, WELL_H, zBack, neonMat2);
// Horizontal edges
addNeonEdge(-hw, 0, hw, 0, zFront, neonMat);
addNeonEdge(-hw, WELL_H, hw, WELL_H, zFront, neonMat);
addNeonEdge(-hw, 0, hw, 0, zBack, neonMat2);
addNeonEdge(-hw, WELL_H, hw, WELL_H, zBack, neonMat2);
// Depth connectors
addNeonEdge(-hw, 0, -hw, 0, zFront, neonMat, 0.05);
addNeonEdge(hw, 0, hw, 0, zFront, neonMat, 0.05);
addNeonEdge(-hw, WELL_H, -hw, WELL_H, zFront, neonMat, 0.05);
addNeonEdge(hw, WELL_H, hw, WELL_H, zFront, neonMat, 0.05);

// Grid lines on back wall
const gridGroup = new THREE.Group();
const gridMat = new THREE.LineBasicMaterial({
  color: 0x1a3a6a,
  transparent: true,
  opacity: 0.55,
});
for (let x = 0; x <= COLS; x++) {
  const pts = [
    new THREE.Vector3(-hw + x * CELL, 0, -WELL_D / 2 + 0.01),
    new THREE.Vector3(-hw + x * CELL, WELL_H, -WELL_D / 2 + 0.01),
  ];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  gridGroup.add(new THREE.Line(geo, gridMat));
}
for (let y = 0; y <= ROWS; y++) {
  const pts = [
    new THREE.Vector3(-hw, y * CELL, -WELL_D / 2 + 0.01),
    new THREE.Vector3(hw, y * CELL, -WELL_D / 2 + 0.01),
  ];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  gridGroup.add(new THREE.Line(geo, gridMat));
}
wellGroup.add(gridGroup);

// Subtle floor grid glow plane
const glowPlaneMat = new THREE.MeshBasicMaterial({
  color: 0x0a2a5a,
  transparent: true,
  opacity: 0.25,
  side: THREE.DoubleSide,
});
const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(WELL_W, WELL_H), glowPlaneMat);
glowPlane.position.set(0, WELL_H / 2, -WELL_D / 2 + 0.02);
wellGroup.add(glowPlane);

/* ---------- Clip blocks to the inside of the well ---------- */
// The camera looks at the well from slightly above, so the top faces of blocks in
// the top visible row can project above the front top edge even though they are
// below y = WELL_H. This plane passes through the camera and the lower lip of the
// front top rail, so fragments that would land above that edge on screen are cut.
const wellTopClipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), WELL_H);
const wellTopClipPlanes = [wellTopClipPlane];
const CLIP_EDGE_Y = WELL_H - 0.28;
const CLIP_EDGE_Z = WELL_D / 2 + 0.05;
const _clipA = new THREE.Vector3();
const _clipB = new THREE.Vector3();
const _clipAB = new THREE.Vector3();
const _clipAC = new THREE.Vector3();
const _clipN = new THREE.Vector3();
const _clipIn = new THREE.Vector3();

function updateWellTopClipPlane() {
  _clipA.set(-hw, CLIP_EDGE_Y, CLIP_EDGE_Z);
  _clipB.set(hw, CLIP_EDGE_Y, CLIP_EDGE_Z);
  _clipAB.subVectors(_clipB, _clipA);
  _clipAC.subVectors(camera.position, _clipA);
  _clipN.crossVectors(_clipAB, _clipAC);
  if (_clipN.lengthSq() < 1e-10) return;
  _clipN.normalize();
  // Keep the side that contains the interior of the well.
  _clipIn.set(0, WELL_H * 0.5, 0).sub(_clipA);
  if (_clipN.dot(_clipIn) < 0) _clipN.negate();
  wellTopClipPlane.setFromNormalAndCoplanarPoint(_clipN, _clipA);
}

function clipToWellTop(mat) {
  mat.clippingPlanes = wellTopClipPlanes;
  mat.clipIntersection = false;
  return mat;
}

/* ---------- Block geometry & materials ---------- */
// Beveled box: use a box with slightly rounded look via scaled geometry + edges
const blockGeo = new THREE.BoxGeometry(CELL * 0.92, CELL * 0.92, CELL * 0.92);
const blockEdgeGeo = new THREE.EdgesGeometry(blockGeo);

const materialCache = new Map();
function getBlockMaterial(colorHex) {
  if (materialCache.has(colorHex)) return materialCache.get(colorHex);
  const mat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.22,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
    emissive: colorHex,
    emissiveIntensity: 0.28,
    reflectivity: 0.9,
  });
  clipToWellTop(mat);
  materialCache.set(colorHex, mat);
  return mat;
}

const edgeMaterialCache = new Map();
function getEdgeMaterial(colorHex) {
  if (edgeMaterialCache.has(colorHex)) return edgeMaterialCache.get(colorHex);
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.85,
  });
  clipToWellTop(mat);
  edgeMaterialCache.set(colorHex, mat);
  return mat;
}

function createBlockMesh(colorHex, scale = 1) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(blockGeo, getBlockMaterial(colorHex));
  mesh.scale.setScalar(scale);
  group.add(mesh);
  const edges = new THREE.LineSegments(blockEdgeGeo, getEdgeMaterial(colorHex));
  edges.scale.setScalar(scale * 1.001);
  group.add(edges);
  return group;
}

/* ---------- Board coordinate helpers ---------- */
function cellToWorldX(col) {
  return -hw + col * CELL + CELL / 2;
}
function cellToWorldY(row) {
  // row 0 = bottom of visible well; hidden rows are above ROWS
  return row * CELL + CELL / 2;
}

/* ---------- Board meshes ---------- */
const boardGroup = new THREE.Group();
wellGroup.add(boardGroup);
const boardMeshes = []; // [row][col] -> mesh or null

function initBoardMeshes() {
  for (let r = 0; r < TOTAL_ROWS; r++) {
    boardMeshes[r] = new Array(COLS).fill(null);
  }
}
initBoardMeshes();

function clearBoardMeshes() {
  for (let r = 0; r < TOTAL_ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (boardMeshes[r][c]) {
        boardGroup.remove(boardMeshes[r][c]);
        boardMeshes[r][c] = null;
      }
    }
  }
}

function addBoardMesh(row, col, colorHex) {
  // Locked cells in the hidden spawn rows stay in the board data but are not drawn.
  if (row >= ROWS) return;
  const mesh = createBlockMesh(colorHex);
  mesh.position.set(cellToWorldX(col), cellToWorldY(row), 0);
  boardGroup.add(mesh);
  boardMeshes[row][col] = mesh;
}

/* ---------- Active piece group ---------- */
const activeGroup = new THREE.Group();
wellGroup.add(activeGroup);

/* ---------- Ghost piece group ---------- */
const ghostGroup = new THREE.Group();
wellGroup.add(ghostGroup);

const ghostMatCache = new Map();
function getGhostMaterial(colorHex) {
  if (ghostMatCache.has(colorHex)) return ghostMatCache.get(colorHex);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  clipToWellTop(mat);
  ghostMatCache.set(colorHex, mat);
  return mat;
}

const ghostEdgeMatCache = new Map();
function getGhostEdgeMaterial(colorHex) {
  if (ghostEdgeMatCache.has(colorHex)) return ghostEdgeMatCache.get(colorHex);
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.55,
  });
  clipToWellTop(mat);
  ghostEdgeMatCache.set(colorHex, mat);
  return mat;
}

function createGhostMesh(colorHex) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(blockGeo, getGhostMaterial(colorHex));
  group.add(mesh);
  const edges = new THREE.LineSegments(blockEdgeGeo, getGhostEdgeMaterial(colorHex));
  group.add(edges);
  return group;
}

/* ---------- Background particles ---------- */
const bgParticles = (() => {
  const count = 260;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [0x3fe8ff, 0x7d5cff, 0xff3d8a, 0x3dff9a, 0xffd500];
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 70;
    positions[i * 3 + 1] = Math.random() * 45 - 5;
    positions[i * 3 + 2] = -Math.random() * 45 - 5;
    const c = new THREE.Color(palette[Math.floor(Math.random() * palette.length)]);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.22,
    vertexColors: true,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  scene.add(points);
  return { points, positions, count };
})();

/* ---------- Post-processing (bloom) ---------- */
let composer = null;
let bloomPass = null;
try {
  composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.55,   // strength
    0.65,   // radius
    0.18    // threshold
  );
  composer.addPass(bloomPass);
  const outputPass = new OutputPass();
  composer.addPass(outputPass);
} catch (e) {
  composer = null;
}

/* ============================================================
   AUDIO (procedural, after user gesture)
   ============================================================ */
function initAudio() {
  if (game.audioReady) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    game.audioCtx = new AC();
    game.audioReady = true;
  } catch (e) {
    game.audioReady = false;
  }
}

function playTone(freq, duration, type = 'sine', gainVal = 0.08, slideTo = null) {
  if (!game.audioReady || !game.audioCtx) return;
  try {
    const ctx = game.audioCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + duration);
    }
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  } catch (e) { /* ignore */ }
}

function sfxMove() { playTone(220, 0.05, 'square', 0.03); }
function sfxRotate() { playTone(330, 0.06, 'triangle', 0.04); }
function sfxDrop() { playTone(140, 0.12, 'sawtooth', 0.06, 70); }
function sfxLock() { playTone(180, 0.08, 'square', 0.05, 120); }
function sfxHold() { playTone(440, 0.08, 'sine', 0.05, 550); }
function sfxClear(lines) {
  const base = 440 + lines * 110;
  playTone(base, 0.18, 'triangle', 0.08, base * 1.5);
  setTimeout(() => playTone(base * 1.5, 0.22, 'sine', 0.06, base * 2), 90);
}
function sfxGameOver() {
  playTone(300, 0.3, 'sawtooth', 0.08, 80);
  setTimeout(() => playTone(200, 0.4, 'sawtooth', 0.07, 50), 180);
}

/* ============================================================
   GAME LOGIC
   ============================================================ */
function createEmptyBoard() {
  return Array.from({ length: TOTAL_ROWS }, () => new Array(COLS).fill(0));
}

function refillBag() {
  const types = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
  // Fisher-Yates
  for (let i = types.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [types[i], types[j]] = [types[j], types[i]];
  }
  game.bag.push(...types);
}

function nextFromBag() {
  if (game.bag.length === 0) refillBag();
  return game.bag.shift();
}

function fillNextQueue() {
  while (game.nextQueue.length < 3) {
    game.nextQueue.push(nextFromBag());
  }
}

function spawnPiece(type) {
  const shape = SHAPES[type].map(row => row.slice());
  const n = shape.length;
  // Spawn at top of hidden area, centered
  const x = Math.floor((COLS - n) / 2);
  const y = TOTAL_ROWS - 1; // top row index (hidden area)
  // For I piece, spawn row is second row of 4x4; adjust so it sits at top
  const piece = {
    type,
    matrix: shape,
    x,
    y,
    rot: 0,
  };
  // Matrix row 0 is the top of the piece. Board y grows upward.
  let topOffset = 0;
  for (let r = 0; r < n; r++) {
    if (shape[r].some(v => v)) { topOffset = r; break; }
  }
  // Highest filled cell sits on the top visible row, so a new piece is
  // visible inside the well as soon as it spawns.
  piece.y = ROWS - n + topOffset;
  return piece;
}

function getPieceCells(piece) {
  const cells = [];
  const m = piece.matrix;
  for (let r = 0; r < m.length; r++) {
    for (let c = 0; c < m[r].length; c++) {
      if (m[r][c]) {
        // Flip matrix rows so row 0 (top of the shape) is higher on the board.
        cells.push({ x: piece.x + c, y: piece.y + (m.length - 1 - r) });
      }
    }
  }
  return cells;
}

function isValidPosition(piece, dx = 0, dy = 0, matrix = null) {
  const m = matrix || piece.matrix;
  for (let r = 0; r < m.length; r++) {
    for (let c = 0; c < m[r].length; c++) {
      if (!m[r][c]) continue;
      const bx = piece.x + c + dx;
      const by = piece.y + (m.length - 1 - r) + dy;
      if (bx < 0 || bx >= COLS) return false;
      if (by < 0) return false;
      if (by < TOTAL_ROWS && game.board[by][bx]) return false;
    }
  }
  return true;
}

function lockPiece() {
  const piece = game.active;
  if (!piece) return;
  const cells = getPieceCells(piece);
  let anyAbove = false;
  for (const cell of cells) {
    if (cell.y >= TOTAL_ROWS) { anyAbove = true; continue; }
    if (cell.y >= 0 && cell.y < TOTAL_ROWS && cell.x >= 0 && cell.x < COLS) {
      game.board[cell.y][cell.x] = COLORS[piece.type];
      addBoardMesh(cell.y, cell.x, COLORS[piece.type]);
    }
  }
  sfxLock();

  // Check game over: any block in hidden rows above visible well
  let topOut = false;
  for (let r = ROWS; r < TOTAL_ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (game.board[r][c]) { topOut = true; break; }
    }
    if (topOut) break;
  }
  if (topOut) {
    gameOver();
    return;
  }

  // Clear lines
  const fullRows = [];
  for (let r = 0; r < TOTAL_ROWS; r++) {
    let full = true;
    for (let c = 0; c < COLS; c++) {
      if (!game.board[r][c]) { full = false; break; }
    }
    if (full) fullRows.push(r);
  }

  if (fullRows.length > 0) {
    handleLineClear(fullRows);
  }

  game.active = null;
  game.lockTimer = 0;
  game.lockResets = 0;
  game.holdUsed = false;

  // Spawn next
  spawnNext();
}

function handleLineClear(rows) {
  const count = rows.length;
  const baseScores = [0, 100, 300, 500, 800];
  const points = baseScores[count] * game.level;
  game.score += points;
  game.lines += count;

  // Level up every 10 lines
  const newLevel = Math.floor(game.lines / 10) + 1;
  if (newLevel > game.level) {
    game.level = newLevel;
    updateGravity();
  }

  // Visual: flash rows + particles
  game.flashRows = rows.slice();
  game.flashTimer = 0.35;
  spawnRowFlashes(rows);
  game.shakeTime = 0.25;
  game.shakeAmp = 0.18 + count * 0.06;

  // Spawn particles from cleared cells
  for (const r of rows) {
    for (let c = 0; c < COLS; c++) {
      const colorHex = game.board[r][c] || 0xffffff;
      spawnParticles(cellToWorldX(c), cellToWorldY(r), 0, colorHex, 6);
    }
  }

  // Remove meshes and shift rows down
  for (const r of rows) {
    for (let c = 0; c < COLS; c++) {
      if (boardMeshes[r][c]) {
        boardGroup.remove(boardMeshes[r][c]);
        boardMeshes[r][c] = null;
      }
    }
  }

  // Compact remaining rows downward. Clearing several rows at once must not
  // reuse the original row indexes after the board has already shifted.
  const cleared = new Set(rows);
  const kept = [];
  for (let r = 0; r < TOTAL_ROWS; r++) {
    if (!cleared.has(r)) kept.push(game.board[r].slice());
  }
  while (kept.length < TOTAL_ROWS) kept.push(new Array(COLS).fill(0));
  for (let r = 0; r < TOTAL_ROWS; r++) game.board[r] = kept[r];

  for (let r = 0; r < TOTAL_ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (boardMeshes[r][c]) {
        boardGroup.remove(boardMeshes[r][c]);
        boardMeshes[r][c] = null;
      }
    }
  }

  // Rebuild meshes for all remaining blocks
  for (let r = 0; r < TOTAL_ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (game.board[r][c] && !boardMeshes[r][c]) {
        addBoardMesh(r, c, game.board[r][c]);
      }
    }
  }

  sfxClear(count);
  updateHUD();
}

function spawnNext() {
  fillNextQueue();
  const type = game.nextQueue.shift();
  fillNextQueue();
  const piece = spawnPiece(type);
  game.active = piece;
  game.dropTimer = 0;
  game.lockTimer = 0;
  game.lockResets = 0;
  game.holdUsed = false;

  // Check immediate collision (game over)
  if (!isValidPosition(piece)) {
    gameOver();
    return;
  }
  rebuildActiveMeshes();
  rebuildGhostMeshes();
  updateNextPreview();
}

function rebuildActiveMeshes() {
  while (activeGroup.children.length > 0) {
    activeGroup.remove(activeGroup.children[0]);
  }
  if (!game.active) return;
  const piece = game.active;
  const colorHex = COLORS[piece.type];
  const cells = getPieceCells(piece);
  for (const cell of cells) {
    // Cells in the hidden spawn rows are above the visible well; do not draw them.
    if (cell.y < 0 || cell.y >= ROWS) continue;
    const mesh = createBlockMesh(colorHex);
    mesh.position.set(cellToWorldX(cell.x), cellToWorldY(cell.y), 0);
    activeGroup.add(mesh);
  }
}

function rebuildGhostMeshes() {
  while (ghostGroup.children.length > 0) {
    ghostGroup.remove(ghostGroup.children[0]);
  }
  if (!game.active) return;
  const piece = game.active;
  const colorHex = COLORS[piece.type];
  // Find drop distance
  let drop = 0;
  while (isValidPosition(piece, 0, -drop - 1)) {
    drop++;
  }
  const cells = getPieceCells(piece);
  for (const cell of cells) {
    const gy = cell.y - drop;
    if (gy < 0 || gy >= ROWS) continue;
    const mesh = createGhostMesh(colorHex);
    mesh.position.set(cellToWorldX(cell.x), cellToWorldY(gy), 0);
    ghostGroup.add(mesh);
  }
}

function tryMove(dx) {
  if (!game.active || game.state !== 'playing') return false;
  if (isValidPosition(game.active, dx, 0)) {
    game.active.x += dx;
    rebuildActiveMeshes();
    rebuildGhostMeshes();
    resetLockDelay();
    sfxMove();
    return true;
  }
  return false;
}

function tryRotate(dir) {
  if (!game.active || game.state !== 'playing') return false;
  const piece = game.active;
  if (piece.type === 'O') return false;

  const newMatrix = dir === 1 ? rotateMatrixCW(piece.matrix) : rotateMatrixCCW(piece.matrix);
  const newRot = (piece.rot + (dir === 1 ? 1 : 3)) % 4;
  const kickTable = piece.type === 'I' ? KICKS_I : KICKS_JLSTZ;
  const key = `${piece.rot}>${newRot}`;
  const kicks = kickTable[key] || [[0, 0]];

  for (const [kx, ky] of kicks) {
    if (isValidPosition(piece, kx, ky, newMatrix)) {
      piece.matrix = newMatrix;
      piece.x += kx;
      piece.y += ky;
      piece.rot = newRot;
      rebuildActiveMeshes();
      rebuildGhostMeshes();
      resetLockDelay();
      sfxRotate();
      return true;
    }
  }
  return false;
}

function resetLockDelay() {
  if (game.lockTimer > 0 && game.lockResets < game.maxLockResets) {
    game.lockTimer = 0;
    game.lockResets++;
  }
}

function softDropStep() {
  if (!game.active || game.state !== 'playing') return false;
  if (isValidPosition(game.active, 0, -1)) {
    game.active.y -= 1;
    game.score += 1;
    rebuildActiveMeshes();
    rebuildGhostMeshes();
    updateHUD();
    return true;
  }
  return false;
}

function hardDrop() {
  if (!game.active || game.state !== 'playing') return;
  let dist = 0;
  while (isValidPosition(game.active, 0, -dist - 1)) {
    dist++;
  }
  if (dist > 0) {
    game.active.y -= dist;
    game.score += dist * 2;
    // Trail effect
    spawnDropTrail(game.active, dist);
  }
  rebuildActiveMeshes();
  rebuildGhostMeshes();
  updateHUD();
  sfxDrop();
  lockPiece();
}

function holdPiece() {
  if (!game.active || game.state !== 'playing') return;
  if (game.holdUsed) return;
  const currentType = game.active.type;
  if (game.holdType === null) {
    game.holdType = currentType;
    game.active = null;
    spawnNext();
  } else {
    const held = game.holdType;
    game.holdType = currentType;
    const piece = spawnPiece(held);
    game.active = piece;
    if (!isValidPosition(piece)) {
      gameOver();
      return;
    }
    rebuildActiveMeshes();
    rebuildGhostMeshes();
  }
  game.holdUsed = true;
  updateHoldPreview();
  sfxHold();
}

function updateGravity() {
  // Standard Tetris gravity curve (seconds per cell)
  const lvl = game.level;
  if (lvl <= 1) game.gravity = 1.0;
  else if (lvl <= 2) game.gravity = 0.79;
  else if (lvl <= 3) game.gravity = 0.62;
  else if (lvl <= 4) game.gravity = 0.47;
  else if (lvl <= 5) game.gravity = 0.36;
  else if (lvl <= 6) game.gravity = 0.26;
  else if (lvl <= 7) game.gravity = 0.19;
  else if (lvl <= 8) game.gravity = 0.14;
  else if (lvl <= 9) game.gravity = 0.10;
  else if (lvl <= 10) game.gravity = 0.08;
  else game.gravity = Math.max(0.02, 0.08 * Math.pow(0.85, lvl - 10));
}

/* ============================================================
   EFFECTS
   ============================================================ */
const particleGroup = new THREE.Group();
scene.add(particleGroup);


function spawnRowFlashes(rows) {
  for (const r of rows) {
    const geo = new THREE.PlaneGeometry(WELL_W, CELL * 0.92);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, cellToWorldY(r), 0.7);
    particleGroup.add(mesh);
    game.flashMeshes.push({ mesh, life: 0.38, maxLife: 0.38 });
  }
}

function spawnParticles(x, y, z, colorHex, count = 8) {
  for (let i = 0; i < count; i++) {
    const geo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x + (Math.random() - 0.5) * 0.5, y + (Math.random() - 0.5) * 0.5, z + (Math.random() - 0.5) * 0.5);
    particleGroup.add(mesh);
    game.particles.push({
      mesh,
      vx: (Math.random() - 0.5) * 6,
      vy: Math.random() * 5 + 1.5,
      vz: (Math.random() - 0.5) * 4,
      life: 0.7 + Math.random() * 0.4,
      maxLife: 1.1,
    });
  }
}

function spawnDropTrail(piece, dist) {
  const colorHex = COLORS[piece.type];
  const cells = getPieceCells(piece);
  for (const cell of cells) {
    const x = cellToWorldX(cell.x);
    // Keep the trail inside the well: clamp its top to the visible top edge.
    const yTop = Math.min(cellToWorldY(cell.y + dist), WELL_H);
    const yBot = Math.min(cellToWorldY(cell.y), WELL_H);
    if (yTop - yBot < 0.05) continue;
    const height = Math.max(0.2, yTop - yBot);
    const geo = new THREE.BoxGeometry(0.5, height, 0.5);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, (yTop + yBot) / 2, 0);
    particleGroup.add(mesh);
    game.trails.push({
      mesh,
      life: 0.35,
      maxLife: 0.35,
    });
  }
}

function updateEffects(dt) {
  // Particles
  for (let i = game.particles.length - 1; i >= 0; i--) {
    const p = game.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      particleGroup.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
      game.particles.splice(i, 1);
      continue;
    }
    p.vy -= 14 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.x += dt * 6;
    p.mesh.rotation.y += dt * 5;
    const alpha = Math.max(0, p.life / p.maxLife);
    p.mesh.material.opacity = alpha;
    p.mesh.scale.setScalar(0.4 + alpha * 0.8);
  }

  // Trails
  for (let i = game.trails.length - 1; i >= 0; i--) {
    const t = game.trails[i];
    t.life -= dt;
    if (t.life <= 0) {
      particleGroup.remove(t.mesh);
      t.mesh.geometry.dispose();
      t.mesh.material.dispose();
      game.trails.splice(i, 1);
      continue;
    }
    const alpha = t.life / t.maxLife;
    t.mesh.material.opacity = alpha * 0.35;
    t.mesh.scale.x = 0.6 + alpha * 0.6;
    t.mesh.scale.z = 0.6 + alpha * 0.6;
  }

  // Flash rows via independent overlay planes
  for (let i = game.flashMeshes.length - 1; i >= 0; i--) {
    const f = game.flashMeshes[i];
    f.life -= dt;
    if (f.life <= 0) {
      particleGroup.remove(f.mesh);
      f.mesh.geometry.dispose();
      f.mesh.material.dispose();
      game.flashMeshes.splice(i, 1);
      continue;
    }
    f.mesh.material.opacity = 0.85 * (f.life / f.maxLife);
  }

  // Camera shake
  if (game.shakeTime > 0) {
    game.shakeTime -= dt;
    const t = Math.max(0, game.shakeTime / 0.25);
    const amp = game.shakeAmp * t;
    camera.position.x = CAM_BASE.x + (Math.random() - 0.5) * amp * 2;
    camera.position.y = CAM_BASE.y + (Math.random() - 0.5) * amp * 2;
    camera.position.z = CAM_BASE.z + (Math.random() - 0.5) * amp;
    camera.lookAt(CAM_TARGET);
    if (game.shakeTime <= 0) {
      camera.position.copy(CAM_BASE);
      camera.lookAt(CAM_TARGET);
    }
  }
}

/* ============================================================
   HUD UPDATES
   ============================================================ */
const elScore = document.getElementById('score');
const elLevel = document.getElementById('level');
const elLines = document.getElementById('lines');
const elBest = document.getElementById('best');
const elHoldBox = document.getElementById('hold-box');
const elNextBox = document.getElementById('next-box');
const elFinalScore = document.getElementById('final-score');
const elFinalBest = document.getElementById('final-best');

function updateHUD() {
  elScore.textContent = game.score.toLocaleString();
  elLevel.textContent = game.level;
  elLines.textContent = game.lines;
  elBest.textContent = game.best.toLocaleString();
}

function renderMiniPiece(container, type) {
  container.innerHTML = '';
  if (!type) return;
  const shape = SHAPES[type];
  const n = shape.length;
  // Trim empty rows/cols for display
  let minR = n, maxR = -1, minC = n, maxC = -1;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (shape[r][c]) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }
  }
  const rows = maxR - minR + 1;
  const cols = maxC - minC + 1;
  const grid = document.createElement('div');
  grid.className = 'mini-piece';
  grid.style.gridTemplateColumns = `repeat(${cols}, 9px)`;
  const colorHex = COLORS[type];
  const colorStr = '#' + colorHex.toString(16).padStart(6, '0');
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const cell = document.createElement('div');
      cell.className = 'mini-cell';
      if (shape[r][c]) {
        cell.style.background = colorStr;
        cell.style.color = colorStr;
      } else {
        cell.style.background = 'transparent';
        cell.style.boxShadow = 'none';
      }
      grid.appendChild(cell);
    }
  }
  container.appendChild(grid);
}

function updateHoldPreview() {
  renderMiniPiece(elHoldBox, game.holdType);
}

function updateNextPreview() {
  elNextBox.innerHTML = '';
  for (const type of game.nextQueue) {
    const wrap = document.createElement('div');
    renderMiniPiece(wrap, type);
    elNextBox.appendChild(wrap);
  }
}

/* ============================================================
   GAME FLOW
   ============================================================ */
const overlayStart = document.getElementById('overlay-start');
const overlayPause = document.getElementById('overlay-pause');
const overlayGameOver = document.getElementById('overlay-gameover');

function showOverlay(el) {
  el.classList.remove('hidden');
}
function hideOverlay(el) {
  el.classList.add('hidden');
}

function loadBest() {
  try {
    const v = localStorage.getItem('neon-tetris-best');
    game.best = v ? parseInt(v, 10) || 0 : 0;
  } catch (e) {
    game.best = 0;
  }
}

function saveBest() {
  try {
    localStorage.setItem('neon-tetris-best', String(game.best));
  } catch (e) { /* ignore */ }
}

function startGame() {
  initAudio();
  game.board = createEmptyBoard();
  clearBoardMeshes();
  while (activeGroup.children.length > 0) activeGroup.remove(activeGroup.children[0]);
  while (ghostGroup.children.length > 0) ghostGroup.remove(ghostGroup.children[0]);
  game.score = 0;
  game.level = 1;
  game.lines = 0;
  game.holdType = null;
  game.holdUsed = false;
  game.bag = [];
  game.nextQueue = [];
  game.active = null;
  game.dropTimer = 0;
  game.lockTimer = 0;
  game.lockResets = 0;
  game.state = 'playing';
  game.flashRows = [];
  game.flashTimer = 0;
  game.shakeTime = 0;
  game.moveDir = 0;
  game.moveHeld = false;
  game.dasTimer = 0;
  game.arrTimer = 0;
  updateGravity();
  refillBag();
  fillNextQueue();
  updateHoldPreview();
  updateNextPreview();
  spawnNext();
  updateHUD();
  hideOverlay(overlayStart);
  hideOverlay(overlayPause);
  hideOverlay(overlayGameOver);
}

function pauseGame() {
  if (game.state !== 'playing') return;
  game.state = 'paused';
  showOverlay(overlayPause);
}

function resumeGame() {
  if (game.state !== 'paused') return;
  game.state = 'playing';
  hideOverlay(overlayPause);
}

function gameOver() {
  game.state = 'gameover';
  if (game.score > game.best) {
    game.best = game.score;
    saveBest();
  }
  updateHUD();
  elFinalScore.textContent = game.score.toLocaleString();
  elFinalBest.textContent = game.best.toLocaleString();
  showOverlay(overlayGameOver);
  sfxGameOver();
}

/* ============================================================
   INPUT HANDLING
   ============================================================ */
const keysDown = new Set();

function handleKeyDown(e) {
  const code = e.code;

  // Prevent scrolling for game keys
  if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space', 'KeyZ', 'KeyX', 'KeyC', 'KeyP', 'KeyR', 'Enter', 'Escape', 'ShiftLeft', 'ShiftRight'].includes(code)) {
    e.preventDefault();
  }

  if (code === 'Enter' || ((code === 'Space') && (game.state === 'start' || game.state === 'gameover'))) {
    if (game.state === 'start' || game.state === 'gameover') {
      startGame();
    }
    return;
  }

  if (code === 'KeyR') {
    startGame();
    return;
  }

  if (code === 'KeyP' || code === 'Escape') {
    if (game.state === 'playing') pauseGame();
    else if (game.state === 'paused') resumeGame();
    return;
  }

  if (game.state !== 'playing') return;
  if (keysDown.has(code)) return; // ignore repeat
  keysDown.add(code);

  switch (code) {
    case 'ArrowLeft':
      game.moveDir = -1;
      game.moveHeld = true;
      game.dasTimer = 0;
      game.arrTimer = 0;
      tryMove(-1);
      break;
    case 'ArrowRight':
      game.moveDir = 1;
      game.moveHeld = true;
      game.dasTimer = 0;
      game.arrTimer = 0;
      tryMove(1);
      break;
    case 'ArrowDown':
      game.softDropActive = true;
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate(1);
      break;
    case 'KeyZ':
      tryRotate(-1);
      break;
    case 'Space':
      hardDrop();
      break;
    case 'KeyC':
    case 'ShiftLeft':
    case 'ShiftRight':
      holdPiece();
      break;
  }
}

function handleKeyUp(e) {
  const code = e.code;
  keysDown.delete(code);

  if (code === 'ArrowLeft' && game.moveDir === -1) {
    game.moveHeld = false;
    game.moveDir = 0;
  }
  if (code === 'ArrowRight' && game.moveDir === 1) {
    game.moveHeld = false;
    game.moveDir = 0;
  }
  if (code === 'ArrowDown') {
    game.softDropActive = false;
  }
}

window.addEventListener('keydown', handleKeyDown);
window.addEventListener('keyup', handleKeyUp);

// Touch controls
const touchButtons = document.querySelectorAll('.tbtn');
touchButtons.forEach(btn => {
  const action = btn.dataset.action;
  let holdTimer = null;
  let repeatTimer = null;

  const startAction = (e) => {
    e.preventDefault();
    initAudio();
    if (game.state === 'start' || game.state === 'gameover') {
      if (action === 'pause') return;
      startGame();
      return;
    }
    if (game.state === 'paused') {
      if (action === 'pause') resumeGame();
      return;
    }
    if (game.state !== 'playing') return;

    switch (action) {
      case 'left':
        game.moveDir = -1;
        game.moveHeld = true;
        game.dasTimer = 0;
        game.arrTimer = 0;
        tryMove(-1);
        break;
      case 'right':
        game.moveDir = 1;
        game.moveHeld = true;
        game.dasTimer = 0;
        game.arrTimer = 0;
        tryMove(1);
        break;
      case 'cw':
        tryRotate(1);
        break;
      case 'ccw':
        tryRotate(-1);
        break;
      case 'soft':
        game.softDropActive = true;
        break;
      case 'hard':
        hardDrop();
        break;
      case 'hold':
        holdPiece();
        break;
      case 'pause':
        pauseGame();
        break;
    }
  };

  const endAction = (e) => {
    e.preventDefault();
    if (action === 'left' && game.moveDir === -1) {
      game.moveHeld = false;
      game.moveDir = 0;
    }
    if (action === 'right' && game.moveDir === 1) {
      game.moveHeld = false;
      game.moveDir = 0;
    }
    if (action === 'soft') {
      game.softDropActive = false;
    }
  };

  btn.addEventListener('pointerdown', startAction);
  btn.addEventListener('pointerup', endAction);
  btn.addEventListener('pointercancel', endAction);
  btn.addEventListener('pointerleave', endAction);
  btn.addEventListener('contextmenu', e => e.preventDefault());
});

// Prevent scrolling / touch gestures on canvas
canvas.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
canvas.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

// Buttons
document.getElementById('btn-start').addEventListener('click', () => startGame());
document.getElementById('btn-resume').addEventListener('click', () => resumeGame());
document.getElementById('btn-restart').addEventListener('click', () => startGame());
document.getElementById('btn-restart-pause').addEventListener('click', () => startGame());

/* ============================================================
   RESIZE
   ============================================================ */
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (composer) {
    composer.setSize(w, h);
    if (bloomPass) bloomPass.setSize(w, h);
  }

  const aspect = w / h;
  const touch = document.getElementById('touch-controls');
  const touchVisible = touch && getComputedStyle(touch).display !== 'none';
  let topReserve = aspect < 0.8 ? 168 : 36;
  let bottomReserve = touchVisible ? Math.min(168, h * 0.28) : 28;
  if (w <= 560 && h > w) {
    // Portrait phone: the HUD sits in a band across the top. Measure it so the
    // well always starts below the HUD panels.
    let hudBottom = 0;
    for (const panel of document.querySelectorAll('#hud .hud-panel')) {
      const rect = panel.getBoundingClientRect();
      if (rect.height > 0) hudBottom = Math.max(hudBottom, rect.bottom);
    }
    topReserve = hudBottom > 0 ? hudBottom + 16 : topReserve;
    if (touchVisible) {
      const tr = touch.getBoundingClientRect();
      if (tr.height > 0) bottomReserve = Math.max(bottomReserve, h - tr.top + 12);
    }
  }
  const usable = Math.max(0.42, (h - topReserve - bottomReserve) / h);

  const targetHeight = WELL_H + 2.4;
  const targetWidth = WELL_W + (aspect < 0.8 ? 4.6 : 2.2);
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const distForHeight = (targetHeight / usable) / (2 * Math.tan(vFov / 2));
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const distForWidth = targetWidth / (2 * Math.tan(hFov / 2));
  const dist = Math.max(distForHeight, distForWidth) * 1.04;

  const yaw = aspect < 0.85 ? 0.10 : 0.20;
  const pitch = 0.06;
  CAM_TARGET.set(0, WELL_H / 2, 0);
  CAM_BASE.set(
    Math.sin(yaw) * dist,
    WELL_H / 2 + Math.sin(pitch) * dist,
    Math.cos(yaw) * Math.cos(pitch) * dist
  );

  // Shift the well upward when touch controls occupy the bottom.
  const visibleHeight = 2 * dist * Math.tan(vFov / 2);
  const shiftPx = (bottomReserve - topReserve) / 2;
  CAM_TARGET.y -= (shiftPx / h) * visibleHeight;

  if (game.shakeTime <= 0) {
    camera.position.copy(CAM_BASE);
    camera.lookAt(CAM_TARGET);
  }
}

window.addEventListener('resize', onResize);
onResize();

/* ============================================================
   MAIN LOOP
   ============================================================ */
let lastTime = performance.now();
let elapsed = 0;

function update(dt) {
  // Background particles drift
  const pos = bgParticles.positions;
  for (let i = 0; i < bgParticles.count; i++) {
    pos[i * 3 + 1] += dt * 0.35;
    if (pos[i * 3 + 1] > 42) {
      pos[i * 3 + 1] = -6;
      pos[i * 3] = (Math.random() - 0.5) * 70;
      pos[i * 3 + 2] = -Math.random() * 45 - 5;
    }
  }
  bgParticles.points.geometry.attributes.position.needsUpdate = true;
  bgParticles.points.rotation.y += dt * 0.01;

  // Subtle well glow pulse
  const pulse = 0.25 + Math.sin(elapsed * 1.5) * 0.08;
  glowPlaneMat.opacity = pulse;
  rimLight.intensity = 2.0 + Math.sin(elapsed * 2.0) * 0.4;

  if (game.state === 'playing' && game.active) {
    // DAS / ARR horizontal movement
    if (game.moveHeld && game.moveDir !== 0) {
      game.dasTimer += dt;
      if (game.dasTimer >= game.dasDelay) {
        game.arrTimer += dt;
        while (game.arrTimer >= game.arrInterval) {
          game.arrTimer -= game.arrInterval;
          if (!tryMove(game.moveDir)) break;
        }
      }
    }

    // Soft drop
    if (game.softDropActive) {
      const softInterval = Math.min(0.05, game.gravity * 0.25);
      game.dropTimer += dt * (game.gravity / softInterval);
      // Simpler: accumulate and step
    }

    // Gravity
    game.dropTimer += dt;
    const dropInterval = game.softDropActive ? Math.min(0.05, game.gravity) : game.gravity;
    while (game.dropTimer >= dropInterval) {
      game.dropTimer -= dropInterval;
      if (isValidPosition(game.active, 0, -1)) {
        game.active.y -= 1;
        if (game.softDropActive) {
          game.score += 1;
          updateHUD();
        }
        rebuildActiveMeshes();
        rebuildGhostMeshes();
        game.lockTimer = 0;
      } else {
        // Resting on surface: start lock timer
        break;
      }
    }

    // Lock delay
    if (!isValidPosition(game.active, 0, -1)) {
      game.lockTimer += dt;
      if (game.lockTimer >= game.lockDelay) {
        lockPiece();
      }
    } else {
      game.lockTimer = 0;
    }
  }

  updateEffects(dt);
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;
  elapsed += dt;

  update(dt);
  updateWellTopClipPlane();

  if (composer) {
    composer.render();
  } else {
    renderer.render(scene, camera);
  }
}

/* ============================================================
   INIT
   ============================================================ */
loadBest();
updateHUD();
game.board = createEmptyBoard();
game.state = 'start';
showOverlay(overlayStart);

// Initialize previews with placeholder
updateHoldPreview();
updateNextPreview();

requestAnimationFrame(animate);
