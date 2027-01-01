import { PALETTES, buildMechParts, poseMech } from './mechModel.js?v=17';
import { createMechRenderer } from './mechRender.js?v=17';
import { createPilotSprites } from './pilotSprite.js?v=17';
import { STAGE_GEOM, createStageArt } from './stageArt.js?v=17';
import { updateBotAI } from './botAI.js?v=17';
import { clamp, lerp } from './math.js?v=17';
import { sfx } from './sfx.js?v=17';

const W = STAGE_GEOM.W; // 480
const H = STAGE_GEOM.H; // 270
const FIXED_DT = 1 / 60;
const GRAVITY_MECH = 680;
const GRAVITY_PILOT = 460;
const HOLD_FRAMES = 48; // 48 frames (0.8s) to wake spare mech
const BAY_COOLDOWN = 12.0; // 12s refill
const O2_MAX = 14.0; // 14s O2 timer for pilots

function makeFighter(id, x, facing, isBot) {
  return {
    id,
    isBot,
    x,
    y: STAGE_GEOM.mainDeck.y,
    vx: 0,
    vy: 0,
    facing, // 1 right, -1 left
    yaw: facing > 0 ? 0.62 : -0.62,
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
    attackType: null, // 'jab' | 'smash' | 'special' | 'sweep' | 'poke'
    attackTimer: 0,
    attackDur: 0,
    attackHitDone: false,
    holdFrames: 0,
    animTime: 0,
    flashTimer: 0,
    splatTimer: 0,
    dropLock: 0,
    ai: null,
  };
}

export function createGame(canvas, callbacks = {}) {
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // Internal 480x270 buffer for crisp integer scaling & 2x pilot zoom crop
  const buf = document.createElement('canvas');
  buf.width = W;
  buf.height = H;
  const bctx = buf.getContext('2d');
  bctx.imageSmoothingEnabled = false;

  // Build ply2d voxel parts once (super fast: ~40ms)
  const partsP1 = buildMechParts(PALETTES.p1);
  const partsP2 = buildMechParts(PALETTES.p2);
  const partsSpare = buildMechParts(PALETTES.spare, { darkEyes: true });

  const renP1 = createMechRenderer(96, 116);
  const renP2 = createMechRenderer(96, 116);
  const renSpare = createMechRenderer(96, 116);
  const pilotSprites = createPilotSprites();
  const stageArt = createStageArt();

  // State
  let time = 0;
  let hitstop = 0;
  let slowMo = 0;
  let inkFlash = 0;
  let shake = 0;
  let winner = null; // null | 'p1' | 'p2'
  let slicesTarget = 0;
  let sliceT = 0;
  let zoomMix = 0;
  let camX = W / 2;
  let camY = H / 2;

  let fighters = [
    makeFighter('p1', 164, 1, false),
    makeFighter('p2', 316, -1, true),
  ];

  let bay = {
    state: 'ready', // 'ready' | 'cooldown'
    cooldown: 0,
    refillProgress: 1,
    holderId: null,
    holdProgress: 0,
  };

  let cutIn = null; // { fighterId, timer, dur, ignited }
  let projectiles = [];
  let particles = [];
  let shockwaves = [];
  let mangaOverlays = [];
  let wrecks = [];
  let stats = { kos: 0, splats: 0, bayClaims: 0 };

  // Input state for P1
  const keys = {
    left: false, right: false, up: false, down: false,
    jump: false, attack: false, special: false, shield: false, interact: false,
  };
  const prevKeys = { ...keys };
  let scriptedInput = null; // optional override for automated tests

  function reset() {
    time = 0;
    hitstop = 0;
    slowMo = 0;
    inkFlash = 0;
    shake = 0;
    winner = null;
    zoomMix = 0;
    camX = W / 2;
    camY = H / 2;
    fighters = [
      makeFighter('p1', 164, 1, false),
      makeFighter('p2', 316, -1, true),
    ];
    bay = { state: 'ready', cooldown: 0, refillProgress: 1, holderId: null, holdProgress: 0 };
    cutIn = null;
    projectiles = [];
    particles = [];
    shockwaves = [];
    mangaOverlays = [];
    wrecks = [];
    stats = { kos: 0, splats: 0, bayClaims: 0 };
    if (callbacks.onStateChange) callbacks.onStateChange(getPublicState());
  }

  function spawnParticles(x, y, color, count = 10, speed = 110) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.85);
      particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 25,
        life: 0.25 + Math.random() * 0.35,
        maxLife: 0.6,
        color,
        sz: 1 + (Math.random() < 0.45 ? 1 : 0),
      });
    }
  }

  function spawnMangaSfx(text, x, y, color = '#161b26', dur = 0.55) {
    mangaOverlays.push({ text, x, y, color, life: dur, maxLife: dur, rot: (Math.random() - 0.5) * 0.25 });
  }

  // Smash-style knockback formula (spec-aligned, tuned for 480x270)
  function calcKnockback(percent, dmg, weight, kbg, bkb) {
    const raw = (((percent / 10 + (percent * dmg) / 20) * (200 / (weight + 100)) * 1.4 + 18) * kbg + bkb);
    return raw * 2.15;
  }

  function applyMechHit(attacker, target, dmg, kbg, bkb, angleDeg, isHeavy = false) {
    if (target.invuln > 0) return;
    if (target.shielding && target.shieldHp > 12) {
      target.shieldHp = Math.max(0, target.shieldHp - dmg * 2.4);
      target.vx += attacker.facing * 45;
      spawnParticles(target.x, target.y - 24, '#7df9ff', 8, 80);
      sfx.hit();
      return;
    }

    target.percent = Math.min(999, Math.round(target.percent + dmg));
    const kb = calcKnockback(target.percent, dmg, 100, kbg, bkb);
    const rad = (angleDeg * Math.PI) / 180;
    const dir = target.x >= attacker.x ? 1 : -1;
    target.vx = Math.cos(rad) * kb * dir;
    target.vy = -Math.sin(rad) * kb;
    target.grounded = false;
    target.hitstun = clamp(0.14 + kb / 720, 0.14, 0.72);
    target.flashTimer = 0.12;
    target.attackType = null;
    target.attackTimer = 0;

    hitstop = isHeavy ? 0.085 : 0.04;
    shake = Math.max(shake, isHeavy ? 6.5 : 2.8);
    if (isHeavy) {
      inkFlash = 0.065;
      spawnMangaSfx(target.percent > 80 ? 'ドン!!' : 'バキッ!', (attacker.x + target.x) / 2, target.y - 34, '#161b26', 0.48);
      sfx.smash();
    } else {
      sfx.hit();
    }
    spawnParticles(target.x, target.y - 24, isHeavy ? '#ffcf38' : '#7df9ff', isHeavy ? 18 : 9, isHeavy ? 160 : 95);
  }

  function scuffPilot(attacker, target) {
    if (target.invuln > 0 || target.splatTimer > 0) return;
    target.scuffs += 1;
    target.holdFrames = 0; // Damage cancels the E hold!
    if (bay.holderId === target.id) {
      bay.holderId = null;
      bay.holdProgress = 0;
    }
    target.inPod = false;
    target.flashTimer = 0.18;
    target.invuln = 0.45;
    target.vx = (target.x >= attacker.x ? 1 : -1) * 115;
    target.vy = -125;
    target.grounded = false;
    shake = Math.max(shake, 4);
    spawnParticles(target.x, target.y - 6, '#e04828', 12, 110);
    spawnMangaSfx('スカッ!', target.x, target.y - 18, '#c8401f', 0.42);
    sfx.scuff();

    if (target.scuffs >= 2) {
      splatPilot(target);
    }
  }

  function splatPilot(f) {
    if (f.splatTimer > 0) return;
    stats.splats += 1;
    f.stocks = Math.max(0, f.stocks - 1);
    f.splatTimer = 0.85;
    f.holdFrames = 0;
    if (bay.holderId === f.id) {
      bay.holderId = null;
      bay.holdProgress = 0;
    }
    inkFlash = 0.08;
    shake = 7;
    spawnParticles(f.x, f.y - 6, '#ff4028', 22, 150);
    spawnMangaSfx('ドン!!', f.x, f.y - 22, '#c8401f', 0.65);
    sfx.splat();

    if (f.stocks <= 0) {
      winner = f.id === 'p1' ? 'p2' : 'p1';
      if (callbacks.onStateChange) callbacks.onStateChange(getPublicState());
    }
  }

  function ejectMech(f) {
    // Crossing blast zone in a MECH does NOT cost a stock! POP -> Eject bubble pod!
    stats.kos += 1;
    slowMo = 0.35;
    inkFlash = 0.10;
    shake = 9;
    sfx.pop();
    spawnMangaSfx('ドン!!', clamp(f.x, 60, W - 60), clamp(f.y, 45, H - 45), '#161b26', 0.7);
    spawnParticles(clamp(f.x, 20, W - 20), clamp(f.y, 20, H - 20), '#7df9ff', 28, 190);

    // Leave a smoking mech wreck on the deck as set dressing (cap at 5 wrecks)
    const deck = STAGE_GEOM.mainDeck;
    wrecks.push({
      x: clamp(f.x, deck.x + 28, deck.x + deck.w - 28),
      y: deck.y,
      color: f.id === 'p1' ? '#eef4f8' : '#343c4a',
      seed: Math.random() * 100,
    });
    if (wrecks.length > 5) wrecks.shift();

    // Transform into tiny ~14px pilot in bubble pod at top-center!
    f.mode = 'pilot';
    f.layer = 'front';
    f.inPod = true;
    f.onLadder = false;
    f.x = W / 2 + (f.id === 'p1' ? -18 : 18);
    f.y = 32;
    f.vx = 0;
    f.vy = 26;
    f.percent = 0;
    f.scuffs = 0;
    f.o2 = O2_MAX;
    f.invuln = 0.75;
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
    f.x = W / 2 + (f.id === 'p1' ? -40 : 40);
    f.y = 58;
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
    // Spare mech drops in through the deck with a shockwave!
    f.mode = 'mech';
    f.layer = 'front';
    f.inPod = false;
    f.onLadder = false;
    f.x = STAGE_GEOM.bay.x;
    f.y = STAGE_GEOM.mainDeck.y;
    f.vx = 0;
    f.vy = 0;
    f.percent = 0;
    f.scuffs = 0;
    f.o2 = O2_MAX;
    f.invuln = 1.1;
    f.grounded = true;
    f.jumpsLeft = 2;
    f.shieldHp = 100;

    shake = 10;
    inkFlash = 0.08;
    shockwaves.push({ x: f.x, y: f.y - 6, r: 8, maxR: 118, life: 0.42, maxLife: 0.42, color: '#38f8e8' });
    spawnParticles(f.x, f.y - 8, '#7df9ff', 28, 180);
    spawnMangaSfx('ドン!!', f.x, f.y - 52, '#161b26', 0.65);
    sfx.dropIn();

    // Shockwave knocks back nearby opponent!
    const opp = fighters.find(o => o.id !== f.id);
    if (opp && opp.layer === 'front') {
      const dist = Math.hypot(opp.x - f.x, opp.y - f.y);
      if (dist < 115) {
        if (opp.mode === 'mech') {
          applyMechHit(f, opp, 12, 0.72, 26, 48, true);
        } else {
          scuffPilot(f, opp);
        }
      }
    }
  }

  function readP1Input() {
    if (scriptedInput) return scriptedInput;
    const inp = {
      left: keys.left,
      right: keys.right,
      up: keys.up,
      down: keys.down,
      jump: keys.jump,
      jumpPressed: keys.jump && !prevKeys.jump,
      attack: keys.attack,
      attackPressed: keys.attack && !prevKeys.attack,
      special: keys.special,
      specialPressed: keys.special && !prevKeys.special,
      shield: keys.shield,
      interact: keys.interact,
    };
    Object.assign(prevKeys, keys);
    return inp;
  }

  function updateFighter(f, opp, inp, dt) {
    f.animTime += dt;
    f.invuln = Math.max(0, f.invuln - dt);
    f.flashTimer = Math.max(0, f.flashTimer - dt);
    f.dropLock = Math.max(0, f.dropLock - dt);

    if (f.splatTimer > 0) {
      f.splatTimer -= dt;
      if (f.splatTimer <= 0 && !winner && f.stocks > 0) {
        respawnMechAfterSplat(f);
      }
      return;
    }

    if (f.hitstun > 0) {
      f.hitstun -= dt;
    }

    // Smooth yaw turn toward facing
    const targetYaw = f.facing > 0 ? 0.65 : -0.65;
    f.yaw = lerp(f.yaw, targetYaw, clamp(dt * 11, 0, 1));

    // ===================== MECH PHASE =====================
    if (f.mode === 'mech') {
      f.shielding = inp.shield && f.grounded && f.attackTimer <= 0 && f.hitstun <= 0 && f.shieldHp > 8;
      if (f.shielding) {
        f.shieldHp = Math.max(0, f.shieldHp - 22 * dt);
      } else {
        f.shieldHp = Math.min(100, f.shieldHp + 16 * dt);
      }

      // Movement
      if (f.hitstun <= 0 && !f.shielding) {
        const moveSpd = f.attackTimer > 0 ? 48 : 138;
        const accel = f.grounded ? 1150 : 620;
        if (inp.left) {
          f.vx = Math.max(-moveSpd, f.vx - accel * dt);
          if (f.attackTimer <= 0) f.facing = -1;
        } else if (inp.right) {
          f.vx = Math.min(moveSpd, f.vx + accel * dt);
          if (f.attackTimer <= 0) f.facing = 1;
        } else {
          const drag = f.grounded ? 860 : 180;
          if (Math.abs(f.vx) <= drag * dt) f.vx = 0;
          else f.vx -= Math.sign(f.vx) * drag * dt;
        }

        // Drop through platforms
        if (inp.down && f.grounded && f.y < STAGE_GEOM.mainDeck.y - 4) {
          f.dropLock = 0.22;
          f.grounded = false;
          f.y += 3;
        }

        // Jump / Double jump
        if (inp.jumpPressed && f.jumpsLeft > 0) {
          f.vy = f.jumpsLeft === 2 ? -270 : -245;
          f.grounded = false;
          f.jumpsLeft -= 1;
          spawnParticles(f.x, f.y - 4, '#58e8ff', 6, 70);
          sfx.jump();
        }

        // Attacks
        if (f.attackTimer <= 0) {
          if (inp.attackPressed) {
            if (inp.down) {
              // GROUND SWEEP (slow, telegraphed, ONLY hits pilots!)
              f.attackType = 'sweep';
              f.attackDur = 0.56;
              f.attackTimer = f.attackDur;
              f.attackHitDone = false;
            } else if (inp.up || ((inp.left || inp.right) && Math.abs(f.vx) > 75)) {
              // SMASH ATTACK
              f.attackType = 'smash';
              f.attackDur = 0.44;
              f.attackTimer = f.attackDur;
              f.attackHitDone = false;
              f.vx += f.facing * 45;
            } else {
              // JAB
              f.attackType = 'jab';
              f.attackDur = 0.24;
              f.attackTimer = f.attackDur;
              f.attackHitDone = false;
            }
          } else if (inp.specialPressed) {
            // SPECIAL: Shoulder Missile Pod Twin Volley!
            f.attackType = 'special';
            f.attackDur = 0.36;
            f.attackTimer = f.attackDur;
            f.attackHitDone = false;
            sfx.missile();
            for (const oy of [-36, -44]) {
              projectiles.push({
                ownerId: f.id,
                x: f.x + f.facing * 14,
                y: f.y + oy,
                vx: f.facing * 235,
                vy: oy === -44 ? -28 : 8,
                life: 1.15,
                color: f.id === 'p1' ? '#ff5a36' : '#50f0c8',
              });
            }
          }
        }
      } else if (f.shielding) {
        f.vx *= Math.pow(0.05, dt);
      }

      // Active attack hitboxes
      if (f.attackTimer > 0) {
        f.attackTimer -= dt;
        const prog = 1 - f.attackTimer / f.attackDur;
        if (!f.attackHitDone) {
          if (f.attackType === 'jab' && prog > 0.32 && prog < 0.72) {
            if (opp.mode === 'mech' && opp.layer === 'front') {
              const hx = f.x + f.facing * 24;
              if (Math.abs(opp.x - hx) < 26 && Math.abs(opp.y - f.y) < 34) {
                f.attackHitDone = true;
                applyMechHit(f, opp, 8, 0.55, 18, 36, false);
              }
            }
          } else if (f.attackType === 'smash' && prog > 0.38 && prog < 0.76) {
            if (opp.mode === 'mech' && opp.layer === 'front') {
              const hx = f.x + f.facing * 28;
              if (Math.abs(opp.x - hx) < 32 && Math.abs(opp.y - f.y) < 38) {
                f.attackHitDone = true;
                applyMechHit(f, opp, 17, 1.08, 34, 42, true);
              }
            }
          } else if (f.attackType === 'sweep' && prog > 0.44 && prog < 0.80) {
            // GROUND SWEEP: ONLY hits pilots on the front layer!
            if (opp.mode === 'pilot' && opp.layer === 'front') {
              const hx = f.x + f.facing * 22;
              if (Math.abs(opp.x - hx) < 30 && Math.abs(opp.y - f.y) < 20) {
                f.attackHitDone = true;
                scuffPilot(f, opp);
              }
            }
          }
        }
        if (f.attackTimer <= 0) {
          f.attackType = null;
          f.attackTimer = 0;
        }
      }

      // Physics & collisions
      const prevY = f.y;
      f.vy = Math.min(390, f.vy + GRAVITY_MECH * dt);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.grounded = false;

      // Main Deck solid floor
      const d = STAGE_GEOM.mainDeck;
      if (f.vy >= 0 && f.x >= d.x - 6 && f.x <= d.x + d.w + 6 && prevY <= d.y + 4 && f.y >= d.y) {
        f.y = d.y;
        f.vy = 0;
        f.grounded = true;
        f.jumpsLeft = 2;
      }
      // 3 Drop-through Platforms
      if (!f.grounded && f.vy >= 0 && f.dropLock <= 0) {
        for (const p of STAGE_GEOM.platforms) {
          if (f.x >= p.x - 4 && f.x <= p.x + p.w + 4 && prevY <= p.y + 4 && f.y >= p.y) {
            f.y = p.y;
            f.vy = 0;
            f.grounded = true;
            f.jumpsLeft = 2;
            break;
          }
        }
      }

      // Blast zones -> POP & Eject pilot (does NOT lose a stock!)
      const bz = STAGE_GEOM.blastZones;
      if (f.x < bz.left || f.x > bz.right || f.y < bz.top || f.y > bz.bottom) {
        ejectMech(f);
      }
      return;
    }

    // ===================== PILOT PHASE (~14px chibi pilot) =====================
    f.o2 = Math.max(0, f.o2 - dt);
    if (f.o2 <= 0) {
      splatPilot(f);
      return;
    }

    // Bubble Pod descent after ejection
    if (f.inPod) {
      if (inp.left) { f.vx = -64; f.facing = -1; }
      else if (inp.right) { f.vx = 64; f.facing = 1; }
      else f.vx *= 0.88;
      f.vy = 34;
      f.x += f.vx * dt;
      f.y += f.vy * dt;

      // Press Jump to pop out early, or auto-pop upon reaching deck/platforms!
      const d = STAGE_GEOM.mainDeck;
      const hitDeck = f.y >= d.y && f.x >= d.x && f.x <= d.x + d.w;
      if (inp.jumpPressed || hitDeck || f.y >= d.y - 2) {
        f.inPod = false;
        spawnParticles(f.x, f.y - 6, '#bdf8ff', 10, 80);
        if (hitDeck) { f.y = d.y; f.vy = 0; f.grounded = true; }
      }
      return;
    }

    // Check ladders to switch between Front Layer & Background Gantry Layer
    const nearLadder = STAGE_GEOM.ladders.find(
      l => Math.abs(f.x - (l.x + l.w / 2)) < 11 && f.y >= l.y - 4 && f.y <= l.y + l.h + 8
    );

    if (nearLadder && (inp.up || (f.onLadder && inp.down))) {
      f.onLadder = true;
      f.x = lerp(f.x, nearLadder.x + nearLadder.w / 2, clamp(dt * 14, 0, 1));
      f.vx = 0;
      f.vy = inp.up ? -72 : inp.down ? 72 : 0;
      f.y += f.vy * dt;
      if (f.y <= STAGE_GEOM.gantry.y) {
        f.y = STAGE_GEOM.gantry.y;
        f.layer = 'gantry';
        f.onLadder = false;
        f.grounded = true;
        f.vy = 0;
      } else if (f.y >= STAGE_GEOM.mainDeck.y) {
        f.y = STAGE_GEOM.mainDeck.y;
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
      Math.abs(f.x - STAGE_GEOM.bay.x) <= STAGE_GEOM.bay.r &&
      Math.abs(f.y - STAGE_GEOM.bay.y) <= 10;

    if (inBayRing && inp.interact && f.hitstun <= 0 && (bay.holderId === null || bay.holderId === f.id)) {
      bay.holderId = f.id;
      f.holdFrames += 1;
      bay.holdProgress = clamp(f.holdFrames / HOLD_FRAMES, 0, 1);
      f.vx *= 0.7;
      if (f.holdFrames >= HOLD_FRAMES) {
        startBayCutIn(f);
        return;
      }
    } else {
      if (bay.holderId === f.id) {
        bay.holderId = null;
        bay.holdProgress = 0;
      }
      f.holdFrames = Math.max(0, f.holdFrames - 2);
    }

    // Pilot horizontal movement
    const pSpd = 96;
    if (inp.left) { f.vx = -pSpd; f.facing = -1; }
    else if (inp.right) { f.vx = pSpd; f.facing = 1; }
    else f.vx *= Math.pow(0.01, dt);

    // Pilot jump (and drop off gantry back to front if pressing down + jump)
    if (inp.jumpPressed && f.grounded) {
      if (f.layer === 'gantry' && inp.down) {
        f.layer = 'front';
        f.grounded = false;
        f.y += 4;
      } else {
        f.vy = -175;
        f.grounded = false;
        sfx.jump();
      }
    }

    // Pilot Poke attack (J) — interrupts enemy pilot holding E or scuffs them!
    if (f.attackTimer > 0) {
      f.attackTimer -= dt;
      if (!f.attackHitDone && f.attackTimer < f.attackDur * 0.65) {
        if (opp.mode === 'pilot' && opp.layer === f.layer) {
          const hx = f.x + f.facing * 9;
          if (Math.abs(opp.x - hx) < 13 && Math.abs(opp.y - f.y) < 14) {
            f.attackHitDone = true;
            scuffPilot(f, opp);
          }
        }
      }
      if (f.attackTimer <= 0) f.attackType = null;
    } else if (inp.attackPressed) {
      f.attackType = 'poke';
      f.attackDur = 0.22;
      f.attackTimer = f.attackDur;
      f.attackHitDone = false;
    }

    // Pilot physics
    const prevY = f.y;
    f.vy = Math.min(290, f.vy + GRAVITY_PILOT * dt);
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.grounded = false;

    if (f.layer === 'gantry') {
      const g = STAGE_GEOM.gantry;
      f.x = clamp(f.x, g.x + 4, g.x + g.w - 4);
      if (f.vy >= 0 && prevY <= g.y + 4 && f.y >= g.y) {
        f.y = g.y;
        f.vy = 0;
        f.grounded = true;
      }
    } else {
      const d = STAGE_GEOM.mainDeck;
      if (f.vy >= 0 && f.x >= d.x - 2 && f.x <= d.x + d.w + 2 && prevY <= d.y + 4 && f.y >= d.y) {
        f.y = d.y;
        f.vy = 0;
        f.grounded = true;
      }
      if (!f.grounded && f.vy >= 0) {
        for (const p of STAGE_GEOM.platforms) {
          if (f.x >= p.x && f.x <= p.x + p.w && prevY <= p.y + 4 && f.y >= p.y) {
            f.y = p.y;
            f.vy = 0;
            f.grounded = true;
            break;
          }
        }
      }
      const bz = STAGE_GEOM.blastZones;
      if (f.x < bz.left || f.x > bz.right || f.y > bz.bottom) {
        splatPilot(f);
      }
    }
  }

  function step(dt) {
    // Smooth slice-explode tween even during pauses
    sliceT = lerp(sliceT, slicesTarget, clamp(dt * 7.5, 0, 1));

    if (winner) {
      time += dt;
      return;
    }

    // Manga Cut-In sequence (pauses main action while spare mech eyes ignite!)
    if (cutIn) {
      cutIn.timer += dt;
      time += dt * 0.25;
      if (cutIn.timer >= cutIn.dur) {
        const f = fighters.find(x => x.id === cutIn.fighterId);
        cutIn = null;
        if (f) finishBayCutIn(f);
      }
      return;
    }

    if (inkFlash > 0) inkFlash = Math.max(0, inkFlash - dt);
    if (shake > 0) shake = Math.max(0, shake - dt * 28);

    if (hitstop > 0) {
      hitstop = Math.max(0, hitstop - dt);
      return;
    }

    let simDt = dt;
    if (slowMo > 0) {
      slowMo = Math.max(0, slowMo - dt);
      simDt = dt * 0.28;
    }
    time += simDt;

    // Bay 12s cooldown refill
    if (bay.state === 'cooldown') {
      bay.cooldown = Math.max(0, bay.cooldown - simDt);
      bay.refillProgress = clamp(1 - bay.cooldown / BAY_COOLDOWN, 0, 1);
      if (bay.cooldown <= 0) {
        bay.state = 'ready';
        bay.refillProgress = 1;
        spawnParticles(STAGE_GEOM.bay.x, STAGE_GEOM.bay.y - 24, '#7df9ff', 14, 70);
      }
    }

    // Update fighters
    const p1Inp = readP1Input();
    const p2Inp = updateBotAI(fighters[1], fighters[0], bay, STAGE_GEOM, simDt, time);
    updateFighter(fighters[0], fighters[1], p1Inp, simDt);
    updateFighter(fighters[1], fighters[0], p2Inp, simDt);

    // Update projectiles (shoulder missiles)
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const m = projectiles[i];
      m.life -= simDt;
      m.x += m.vx * simDt;
      m.y += m.vy * simDt;
      m.vy += 28 * simDt; // subtle arc
      if (Math.random() < 0.65) {
        particles.push({ x: m.x, y: m.y, vx: -m.vx * 0.1, vy: -8, life: 0.16, maxLife: 0.16, color: '#ffffff', sz: 1 });
      }
      const target = fighters.find(f => f.id !== m.ownerId);
      if (target && target.mode === 'mech' && target.layer === 'front' && target.splatTimer <= 0) {
        if (Math.abs(target.x - m.x) < 18 && Math.abs((target.y - 26) - m.y) < 26) {
          const owner = fighters.find(f => f.id === m.ownerId);
          applyMechHit(owner, target, 9, 0.58, 20, 32, false);
          projectiles.splice(i, 1);
          continue;
        }
      }
      if (m.life <= 0 || m.x < -40 || m.x > W + 40) projectiles.splice(i, 1);
    }

    // Update particles, shockwaves, manga SFX
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= simDt;
      p.x += p.vx * simDt;
      p.y += p.vy * simDt;
      p.vy += 180 * simDt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.life -= simDt;
      s.r = lerp(s.maxR, 8, clamp(s.life / s.maxLife, 0, 1));
      if (s.life <= 0) shockwaves.splice(i, 1);
    }
    for (let i = mangaOverlays.length - 1; i >= 0; i--) {
      mangaOverlays[i].life -= simDt;
      if (mangaOverlays[i].life <= 0) mangaOverlays.splice(i, 1);
    }

    // Camera: smooth 2x integer zoom crop when P1 is in Pilot Phase!
    const p1 = fighters[0];
    const wantZoom = p1.mode === 'pilot' && !p1.inPod && p1.splatTimer <= 0 ? 1 : 0;
    zoomMix = lerp(zoomMix, wantZoom, clamp(dt * 5.5, 0, 1));
    const targetCamX = clamp(p1.x, W / 4, W - W / 4);
    const targetCamY = clamp(p1.y - 14, H / 4, H - H / 4);
    camX = lerp(camX, targetCamX, clamp(dt * 6, 0, 1));
    camY = lerp(camY, targetCamY, clamp(dt * 6, 0, 1));
  }

  function getAnimName(f) {
    if (f.hitstun > 0) return 'hit';
    if (f.attackType) return f.attackType;
    if (f.shielding) return 'shield';
    if (!f.grounded) return 'jump';
    if (Math.abs(f.vx) > 18) return 'run';
    return 'idle';
  }

  function drawPilot(g, f, isGantry) {
    const set = pilotSprites[f.id][f.facing >= 0 ? 'R' : 'L'];
    let frameName = 'idle';
    if (f.splatTimer > 0) frameName = 'splat';
    else if (f.onLadder) frameName = 'climb';
    else if (f.attackType === 'poke') frameName = 'poke';
    else if (!f.grounded && !f.inPod) frameName = 'jump';
    else if (Math.abs(f.vx) > 12) frameName = Math.floor(f.animTime * 9) % 2 === 0 ? 'run0' : 'run1';

    const spr = set[frameName] || set.idle;
    const sc = isGantry ? 0.85 : 1.0;
    const dw = Math.round(spr.width * sc);
    const dh = Math.round(spr.height * sc);
    const dx = Math.round(f.x - dw / 2);
    const dy = Math.round(f.y - dh + 2);

    g.save();
    if (isGantry) g.globalAlpha = 0.90;
    if (f.invuln > 0 && Math.floor(time * 20) % 2 === 0) g.globalAlpha *= 0.55;
    g.drawImage(spr, dx, dy, dw, dh);

    // Glossy Bubble Pod around ejected pilot!
    if (f.inPod) {
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(Math.round(f.x), Math.round(f.y - 7), 11, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = 'rgba(125, 249, 255, 0.28)';
      g.fill();
      g.fillStyle = '#ffffff';
      g.fillRect(Math.round(f.x - 5), Math.round(f.y - 13), 3, 2);
    }

    // Tiny O2 bar & P1/BOT indicator chevron above pilot
    const o2Frac = clamp(f.o2 / O2_MAX, 0, 1);
    g.fillStyle = 'rgba(18, 28, 38, 0.72)';
    g.fillRect(Math.round(f.x - 8), dy - 6, 16, 3);
    g.fillStyle = o2Frac < 0.3 ? '#ff4a33' : '#58f0e8';
    g.fillRect(Math.round(f.x - 7), dy - 5, Math.round(14 * o2Frac), 1);
    g.restore();
  }

  function drawMech(g, f) {
    const parts = f.id === 'p1' ? partsP1 : partsP2;
    const ren = f.id === 'p1' ? renP1 : renP2;
    const anim = getAnimName(f);
    const animT = f.attackTimer > 0 ? 1 - f.attackTimer / f.attackDur : f.animTime;
    const instances = poseMech(anim, animT);
    const mechCv = ren.render(parts, instances, {
      yaw: f.yaw,
      sliceT,
      flash: f.flashTimer > 0,
    });

    // Ground shadow
    if (f.grounded) {
      g.fillStyle = 'rgba(20, 48, 66, 0.26)';
      g.beginPath();
      g.ellipse(Math.round(f.x), Math.round(f.y), 18, 4, 0, 0, Math.PI * 2);
      g.fill();
    }

    g.save();
    if (f.invuln > 0 && Math.floor(time * 18) % 2 === 0) g.globalAlpha = 0.6;
    g.drawImage(
      mechCv,
      Math.round(f.x - ren.originX),
      Math.round(f.y - ren.originY + 3)
    );

    // Attack visual arcs (Ground Sweep low cyan-vermilion wave, Smash crescent!)
    if (f.attackTimer > 0) {
      const prog = 1 - f.attackTimer / f.attackDur;
      if (f.attackType === 'sweep' && prog > 0.35) {
        g.strokeStyle = '#ff6a33';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(f.x + f.facing * 4, f.y - 3);
        g.lineTo(f.x + f.facing * 40, f.y - 3);
        g.stroke();
        g.fillStyle = 'rgba(255, 190, 90, 0.45)';
        g.fillRect(f.x + (f.facing > 0 ? 6 : -38), f.y - 8, 32, 6);
      } else if (f.attackType === 'smash' && prog > 0.32 && prog < 0.78) {
        g.strokeStyle = '#ffffff';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(f.x + f.facing * 12, f.y - 26, 26, f.facing > 0 ? -1.1 : Math.PI - 0.8, f.facing > 0 ? 0.8 : Math.PI + 1.1);
        g.stroke();
      }
    }

    // Glossy Frutiger Aero Bubble Shield
    if (f.shielding) {
      const r = 16 + (f.shieldHp / 100) * 14;
      g.fillStyle = 'rgba(125, 249, 255, 0.24)';
      g.beginPath();
      g.arc(Math.round(f.x), Math.round(f.y - 26), r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#e8ffff';
      g.lineWidth = 1.5;
      g.stroke();
    }
    g.restore();
  }

  function drawCutIn(g) {
    if (!cutIn) return;
    const p = clamp(cutIn.timer / cutIn.dur, 0, 1);
    const bandH = Math.round(92 * Math.sin(clamp(p * 3.5, 0, 1) * (Math.PI / 2)));
    const y0 = Math.round(H / 2 - bandH / 2);

    g.save();
    // Dark manga speed-line backdrop
    g.fillStyle = '#121924';
    g.fillRect(0, y0, W, bandH);
    g.fillStyle = '#ffffff';
    g.fillRect(0, y0, W, 3);
    g.fillRect(0, y0 + bandH - 3, W, 3);

    // Horizontal manga speed lines
    for (let i = 0; i < 24; i++) {
      const ly = y0 + 5 + ((i * 19 + Math.floor(cutIn.timer * 180)) % Math.max(8, bandH - 10));
      const lx = ((i * 97 + Math.floor(cutIn.timer * 680)) % (W + 120)) - 120;
      g.fillStyle = i % 3 === 0 ? '#38f8e8' : 'rgba(255,255,255,0.45)';
      g.fillRect(lx, ly, 70 + (i % 4) * 35, 2);
    }

    // Close-up of the Spare Mech head with eyes IGNITING!
    const ignited = p > 0.28;
    const cx = W / 2;
    const cy = H / 2 + 2;
    // Sharp Gundam/Xenogears head silhouette close-up
    g.fillStyle = '#e8f2f8';
    g.beginPath();
    g.moveTo(cx - 32, cy - 22);
    g.lineTo(cx + 32, cy - 22);
    g.lineTo(cx + 38, cy + 4);
    g.lineTo(cx + 20, cy + 26);
    g.lineTo(cx - 20, cy + 26);
    g.lineTo(cx - 38, cy + 4);
    g.closePath();
    g.fill();
    // Cheek vents & recessed dark visor cavity
    g.fillStyle = '#1b2230';
    g.fillRect(cx - 28, cy - 9, 56, 15);
    // Sharp faceplate & vermilion chin
    g.fillStyle = '#cbdbe6';
    g.fillRect(cx - 12, cy + 6, 24, 16);
    g.fillStyle = '#e04828';
    g.fillRect(cx - 6, cy + 16, 12, 7);
    // Iconic gold V-fin + center jewel
    g.fillStyle = '#f5c842';
    g.beginPath();
    g.moveTo(cx, cy - 13);
    g.lineTo(cx - 56, cy - 34);
    g.lineTo(cx - 48, cy - 22);
    g.lineTo(cx, cy - 6);
    g.lineTo(cx + 48, cy - 22);
    g.lineTo(cx + 56, cy - 34);
    g.closePath();
    g.fill();
    g.fillStyle = '#e04828';
    g.fillRect(cx - 4, cy - 15, 8, 9);

    // Eyes igniting!
    if (ignited) {
      const glow = clamp((p - 0.28) / 0.25, 0, 1);
      g.fillStyle = '#38f8e8';
      g.beginPath();
      g.moveTo(cx - 24, cy - 5); g.lineTo(cx - 6, cy - 2); g.lineTo(cx - 8, cy + 3); g.lineTo(cx - 22, cy + 2); g.closePath(); g.fill();
      g.beginPath();
      g.moveTo(cx + 24, cy - 5); g.lineTo(cx + 6, cy - 2); g.lineTo(cx + 8, cy + 3); g.lineTo(cx + 22, cy + 2); g.closePath(); g.fill();
      // Bright cyan-white anime lens flare cross
      g.fillStyle = '#ffffff';
      const fw = Math.round(76 * glow);
      g.fillRect(cx - 14 - fw / 2, cy - 2, fw, 2);
      g.fillRect(cx + 14 - fw / 2, cy - 2, fw, 2);
      g.fillRect(cx - 15, cy - 10 * glow, 2, 20 * glow);
      g.fillRect(cx + 13, cy - 10 * glow, 2, 20 * glow);
    }

    // Manga SFX & label
    g.fillStyle = '#ffffff';
    g.font = 'bold 14px monospace';
    g.textAlign = 'left';
    g.fillText('SPARE UNIT ONLINE', 22, y0 + 24);
    g.fillStyle = '#38f8e8';
    g.font = 'bold 20px sans-serif';
    g.textAlign = 'right';
    g.fillText('キィン!!', W - 20, y0 + bandH - 16);
    g.restore();
  }

  function drawHUD(g) {
    for (let idx = 0; idx < 2; idx++) {
      const f = fighters[idx];
      const isP1 = idx === 0;
      const x = isP1 ? 10 : W - 126;
      const y = H - 40;
      const cw = 116, ch = 32;

      // Frutiger Aero frosted glass HUD card
      g.fillStyle = 'rgba(20, 34, 48, 0.76)';
      g.fillRect(x, y, cw, ch);
      g.fillStyle = isP1 ? '#38f8e8' : '#ffcf38';
      g.fillRect(x, y, cw, 2);
      g.strokeStyle = 'rgba(255,255,255,0.45)';
      g.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);

      // Name + Mode
      g.font = 'bold 7px monospace';
      g.textAlign = 'left';
      g.fillStyle = '#eef8ff';
      g.fillText(isP1 ? 'P1 AERO-01' : 'BOT VALKYR', x + 5, y + 10);

      g.textAlign = 'right';
      g.fillStyle = f.mode === 'pilot' ? '#ff944d' : '#7df9ff';
      g.fillText(f.mode === 'pilot' ? 'PILOT' : 'MECH', x + cw - 5, y + 10);

      // Stocks pips (3)
      for (let s = 0; s < 3; s++) {
        g.fillStyle = s < f.stocks ? (isP1 ? '#38f8e8' : '#ffcf38') : 'rgba(255,255,255,0.18)';
        g.fillRect(x + 5 + s * 9, y + 16, 6, 6);
      }

      // Percent OR Pilot O2 + Scuffs
      if (f.mode === 'mech') {
        g.font = 'bold 14px monospace';
        g.textAlign = 'right';
        g.fillStyle = f.percent >= 100 ? '#ff4a33' : f.percent >= 55 ? '#ffcf38' : '#ffffff';
        g.fillText(`${f.percent}%`, x + cw - 5, y + 27);
      } else {
        g.font = 'bold 8px monospace';
        g.textAlign = 'right';
        g.fillStyle = f.o2 < 4.5 ? '#ff5544' : '#7df9ff';
        g.fillText(`O2 ${f.o2.toFixed(1)}s`, x + cw - 5, y + 21);
        g.fillStyle = '#ffb88c';
        g.fillText(`HP ${2 - f.scuffs}/2`, x + cw - 5, y + 29);
      }
    }

    // 2x Pilot Cam indicator
    if (zoomMix > 0.35) {
      g.fillStyle = 'rgba(20, 34, 48, 0.72)';
      g.fillRect(10, 8, 86, 13);
      g.fillStyle = '#7df9ff';
      g.font = 'bold 7px monospace';
      g.textAlign = 'left';
      g.fillText('2× PILOT CAM', 15, 17);
    }

    // Slices Explode badge
    if (sliceT > 0.05) {
      g.fillStyle = 'rgba(200, 64, 31, 0.88)';
      g.fillRect(W - 96, 8, 86, 13);
      g.fillStyle = '#fff';
      g.font = 'bold 7px monospace';
      g.textAlign = 'center';
      g.fillText('PLY2D SLICES', W - 53, 17);
    }

    // Victory banner
    if (winner) {
      g.fillStyle = 'rgba(14, 22, 32, 0.78)';
      g.fillRect(0, H / 2 - 34, W, 68);
      g.fillStyle = winner === 'p1' ? '#38f8e8' : '#ff5a36';
      g.fillRect(0, H / 2 - 34, W, 3);
      g.fillRect(0, H / 2 + 31, W, 3);
      g.font = 'bold 20px monospace';
      g.textAlign = 'center';
      g.fillStyle = '#ffffff';
      g.fillText(winner === 'p1' ? 'AERO-01 VICTORY' : 'VALKYR-02 WINS', W / 2, H / 2 - 4);
      g.font = 'bold 8px monospace';
      g.fillStyle = '#b8e8f8';
      g.fillText('PRESS R OR RESTART TO PLAY AGAIN', W / 2, H / 2 + 16);
    }
  }

  function render() {
    bctx.clearRect(0, 0, W, H);

    // 1. Frutiger Aero Sky, Glass Dome, Fish Aquarium, Bubbles
    stageArt.drawBackdrop(bctx, time);

    // 2. Render Hibernating Spare Mech on ply2d if bay is ready
    let spareCv = null;
    if (bay.state === 'ready') {
      const sparePose = poseMech('hibernate', time, { darkHead: true });
      spareCv = renSpare.render(partsSpare, sparePose, { yaw: 0.18, sliceT });
    }

    // 3. Background Gantry Layer (0.85 scale, ladders, refill tank, spare mech)
    stageArt.drawGantry(bctx, time, bay, spareCv);

    // Pilots on the Background Gantry
    for (const f of fighters) {
      if (f.mode === 'pilot' && f.layer === 'gantry') drawPilot(bctx, f, true);
    }

    // 4. Foreground Main Deck + 3 Platforms + Destroyed Mech Wrecks
    stageArt.drawForeground(bctx, time, wrecks);

    // 5. Front-layer Fighters (Mechs & Front Pilots)
    for (const f of fighters) {
      if (f.mode === 'mech') drawMech(bctx, f);
      else if (f.layer === 'front') drawPilot(bctx, f, false);
    }

    // 6. Projectiles, Shockwaves, Particles
    for (const m of projectiles) {
      bctx.fillStyle = '#ffffff';
      bctx.fillRect(Math.round(m.x - 4), Math.round(m.y - 2), 8, 4);
      bctx.fillStyle = m.color;
      bctx.fillRect(Math.round(m.x + (m.vx > 0 ? 1 : -4)), Math.round(m.y - 2), 3, 4);
    }
    for (const s of shockwaves) {
      const a = clamp(s.life / s.maxLife, 0, 1);
      bctx.strokeStyle = `rgba(125, 249, 255, ${a.toFixed(2)})`;
      bctx.lineWidth = 3;
      bctx.beginPath();
      bctx.arc(Math.round(s.x), Math.round(s.y), Math.round(s.r), 0, Math.PI * 2);
      bctx.stroke();
    }
    for (const p of particles) {
      bctx.fillStyle = p.color;
      bctx.fillRect(Math.round(p.x), Math.round(p.y), p.sz, p.sz);
    }

    // 7. Manga Impact Frames & Speed Lines!
    if (inkFlash > 0) {
      bctx.save();
      bctx.fillStyle = 'rgba(255,255,255,0.52)';
      bctx.fillRect(0, 0, W, H);
      bctx.strokeStyle = '#121822';
      bctx.lineWidth = 2;
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + time * 5;
        bctx.beginPath();
        bctx.moveTo(W / 2 + Math.cos(ang) * 95, H / 2 + Math.sin(ang) * 65);
        bctx.lineTo(W / 2 + Math.cos(ang) * 280, H / 2 + Math.sin(ang) * 220);
        bctx.stroke();
      }
      bctx.restore();
    }

    // 8. Manga SFX Overlays (ドン!! / バキッ! / スカッ!)
    for (const m of mangaOverlays) {
      const a = clamp(m.life / m.maxLife, 0, 1);
      bctx.save();
      bctx.translate(Math.round(m.x), Math.round(m.y - (1 - a) * 10));
      bctx.rotate(m.rot);
      bctx.font = 'bold 16px sans-serif';
      bctx.textAlign = 'center';
      bctx.lineWidth = 4;
      bctx.strokeStyle = '#ffffff';
      bctx.strokeText(m.text, 0, 0);
      bctx.fillStyle = m.color;
      bctx.fillText(m.text, 0, 0);
      bctx.restore();
    }

    // 9. Composite onto display canvas with optional 2x integer pilot zoom crop + screen shake!
    ctx.clearRect(0, 0, W, H);
    const sxShake = shake > 0 ? Math.round((Math.random() - 0.5) * shake) : 0;
    const syShake = shake > 0 ? Math.round((Math.random() - 0.5) * shake) : 0;

    if (zoomMix > 0.02 && !cutIn && !winner) {
      const z = lerp(1, 2, zoomMix);
      const sw = Math.round(W / z);
      const sh = Math.round(H / z);
      const sx = clamp(Math.round(camX - sw / 2), 0, W - sw);
      const sy = clamp(Math.round(camY - sh / 2), 0, H - sh);
      ctx.drawImage(buf, sx, sy, sw, sh, sxShake, syShake, W, H);
    } else {
      ctx.drawImage(buf, sxShake, syShake);
    }

    // 10. Cut-in banner & HUD drawn crisp at native 1x on top
    if (cutIn) drawCutIn(ctx);
    drawHUD(ctx);
  }

  function getPublicState() {
    return {
      time: +time.toFixed(2),
      winner,
      sliceT: +sliceT.toFixed(2),
      zoomMix: +zoomMix.toFixed(2),
      bay: { ...bay },
      cutIn: cutIn ? { fighterId: cutIn.fighterId, progress: +(cutIn.timer / cutIn.dur).toFixed(2) } : null,
      wrecks: wrecks.length,
      stats: { ...stats },
      p1: {
        mode: fighters[0].mode, layer: fighters[0].layer, stocks: fighters[0].stocks,
        percent: fighters[0].percent, scuffs: fighters[0].scuffs, o2: +fighters[0].o2.toFixed(2),
        x: Math.round(fighters[0].x), y: Math.round(fighters[0].y), inPod: fighters[0].inPod,
        holdFrames: fighters[0].holdFrames,
      },
      p2: {
        mode: fighters[1].mode, layer: fighters[1].layer, stocks: fighters[1].stocks,
        percent: fighters[1].percent, scuffs: fighters[1].scuffs, o2: +fighters[1].o2.toFixed(2),
        x: Math.round(fighters[1].x), y: Math.round(fighters[1].y), inPod: fighters[1].inPod,
      },
    };
  }

  // Main loop
  let rafId = 0;
  let lastTs = 0;
  let acc = 0;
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
    rafId = requestAnimationFrame(loop);
  }
  rafId = requestAnimationFrame(loop);

  // Public API + test hooks
  const api = {
    keys,
    reset,
    setSlices(on) { slicesTarget = on ? 1 : 0; },
    getSlices() { return slicesTarget > 0.5; },
    getState: getPublicState,
    setScriptedInput(inp) { scriptedInput = inp; },
    stepFrames(n = 1) { for (let i = 0; i < n; i++) step(FIXED_DT); render(); },
    // Clean helpers for automated playtest & video capture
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
        f.x = STAGE_GEOM.bay.x;
        f.y = STAGE_GEOM.bay.y;
        f.grounded = true;
      }
    },
    _scuff(id) {
      const f = fighters.find(x => x.id === id);
      const opp = fighters.find(x => x.id !== id);
      if (f && opp && f.mode === 'pilot') {
        f.invuln = 0;
        scuffPilot(opp, f);
      }
    },
    destroy() { cancelAnimationFrame(rafId); },
  };

  window.__AERO__ = api;
  return api;
}
