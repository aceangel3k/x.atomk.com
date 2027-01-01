import * as THREE from '../vendor/three.module.js?v=19';
import { createMech3D } from './mech3d.js?v=19';
import { WORLD_GEOM, createAeroWorld, supportAt } from './city3d.js?v=19';
  import { createLook } from './look.js?v=19';
import { createPilotSheets, setPilotFrame } from './pilotSprite.js?v=19';
import { updateBotAI } from './botAI.js?v=19';
import { sfx } from './sfx.js?v=19';
import { createWeapons } from './weapons.js?v=19';

const FIXED_DT = 1 / 60;
const GRAV_MECH = -30.0;
const GRAV_PILOT = -22.0;
const HOLD_FRAMES = 48;
const BAY_COOLDOWN = 12.0;
const O2_MAX = 14.0;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;

function makeFighter(id, x, facing, isBot) {
  return {
    id,
    isBot,
    x,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    facing, // +1 right (+X), -1 left (-X)
    yaw: facing > 0 ? Math.PI * 0.44 : -Math.PI * 0.44,
    mode: 'mech', // 'mech' | 'pilot'
    layer: 'front', // 'front' | 'gantry'
    stocks: 3,
    percent: 0,
    scuffs: 0,
    o2: O2_MAX,
    inPod: false,
    onLadder: false,
    grounded: true,
    jumpsLeft: 2,
    invuln: 0.6,
    hitstun: 0,
    shielding: false,
    shieldHp: 100,
    attackType: null,
    attackTimer: 0,
    attackDur: 0,
    attackHitDone: false,
    comboStep: 0,
    comboWindow: 0,
    holdFrames: 0,
    animTime: 0,
    pilotRunTime: 0,
    flashTimer: 0,
    splatTimer: 0,
    ejecting: false,
    dropLock: 0,
    podLandingPending: false,
    weapon: null,
    ammo: 0,
    weaponCd: 0,
    o2Flash: 0,
    stun: 0,
    pilotWeaponGuard: 0,
    ai: null,
  };
}

export function createGame3D(canvas3d, hudCanvas) {
  const hud = hudCanvas.getContext('2d');

  // --- THREE.JS SCENE & RENDERER ---
  const renderer = new THREE.WebGLRenderer({ canvas: canvas3d, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xa6e4fc, 38, 95);

  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.2, 160);
  camera.position.set(0, 3.6, 16.5);

  // Crisp anime studio lighting (warm sun key + cool sky hemi + cyan rim!)
  const hemi = new THREE.HemisphereLight(0xeefaff, 0x3b8678, 0.90);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.45);
  keyLight.position.set(12, 18, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 70;
  keyLight.shadow.camera.left = -16;
  keyLight.shadow.camera.right = 16;
  keyLight.shadow.camera.top = 14;
  keyLight.shadow.camera.bottom = -10;
  keyLight.shadow.bias = -0.0006;
  keyLight.shadow.normalBias = 0.03;
  keyLight.shadow.radius = 2.5;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const rimLight = new THREE.DirectionalLight(0x5ef6ff, 0.95);
  rimLight.position.set(-10, 6, -10);
  scene.add(rimLight);

  // Frutiger Aero Utopia City & Deck 07 Stage
  const world = createAeroWorld(scene);

  // 3D Hard-Surface Anime Mechs (P1, Bot, Spare)
  const mechP1 = createMech3D('p1');
  const mechP2 = createMech3D('p2');
  const mechSpare = createMech3D('spare', { darkEyes: true });
  mechSpare.root.position.set(WORLD_GEOM.bay.x, WORLD_GEOM.bay.y, WORLD_GEOM.bay.z);
  mechSpare.root.scale.setScalar(0.84);
  mechSpare.root.rotation.y = 0.14;
  scene.add(mechP1.root, mechP2.root, mechSpare.root);

  // Bubble Shields for Mechs
  const shieldGeo = new THREE.SphereGeometry(2.2, 20, 16);
  const shieldP1 = new THREE.Mesh(shieldGeo, new THREE.MeshBasicMaterial({ color: 0x6ef6ff, transparent: true, opacity: 0.28, wireframe: false }));
  const shieldP2 = new THREE.Mesh(shieldGeo, new THREE.MeshBasicMaterial({ color: 0xffd04a, transparent: true, opacity: 0.28, wireframe: false }));
  shieldP1.visible = false;
  shieldP2.visible = false;
  scene.add(shieldP1, shieldP2);

  // Tiny ~14px Chibi Manga Pilot Sprites billboarded in 3D + Bubble Pods!
  const pilotSheets = createPilotSheets();

  function makePilotNode(id) {
    const grp = new THREE.Group();
    const tex = pilotSheets[id];
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.05, depthTest: false, depthWrite: false }));
    spr.scale.set(1.65, 1.65, 1); spr.renderOrder = 40;
    spr.position.y = 0.80;
    const pod = new THREE.Mesh(
      new THREE.SphereGeometry(0.68, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0x8ef8ff, metalness: 0.15, roughness: 0.08, transparent: true, opacity: 0.22 })
    );
    pod.position.y = 0.48;
    pod.visible = false;
    grp.add(spr, pod);
    grp.visible = false;
    scene.add(grp);
    return { grp, spr, pod, tex };
  }
  const pilotNodeP1 = makePilotNode('p1');
  const pilotNodeP2 = makePilotNode('p2');
  const weapons = createWeapons({
    scene, WORLD_GEOM, spawnParticles, spawnMangaSfx, spawnShockwave, sfx, scuffPilot, calcKnockback,
  });

  const wreckMechs = {};
  // ===== v5: ejection seat rigs + KO wrecks with blown hatch =====
  function makeSeatRig(id) {
    const grp = new THREE.Group();
    const shell = new THREE.MeshStandardMaterial({ color: 0x4a5564, roughness: 0.42, metalness: 0.45 });
    const shellLite = new THREE.MeshStandardMaterial({ color: 0xc9d3de, roughness: 0.38, metalness: 0.3 });
    const trim = new THREE.MeshStandardMaterial({ color: id === 'p1' ? 0x36f0e4 : 0xd84048, roughness: 0.4 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x232a34, roughness: 0.5, metalness: 0.5 });

    // Sculpted bucket: rounded pan, curved back, headrest
    const pan = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), shellLite);
    pan.scale.set(1.15, 0.28, 0.95);
    pan.position.set(0, 0.02, 0.04);
    const back = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), shell);
    back.scale.set(0.95, 1.35, 0.28);
    back.position.set(0, 0.72, -0.34);
    const headrest = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), trim);
    headrest.scale.set(1.15, 0.7, 0.55);
    headrest.position.set(0, 1.32, -0.30);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 8, 18, Math.PI), shellLite);
    lip.rotation.x = Math.PI / 2;
    lip.position.set(0, 0.08, 0.18);

    // Side rails / bolsters
    const railGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.05, 8);
    const railL = new THREE.Mesh(railGeo, trim);
    railL.position.set(-0.58, 0.62, -0.12);
    const railR = railL.clone(); railR.position.x = 0.58;
    const bolsterL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), shellLite);
    bolsterL.scale.set(0.7, 2.4, 0.9);
    bolsterL.position.set(-0.52, 0.55, -0.08);
    const bolsterR = bolsterL.clone(); bolsterR.position.x = 0.52;
    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.42, 4, 8), trim);
    armL.rotation.x = Math.PI / 2;
    armL.position.set(-0.56, 0.32, 0.12);
    const armR = armL.clone(); armR.position.x = 0.56;

    // Rocket pack under the seat: tank + twin nozzles + flame
    const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.38, 12), dark);
    pack.position.set(0, -0.28, -0.02);
    const nozzleL = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.2, 10), shell);
    nozzleL.position.set(-0.12, -0.52, 0);
    const nozzleR = nozzleL.clone(); nozzleR.position.x = 0.12;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.7, 12), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.95 }));
    flame.rotation.x = Math.PI;
    flame.position.set(0, -1.25, 0);
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.7, 8), new THREE.MeshBasicMaterial({ color: 0xfff4c8 }));
    core.rotation.x = Math.PI;
    core.position.set(0, -0.85, 0);
    grp.add(pan, back, headrest, lip, railL, railR, bolsterL, bolsterR, armL, armR, pack, nozzleL, nozzleR, flame, core);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.25, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshBasicMaterial({ color: id === 'p1' ? 0x9ff8ff : 0xffc2a8, transparent: true, opacity: 0.42, side: THREE.DoubleSide }));
    canopy.position.set(0, 1.45, 0);
    const chuteLines = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const ln = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.0, 4), new THREE.MeshBasicMaterial({ color: 0xf4fbff }));
      const a = (i / 4) * Math.PI * 2 + 0.4;
      ln.position.set(Math.cos(a) * 0.42, 0.8, Math.sin(a) * 0.42);
      ln.rotation.z = Math.cos(a) * 0.55;
      ln.rotation.x = -Math.sin(a) * 0.55;
      chuteLines.add(ln);
    }
    grp.add(canopy, chuteLines);
    grp.visible = false;
    scene.add(grp);
    return { grp, flame, core, canopy, chuteLines };
  }
  const seatRigs = { p1: makeSeatRig('p1'), p2: makeSeatRig('p2') };
  for (const id of ['p1', 'p2']) {
    const w = createMech3D(id);
    w.root.visible = false;
    scene.add(w.root);
    wreckMechs[id] = w;
  }
  const hatchBits = [];
  function hideEjectionFx(e) {
    seatRigs[e.id].grp.visible = false;
    wreckMechs[e.id].root.visible = false;
  }

  // 3D Projectiles, Particles & Shockwave Rings
  const fxGroup = new THREE.Group();
  scene.add(fxGroup);
  const missileGeo = new THREE.CapsuleGeometry(0.11, 0.42, 4, 8);
  missileGeo.rotateZ(Math.PI / 2);
  const partGeo = new THREE.OctahedronGeometry(0.12, 0);

  // Game State
  let time = 0;
  let hitstop = 0;
  let slowMo = 0;
  let inkFlash = 0;
  let shake = 0;
  let winner = null;
  let closeUpMode = false;

  let fighters = [
    makeFighter('p1', -5.2, 1, false),
    makeFighter('p2',  5.2, -1, true),
  ];

  let bay = {
    state: 'ready',
    cooldown: 0,
    refillProgress: 1,
    holderId: null,
    holdProgress: 0,
  };

  let cutIn = null;
  let wake = null;
  const ejections = [];
  let projectiles = [];
  let particles = [];
  let shockwaves = [];
  let mangaOverlays = [];
  let stats = { kos: 0, splats: 0, bayClaims: 0 };

  // Dynamic Smash Camera state
  const camPos = new THREE.Vector3(0, 3.4, 15.8);
  const camLook = new THREE.Vector3(0, 2.2, 0);

  const CAM_MIN = 4.5;
  const CAM_MAX = 78;
  const cameraSprings = Array.from({ length: 6 }, () => ({ value: 0, velocity: 0 }));
  const spareSpring = { value: 0, velocity: 0 };
  const punchSpring = { value: 0, velocity: 0 };
  let cameraSnap = true;
  let cameraPilot = false;
  let punchHold = 0;
  let punchAmp = 0;
  const touchQuery = window.matchMedia('(max-width: 780px), (hover: none) and (pointer: coarse)');
  const isTouchLayout = () => touchQuery.matches;
  const mobileRender = (navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) < 820) || window.innerWidth < 700;
  const safeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  let viewportW = 960, viewportH = 540;
  let resizeKey = '';

  function smoothRange(a, b, x) {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function fovForAspect(aspect) {
    if (aspect >= 16 / 9) return 36;
    const base = Math.tan(THREE.MathUtils.degToRad(18));
    const factor = Math.pow((16 / 9) / Math.max(0.35, aspect), 0.48);
    return Math.min(66, THREE.MathUtils.radToDeg(2 * Math.atan(base * factor)));
  }
  function springStep(sp, target, omega, dt) {
    if (!(dt > 0)) return;
    const delta = sp.value - target;
    const temp = sp.velocity + omega * delta;
    const decay = Math.exp(-omega * dt);
    sp.value = target + (delta + temp * dt) * decay;
    sp.velocity = (sp.velocity - omega * temp * dt) * decay;
  }
  function boundsOf(list) {
    return {
      left: Math.min(...list.map(q => q.left)),
      right: Math.max(...list.map(q => q.right)),
      bottom: Math.min(...list.map(q => q.bottom)),
      top: Math.max(...list.map(q => q.top)),
    };
  }
  function punchCamera(amount) {
    punchAmp = punchHold > 0 ? Math.max(punchAmp, amount) : amount;
    punchHold = 0.12;
  }
  function resetCamera() {
    cameraSnap = true;
    punchHold = 0;
    punchAmp = 0;
    punchSpring.value = punchSpring.velocity = 0;
  }

  function updateSafeArea() {
    const probe = document.getElementById('safeArea');
    if (!probe) return;
    const cs = getComputedStyle(probe);
    safeInsets.top = parseFloat(cs.paddingTop) || 0;
    safeInsets.right = parseFloat(cs.paddingRight) || 0;
    safeInsets.bottom = parseFloat(cs.paddingBottom) || 0;
    safeInsets.left = parseFloat(cs.paddingLeft) || 0;
  }
  function getHudLayout() {
    const W = hudCanvas.width, H = hudCanvas.height;
    const ratio = W / Math.max(1, viewportW);
    const w = viewportW, h = viewportH;
    const touch = isTouchLayout();
    let cssScale;
    if (touch) {
      cssScale = clamp((w - safeInsets.left - safeInsets.right - 20) / 300, 0.8, 1.3);
      if (w > h) cssScale = Math.min(cssScale, 1.15);
    } else {
      cssScale = clamp(Math.min(w / 480, h / 270), 1, 2.35);
    }
    const s = cssScale * ratio;
    const cards = [0, 1].map(idx => {
      const cw = 118 * s, ch = 34 * s;
      const x = idx === 0
        ? safeInsets.left * ratio + 10 * s
        : W - safeInsets.right * ratio - cw - 10 * s;
      const y = touch
        ? safeInsets.top * ratio + 9 * s
        : H - safeInsets.bottom * ratio - ch - 10 * s;
      return { x, y, cw, ch };
    });
    return { s, ratio, touch, cards };
  }
  function syncHudChrome() {
    const l = getHudLayout();
    const bottom = (l.cards[0].y + l.cards[0].ch) / l.ratio;
    const value = Math.ceil(bottom + 8) + 'px';
    if (document.documentElement.style.getPropertyValue('--touch-toolbar-top') !== value) {
      document.documentElement.style.setProperty('--touch-toolbar-top', value);
    }
  }

  // Input state
  const keys = {
    left: false, right: false, up: false, down: false,
    jump: false, attack: false, special: false, shield: false, interact: false,
  };
  const prevKeys = { ...keys };
  let scriptedInput = null;

  function clearFx() {
    while (fxGroup.children.length > 0) fxGroup.remove(fxGroup.children[0]);
    projectiles = [];
    particles = [];
    shockwaves = [];
    mangaOverlays = [];
  }

  function reset() {
    resetCamera();
    time = 0;
    hitstop = 0;
    slowMo = 0;
    inkFlash = 0;
    shake = 0;
    winner = null;
    closeUpMode = false;
    fighters = [
      makeFighter('p1', -5.2, 1, false),
      makeFighter('p2',  5.2, -1, true),
    ];
    bay = { state: 'ready', cooldown: 0, refillProgress: 1, holderId: null, holdProgress: 0 };
    cutIn = null;
    wake = null;
    for (const e of ejections) hideEjectionFx(e);
    ejections.length = 0;
    for (const ff of fighters) ff.ejecting = false;
    clearFx();
    world.clearWrecks();
    stats = { kos: 0, splats: 0, bayClaims: 0 };
    if (weapons) weapons.reset();
  }

  function spawnParticles(x, y, z, colorHex, count = 12, speed = 7.5) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(partGeo, mat);
      m.position.set(x, y, z);
      fxGroup.add(m);
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.8);
      particles.push({
        mesh: m,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s + 2.0,
        vz: (Math.random() - 0.5) * 3.5,
        life: 0.25 + Math.random() * 0.35,
      });
    }
  }

  function spawnShockwave(x, y, z, colorHex = 0x48f8e8) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.72, 28),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y + 0.1, z);
    fxGroup.add(m);
    shockwaves.push({ mesh: m, life: 0.45, maxLife: 0.45 });
  }

  function spawnMangaSfx(text, wx, wy, wz, color = '#161b26', dur = 0.55) {
    mangaOverlays.push({ text, wx, wy, wz, color, life: dur, maxLife: dur, rot: (Math.random() - 0.5) * 0.22 });
  }

  function calcKnockback(percent, dmg, weight, kbg, bkb) {
    const raw = (((percent / 10 + (percent * dmg) / 20) * (200 / (weight + 100)) * 1.4 + 18) * kbg + bkb);
    return raw * 0.115;
  }

  function applyMechHit(attacker, target, dmg, kbg, bkb, angleDeg, isHeavy = false) {
    if (target.invuln > 0) return;
    if (target.shielding && target.shieldHp > 12) {
      target.shieldHp = Math.max(0, target.shieldHp - dmg * 2.4);
      target.vx += attacker.facing * 2.8;
      spawnParticles(target.x, target.y + 1.8, target.z, 0x6ef6ff, 8, 5);
      sfx.hit();
      return;
    }

    target.percent = Math.min(999, Math.round(target.percent + dmg));
    const kb = calcKnockback(target.percent, dmg, 100, kbg, bkb);
    const rad = (angleDeg * Math.PI) / 180;
    const dir = target.x >= attacker.x ? 1 : -1;
    target.vx = Math.cos(rad) * kb * dir;
    target.vy = Math.sin(rad) * kb;
    target.grounded = false;
    target.hitstun = clamp(0.15 + kb / 34, 0.15, 0.72);
    target.flashTimer = 0.12;
    target.attackType = null;
    target.attackTimer = 0;

    hitstop = isHeavy ? 0.085 : 0.04;
    shake = Math.max(shake, isHeavy ? 0.42 : 0.18);
    if (isHeavy || dmg >= 14) punchCamera(0.05);
    if (isHeavy) {
      inkFlash = 0.07;
      spawnMangaSfx(target.percent > 80 ? 'ドン!!' : 'バキッ!', (attacker.x + target.x) / 2, target.y + 2.4, 0.6, '#161b26', 0.52);
      sfx.smash();
    } else {
      sfx.hit();
    }
    spawnParticles(target.x, target.y + 1.8, 0.3, isHeavy ? 0xffcf38 : 0x6ef6ff, isHeavy ? 18 : 10, isHeavy ? 11 : 6.5);
  }

  // Shared rules for both fighters.
  function canHitPilot(attacker, target) {
    return attacker.splatTimer <= 0 && !attacker.ejecting &&
      target.mode === 'pilot' && target.layer === attacker.layer &&
      target.splatTimer <= 0 && target.invuln <= 0 &&
      !target.ejecting && !target.inPod;
  }

  // Melee reaches down to a pilot's feet. Shared by P1 and P2.
  const pilotMelee = {
    jab1:     { start: 0.26, end: 0.66, reach: 3.30, below: 1.35, above: 2.20 },
    jab2:     { start: 0.30, end: 0.70, reach: 3.45, below: 1.35, above: 2.20 },
    jab3:     { start: 0.34, end: 0.72, reach: 3.65, below: 1.35, above: 2.30 },
    smash:    { start: 0.40, end: 0.76, reach: 3.95, below: 1.35, above: 2.50 },
    uppercut: { start: 0.12, end: 0.74, reach: 3.05, below: 1.20, above: 3.60 },
    airPunch: { start: 0.15, end: 0.90, reach: 3.30, below: 2.80, above: 1.50 },
    airKick:  { start: 0.15, end: 0.90, reach: 3.50, below: 2.80, above: 1.50 },
  };

  function tryMeleePilot(attacker, target, prog) {
    const box = pilotMelee[attacker.attackType];
    if (!box || prog <= box.start || prog >= box.end || !canHitPilot(attacker, target)) return false;
    const forward = (target.x - attacker.x) * attacker.facing;
    if (forward < -0.1 || forward > box.reach) return false;
    const baseY = attacker.attackType === 'uppercut' && attacker.attackStartY !== undefined
      ? Math.min(attacker.y, attacker.attackStartY) : attacker.y;
    const dy = target.y - baseY;
    if (dy < -box.below || dy > box.above) return false;
    scuffPilot(attacker, target);
    return true;
  }

  // One contact rule for P1 and P2, independent of who controls either fighter.
  const MECH_CONTACT = { halfWidth: 1.05, height: 1.10 };
  function applyPassiveMechContact(mech, pilot, prevMech, prevPilot) {
    if (mech.mode !== 'mech' || !canHitPilot(mech, pilot)) return false;
    let touched = false;
    const continuous = prevMech.mode === mech.mode && prevPilot.mode === pilot.mode &&
      prevPilot.layer === pilot.layer && prevMech.layer === mech.layer &&
      Math.abs(mech.x - prevMech.x) < 3 && Math.abs(pilot.x - prevPilot.x) < 3;
    const points = [1];
    if (continuous) {
      const d0 = prevPilot.x - prevMech.x;
      const d1 = pilot.x - mech.x;
      points.push(0);
      if (Math.abs(d1 - d0) > 1e-8) points.push(clamp(-d0 / (d1 - d0), 0, 1));
    }
    for (const u of points) {
      const mx = continuous ? lerp(prevMech.x, mech.x, u) : mech.x;
      const my = continuous ? lerp(prevMech.y, mech.y, u) : mech.y;
      const px = continuous ? lerp(prevPilot.x, pilot.x, u) : pilot.x;
      const py = continuous ? lerp(prevPilot.y, pilot.y, u) : pilot.y;
      if (Math.abs(px - mx) < MECH_CONTACT.halfWidth && Math.abs(py - my) < MECH_CONTACT.height) {
        touched = true;
        break;
      }
    }
    if (!touched && continuous) {
      const dx = Math.abs(pilot.x - mech.x);
      touched = dx < MECH_CONTACT.halfWidth && prevMech.y >= mech.y &&
        prevMech.y > pilot.y && mech.y <= pilot.y + MECH_CONTACT.height &&
        prevMech.y - pilot.y < 4.0 && mech.y >= pilot.y - MECH_CONTACT.height;
    }
    if (!touched || !scuffPilot(mech, pilot)) return false;
    spawnShockwave(pilot.x, pilot.y, pilot.z);
    return true;
  }

  function scuffPilot(attacker, target) {
    if (target.mode !== 'pilot' || !canHitPilot(attacker, target)) return false;
    if (weapons && weapons.onScuff(target)) return false;
    target.scuffs += 1;
    target.onLadder = false;
    target.hitstun = 0.3;
    target.attackType = null;
    target.attackTimer = 0;
    target.holdFrames = 0;
    if (bay.holderId === target.id) {
      bay.holderId = null;
      bay.holdProgress = 0;
    }
    target.inPod = false;
    target.flashTimer = 0.18;
    target.invuln = 0.45;
    target.vx = (target.x >= attacker.x ? 1 : -1) * 6.5;
    target.vy = 6.8;
    target.grounded = false;
    shake = Math.max(shake, 0.25);
    punchCamera(0.035);
    spawnParticles(target.x, target.y + 0.5, target.z, 0xe04828, 12, 6);
    spawnMangaSfx('スカッ!', target.x, target.y + 1.2, target.z, '#c8401f', 0.45);
    sfx.scuff();

    if (target.scuffs >= 2) splatPilot(target);
    return true;
  }

  function splatPilot(f) {
    if (f.splatTimer > 0) return;
    stats.splats += 1;
    punchCamera(0.065);
    f.stocks = Math.max(0, f.stocks - 1);
    f.splatTimer = 0.85;
    f.holdFrames = 0;
    if (bay.holderId === f.id) {
      bay.holderId = null;
      bay.holdProgress = 0;
    }
    inkFlash = 0.08;
    shake = 0.45;
    spawnParticles(f.x, f.y + 0.5, f.z, 0xff4028, 20, 9);
    spawnMangaSfx('ドン!!', f.x, f.y + 1.4, f.z, '#c8401f', 0.65);
    sfx.splat();
    if (f.stocks <= 0) winner = f.id === 'p1' ? 'p2' : 'p1';
  }

  function ejectMech(f) {
    // Crossing blast zone in MECH does NOT lose a stock! POP -> Eject bubble pod!
    stats.kos += 1;
    punchCamera(0.075);
    slowMo = 0.35;
    inkFlash = 0.10;
    shake = 0.55;
    sfx.pop();
    spawnMangaSfx('ドン!!', clamp(f.x, -8, 8), clamp(f.y, 1, 7), 0.5, '#161b26', 0.72);
    spawnParticles(clamp(f.x, -9, 9), clamp(f.y, 0, 8), 0, 0x6ef6ff, 26, 12);
    world.addWreck(f.x, f.id === 'p1' ? 0xeef4f8 : 0x38404e);

    const koX = f.x, koY = f.y;
    f.mode = 'pilot';
    f.layer = 'front';
    f.inPod = true;
    f.onLadder = false;
    // If the KO happened offscreen, start at the nearest screen edge
    const halfW = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z * camera.aspect;
    const viewL = camera.position.x - halfW + 1.2, viewR = camera.position.x + halfW - 1.2;
    const sx = clamp(koX, viewL, viewR);
    const sy = clamp(koY, 0.2, 6.2);
    f.x = sx;
    f.y = sy + 1.6;
    ejections.push({ id: f.id, t: 0, sx, sy, tx: f.id === 'p1' ? -2.2 : 2.2, smokeT: 0, hatchShot: false, separated: false,
      facing: f.facing, koX, koY });
    f.z = 0;
    f.vx = 0;
    f.vy = 0;
    f.ejecting = true;
    f.percent = 0;
    f.scuffs = 0;
    f.o2 = O2_MAX;
    f.invuln = 1.6;
    f.hitstun = 0;
    f.attackType = null;
    f.attackTimer = 0;
    f.holdFrames = 0;
    f.grounded = false;
  }

  function respawnMechAfterSplat(f) {
    f.mode = 'mech';
    f.layer = 'front';
    f.inPod = false;
    f.onLadder = false;
    f.x = f.id === 'p1' ? -2.4 : 2.4;
    f.y = 6.2;
    f.z = 0;
    f.vx = 0;
    f.vy = 0;
    f.percent = 0;
    f.scuffs = 0;
    f.o2 = O2_MAX;
    f.invuln = 1.6;
    f.hitstun = 0;
    f.jumpsLeft = 2;
    f.grounded = false;
    f.shieldHp = 100;
  }

  const WAKE_DUR = 1.2;
  function startWake(f) {
    bay.holderId = null;
    bay.holdProgress = 0;
    f.holdFrames = 0;
    wake = { fighterId: f.id, t: 0, sparkT: 0, steamT: 0, pulsed: false, locked: false, ignited: false };
    mechSpare.setPaletteBlend(f.id, 0);
    sfx.pop();
  }

  function updateWake(dt) {
    wake.t += dt;
    const p = clamp(wake.t / WAKE_DUR, 0, 1);
    const bx = WORLD_GEOM.bay.x, by = WORLD_GEOM.bay.y, bz = WORLD_GEOM.bay.z;
    const col = wake.fighterId === 'p1' ? 0x42fff2 : 0xff8a24;
    wake.sparkT -= dt;
    wake.steamT -= dt;
    if (p < 0.6 && wake.sparkT <= 0) {
      wake.sparkT = 0.06;
      spawnParticles(bx + (Math.random() - 0.5) * 1.6, by + 0.6 + Math.random() * 2.8, bz + 0.6, Math.random() < 0.5 ? col : 0xfff2c0, 3, 5.5);
    }
    if (p > 0.2 && p < 0.75 && wake.steamT <= 0) {
      wake.steamT = 0.07;
      spawnParticles(bx - 0.7, by + 2.4, bz - 0.3, 0xe8f2f6, 2, 2.2);
      spawnParticles(bx + 0.7, by + 2.4, bz - 0.3, 0xe8f2f6, 2, 2.2);
    }
    if (!wake.pulsed && p > 0.12) {
      wake.pulsed = true;
      spawnShockwave(bx, by, bz + 0.4, col);
    }
    if (!wake.locked && p > 0.62) {
      wake.locked = true;
      spawnParticles(bx, by + 1.8, bz + 0.5, 0xffffff, 18, 7);
      spawnMangaSfx('ガシャン!', bx + 1.8, by + 3.6, bz + 0.5, '#161b26', 0.5);
      shake = Math.max(shake, 0.3);
    }
    if (!wake.ignited && p > 0.8) {
      wake.ignited = true;
      spawnShockwave(bx, by, bz + 0.4, col);
      sfx.cutIn();
    }
    if (wake.t >= WAKE_DUR) {
      const f = fighters.find(x => x.id === wake.fighterId);
      wake = null;
      if (f) startBayCutIn(f);
    }
  }

  function startBayCutIn(f) {
    stats.bayClaims += 1;
    bay.state = 'cooldown';
    bay.cooldown = BAY_COOLDOWN;
    bay.refillProgress = 0;
    bay.holderId = null;
    bay.holdProgress = 0;
    f.holdFrames = 0;
    cutIn = { fighterId: f.id, timer: 0, dur: 0.68 };
    sfx.cutIn();
  }

  function finishBayCutIn(f) {
    f.mode = 'mech';
    f.layer = 'front';
    f.inPod = false;
    f.onLadder = false;
    f.x = 0;
    f.y = 0;
    f.z = 0;
    f.vx = 0;
    f.vy = 0;
    f.percent = 0;
    f.scuffs = 0;
    f.o2 = O2_MAX;
    f.invuln = 1.1;
    f.grounded = true;
    f.jumpsLeft = 2;
    f.shieldHp = 100;

    shake = 0.62;
    inkFlash = 0.08;
    spawnShockwave(0, 0, 0, 0x38f8e8);
    spawnParticles(0, 0.8, 0, 0x6ef6ff, 28, 12);
    spawnMangaSfx('ドン!!', 0, 3.8, 0.5, '#161b26', 0.68);
    sfx.dropIn();

    const opp = fighters.find(o => o.id !== f.id);
    if (opp && opp.layer === 'front') {
      const dist = Math.hypot(opp.x - f.x, opp.y - f.y);
      if (dist < 6.2) {
        if (opp.mode === 'mech') applyMechHit(f, opp, 12, 0.72, 26, 48, true);
        else scuffPilot(f, opp);
      }
    }
  }

  function readP1Input() {
    if (scriptedInput) return scriptedInput;
    const inp = {
      left: keys.left, right: keys.right, up: keys.up, down: keys.down,
      jump: keys.jump, jumpPressed: keys.jump && !prevKeys.jump,
      attack: keys.attack, attackPressed: keys.attack && !prevKeys.attack,
      special: keys.special, specialPressed: keys.special && !prevKeys.special,
      shield: keys.shield, interact: keys.interact,
    };
    Object.assign(prevKeys, keys);
    return inp;
  }

  function updateFighter(f, opp, inp, dt) {
    f.animTime += dt;
    f.pilotRunTime += dt;
    f.invuln = Math.max(0, f.invuln - dt);
    f.flashTimer = Math.max(0, f.flashTimer - dt);
    f.dropLock = Math.max(0, f.dropLock - dt);
    f.comboWindow = Math.max(0, f.comboWindow - dt);
    if (f.comboWindow <= 0 && f.attackTimer <= 0) f.comboStep = 0;

    if (f.splatTimer > 0) {
      f.splatTimer -= dt;
      if (f.splatTimer <= 0 && !winner && f.stocks > 0) respawnMechAfterSplat(f);
      return;
    }

    if (f.hitstun > 0) f.hitstun -= dt;

    // CRITICAL FIX: +Z is forward on the 3D mech!
    // Rotating around +Y by +0.44*PI points +Z toward +X (RIGHT)!
    // Rotating around +Y by -0.44*PI points +Z toward -X (LEFT)!
    const targetYaw = f.facing > 0 ? Math.PI * 0.44 : -Math.PI * 0.44;
    f.yaw = lerp(f.yaw, targetYaw, clamp(dt * 18, 0, 1));

    // ===================== MECH PHASE =====================
    if (f.mode === 'mech') {
      if (f.stun > 0) {
        inp = { left: false, right: false, up: false, down: false, jump: false, jumpPressed: false, attack: false, attackPressed: false, special: false, specialPressed: false, shield: false, interact: false };
        f.vx *= Math.pow(0.02, dt);
        f.attackTimer = 0;
        f.attackType = null;
      }
      f.z = lerp(f.z, 0, clamp(dt * 10, 0, 1));
      f.shielding = inp.shield && f.grounded && f.attackTimer <= 0 && f.hitstun <= 0 && f.shieldHp > 8;
      if (f.shielding) f.shieldHp = Math.max(0, f.shieldHp - 22 * dt);
      else f.shieldHp = Math.min(100, f.shieldHp + 16 * dt);

      if (f.hitstun <= 0 && !f.shielding) {
        const moveSpd = f.attackTimer > 0 ? 2.6 : 7.4;
        const accel = f.grounded ? 56 : 30;
        if (inp.left) {
          f.vx = Math.max(-moveSpd, f.vx - accel * dt);
          if (f.attackTimer <= 0) f.facing = -1;
        } else if (inp.right) {
          f.vx = Math.min(moveSpd, f.vx + accel * dt);
          if (f.attackTimer <= 0) f.facing = 1;
        } else {
          const drag = f.grounded ? 44 : 10;
          if (Math.abs(f.vx) <= drag * dt) f.vx = 0;
          else f.vx -= Math.sign(f.vx) * drag * dt;
        }

        const wantsSweep = inp.down && inp.attackPressed && f.attackTimer <= 0;
        if (inp.down && !wantsSweep && f.grounded && f.y > 0.2) {
          f.dropLock = 0.22;
          f.grounded = false;
          f.y -= 0.15;
        }

        if (inp.jumpPressed && f.jumpsLeft > 0) {
          f.vy = f.jumpsLeft === 2 ? 13.6 : 12.2;
          f.grounded = false;
          f.jumpsLeft -= 1;
          spawnParticles(f.x, f.y + 0.3, 0, 0x58e8ff, 7, 5);
          sfx.jump();
        }

        if (f.attackTimer <= 0) {
          if (inp.attackPressed) {
            f.attackStartY = f.y;
            const holdingForward = (f.facing > 0 && inp.right) || (f.facing < 0 && inp.left);
            if (!f.grounded) {
              // AIR ATTACKS: Forward + J = Flying Side Kick, Neutral J = Diving Flying Punch!
              if (holdingForward) {
                f.attackType = 'airKick';
                f.attackDur = 0.48;
                f.attackTimer = f.attackDur;
                f.attackHitDone = false;
                f.vx = f.facing * Math.max(Math.abs(f.vx), 8.6);
                f.vy = Math.max(f.vy, 2.2);
                spawnParticles(f.x - f.facing * 0.7, f.y + 1.8, 0, 0x58f0ff, 10, 6);
              } else {
                f.attackType = 'airPunch';
                f.attackDur = 0.42;
                f.attackTimer = f.attackDur;
                f.attackHitDone = false;
                f.vx += f.facing * 3.8;
                f.vy = Math.min(f.vy, -1.6);
              }
            } else if (inp.down) {
              f.attackType = 'sweep';
              f.attackDur = 0.56;
              f.attackTimer = f.attackDur;
              f.attackHitDone = false;
            } else if (inp.up) {
              // W + J: Rising Overhead Uppercut!
              f.attackType = 'uppercut';
              f.attackDur = 0.46;
              f.attackTimer = f.attackDur;
              f.attackHitDone = false;
              f.vy = 5.4;
              f.grounded = false;
              f.vx += f.facing * 1.4;
            } else if ((inp.left || inp.right) && Math.abs(f.vx) > 4.2) {
              // Wound-up Haymaker Smash!
              f.attackType = 'smash';
              f.attackDur = 0.54;
              f.attackTimer = f.attackDur;
              f.attackHitDone = false;
              f.vx += f.facing * 2.8;
            } else {
              // 3-Hit Jab Combo: Lead Straight (jab1) -> Cross (jab2) -> Hook (jab3)!
              const step = f.comboWindow > 0 ? (f.comboStep % 3) + 1 : 1;
              f.comboStep = step;
              f.comboWindow = step === 3 ? 0 : 0.44;
              f.attackType = 'jab' + step;
              f.attackDur = step === 1 ? 0.24 : step === 2 ? 0.28 : 0.36;
              f.attackTimer = f.attackDur;
              f.attackHitDone = false;
              f.vx += f.facing * (step === 3 ? 2.2 : 1.0);
            }
          } else if (inp.specialPressed) {
            f.attackType = 'special';
            f.attackDur = 0.36;
            f.attackTimer = f.attackDur;
            f.attackHitDone = false;
            sfx.missile();
            const mMat = new THREE.MeshBasicMaterial({ color: f.id === 'p1' ? 0xff5a36 : 0x48f0c8 });
            for (const oy of [2.5, 3.05]) {
              const mesh = new THREE.Mesh(missileGeo, mMat);
              mesh.position.set(f.x + f.facing * 0.9, f.y + oy, 0);
              fxGroup.add(mesh);
              projectiles.push({
                ownerId: f.id,
                mesh,
                x: f.x + f.facing * 0.9,
                y: f.y + oy,
                vx: f.facing * 14.5,
                vy: oy > 2.8 ? 1.2 : -0.4,
                life: 1.15,
                pilotTarget: opp.mode === 'pilot' && opp.layer === 'front' &&
                  !opp.ejecting && !opp.inPod && opp.splatTimer <= 0 &&
                  (opp.x - f.x) * f.facing > 0 && Math.abs(opp.y - f.y) < 4.5,
              });
            }
          }
        }
      } else if (f.shielding) {
        f.vx *= Math.pow(0.05, dt);
      }

      if (f.attackTimer > 0) {
        f.attackTimer -= dt;
        const prog = 1 - f.attackTimer / f.attackDur;
        if (!f.attackHitDone && opp.mode === 'pilot') {
          f.attackHitDone = tryMeleePilot(f, opp, prog);
        }
        if (!f.attackHitDone) {
          if (f.attackType === 'jab1' && prog > 0.26 && prog < 0.66) {
            if (opp.mode === 'mech' && opp.layer === 'front') {
              const hx = f.x + f.facing * 1.55;
              if (Math.abs(opp.x - hx) < 1.85 && Math.abs(opp.y - f.y) < 2.2) {
                f.attackHitDone = true;
                applyMechHit(f, opp, 6, 0.38, 12, 26, false);
              }
            }
          } else if (f.attackType === 'jab2' && prog > 0.30 && prog < 0.70) {
            if (opp.mode === 'mech' && opp.layer === 'front') {
              const hx = f.x + f.facing * 1.65;
              if (Math.abs(opp.x - hx) < 1.95 && Math.abs(opp.y - f.y) < 2.2) {
                f.attackHitDone = true;
                applyMechHit(f, opp, 7, 0.46, 15, 28, false);
              }
            }
          } else if (f.attackType === 'jab3' && prog > 0.34 && prog < 0.72) {
            if (opp.mode === 'mech' && opp.layer === 'front') {
              const hx = f.x + f.facing * 1.70;
              if (Math.abs(opp.x - hx) < 2.1 && Math.abs(opp.y - f.y) < 2.3) {
                f.attackHitDone = true;
                applyMechHit(f, opp, 11, 0.82, 26, 38, true);
              }
            }
          } else if (f.attackType === 'smash' && prog > 0.40 && prog < 0.76) {
            if (opp.mode === 'mech' && opp.layer === 'front') {
              const hx = f.x + f.facing * 1.85;
              if (Math.abs(opp.x - hx) < 2.25 && Math.abs(opp.y - f.y) < 2.5) {
                f.attackHitDone = true;
                applyMechHit(f, opp, 17, 1.06, 34, 40, true);
              }
            }
          } else if (f.attackType === 'uppercut' && prog > 0.28 && prog < 0.74) {
            if (opp.mode === 'mech' && opp.layer === 'front') {
              const hx = f.x + f.facing * 1.25;
              if (Math.abs(opp.x - hx) < 1.95 && opp.y - f.y > -0.6 && opp.y - f.y < 3.6) {
                f.attackHitDone = true;
                applyMechHit(f, opp, 13, 0.94, 30, 74, true);
              }
            }
          } else if (f.attackType === 'airPunch' && prog > 0.26 && prog < 0.74) {
            if (opp.mode === 'mech' && opp.layer === 'front') {
              const hx = f.x + f.facing * 1.75;
              if (Math.abs(opp.x - hx) < 2.1 && Math.abs(opp.y - f.y) < 2.2) {
                f.attackHitDone = true;
                applyMechHit(f, opp, 12, 0.84, 24, 30, true);
              }
            }
          } else if (f.attackType === 'airKick' && prog > 0.26 && prog < 0.74) {
            if (opp.mode === 'mech' && opp.layer === 'front') {
              const hx = f.x + f.facing * 1.90;
              if (Math.abs(opp.x - hx) < 2.25 && Math.abs(opp.y - f.y) < 2.3) {
                f.attackHitDone = true;
                applyMechHit(f, opp, 15, 1.02, 32, 24, true);
              }
            }
          } else if (f.attackType === 'sweep' && prog > 0.42 && prog < 0.80) {
            if (canHitPilot(f, opp)) {
              const hx = f.x + f.facing * 1.4;
              if (Math.abs(opp.x - hx) < 2.1 && Math.abs(opp.y - f.y) < 1.4) {
                f.attackHitDone = scuffPilot(f, opp);
              }
            }
          }
        }
        if (f.attackTimer <= 0) { f.attackType = null; f.attackTimer = 0; }
      }

      const prevY = f.y;
      f.wasGrounded = f.grounded;
      f.vy = Math.max(-22, f.vy + GRAV_MECH * dt);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.grounded = false;

      const sup = supportAt(f.x, Math.max(prevY, f.y), f.dropLock);
      const stick = f.wasGrounded && sup && Math.abs(prevY - sup.y) < 0.55 && f.vy <= 1.2;
      if (sup && ((f.vy <= 0 && prevY >= sup.y - 0.32 && f.y <= sup.y + 0.06) || stick)) {
        if (sup.mover && f.wasGrounded) {
          f.x += WORLD_GEOM.mover.dx || 0;
          f.y += WORLD_GEOM.mover.dy || 0;
        }
        f.y = sup.mover ? WORLD_GEOM.mover.y : sup.y;
        f.vy = 0;
        f.grounded = true;
        f.jumpsLeft = 2;
        f.onMover = !!sup.mover;
      } else f.onMover = false;

      const bz = WORLD_GEOM.blastZones;
      if (f.x < bz.left || f.x > bz.right || f.y > bz.top || f.y < bz.bottom) {
        if (f.pilotWeaponGuard > 0) {
          f.x = clamp(f.x, bz.left + 0.6, bz.right - 0.6);
          f.y = clamp(f.y, bz.bottom + 0.8, bz.top - 0.6);
          f.vx *= -0.2;
          f.vy = Math.min(f.vy, 2);
        } else {
          ejectMech(f);
        }
      }
      return;
    }

    if (f.ejecting) { f.animTime += 0; return; }

    // ===================== PILOT PHASE =====================
    f.o2 = Math.max(0, f.o2 - dt);
    if (f.o2 <= 0) { splatPilot(f); return; }

    if (f.inPod) {
      if (inp.left) { f.vx = -3.8; f.facing = -1; }
      else if (inp.right) { f.vx = 3.8; f.facing = 1; }
      else f.vx *= 0.88;
      f.vy = -2.2;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z = lerp(f.z, 0, clamp(dt * 8, 0, 1));
      const d = WORLD_GEOM.mainDeck;
      const hitDeck = f.y <= 0 && f.x >= d.x && f.x <= d.x + d.w;
      if (inp.jumpPressed || hitDeck || f.y <= 0.1) {
        f.inPod = false;
        f.invuln = Math.max(f.invuln, 0.5);
        f.podLandingPending = true;
        spawnParticles(f.x, f.y + 0.5, 0, 0xbdf8ff, 10, 5);
        if (hitDeck) {
          f.y = 0; f.vy = 0; f.grounded = true;
          f.podLandingPending = false;
        }
      }
      return;
    }

    if (f.hitstun > 0) inp = {};

    // Ladder climbing between Front (z=0, y=0) & Background Gantry (z=-3.6, y=3.6)
    const nearLadder = WORLD_GEOM.ladders.find(
      l => Math.abs(f.x - l.x) < 0.7 && f.y >= l.y0 - 0.3 && f.y <= l.y1 + 0.4
    );
    if (nearLadder && (inp.up || (f.onLadder && inp.down))) {
      f.onLadder = true;
      f.x = lerp(f.x, nearLadder.x, clamp(dt * 14, 0, 1));
      f.vx = 0;
      f.vy = inp.up ? 4.4 : inp.down ? -4.4 : 0;
      f.y += f.vy * dt;
      const prog = clamp((f.y - nearLadder.y0) / (nearLadder.y1 - nearLadder.y0), 0, 1);
      f.z = lerp(0, WORLD_GEOM.gantry.z, prog);
      if (f.y >= WORLD_GEOM.gantry.y) {
        f.y = WORLD_GEOM.gantry.y;
        f.z = WORLD_GEOM.gantry.z + 0.78;
        f.layer = 'gantry';
        f.onLadder = false;
        f.grounded = true;
        f.vy = 0;
      } else if (f.y <= 0) {
        f.y = 0;
        f.z = 0;
        f.layer = 'front';
        f.onLadder = false;
        f.grounded = true;
        f.vy = 0;
      }
      return;
    } else if (f.onLadder && !nearLadder) {
      f.onLadder = false;
    }

    // Hold E in Spare Mech socket ring on Background Gantry!
    const inBayRing =
      f.layer === 'gantry' &&
      bay.state === 'ready' &&
      Math.abs(f.x - WORLD_GEOM.bay.x) <= WORLD_GEOM.bay.r &&
      Math.abs(f.y - WORLD_GEOM.bay.y) <= 0.7;

    if (inBayRing && inp.interact && f.hitstun <= 0 && (bay.holderId === null || bay.holderId === f.id)) {
      bay.holderId = f.id;
      f.holdFrames += 1;
      bay.holdProgress = clamp(f.holdFrames / HOLD_FRAMES, 0, 1);
      f.vx *= 0.7;
      if (f.holdFrames >= HOLD_FRAMES) {
        startWake(f);
        return;
      }
    } else {
      if (bay.holderId === f.id) { bay.holderId = null; bay.holdProgress = 0; }
      f.holdFrames = Math.max(0, f.holdFrames - 2);
    }

    // Intentional handicap: only P1's pilot runs faster than a mech.
    // Pilots reach their running speed immediately; P1's impulse is scaled by the same ratio.
    const basePilotSpd = 5.4;
    const pSpd = f.id === 'p1' ? 7.4 * 1.3 : basePilotSpd;
    if (inp.left) { f.vx = -pSpd; f.facing = -1; }
    else if (inp.right) { f.vx = pSpd; f.facing = 1; }
    else f.vx *= Math.pow(0.01, dt);

    if (inp.jumpPressed && f.grounded) {
      if (f.layer === 'gantry' && inp.down) {
        f.layer = 'front';
        f.z = 0;
        f.grounded = false;
        f.y -= 0.2;
      } else {
        f.vy = 9.2;
        f.grounded = false;
        sfx.jump();
      }
    }

    if (f.attackTimer > 0) {
      f.attackTimer -= dt;
      if (!f.attackHitDone && f.attackTimer < f.attackDur * 0.65) {
        if (canHitPilot(f, opp)) {
          const hx = f.x + f.facing * 0.65;
          const overlapping = Math.abs(opp.x - f.x) < 0.45;
          if ((overlapping || Math.abs(opp.x - hx) < 0.9) && Math.abs(opp.y - f.y) < 0.9) {
            f.attackHitDone = scuffPilot(f, opp);
          }
        }
      }
      if (f.attackTimer <= 0) f.attackType = null;
    } else if (weapons && weapons.handlePilotInput(f, inp, fighters)) {
      // Armed pilots fire or drop the held weapon instead of poking.
    } else if (inp.attackPressed) {
      f.attackType = 'poke';
      f.attackDur = 0.22;
      f.attackTimer = f.attackDur;
      f.attackHitDone = false;
    }

    if (f.id === 'p1' && f.grounded && Math.abs(f.vx) > 0.5 && !f.onLadder) {
      const runRate = Math.min(pSpd, Math.abs(f.vx)) / basePilotSpd;
      f.pilotRunTime += dt * (runRate - 1);
    }

    const prevY = f.y;
    f.wasGrounded = f.grounded;
    f.vy = Math.max(-16, f.vy + GRAV_PILOT * dt);
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.grounded = false;

    if (f.layer === 'gantry') {
      f.z = WORLD_GEOM.gantry.z + 0.78;
      const g = WORLD_GEOM.gantry;
      f.x = clamp(f.x, g.x + 0.25, g.x + g.w - 0.25);
      if (f.vy <= 0 && prevY >= g.y - 0.25 && f.y <= g.y) {
        f.y = g.y;
        f.vy = 0;
        f.grounded = true;
      }
    } else {
      f.z = 0;
      const sup = supportAt(f.x, Math.max(prevY, f.y), 0);
      const stick = f.wasGrounded && sup && Math.abs(prevY - sup.y) < 0.5 && f.vy <= 1.2;
      if (sup && ((f.vy <= 0 && prevY >= sup.y - 0.28 && f.y <= sup.y + 0.06) || stick)) {
        if (sup.mover && f.wasGrounded) {
          f.x += WORLD_GEOM.mover.dx || 0;
        }
        f.y = sup.mover ? WORLD_GEOM.mover.y : sup.y;
        f.vy = 0;
        f.grounded = true;
      }
      const bz = WORLD_GEOM.blastZones;
      if (f.x < bz.left || f.x > bz.right || f.y < bz.bottom) splatPilot(f);
    }
  }

  const EJECT_DUR = 1.35;
  function updateEjections(dt) {
    for (let i = ejections.length - 1; i >= 0; i--) {
      const e = ejections[i];
      const f = fighters.find(x => x.id === e.id);
      e.t += dt;
      const t = e.t;
      const rig = seatRigs[e.id];
      const wreck = wreckMechs[e.id];
      // wreck with hatch blowing open
      if (t < 0.95) {
        wreck.root.visible = true;
        wreck.root.position.set(e.sx, e.sy, 0);
        wreck.root.rotation.y = e.facing >= 0 ? Math.PI * 0.44 : -Math.PI * 0.44;
        wreck.animate('hit', t);
        wreck.setHatchOpen(clamp((t - 0.04) / 0.42, 0, 1));
      } else {
        wreck.root.visible = false;
      }
      if (!e.hatchShot && t >= 0.05) {
        e.hatchShot = true;
        spawnParticles(e.sx, e.sy + 2.6, 0.5, 0xfff1b0, 16, 9);
        spawnParticles(e.sx, e.sy + 2.6, 0.5, 0xff7a3a, 12, 7);
        spawnMangaSfx('バシュッ!', e.sx - 2.1, e.sy + 4.6, 0.6, '#161b26', 0.5);
        sfx.pop();
      }
      // trajectory
      const apexY = Math.max(e.sy + 5.2, 8.6);
      let px, py, seatOn = true, canopyOn = false;
      if (t < 0.14) {
        px = e.sx; py = e.sy + 1.7;
      } else if (t < 0.62) {
        const k = (t - 0.14) / 0.48;
        const ease = 1 - Math.pow(1 - k, 2);
        px = lerp(e.sx, e.sx + (e.tx - e.sx) * 0.25, ease);
        py = lerp(e.sy + 1.7, apexY, ease);
        e.smokeT -= dt;
        if (e.smokeT <= 0) {
          e.smokeT = 0.035;
          spawnParticles(px, py - 1.1, 0.25, 0xe8eef3, 4, 2.4);
          spawnParticles(px, py - 1.3, 0.25, 0xc5ced6, 3, 1.8);
          spawnParticles(px, py - 1.0, 0.2, 0xffa24a, 2, 1.6);
        }
      } else if (t < 0.80) {
        if (!e.separated) {
          e.separated = true;
          spawnParticles(e.sx + (e.tx - e.sx) * 0.25, apexY, 0.2, 0xffffff, 12, 5);
          spawnMangaSfx('シュパッ', e.tx, apexY + 1.2, 0.6, '#161b26', 0.45);
        }
        const k = (t - 0.62) / 0.18;
        px = lerp(e.sx + (e.tx - e.sx) * 0.25, e.tx, k);
        py = apexY + Math.sin(k * Math.PI) * 0.35;
        canopyOn = true;
      } else {
        const k = clamp((t - 0.80) / (EJECT_DUR - 0.80), 0, 1);
        px = e.tx;
        py = lerp(apexY, 7.8, k * k * 0.6 + k * 0.4);
        canopyOn = true;
        seatOn = false;
      }
      // seat falls away after separation
      rig.grp.visible = true;
      if (t < 0.62) {
        rig.grp.position.set(px, py - 0.55, 0.1);
        rig.grp.rotation.z = Math.sin(t * 9) * 0.04;
      } else {
        const ft = t - 0.62;
        rig.grp.position.set(rig.grp.position.x + (e.id === 'p1' ? -1 : 1) * 1.6 * dt, apexY - 0.55 - 9.0 * ft * ft - 1.5 * ft, -0.4);
        rig.grp.rotation.z += dt * 5.5;
        if (rig.grp.position.y < -3) rig.grp.visible = false;
      }
      const thrusting = t >= 0.12 && t < 0.62;
      rig.flame.visible = thrusting && t < 0.62;
      rig.core.visible = thrusting;
      rig.flame.scale.setScalar(0.9 + Math.sin(t * 60) * 0.15);
      // canopy visibility: seat rig holds canopy; after seat falls, keep canopy on a separate path -> re-show rig without seat parts
      rig.canopy.visible = canopyOn;
      rig.chuteLines.visible = canopyOn;
      if (canopyOn && t >= 0.62) {
        rig.grp.visible = true;
        rig.grp.position.set(px, py - 0.1, -0.2);
        rig.grp.rotation.z = Math.sin(t * 5) * 0.08;
      }
      for (const c of rig.grp.children) {
        if (c === rig.canopy || c === rig.chuteLines) continue;
        c.visible = t < 0.62 ? (c === rig.flame || c === rig.core ? thrusting : true) : false;
      }
      const pop = canopyOn ? clamp((t - 0.62) / 0.12, 0, 1) : 0;
      rig.canopy.scale.setScalar(0.2 + 0.8 * pop);
      f.x = px;
      f.y = py;
      f.z = 0;
      if (t >= EJECT_DUR) {
        f.ejecting = false;
        f.x = e.tx;
        f.y = 7.8;
        f.vy = -1.8;
        f.vx = 0;
        f.inPod = true;
        f.layer = 'front';
        f.invuln = 0.75;
        hideEjectionFx(e);
        ejections.splice(i, 1);
      }
    }
  }

  function step(dt) {
    if (winner) { time += dt; world.update(time, bay); updateDynamicCamera(dt); return; }

    if (wake) {
      updateWake(dt);
      time += dt * 0.35;
      world.update(time, bay);
      updateDynamicCamera(dt);
      return;
    }

    if (cutIn) {
      cutIn.timer += dt;
      time += dt * 0.25;
      world.update(time, bay);
      if (cutIn.timer >= cutIn.dur) {
        const f = fighters.find(x => x.id === cutIn.fighterId);
        cutIn = null;
        if (f) finishBayCutIn(f);
      }
      updateDynamicCamera(dt);
      return;
    }

    if (inkFlash > 0) inkFlash = Math.max(0, inkFlash - dt);
    if (shake > 0) shake = Math.max(0, shake - dt * 2.4);
    if (hitstop > 0) { hitstop = Math.max(0, hitstop - dt); updateDynamicCamera(dt); return; }

    let simDt = dt;
    if (slowMo > 0) { slowMo = Math.max(0, slowMo - dt); simDt = dt * 0.28; }
    time += simDt;

    if (bay.state === 'cooldown') {
      bay.cooldown = Math.max(0, bay.cooldown - simDt);
      bay.refillProgress = clamp(1 - bay.cooldown / BAY_COOLDOWN, 0, 1);
      if (bay.cooldown <= 0) {
        bay.state = 'ready';
        bay.refillProgress = 1;
        spawnParticles(WORLD_GEOM.bay.x, WORLD_GEOM.bay.y + 1.5, WORLD_GEOM.bay.z, 0x6ef6ff, 14, 5);
      }
    }

    const p1Inp = readP1Input();
    const p2Inp = updateBotAI(fighters[1], fighters[0], bay, WORLD_GEOM, simDt, time);
    if (weapons) {
      const idea = weapons.botThink(fighters[1], fighters[0], simDt);
      if (idea) {
        if (idea.seek) {
          p2Inp.left = !!idea.left;
          p2Inp.right = !!idea.right;
          p2Inp.up = false;
        }
        if (idea.attackPressed) {
          p2Inp.attack = true;
          p2Inp.attackPressed = true;
        }
      }
    }
    const beforeContact = fighters.map(f => ({ x: f.x, y: f.y, mode: f.mode, layer: f.layer }));
    updateFighter(fighters[0], fighters[1], p1Inp, simDt);
    updateFighter(fighters[1], fighters[0], p2Inp, simDt);
    updateEjections(simDt);
    if (weapons) weapons.update(simDt, fighters, bay);

    // Give the landing grace period on the first physical landing after leaving the pod.
    for (const f of fighters) {
      if (f.mode !== 'pilot') {
        f.podLandingPending = false;
      } else if (f.podLandingPending && !f.inPod && f.grounded) {
        f.podLandingPending = false;
        f.invuln = Math.max(f.invuln, 0.5);
      }
    }

    // Shared passive contact for both fighters: walking into, walking over, or landing.
    for (let i = 0; i < fighters.length; i++) {
      applyPassiveMechContact(fighters[i], fighters[1 - i], beforeContact[i], beforeContact[1 - i]);
    }

    // Projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const m = projectiles[i];
      m.life -= simDt;
      const prevX = m.x, prevY = m.y;
      const pilot = fighters.find(f => f.id !== m.ownerId);
      if (m.pilotTarget && pilot && pilot.mode === 'pilot' && pilot.layer === 'front' &&
          !pilot.ejecting && !pilot.inPod && pilot.splatTimer <= 0 && m.life > 0.35) {
        const remaining = (pilot.x - m.x) * Math.sign(m.vx);
        if (remaining > 0) {
          const travel = Math.max(simDt, remaining / Math.abs(m.vx));
          m.vy = clamp((pilot.y + 0.55 - m.y) / travel, -16, 12) + 1.8 * simDt;
        }
      } else if (m.pilotTarget) {
        m.pilotTarget = false;
      }
      m.x += m.vx * simDt;
      m.y += m.vy * simDt;
      m.vy -= 1.8 * simDt;
      m.mesh.position.set(m.x, m.y, 0);
      const target = fighters.find(f => f.id !== m.ownerId);
      if (target && target.mode === 'pilot') {
        const owner = fighters.find(f => f.id === m.ownerId);
        // Swept check so a fast missile cannot skip over a small pilot between frames.
        const dx = m.x - prevX;
        const u = Math.abs(dx) > 1e-6 ? clamp((target.x - prevX) / dx, 0, 1) : 0;
        const hx = prevX + dx * u;
        const hy = prevY + (m.y - prevY) * u;
        if (owner && canHitPilot(owner, target) && Math.abs(target.x - hx) < 0.68 &&
            hy >= target.y - 0.25 && hy <= target.y + 1.65) {
          scuffPilot(owner, target);
          fxGroup.remove(m.mesh);
          projectiles.splice(i, 1);
          continue;
        }
      }
      if (target && target.mode === 'mech' && target.layer === 'front' && target.splatTimer <= 0) {
        if (Math.abs(target.x - m.x) < 1.2 && Math.abs((target.y + 1.8) - m.y) < 1.8) {
          const owner = fighters.find(f => f.id === m.ownerId);
          applyMechHit(owner, target, 9, 0.58, 20, 32, false);
          fxGroup.remove(m.mesh);
          projectiles.splice(i, 1);
          continue;
        }
      }
      if (m.life <= 0 || Math.abs(m.x) > 18) { fxGroup.remove(m.mesh); projectiles.splice(i, 1); }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= simDt;
      p.mesh.position.x += p.vx * simDt;
      p.mesh.position.y += p.vy * simDt;
      p.mesh.position.z += p.vz * simDt;
      p.vy -= 14 * simDt;
      p.mesh.scale.setScalar(Math.max(0.01, p.life * 2.5));
      if (p.life <= 0) { fxGroup.remove(p.mesh); particles.splice(i, 1); }
    }

    // Shockwaves
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.life -= simDt;
      const p = 1 - clamp(s.life / s.maxLife, 0, 1);
      s.mesh.scale.setScalar(1 + p * 10);
      s.mesh.material.opacity = (1 - p) * 0.9;
      if (s.life <= 0) { fxGroup.remove(s.mesh); shockwaves.splice(i, 1); }
    }

    for (let i = mangaOverlays.length - 1; i >= 0; i--) {
      mangaOverlays[i].life -= simDt;
      if (mangaOverlays[i].life <= 0) mangaOverlays.splice(i, 1);
    }

    world.update(time, bay);
    updateDynamicCamera(dt);
  }

  // Smooth Smash-style framing for both fighters, in either form.
  function updateDynamicCamera(dt) {
    const p1 = fighters[0], p2 = fighters[1];
    const aspect = camera.aspect || 16 / 9;
    const baseFov = fovForAspect(aspect);
    let tx, ty, tz, lx, ly, lz;

    if (wake) {
      lz = WORLD_GEOM.bay.z;
      lx = WORLD_GEOM.bay.x;
      ly = WORLD_GEOM.bay.y + 1.9;
      tx = lx;
      ty = WORLD_GEOM.bay.y + 2.3;
      tz = Math.max(8.2, lz + 3.4 / (Math.tan(THREE.MathUtils.degToRad(baseFov / 2)) * aspect));
    } else if (closeUpMode) {
      tx = p1.x + 3.4;
      ty = p1.y + 2.1;
      tz = 6.6;
      lx = p1.x + 0.1;
      ly = p1.y + 1.85;
      lz = 0;
    } else {
      cameraPilot = fighters.some(f => f.mode === 'pilot');
      let wantSpare = 0;
      if (bay.state === 'ready') {
        for (const f of fighters) {
          if (f.mode !== 'pilot' || f.inPod || f.splatTimer > 0) continue;
          const proximity = 1 - smoothRange(3.0, 7.0, Math.abs(f.x - WORLD_GEOM.bay.x));
          const approaching = f.layer === 'gantry' || f.onLadder ? 1 : smoothRange(0.6, 2.8, f.y);
          wantSpare = Math.max(wantSpare, proximity * approaching);
        }
      }
      const snapNow = cameraSnap || dt >= 1;
      if (snapNow) {
        spareSpring.value = wantSpare; spareSpring.velocity = 0;
      } else {
        springStep(spareSpring, wantSpare, 5.5, dt);
      }
      const sw = clamp(spareSpring.value, 0, 1);

      const subjects = fighters.map(f => {
        const pilot = f.mode === 'pilot';
        const x = clamp(f.x, -24.5, 24.5);
        const lead = !f.grounded && f.vy > 0 ? Math.min(1.8, f.vy * 0.11) : 0;
        const y = clamp(f.y + lead, -7.5, 14.2);
        return {
          left: x - (pilot ? 0.72 : 1.55),
          right: x + (pilot ? 0.72 : 1.55),
          bottom: y - (pilot ? 0.18 : 0.25),
          top: y + (pilot ? 1.65 : 3.75),
          z: f.z || 0,
        };
      });
      if (sw > 0.001) {
        // Expand continuously toward the spare; its depth is blended below.
        const b = WORLD_GEOM.bay;
        const union = boundsOf(subjects);
        subjects.push({
          left: lerp(clamp(b.x - 1.35, union.left, union.right), b.x - 1.35, sw),
          right: lerp(clamp(b.x + 1.35, union.left, union.right), b.x + 1.35, sw),
          bottom: lerp(clamp(b.y, union.bottom, union.top), b.y - 0.15, sw),
          top: lerp(clamp(b.y + 3.2, union.bottom, union.top), b.y + 3.25, sw),
          z: lerp((p1.z + p2.z) * 0.5, b.z, sw),
        });
      }
      const box = boundsOf(subjects);
      lz = clamp(((p1.z || 0) + (p2.z || 0)) * 0.5, -3.6, 0);
      if (sw > 0) lz = lerp(lz, WORLD_GEOM.bay.z * 0.5, sw * 0.5);

      lx = clamp((box.left + box.right) * 0.5, -15, 15);
      const centerY = (box.bottom + box.top) * 0.5;
      const tanV = Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
      const tanH = tanV * aspect;

      // Reserve space for the HUD, toolbar and touch controls.
      const touch = isTouchLayout();
      const upper = touch ? (aspect < 1 ? 0.74 : 0.72) : 0.80;
      const lower = touch ? (aspect < 1 ? -0.66 : -0.60) : -0.70;
      const mid = (upper + lower) * 0.5;
      const half = (upper - lower) * 0.5;

      let dist = 0;
      for (const q of subjects) {
        const depth = q.z - lz;
        dist = Math.max(dist,
          depth + Math.max(Math.abs(q.left - lx), Math.abs(q.right - lx)) / (tanH * 0.88),
          depth + Math.max(Math.abs(q.bottom - centerY), Math.abs(q.top - centerY)) / (tanV * half));
      }

      const minWidth = cameraPilot ? 5.6 : 11.4;
      const minHeight = cameraPilot ? 3.55 : 6.9;
      // Narrow screens use vertical framing without forcing an excessively wide view.
      dist = Math.max(dist,
        minHeight / (2 * tanV),
        minWidth / (2 * tanH) * (aspect < 1 ? Math.max(0.62, aspect) : 1));

      let lift = 0;
      for (const f of fighters) {
        let floor = 0;
        if (f.layer === 'gantry') floor = WORLD_GEOM.bay.y;
        else if (f.x < -8.8) floor = -1.05;
        else if (f.x > 6.6) floor = clamp((f.x - 6.6) / 4.8, 0, 1) * 1.55;
        const above = Math.max(0, clamp(f.y, -7.5, 14.2) - floor);
        const amount = f.grounded ? Math.max(0, above - 1.0) * 0.16 : above;
        lift = Math.max(lift, amount);
      }
      dist += lift * (cameraPilot ? 0.22 : 0.30);
      dist = clamp(dist, CAM_MIN, CAM_MAX);

      ly = clamp(centerY - mid * tanV * dist, -3.5, 10.5);
      tx = lx;
      tz = lz + dist;
      ty = ly + dist * 0.045;
    }

    const targets = [tx, ty, tz, lx, ly, lz];
    const current = [camPos.x, camPos.y, camPos.z, camLook.x, camLook.y, camLook.z];
    if (cameraSnap || dt >= 1) {
      camPos.set(tx, ty, tz);
      camLook.set(lx, ly, lz);
      for (const sp of cameraSprings) sp.velocity = 0;
      cameraSnap = false;
    } else if (dt > 0) {
      // Pull back promptly to keep jumps in frame; ease in a little more gently.
      let urgency = 0;
      if (!wake && !closeUpMode) {
        camera.updateMatrixWorld();
        for (const f of fighters) {
          for (const h of [0, f.mode === 'pilot' ? 1.4 : 3.5]) {
            const v = new THREE.Vector3(clamp(f.x, -24.5, 24.5), clamp(f.y, -7.5, 14.2) + h, f.z || 0).project(camera);
            urgency = Math.max(urgency, smoothRange(0.72, 0.98, Math.max(Math.abs(v.x), Math.abs(v.y))));
          }
        }
      }
      const zoomOmega = lerp(tz > camPos.z ? 11.0 : 5.3, 20.0, tz > camPos.z ? urgency : 0);
      for (let i = 0; i < 6; i++) {
        cameraSprings[i].value = current[i];
        springStep(cameraSprings[i], targets[i], i === 2 ? zoomOmega : lerp(9.5, 20.0, urgency), dt);
        current[i] = cameraSprings[i].value;
      }
      camPos.set(current[0], current[1], current[2]);
      camLook.set(current[3], current[4], current[5]);
    }

    if (!closeUpMode) {
      camLook.x = clamp(camLook.x, -15, 15);
      camLook.y = clamp(camLook.y, -3.5, 10.5);
      camLook.z = clamp(camLook.z, -3.6, 0);
      const distance = clamp(camPos.z - camLook.z, CAM_MIN, CAM_MAX);
      camPos.z = camLook.z + distance;
    }

    const stepDt = Math.min(Math.max(dt, 0), 0.1);
    punchHold = Math.max(0, punchHold - stepDt);
    const punchTarget = punchHold > 0 ? punchAmp : 0;
    springStep(punchSpring, punchTarget, punchTarget > punchSpring.value ? 30 : 12, stepDt);
    const punch = wake || closeUpMode ? 0 : clamp(punchSpring.value, 0, 0.09);
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(baseFov / 2)) * (1 - punch)));
    if (Math.abs(camera.fov - fov) > 0.00001) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    const sx = shake > 0 && !closeUpMode ? (Math.random() - 0.5) * shake : (shake > 0 ? (Math.random() - 0.5) * shake : 0);
    const sy = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    camera.position.set(camPos.x + sx, camPos.y + sy, camPos.z);
    camera.lookAt(camLook.x + sx * 0.4, camLook.y + sy * 0.4, camLook.z);
  }

  function getAnimName(f) {
    if (f.hitstun > 0) return 'hit';
    if (f.attackType) return f.attackType;
    if (f.shielding) return 'shield';
    if (!f.grounded) return 'jump';
    if (Math.abs(f.vx) > 0.8) return 'run';
    return 'idle';
  }

  function sync3DModels() {
    const pairs = [
      [fighters[0], mechP1, shieldP1, pilotNodeP1],
      [fighters[1], mechP2, shieldP2, pilotNodeP2],
    ];
    for (const [f, mech, shield, pNode] of pairs) {
      if (f.mode === 'mech') {
        mech.root.visible = true;
        pNode.grp.visible = false;
        mech.root.position.set(f.x, f.y, f.z);
        mech.root.rotation.y = f.yaw;
        const anim = getAnimName(f);
        const animT = f.attackTimer > 0 ? 1 - f.attackTimer / f.attackDur : f.animTime;
        mech.animate(anim, animT);
        mech.setFlash(f.flashTimer > 0);
        shield.visible = f.shielding;
        if (f.shielding) {
          shield.position.set(f.x, f.y + 1.85, f.z);
          shield.scale.setScalar(0.55 + (f.shieldHp / 100) * 0.55);
        }
      } else {
        mech.root.visible = false;
        shield.visible = false;
        pNode.grp.visible = true;
        pNode.grp.position.set(f.x, f.y, f.z + (f.layer === 'gantry' ? 0.15 : 0));
        const sc = f.layer === 'gantry' ? 0.96 : 1.0;
        pNode.grp.scale.setScalar(sc);
        pNode.pod.visible = f.inPod;
        const dir = f.facing >= 0 ? 'R' : 'L';
        let fn = 'idle0';
        if (f.ejecting) fn = 'jumpUp';
        else if (f.inPod) fn = 'pod';
        else if (f.splatTimer > 0) fn = 'splat';
        else if (f.hitstun > 0) fn = 'hit';
        else if (f.holdFrames > 0) fn = Math.floor(f.animTime * 6) % 2 ? 'holdE1' : 'holdE0';
        else if (f.attackType === 'poke') {
          const pr = 1 - f.attackTimer / (f.attackDur || 0.24);
          fn = pr < 0.28 ? 'poke0' : pr < 0.72 ? 'poke1' : 'poke2';
        } else if (f.onLadder) fn = 'climb' + (Math.floor(f.animTime * 8) % 4);
        else if (!f.grounded) fn = f.vy > 0 ? 'jumpUp' : 'jumpFall';
        else if (Math.abs(f.vx) > 0.5) fn = 'run' + (Math.floor((f.id === 'p1' ? f.pilotRunTime : f.animTime) * 12) % 6);
        else fn = 'idle' + (Math.floor(f.animTime * 5) % 4);
        const pDir = f.facing >= 0 ? 'R' : 'L';
        pNode.frame = fn;
        setPilotFrame(pNode.tex, pDir, fn);
        pNode.pod.visible = false;
      }
    }

    // Hibernating Spare Mech in Background Gantry
    mechSpare.root.visible = bay.state === 'ready' || !!wake;
    if (wake) {
      const p = clamp(wake.t / WAKE_DUR, 0, 1);
      mechSpare.animateWake(p, time);
      const blend = clamp((p - 0.35) / 0.4, 0, 1);
      mechSpare.setPaletteBlend(wake.fighterId, blend * blend * (3 - 2 * blend));
      if (p < 0.8) mechSpare.setDarkEyes(true);
      else mechSpare.setEyeColor(wake.fighterId === 'p1' ? 0x42fff2 : 0xff8a24);
      mechSpare.setFlash(p > 0.6 && p < 0.68);
    } else if (bay.state === 'ready') {
      mechSpare.animate('hibernate', time);
      mechSpare.setPaletteBlend('spare', 0);
      mechSpare.setDarkEyes(true);
      mechSpare.setFlash(false);
      mechSpare.setHatchOpen(0);
    }
  }

  function projectToHud(wx, wy, wz) {
    const v = new THREE.Vector3(wx, wy, wz).project(camera);
    const W = hudCanvas.width, H = hudCanvas.height;
    return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, z: v.z };
  }

  function drawHudOverlay() {
    const W = hudCanvas.width;
    const H = hudCanvas.height;
    hud.clearRect(0, 0, W, H);
    const layout = getHudLayout();
    const s = layout.s;

    // 1. Bay label ("HIBERNATE" / "REFILL %") & Hold-E radial ring projected from 3D!
    const bayTop = projectToHud(WORLD_GEOM.bay.x, WORLD_GEOM.bay.y + 4.1, WORLD_GEOM.bay.z);
    if (bayTop.z < 1) {
      hud.save();
      hud.font = `bold ${Math.round(6.5 * s)}px monospace`;
      hud.textAlign = 'center';
      const bw = 54 * s, bh = 11 * s;
      hud.fillStyle = 'rgba(16, 40, 56, 0.82)';
      hud.fillRect(bayTop.x - bw / 2, bayTop.y - bh / 2, bw, bh);
      hud.fillStyle = bay.state === 'ready' ? '#7df9ff' : '#d2eef8';
      const lbl = bay.state === 'ready' ? 'HIBERNATE' : `REFILL ${Math.round(bay.refillProgress * 100)}%`;
      hud.fillText(lbl, bayTop.x, bayTop.y + 2.5 * s);

      if (bay.holdProgress > 0) {
        const bayMid = projectToHud(WORLD_GEOM.bay.x, WORLD_GEOM.bay.y + 1.8, WORLD_GEOM.bay.z);
        const r = 20 * s;
        hud.strokeStyle = 'rgba(18, 28, 38, 0.78)';
        hud.lineWidth = 5 * s;
        hud.beginPath();
        hud.arc(bayMid.x, bayMid.y, r, 0, Math.PI * 2);
        hud.stroke();
        hud.strokeStyle = '#38f8e8';
        hud.lineWidth = 3 * s;
        hud.beginPath();
        hud.arc(bayMid.x, bayMid.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * bay.holdProgress);
        hud.stroke();
        hud.fillStyle = '#ffffff';
        hud.font = `bold ${Math.round(7.5 * s)}px monospace`;
        hud.fillText('WAKE [E]', bayMid.x, bayMid.y + 2.8 * s);
      }
      hud.restore();
    }

    // 2. Tiny O2 bar above any active pilot
    for (const f of fighters) {
      if (f.mode === 'pilot' && f.splatTimer <= 0) {
        const pt = projectToHud(f.x, f.y + 1.25, f.z);
        const frac = clamp(f.o2 / O2_MAX, 0, 1);
        const w = 22 * s, h = 3.5 * s;
        hud.fillStyle = 'rgba(14, 24, 34, 0.78)';
        hud.fillRect(pt.x - w / 2, pt.y - h / 2, w, h);
        hud.fillStyle = frac < 0.3 ? '#ff4a33' : '#58f0e8';
        hud.fillRect(pt.x - w / 2 + s, pt.y - h / 2 + s * 0.6, (w - 2 * s) * frac, h - s * 1.2);
      }
    }

    // 3. Manga Ink Impact Flash & Speed Lines!
    if (inkFlash > 0) {
      hud.save();
      hud.fillStyle = 'rgba(255,255,255,0.44)';
      hud.fillRect(0, 0, W, H);
      hud.strokeStyle = '#101620';
      hud.lineWidth = 2.5 * s;
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2 + time * 6;
        hud.beginPath();
        hud.moveTo(W / 2 + Math.cos(ang) * W * 0.22, H / 2 + Math.sin(ang) * H * 0.22);
        hud.lineTo(W / 2 + Math.cos(ang) * W * 0.65, H / 2 + Math.sin(ang) * H * 0.65);
        hud.stroke();
      }
      hud.restore();
    }

    // 4. Manga SFX Overlays (ドン!! / バキッ! / スカッ!)
    for (const m of mangaOverlays) {
      const a = clamp(m.life / m.maxLife, 0, 1);
      const pt = projectToHud(m.wx, m.wy + (1 - a) * 0.8, m.wz);
      hud.save();
      hud.translate(pt.x, pt.y);
      hud.rotate(m.rot);
      hud.font = `bold ${Math.round(18 * s)}px sans-serif`;
      hud.textAlign = 'center';
      hud.lineWidth = 4.5 * s;
      hud.strokeStyle = '#ffffff';
      hud.strokeText(m.text, 0, 0);
      hud.fillStyle = m.color;
      hud.fillText(m.text, 0, 0);
      hud.restore();
    }

    // v5: ejection speed-lines + impact accent
    for (const e of ejections) {
      const t = e.t;
      if (t < 0.42) {
        const a = (1 - t / 0.42);
        const c = projectToHud(e.sx, e.sy + 2.4, 0.4);
        hud.save();
        hud.globalAlpha = 0.75 * a;
        hud.strokeStyle = '#101824';
        hud.lineWidth = 2 * s;
        for (let i = 0; i < 28; i++) {
          const ang = (i / 28) * Math.PI * 2 + 0.11;
          const r0 = (46 + (i % 3) * 14) * s + t * 260 * s;
          const r1 = r0 + (60 + (i % 4) * 40) * s;
          hud.beginPath();
          hud.moveTo(c.x + Math.cos(ang) * r0, c.y + Math.sin(ang) * r0);
          hud.lineTo(c.x + Math.cos(ang) * r1, c.y + Math.sin(ang) * r1);
          hud.stroke();
        }
        if (t < 0.16) {
          hud.globalAlpha = 0.55 * (1 - t / 0.16);
          hud.fillStyle = '#ffffff';
          hud.beginPath();
          for (let i = 0; i < 16; i++) {
            const ang = (i / 16) * Math.PI * 2;
            const rr = (i % 2 ? 22 : 58) * s;
            hud.lineTo(c.x + Math.cos(ang) * rr, c.y + Math.sin(ang) * rr);
          }
          hud.closePath(); hud.fill();
        }
        hud.restore();
      }
      if (t > 0.14 && t < 0.66) {
        const ff = fighters.find(x => x.id === e.id);
        const c = projectToHud(ff.x, ff.y, 0);
        hud.save();
        hud.globalAlpha = 0.5;
        hud.strokeStyle = '#ffffff';
        hud.lineWidth = 1.5 * s;
        for (let i = 0; i < 5; i++) {
          const ox = (i - 2) * 9 * s;
          hud.beginPath();
          hud.moveTo(c.x + ox, c.y + 30 * s);
          hud.lineTo(c.x + ox * 1.3, c.y + (90 + (i % 2) * 30) * s);
          hud.stroke();
        }
        hud.restore();
      }
    }

    // v5: transformation energy lines tracing the spare's armor seams
    if (wake) {
      const p = clamp(wake.t / WAKE_DUR, 0, 1);
      const col = wake.fighterId === 'p1' ? '#42fff2' : '#ff8a24';
      const bx = WORLD_GEOM.bay.x, by = WORLD_GEOM.bay.y, bz = WORLD_GEOM.bay.z + 0.55;
      const seams = [
        [[0, -0.15], [0, 0.55], [-0.42, 1.05], [-0.55, 1.55]],
        [[0, -0.15], [0, 0.55], [0.42, 1.05], [0.55, 1.55]],
        [[-0.55, 1.55], [-1.05, 1.72], [-1.35, 1.45]],
        [[0.55, 1.55], [1.05, 1.72], [1.35, 1.45]],
        [[-0.28, -0.15], [-0.38, -0.85], [-0.34, -1.55]],
        [[0.28, -0.15], [0.38, -0.85], [0.34, -1.55]],
        [[-0.22, 1.85], [0, 2.15], [0.22, 1.85]],
        [[-0.7, 0.85], [-0.15, 0.7], [0.15, 0.7], [0.7, 0.85]],
      ];
      const trace = clamp(p / 0.55, 0, 1);
      hud.save();
      hud.lineCap = 'round';
      hud.shadowColor = col;
      hud.shadowBlur = 10 * s;
      hud.strokeStyle = col;
      hud.lineWidth = 3.4 * s;
      hud.globalAlpha = p > 0.85 ? 1 - (p - 0.85) / 0.15 : 0.95;
      seams.forEach((pts, si) => {
        const local = clamp(trace * seams.length - si * 0.6, 0, 1);
        if (local <= 0) return;
        const proj = pts.map(([x, y]) => projectToHud(bx + x, by + y + 2.05, bz));
        const total = proj.length - 1;
        const prog = local * total;
        hud.beginPath();
        hud.moveTo(proj[0].x, proj[0].y);
        for (let k = 1; k <= total; k++) {
          if (prog >= k) hud.lineTo(proj[k].x, proj[k].y);
          else {
            const fr = prog - (k - 1);
            if (fr > 0) hud.lineTo(lerp(proj[k - 1].x, proj[k].x, fr), lerp(proj[k - 1].y, proj[k].y, fr));
            break;
          }
        }
        hud.stroke();
      });
      if (p > 0.1 && p < 0.8) {
        const c = projectToHud(bx, by + 1.9, bz);
        hud.globalAlpha = 0.35 + 0.25 * Math.sin(wake.t * 18);
        hud.beginPath();
        hud.arc(c.x, c.y, (70 + p * 30) * s, 0, Math.PI * 2);
        hud.stroke();
      }
      hud.restore();
    }

    // 5. Manga Eye-Ignition Cut-In Banner!
    if (cutIn) {
      const p = clamp(cutIn.timer / cutIn.dur, 0, 1);
      const bandH = Math.round(H * 0.36 * Math.sin(clamp(p * 3.5, 0, 1) * (Math.PI / 2)));
      const y0 = Math.round(H / 2 - bandH / 2);
      hud.save();
      hud.fillStyle = '#101824';
      hud.fillRect(0, y0, W, bandH);
      hud.fillStyle = '#ffffff';
      hud.fillRect(0, y0, W, 3 * s);
      hud.fillRect(0, y0 + bandH - 3 * s, W, 3 * s);
      for (let i = 0; i < 24; i++) {
        const ly = y0 + 6 * s + ((i * 23 * s + Math.floor(cutIn.timer * 240 * s)) % Math.max(8, bandH - 12 * s));
        const lx = ((i * 110 * s + Math.floor(cutIn.timer * 720 * s)) % (W + 140 * s)) - 140 * s;
        hud.fillStyle = i % 3 === 0 ? (cutIn.fighterId === 'p2' ? '#ff5a4a' : '#38f8e8') : 'rgba(255,255,255,0.45)';
        hud.fillRect(lx, ly, (75 + (i % 4) * 38) * s, 2 * s);
      }
      const cx = W / 2, cy = H / 2 + 2 * s;
      const isBotClaim = cutIn.fighterId === 'p2';
      const C_HELM = isBotClaim ? '#3a4150' : '#e6ecf2';
      const C_ANT = isBotClaim ? '#9e2432' : '#cbd6e0';
      const C_BROW = isBotClaim ? '#565f72' : '#4a586c';
      const C_CHIN = isBotClaim ? '#9e2432' : '#3c4658';
      const C_EYE = isBotClaim ? '#ff8a24' : '#42fff2';
      const C_LINE = isBotClaim ? '#ff5a4a' : '#38f8e8';
      // Sleek Muv-Luv TSF / Armored Core narrow sensor helmet silhouette
      hud.fillStyle = C_HELM;
      hud.beginPath();
      hud.moveTo(cx - 26 * s, cy - 24 * s); hud.lineTo(cx, cy - 30 * s); hud.lineTo(cx + 26 * s, cy - 24 * s);
      hud.lineTo(cx + 34 * s, cy + 2 * s);  hud.lineTo(cx + 18 * s, cy + 26 * s);
      hud.lineTo(cx - 18 * s, cy + 26 * s); hud.lineTo(cx - 34 * s, cy + 2 * s);
      hud.closePath(); hud.fill();
      hud.fillStyle = C_ANT;
      hud.beginPath(); hud.moveTo(cx - 22 * s, cy - 20 * s); hud.lineTo(cx - 46 * s, cy - 42 * s); hud.lineTo(cx - 36 * s, cy - 42 * s); hud.lineTo(cx - 14 * s, cy - 24 * s); hud.closePath(); hud.fill();
      hud.beginPath(); hud.moveTo(cx + 22 * s, cy - 20 * s); hud.lineTo(cx + 46 * s, cy - 42 * s); hud.lineTo(cx + 36 * s, cy - 42 * s); hud.lineTo(cx + 14 * s, cy - 24 * s); hud.closePath(); hud.fill();
      hud.fillStyle = '#18202c';
      hud.fillRect(cx - 26 * s, cy - 8 * s, 52 * s, 16 * s);
      hud.fillStyle = C_BROW;
      hud.beginPath(); hud.moveTo(cx - 30 * s, cy - 12 * s); hud.lineTo(cx, cy - 2 * s); hud.lineTo(cx + 30 * s, cy - 12 * s); hud.lineTo(cx + 24 * s, cy - 20 * s); hud.lineTo(cx - 24 * s, cy - 20 * s); hud.closePath(); hud.fill();
      hud.fillStyle = C_CHIN;
      hud.fillRect(cx - 12 * s, cy + 8 * s, 24 * s, 16 * s);
      if (p > 0.24) {
        const glow = clamp((p - 0.24) / 0.24, 0, 1);
        hud.fillStyle = C_EYE;
        hud.beginPath();
        hud.moveTo(cx - 24 * s, cy - 6 * s); hud.lineTo(cx, cy + 2 * s); hud.lineTo(cx + 24 * s, cy - 6 * s);
        hud.lineTo(cx + 22 * s, cy + 1 * s); hud.lineTo(cx, cy + 7 * s); hud.lineTo(cx - 22 * s, cy + 1 * s);
        hud.closePath(); hud.fill();
        hud.fillStyle = '#ffffff';
        const fw = 128 * s * glow;
        hud.fillRect(cx - fw / 2, cy - 1 * s, fw, 2.5 * s);
      }
      hud.fillStyle = '#ffffff';
      hud.font = `bold ${Math.round(13 * s)}px monospace`;
      hud.textAlign = 'left';
      hud.fillStyle = isBotClaim ? '#ffb08a' : '#ffffff';
      hud.fillText(isBotClaim ? 'KAGERO ONLINE' : 'SHIRANUI ONLINE', 20 * s, y0 + 24 * s);
      hud.fillStyle = C_LINE;
      hud.font = `bold ${Math.round(20 * s)}px sans-serif`;
      hud.textAlign = 'right';
      hud.fillText('キィン!!', W - 20 * s, y0 + bandH - 16 * s);
      hud.restore();
    }

    // 6. Clean Frosted Frutiger Aero HUD Cards (P1 & BOT)
    if (!closeUpMode) {
      for (let idx = 0; idx < 2; idx++) {
        const f = fighters[idx];
        const isP1 = idx === 0;
        const { x, y, cw, ch } = layout.cards[idx];

        hud.fillStyle = 'rgba(16, 30, 44, 0.78)';
        hud.fillRect(x, y, cw, ch);
        hud.fillStyle = isP1 ? '#38f8e8' : '#ffcf38';
        hud.fillRect(x, y, cw, 2.2 * s);
        hud.strokeStyle = 'rgba(255,255,255,0.45)';
        hud.lineWidth = Math.max(1, s * 0.6);
        hud.strokeRect(x, y, cw, ch);

        hud.font = `bold ${Math.round(7.2 * s)}px monospace`;
        hud.textAlign = 'left';
        hud.fillStyle = '#eef8ff';
        hud.fillText(isP1 ? 'P1 SHIRANUI' : 'BOT KAGERO', x + 6 * s, y + 11 * s);

        hud.textAlign = 'right';
        hud.fillStyle = f.mode === 'pilot' ? '#ff944d' : '#7df9ff';
        hud.fillText(f.mode === 'pilot' ? 'PILOT' : 'MECH', x + cw - 6 * s, y + 11 * s);

        for (let k = 0; k < 3; k++) {
          hud.fillStyle = k < f.stocks ? (isP1 ? '#38f8e8' : '#ffcf38') : 'rgba(255,255,255,0.2)';
          hud.fillRect(x + 6 * s + k * 9.5 * s, y + 18 * s, 6.5 * s, 6.5 * s);
        }

        if (f.mode === 'mech') {
          hud.font = `bold ${Math.round(14 * s)}px monospace`;
          hud.textAlign = 'right';
          hud.fillStyle = f.percent >= 100 ? '#ff4a33' : f.percent >= 55 ? '#ffcf38' : '#ffffff';
          hud.fillText(`${f.percent}%`, x + cw - 6 * s, y + 29 * s);
        } else {
          hud.font = `bold ${Math.round(8 * s)}px monospace`;
          hud.textAlign = 'right';
          hud.fillStyle = f.o2 < 4.5 ? '#ff5544' : '#7df9ff';
          hud.fillText(`O2 ${f.o2.toFixed(1)}s`, x + cw - 6 * s, y + 22 * s);
          hud.fillStyle = '#ffb88c';
          hud.fillText(`HP ${2 - f.scuffs}/2`, x + cw - 6 * s, y + 30.5 * s);
        }
      }
    }

    // 7. Victory Banner
    if (winner) {
      hud.fillStyle = 'rgba(12, 20, 30, 0.80)';
      hud.fillRect(0, H / 2 - 36 * s, W, 72 * s);
      hud.fillStyle = winner === 'p1' ? '#38f8e8' : '#ff5a36';
      hud.fillRect(0, H / 2 - 36 * s, W, 3 * s);
      hud.fillRect(0, H / 2 + 33 * s, W, 3 * s);
      hud.font = `bold ${Math.round(20 * s)}px monospace`;
      hud.textAlign = 'center';
      hud.fillStyle = '#ffffff';
      hud.fillText(winner === 'p1' ? 'SHIRANUI VICTORY' : 'KAGERO-02 WINS', W / 2, H / 2 - 3 * s);
      hud.font = `bold ${Math.round(8.5 * s)}px monospace`;
      hud.fillStyle = '#b8e8f8';
      hud.fillText('PRESS R OR RESTART TO PLAY AGAIN', W / 2, H / 2 + 18 * s);
    }
  }

  function resize(w, h) {
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    updateSafeArea();
    // The CSS canvas fills the window; internal pixels stay within v15's budget.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const phoneBudget = mobileRender || (isTouchLayout() && navigator.maxTouchPoints > 0);
    const budget = (phoneBudget ? 356 * 201 : 960 * 540) * dpr * dpr;
    const ratio = Math.min(dpr, Math.sqrt(budget / (w * h)));
    const key = [w, h, ratio.toFixed(5), isTouchLayout(), ...Object.values(safeInsets)].join(':');
    if (key === resizeKey) return;
    resizeKey = key;
    viewportW = w; viewportH = h;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const punch = wake || closeUpMode ? 0 : clamp(punchSpring.value, 0, 0.09);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fovForAspect(camera.aspect) / 2)) * (1 - punch)));
    camera.updateProjectionMatrix();
    const hudRatio = Math.min(dpr, Math.sqrt(2400000 / (w * h)));
    hudCanvas.width = Math.max(1, Math.round(w * hudRatio));
    hudCanvas.height = Math.max(1, Math.round(h * hudRatio));
    if (look) look.resize(w, h);
    syncHudChrome();
    if (cameraSnap) updateDynamicCamera(1);
  }

  const look = createLook(renderer, scene, camera);
  if (look.quality.shadowSize !== 2048) {
    keyLight.shadow.mapSize.set(look.quality.shadowSize, look.quality.shadowSize);
  }
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const outline = mats.some(m => m && m.side === THREE.BackSide && m.isShaderMaterial);
    const transparent = mats.some(m => m && m.transparent && m.opacity < 0.9);
    o.castShadow = !outline && !transparent;
    o.receiveShadow = !outline;
  });

  const blobMat = new THREE.MeshBasicMaterial({ color: 0x163040, transparent: true, opacity: 0.32, depthWrite: false });
  const blobs = {};
  for (const id of ['p1', 'p2']) {
    const blob = new THREE.Mesh(new THREE.CircleGeometry(0.42, 18), blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.visible = false;
    blob.renderOrder = 2;
    scene.add(blob);
    blobs[id] = blob;
  }
  function syncBlobs() {
    for (const f of fighters) {
      const b = blobs[f.id];
      const show = f.mode === 'pilot' && !f.ejecting;
      b.visible = show;
      if (!show) continue;
      b.position.set(f.x, f.y + 0.03, f.z + (f.layer === 'gantry' ? 0.15 : 0));
    }
  }

  let fpsFrames = 0, fpsTime = 0, fpsValue = 0, slowFrames = 0;
  function updateTouchLabels() {
    const atk = document.querySelector('[data-key="attack"]');
    const sp = document.querySelector('[data-key="special"]');
    if (!atk || !sp) return;
    const f = fighters[0];
    const pilot = f && f.mode === 'pilot' && !f.inPod;
    if (!pilot) {
      atk.textContent = 'ATK';
      sp.textContent = 'MSL';
      return;
    }
    const armed = !!f.weapon && f.weapon !== 'shield';
    atk.textContent = armed ? 'FIRE' : 'POKE';
    sp.textContent = f.weapon ? 'DROP' : 'DROP';
    if (f.weapon) {
      atk.dataset.weapon = f.weapon;
      sp.dataset.weapon = f.weapon;
    } else {
      delete atk.dataset.weapon;
      delete sp.dataset.weapon;
    }
  }

  function render() {
    updateTouchLabels();
    sync3DModels();
    syncBlobs();
    const cx = camera.position.x;
    if (scene.fog) {
      const extra = Math.max(0, camera.position.z - 16.4);
      scene.fog.near = 38 + extra * 1.85;
      scene.fog.far = 95 + extra * 2.4;
    }
    keyLight.position.set(cx + 10, 20, 12);
    keyLight.target.position.set(cx, 1.2, -1);
    keyLight.target.updateMatrixWorld();
    if (weapons) weapons.syncVisuals(fighters, { p1: pilotNodeP1, p2: pilotNodeP2 });
    look.render(time);
    drawHudOverlay();
    if (weapons) {
      const W = hudCanvas.width, H = hudCanvas.height;
      const layout = getHudLayout();
      weapons.drawHud(hud, W, H, layout.s, fighters, layout);
    }
  }

  function getPublicState() {
    return {
      time: +time.toFixed(2),
      winner,
      bay: { ...bay },
      cutIn: cutIn ? { fighterId: cutIn.fighterId, progress: +(cutIn.timer / cutIn.dur).toFixed(2) } : null,
      wake: wake ? { fighterId: wake.fighterId, progress: +(wake.t / WAKE_DUR).toFixed(2) } : null,
      ejecting: ejections.map(e => e.id + ':' + e.t.toFixed(2)),
      look: { tier: look.quality.tier, fps: +fpsValue.toFixed(1), shadow: look.quality.shadowSize, clouds: look.quality.cloudSteps, ao: look.quality.ao, ssr: look.quality.ssr },
      stats: { ...stats },
      weapons: weapons ? weapons.debug() : null,
      held: { p1: fighters[0].weapon, p1ammo: fighters[0].ammo, p2: fighters[1].weapon, p2ammo: fighters[1].ammo },
      stun: { p1: +(fighters[0].stun || 0).toFixed(2), p2: +(fighters[1].stun || 0).toFixed(2) },
      p1: {
        mode: fighters[0].mode, layer: fighters[0].layer, stocks: fighters[0].stocks,
        percent: fighters[0].percent, scuffs: fighters[0].scuffs, o2: +fighters[0].o2.toFixed(2),
        x: +fighters[0].x.toFixed(2), y: +fighters[0].y.toFixed(2),
        facing: fighters[0].facing, yaw: +fighters[0].yaw.toFixed(2),
        inPod: fighters[0].inPod, holdFrames: fighters[0].holdFrames,
      },
      p2: {
        mode: fighters[1].mode, layer: fighters[1].layer, stocks: fighters[1].stocks,
        percent: fighters[1].percent, scuffs: fighters[1].scuffs, o2: +fighters[1].o2.toFixed(2),
        x: +fighters[1].x.toFixed(2), y: +fighters[1].y.toFixed(2),
        facing: fighters[1].facing, yaw: +fighters[1].yaw.toFixed(2),
        inPod: fighters[1].inPod,
      },
    };
  }

  let rafId = 0, lastTs = 0, acc = 0;
  function loop(ts) {
    if (!lastTs) lastTs = ts;
    const rawDt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    acc += rawDt;
    while (acc >= FIXED_DT) {
      step(FIXED_DT);
      acc -= FIXED_DT;
    }
    render();
    fpsFrames++;
    fpsTime += rawDt;
    if (rawDt > 0.020) slowFrames++; else slowFrames = Math.max(0, slowFrames - 1);
    if (fpsTime >= 1) { fpsValue = fpsFrames / fpsTime; fpsFrames = 0; fpsTime = 0; }
    if (slowFrames > 45 && look.degrade()) {
      keyLight.shadow.mapSize.set(1024, 1024);
      if (keyLight.shadow.map) { keyLight.shadow.map.dispose(); keyLight.shadow.map = null; }
    }
    rafId = requestAnimationFrame(loop);
  }
  rafId = requestAnimationFrame(loop);

  const api = {
    keys,
    reset,
    resize,
    getState: getPublicState,
    _camera() {
      camera.updateMatrixWorld();
      const project = (x, y, z) => {
        const v = new THREE.Vector3(x, y, z).project(camera);
        return { x: v.x, y: v.y, z: v.z };
      };
      return {
        position: camPos.toArray(), look: camLook.toArray(),
        velocity: cameraSprings.map(sp => sp.velocity),
        distance: camPos.z - camLook.z, min: CAM_MIN, max: CAM_MAX,
        fov: camera.fov, aspect: camera.aspect, punch: punchSpring.value,
        spare: spareSpring.value,
        pixelRatio: renderer.getPixelRatio(),
        layout: getHudLayout(),
        fighters: fighters.map(f => ({
          id: f.id,
          feet: project(f.x, f.y, f.z),
          head: project(f.x, f.y + (f.mode === 'pilot' ? 1.3 : 3.2), f.z),
        })),
        sparePoint: project(WORLD_GEOM.bay.x, WORLD_GEOM.bay.y + 1.6, WORLD_GEOM.bay.z),
      };
    },
    _setCameraFrame(frameState, snap = false) {
      if (frameState) for (const id of ['p1', 'p2']) {
        const f = fighters.find(q => q.id === id);
        if (f && frameState[id]) Object.assign(f, frameState[id]);
      }
      if (snap) cameraSnap = true;
      updateDynamicCamera(1 / 60);
      render();
      return this._camera();
    },
    _holdFighters(n = 1) {
      for (let i = 0; i < n; i++) updateDynamicCamera(1 / 60);
      render();
      return this._camera();
    },
    _punchCamera(amount = 0.05) { punchCamera(amount); },
    setScriptedInput(inp) { scriptedInput = inp; },
    stepFrames(n = 1) { for (let i = 0; i < n; i++) step(FIXED_DT); render(); },
    _setCloseUp(on) { closeUpMode = !!on; cameraSnap = true; updateDynamicCamera(1); render(); },
    _forceEject(id) {
      const f = fighters.find(x => x.id === id);
      if (f && f.mode === 'mech') ejectMech(f);
    },
    _damageMech(id, pct) {
      const f = fighters.find(x => x.id === id);
      if (f && f.mode === 'mech') f.percent = pct;
    },
    _placeOnGantry(id) {
      const f = fighters.find(x => x.id === id);
      if (f && f.mode === 'pilot') {
        f.inPod = false;
        f.layer = 'gantry';
        f.x = WORLD_GEOM.bay.x - 0.95;
        f.y = WORLD_GEOM.bay.y;
        f.z = WORLD_GEOM.bay.z + 2.15;
        f.grounded = true;
      }
    },
    _scuff(id) {
      const f = fighters.find(x => x.id === id);
      const opp = fighters.find(x => x.id !== id);
      if (f && opp && f.mode === 'pilot') { f.invuln = 0; scuffPilot(opp, f); }
    },
    _spawnPickup(kind, weapon, x, y, layer) { weapons.spawnPickup(kind, weapon, x, y, layer || 'front'); },
    _giveWeapon(id, weapon) { const f = fighters.find(x => x.id === id); if (f) weapons.giveWeapon(f, weapon); },
    _fighters() { return fighters.map(f => ({ id: f.id, weapon: f.weapon, ammo: f.ammo, o2: f.o2, mode: f.mode, stun: f.stun, x: f.x, y: f.y, layer: f.layer, percent: f.percent, scuffs: f.scuffs, stocks: f.stocks })); },
    _placeFighter(id, patch) { const f = fighters.find(x => x.id === id); if (f && patch) Object.assign(f, patch); return f ? { ...f, ai: undefined } : null; },
    _sim(n = 1) { for (let i = 0; i < n; i++) step(FIXED_DT); },
    destroy() { cancelAnimationFrame(rafId); },
  };

  window.__AERO__ = api;
  return api;
}
