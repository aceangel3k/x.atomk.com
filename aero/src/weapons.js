import * as THREE from '../vendor/three.module.js?v=17';

const O2_MAX = 14;
const WEAPONS = {
  rail: { label: 'RAIL', ammo: 12, cd: 0.22 },
  rocket: { label: 'ROCKET', ammo: 3, cd: 0.85 },
  emp: { label: 'EMP', ammo: 2, cd: 0.7 },
  shield: { label: 'SHIELD', ammo: 1, cd: 0 },
};
const DROP_TABLE = ['rail', 'rail', 'rocket', 'rocket', 'emp', 'shield'];

function pixelTexture(draw) {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  draw(g);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function outlineRect(g, x, y, w, h, fill) {
  g.fillStyle = '#101820';
  g.fillRect(x - 1, y - 1, w + 2, h + 2);
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.fillRect(x, y, w, 1);
}

function weaponTexture(kind) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const ink = '#0b1520';
  function rect(x, y, w, h, fill) {
    g.fillStyle = ink;
    g.fillRect(x - 2, y - 2, w + 4, h + 4);
    g.fillStyle = fill;
    g.fillRect(x, y, w, h);
  }
  if (kind === 'rail') {
    rect(6, 24, 30, 12, '#1f8ea8');
    rect(32, 22, 18, 8, '#39d7ef');
    rect(12, 36, 9, 18, '#243646');
    g.fillStyle = '#d7fbff';
    g.fillRect(10, 26, 18, 3);
    g.fillStyle = '#f4ffff';
    g.fillRect(36, 24, 10, 2);
    g.fillStyle = '#0e6d82';
    g.fillRect(14, 32, 16, 3);
  } else if (kind === 'rocket') {
    rect(4, 22, 38, 16, '#2f6f86');
    rect(40, 18, 16, 24, '#ff6a2a');
    rect(2, 18, 8, 8, '#1c3340');
    rect(2, 34, 8, 8, '#1c3340');
    rect(16, 38, 8, 14, '#243848');
    g.fillStyle = '#9fefff';
    g.fillRect(10, 25, 22, 3);
    g.fillStyle = '#ffe2a8';
    g.fillRect(46, 23, 6, 14);
    g.fillStyle = '#c43d12';
    g.fillRect(40, 36, 16, 4);
  } else if (kind === 'emp') {
    g.fillStyle = ink;
    g.beginPath(); g.arc(32, 38, 20, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1f9a55';
    g.beginPath(); g.arc(32, 38, 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#b6ff6a';
    g.beginPath(); g.arc(32, 38, 7, 0, Math.PI * 2); g.fill();
    rect(27, 6, 10, 14, '#3dcf78');
    g.strokeStyle = '#f4ffe8';
    g.lineWidth = 3;
    g.beginPath(); g.arc(42, 10, 6, -0.2, Math.PI * 1.4); g.stroke();
    g.fillStyle = '#e9ffd2';
    g.fillRect(22, 30, 7, 4);
  } else {
    g.fillStyle = ink;
    g.beginPath(); g.arc(32, 30, 22, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1aa7d4';
    g.beginPath(); g.arc(32, 30, 18, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(186, 246, 255, 0.92)';
    g.beginPath(); g.arc(32, 30, 13, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#f4ffff';
    g.lineWidth = 3;
    g.beginPath(); g.arc(26, 24, 6, 0.6, 2.6); g.stroke();
    rect(25, 48, 14, 10, '#2b6f88');
    g.fillStyle = '#d7fbff';
    g.fillRect(28, 50, 8, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCrate() {
  const grp = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.28, 0.42, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0xf7fdff, metalness: 0.15, roughness: 0.18, emissive: 0x1a6070, emissiveIntensity: 0.25 })
  );
  body.rotation.z = Math.PI / 2;
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.30, 0.30, 0.16, 16),
    new THREE.MeshStandardMaterial({ color: 0x5ef0ff, metalness: 0.35, roughness: 0.16, emissive: 0x1ad4ea, emissiveIntensity: 0.45 })
  );
  band.rotation.z = Math.PI / 2;
  const chute = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.05, side: THREE.DoubleSide })
  );
  chute.position.y = 1.15;
  const stripe = new THREE.Mesh(
    new THREE.SphereGeometry(0.63, 14, 8, 0, Math.PI * 0.7, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0x7af4ff, roughness: 0.35, side: THREE.DoubleSide })
  );
  stripe.position.y = 1.15;
  grp.add(body, band, chute, stripe);
  grp.userData.chute = [chute, stripe];
  return grp;
}

function makeO2() {
  const grp = new THREE.Group();
  const tank = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.52, 14),
    new THREE.MeshStandardMaterial({ color: 0x5ef4ff, metalness: 0.35, roughness: 0.12, emissive: 0x19cfe0, emissiveIntensity: 0.55 })
  );
  tank.position.y = 0.28;
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, 0.1, 10),
    new THREE.MeshStandardMaterial({ color: 0xf4ffff, metalness: 0.5, roughness: 0.2 })
  );
  cap.position.y = 0.58;
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x7dffff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  glow.position.y = 0.3;
  grp.add(tank, cap, glow);
  return grp;
}

export function createWeapons(deps) {
  const { scene, WORLD_GEOM, spawnParticles, spawnMangaSfx, spawnShockwave, sfx, scuffPilot, calcKnockback } = deps;
  const textures = {
    rail: weaponTexture('rail'),
    rocket: weaponTexture('rocket'),
    emp: weaponTexture('emp'),
    shield: weaponTexture('shield'),
  };

  let pickups = [];
  let shots = [];
  let fx = [];
  let o2Timer = 2.2;
  let crateTimer = 4.5;
  let bayBlink = 0;

  function clearList(list) {
    for (const p of list) {
      if (p.mesh) scene.remove(p.mesh);
      if (p.mesh && p.mesh.geometry) p.mesh.geometry.dispose?.();
    }
    list.length = 0;
  }

  function reset() {
    clearList(pickups);
    clearList(shots);
    clearList(fx);
    o2Timer = 2.2;
    crateTimer = 4.5;
    bayBlink = 0;
  }

  function pilotOut(f) {
    return f.mode === 'pilot' && !f.ejecting && f.splatTimer <= 0;
  }
  function onFoot(f) {
    return pilotOut(f) && !f.inPod;
  }

  function layerZ(layer) {
    return layer === 'gantry' ? WORLD_GEOM.gantry.z + 0.78 : 0;
  }

  function spots(layer) {
    const out = [];
    if (layer === 'gantry') {
      const g = WORLD_GEOM.gantry;
      for (let x = g.x + 0.7; x <= g.x + g.w - 0.7; x += 0.8) {
        if (Math.abs(x - WORLD_GEOM.bay.x) < 1.6) continue;
        out.push({ x, y: g.y, layer: 'gantry' });
      }
    } else {
      for (const d of (WORLD_GEOM.solids || [WORLD_GEOM.mainDeck])) {
        for (let x = d.x + 0.8; x <= d.x + d.w - 0.8; x += 0.8) {
          if (Math.abs(x + 2.2) < 1.2 || Math.abs(x - 2.2) < 1.2) continue;
          out.push({ x, y: d.y, layer: 'front' });
        }
      }
      for (const sl of WORLD_GEOM.slopes || []) {
        for (let x = sl.x0 + 0.6; x <= sl.x1 - 0.4; x += 0.9) {
          const t = (x - sl.x0) / (sl.x1 - sl.x0);
          out.push({ x, y: sl.y0 + (sl.y1 - sl.y0) * t, layer: 'front' });
        }
      }
      for (const p of WORLD_GEOM.platforms) {
        for (let x = p.x + 0.5; x <= p.x + p.w - 0.5; x += 0.7) out.push({ x, y: p.y, layer: 'front' });
      }
    }
    return out;
  }

  function occupied(x, layer) {
    return pickups.some(p => p.layer === layer && Math.abs(p.x - x) < 1.1);
  }

  function spawnO2() {
    const layer = Math.random() < 0.35 ? 'gantry' : 'front';
    const choices = spots(layer).filter(s => !occupied(s.x, s.layer));
    if (!choices.length) return;
    const s = choices[(Math.random() * choices.length) | 0];
    const mesh = makeO2();
    mesh.position.set(s.x, s.y, layerZ(layer));
    scene.add(mesh);
    pickups.push({ kind: 'o2', weapon: null, x: s.x, y: s.y, layer, mesh, landed: true, vy: 0 });
  }

  function spawnCrate() {
    const layer = Math.random() < 0.22 ? 'gantry' : 'front';
    const choices = spots(layer).filter(s => !occupied(s.x, s.layer));
    if (!choices.length) return;
    const s = choices[(Math.random() * choices.length) | 0];
    const weapon = DROP_TABLE[(Math.random() * DROP_TABLE.length) | 0];
    const mesh = makeCrate();
    mesh.position.set(s.x, s.y + 7.2, layerZ(layer));
    scene.add(mesh);
    pickups.push({ kind: 'crate', weapon, x: s.x, y: s.y + 7.2, landY: s.y, layer, mesh, landed: false, vy: -1.35 });
  }

  function giveWeapon(f, weapon, ammo) {
    f.weapon = weapon;
    f.ammo = ammo ?? WEAPONS[weapon].ammo;
    f.weaponCd = 0;
  }

  function clearWeapon(f) {
    if (!f) return;
    f.weapon = null;
    f.ammo = 0;
  }

  function dropWeapon(f) {
    if (!f.weapon || !onFoot(f)) return;
    const weapon = f.weapon;
    const ammo = f.ammo;
    clearWeapon(f);
    const mesh = makeCrate();
    mesh.userData.chute.forEach(c => { c.visible = false; });
    mesh.position.set(f.x + f.facing * 0.9, f.y, f.z);
    scene.add(mesh);
    pickups.push({ kind: 'crate', weapon, ammo, x: f.x + f.facing * 0.9, y: f.y, landY: f.y, layer: f.layer, mesh, landed: true, vy: 0, ignoreId: f.id, ignoreT: 0.55 });
    sfx.pop();
  }

  function addFx(mesh, life) {
    scene.add(mesh);
    fx.push({ mesh, life, max: life });
  }

  function burst(x, y, z, color, scale = 1) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.35 * scale, 12, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    m.position.set(x, y, z);
    addFx(m, 0.28);
  }

  function popup(text, x, y, z, color) {
    spawnMangaSfx(text, x, y, z, color, 0.55);
  }

  function guardMech(target) {
    target.pilotWeaponGuard = 1.6;
  }

  function damageMech(attacker, target, dmg, kb, angleDeg) {
    if (target.mode !== 'mech' || target.invuln > 0) return;
    target.percent = Math.min(999, Math.round(target.percent + dmg));
    target.flashTimer = 0.12;
    guardMech(target);
    if (kb > 0) {
      let speed = calcKnockback(target.percent, dmg, 100, kb, 18);
      speed = Math.min(speed, 7.2);
      const rad = angleDeg * Math.PI / 180;
      const dir = target.x >= attacker.x ? 1 : -1;
      // Keep the predicted slide inside the side blast zones.
      const travel = Math.abs(Math.cos(rad) * speed) * 0.55;
      if (dir > 0 && target.x + travel > WORLD_GEOM.blastZones.right - 1.4) speed *= 0.25;
      if (dir < 0 && target.x - travel < WORLD_GEOM.blastZones.left + 1.4) speed *= 0.25;
      target.vx = Math.cos(rad) * speed * dir;
      target.vy = Math.min(4.2, Math.sin(rad) * speed);
      target.grounded = false;
      target.hitstun = Math.max(target.hitstun, 0.18);
    } else {
      target.hitstun = Math.max(target.hitstun, 0.08);
      target.vx *= 0.35;
    }
  }

  function hitPilot(attacker, target) {
    if (!target || target.mode !== 'pilot') return;
    scuffPilot(attacker, target);
  }

  function fire(f, fighters) {
    if (!onFoot(f) || !f.weapon || f.weapon === 'shield') return;
    if (f.weaponCd > 0 || f.ammo <= 0 || f.hitstun > 0) return;
    const def = WEAPONS[f.weapon];
    f.weaponCd = def.cd;
    f.ammo -= 1;
    const z = f.z;
    const x = f.x + f.facing * 0.42;
    const y = f.y + 0.62;
    if (f.weapon === 'rail') {
      const mesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.045, 0.55, 3, 6),
        new THREE.MeshBasicMaterial({ color: 0xb8ffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      mesh.rotation.z = Math.PI / 2;
      mesh.position.set(x, y, z);
      scene.add(mesh);
      shots.push({ kind: 'rail', owner: f.id, x, y, z, vx: f.facing * 28, vy: 0, life: 0.7, layer: f.layer, mesh, smoke: 0 });
      sfx.rail();
    } else if (f.weapon === 'rocket') {
      const mesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.08, 0.28, 3, 8),
        new THREE.MeshBasicMaterial({ color: 0xffd2a0 })
      );
      mesh.rotation.z = Math.PI / 2;
      mesh.position.set(x, y, z);
      scene.add(mesh);
      shots.push({ kind: 'rocket', owner: f.id, x, y, z, vx: f.facing * 9.5, vy: 0.4, life: 2.2, layer: f.layer, mesh, smoke: 0 });
      sfx.rocket();
    } else if (f.weapon === 'emp') {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xb6ff8a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      mesh.position.set(x, y, z);
      scene.add(mesh);
      shots.push({ kind: 'emp', owner: f.id, x, y, z, vx: f.facing * 7.2, vy: 5.4, life: 2.4, layer: f.layer, mesh, smoke: 0 });
      sfx.emp();
    }
    if (f.ammo <= 0) clearWeapon(f);
  }

  function ownerOf(fighters, id) {
    return fighters.find(f => f.id === id);
  }

  function explodeRocket(p, fighters) {
    burst(p.x, p.y, p.z, 0xffb15a, 2.4);
    spawnParticles(p.x, p.y, p.z, 0xff8a3a, 16, 7);
    spawnShockwave(p.x, p.y, p.z, 0xffc27a);
    spawnMangaSfx('ドカン', p.x, p.y + 1.1, p.z, '#c84a18', 0.6);
    sfx.boom();
    const owner = ownerOf(fighters, p.owner);
    for (const f of fighters) {
      const dx = f.x - p.x;
      const dy = (f.y + (f.mode === 'mech' ? 1.6 : 0.45)) - p.y;
      const dist = Math.hypot(dx, dy);
      if (f.mode === 'mech' && dist < 2.3) {
        damageMech(owner || f, f, 9, 0.72, 42);
      } else if (f.mode === 'pilot' && f.layer === p.layer && dist < 1.7 && !f.ejecting && !f.inPod) {
        hitPilot(owner || f, f);
      }
    }
  }

  function explodeEmp(p, fighters, bay) {
    burst(p.x, p.y, p.z, 0x9dffb0, 2.1);
    spawnMangaSfx('ビリッ', p.x, p.y + 1.0, p.z, '#1f8a4a', 0.55);
    sfx.emp();
    const owner = ownerOf(fighters, p.owner);
    for (const f of fighters) {
      if (f.id === p.owner) continue;
      const dist = Math.hypot(f.x - p.x, (f.y + (f.mode === 'mech' ? 1.5 : 0.4)) - p.y);
      if (f.mode === 'mech' && dist < 2.4) {
        damageMech(owner || f, f, 4, 0, 0);
        f.stun = Math.max(f.stun || 0, 1.0);
        f.shielding = false;
        f.shieldHp = 0;
        f.vx = 0;
        for (let k = 0; k < 3; k++) {
          const arc = new THREE.Mesh(
            new THREE.TorusGeometry(0.7 + k * 0.25, 0.035, 6, 16),
            new THREE.MeshBasicMaterial({ color: 0xc8ff9a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
          );
          arc.position.set(f.x, f.y + 1.6, f.z + 0.4);
          arc.rotation.y = k;
          addFx(arc, 0.7);
        }
      }
      if (f.mode === 'pilot' && f.layer === p.layer && dist < 1.8 && bay && bay.holderId === f.id) {
        f.holdFrames = 0;
        bay.holderId = null;
        bay.holdProgress = 0;
        bayBlink = 0.8;
      }
    }
  }

  function surfaceY(x, layer, fromY) {
    if (layer === 'gantry') return WORLD_GEOM.gantry.y;
    let y = -99;
    for (const d of (WORLD_GEOM.solids || [])) {
      if (x >= d.x && x <= d.x + d.w && d.y <= fromY + 0.2 && d.y > y) y = d.y;
    }
    for (const sl of WORLD_GEOM.slopes || []) {
      if (x >= sl.x0 && x <= sl.x1) {
        const sy = sl.y0 + (sl.y1 - sl.y0) * ((x - sl.x0) / (sl.x1 - sl.x0));
        if (sy <= fromY + 0.2 && sy > y) y = sy;
      }
    }
    for (const p of WORLD_GEOM.platforms) {
      if (x >= p.x && x <= p.x + p.w && p.y <= fromY + 0.2 && p.y > y) y = p.y;
    }
    return y;
  }

  function update(dt, fighters, bay) {
    bayBlink = Math.max(0, bayBlink - dt);
    for (const f of fighters) {
      f.weaponCd = Math.max(0, (f.weaponCd || 0) - dt);
      f.o2Flash = Math.max(0, (f.o2Flash || 0) - dt);
      f.stun = Math.max(0, (f.stun || 0) - dt);
      f.pilotWeaponGuard = Math.max(0, (f.pilotWeaponGuard || 0) - dt);
      if (f.mode !== 'pilot' || f.splatTimer > 0) {
        if (f.weapon) clearWeapon(f);
      }
    }

    const pilots = fighters.filter(pilotOut);
    const foot = fighters.filter(onFoot);
    if (pilots.length) {
      o2Timer -= dt;
      const o2Count = pickups.filter(p => p.kind === 'o2').length;
      if (o2Timer <= 0 && o2Count < 2) {
        spawnO2();
        o2Timer = 6;
      }
    } else o2Timer = Math.min(o2Timer, 2.2);

    if (foot.length) {
      crateTimer -= dt;
      const crates = pickups.filter(p => p.kind === 'crate').length;
      if (crateTimer <= 0 && crates < 1) {
        spawnCrate();
        crateTimer = 10 + Math.random() * 5;
      }
    }

    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      if (!p.landed) {
        p.vy = Math.max(-1.7, p.vy - 0.4 * dt);
        p.y += p.vy * dt;
        if (p.y <= p.landY) {
          p.y = p.landY;
          p.landed = true;
          p.mesh.userData.chute.forEach(c => { c.visible = false; });
        }
      }
      p.mesh.position.set(p.x, p.y + (p.kind === 'o2' ? Math.sin(performance.now() * 0.004) * 0.04 : 0), layerZ(p.layer));
      if (!p.landed) continue;
      if (p.ignoreT > 0) p.ignoreT -= dt;
      for (const f of foot) {
        if (p.ignoreT > 0 && p.ignoreId === f.id) continue;
        if (f.layer !== p.layer) continue;
        if (Math.abs(f.x - p.x) > 0.62 || Math.abs(f.y - p.y) > 0.85) continue;
        if (p.kind === 'o2') {
          if (f.o2 >= O2_MAX - 0.05) continue;
          f.o2 = Math.min(O2_MAX, f.o2 + 5);
          f.o2Flash = 0.55;
          spawnParticles(p.x, p.y + 0.4, layerZ(p.layer), 0x9fffff, 12, 4);
          popup('+5', p.x, p.y + 1.1, layerZ(p.layer), '#148ea0');
          sfx.pickup();
        } else {
          if (f.weapon) continue;
          giveWeapon(f, p.weapon, p.ammo);
          spawnParticles(p.x, p.y + 0.5, layerZ(p.layer), 0xffffff, 10, 4);
          popup(WEAPONS[p.weapon].label, p.x, p.y + 1.2, layerZ(p.layer), '#146878');
          sfx.pickup();
        }
        scene.remove(p.mesh);
        pickups.splice(i, 1);
        break;
      }
    }

    for (let i = shots.length - 1; i >= 0; i--) {
      const p = shots[i];
      p.life -= dt;
      if (p.kind === 'emp') p.vy -= 12 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.mesh.position.set(p.x, p.y, p.z);
      if (p.kind === 'rocket') {
        p.smoke -= dt;
        if (p.smoke <= 0) {
          p.smoke = 0.05;
          spawnParticles(p.x - Math.sign(p.vx) * 0.2, p.y, p.z, 0xdde6ea, 1, 1.2);
        }
      }
      let remove = p.life <= 0;
      const ground = surfaceY(p.x, p.layer, p.y);
      if (p.kind === 'emp' && p.vy < 0 && p.y <= ground + 0.12) {
        explodeEmp(p, fighters, bay);
        remove = true;
      }
      if (p.kind === 'rocket' && p.y <= ground + 0.1 && ground > -50) {
        explodeRocket(p, fighters);
        remove = true;
      }
      if (!remove) {
        for (const f of fighters) {
          if (f.id === p.owner || f.splatTimer > 0 || f.ejecting) continue;
          if (f.mode === 'pilot' && (f.layer !== p.layer || f.inPod)) continue;
          const cy = f.y + (f.mode === 'mech' ? 1.7 : 0.5);
          const rx = f.mode === 'mech' ? 1.15 : 0.48;
          const ry = f.mode === 'mech' ? 1.7 : 0.55;
          if (Math.abs(f.x - p.x) < rx && Math.abs(cy - p.y) < ry) {
            const owner = ownerOf(fighters, p.owner);
            if (p.kind === 'rail') {
              if (f.mode === 'mech') damageMech(owner, f, 2, 0, 0);
              else hitPilot(owner, f);
              burst(p.x, p.y, p.z, 0xb8ffff, 0.8);
            } else if (p.kind === 'rocket') {
              explodeRocket(p, fighters);
            } else if (p.kind === 'emp') {
              explodeEmp(p, fighters, bay);
            }
            remove = true;
            break;
          }
        }
      }
      if (Math.abs(p.x) > 18) remove = true;
      if (remove) {
        scene.remove(p.mesh);
        shots.splice(i, 1);
      }
    }

    for (let i = fx.length - 1; i >= 0; i--) {
      const e = fx[i];
      e.life -= dt;
      const k = Math.max(0, e.life / e.max);
      e.mesh.scale.setScalar(1 + (1 - k) * 1.6);
      if (e.mesh.material) e.mesh.material.opacity = 0.85 * k;
      if (e.life <= 0) {
        scene.remove(e.mesh);
        fx.splice(i, 1);
      }
    }

    // Safety net: pilot weapons cannot eject a mech by themselves.
    for (const f of fighters) {
      if (f.mode !== 'mech' || !(f.pilotWeaponGuard > 0)) continue;
      const bz = WORLD_GEOM.blastZones;
      if (f.x < bz.left + 0.4) { f.x = bz.left + 0.4; f.vx = Math.abs(f.vx) * 0.3; }
      if (f.x > bz.right - 0.4) { f.x = bz.right - 0.4; f.vx = -Math.abs(f.vx) * 0.3; }
      if (f.y > bz.top - 0.4) { f.y = bz.top - 0.4; f.vy = -Math.abs(f.vy) * 0.2; }
      if (f.y < bz.bottom + 0.6) { f.y = bz.bottom + 0.6; f.vy = Math.abs(f.vy) * 0.2; }
    }
  }

  function onScuff(target) {
    if (!target || target.weapon !== 'shield') return false;
    clearWeapon(target);
    target.invuln = Math.max(target.invuln, 0.45);
    burst(target.x, target.y + 0.6, target.z, 0xb8f7ff, 1.6);
    spawnShockwave(target.x, target.y, target.z, 0xd8ffff);
    spawnMangaSfx('ポンッ', target.x, target.y + 1.2, target.z, '#1a7f96', 0.45);
    sfx.pop();
    return true;
  }

  function handlePilotInput(f, inp, fighters) {
    if (!onFoot(f)) return false;
    if (inp.specialPressed && f.weapon) {
      dropWeapon(f);
      return true;
    }
    if (inp.attackPressed && f.weapon && f.weapon !== 'shield') {
      fire(f, fighters);
      return true;
    }
    return !!(f.weapon && f.weapon !== 'shield' && inp.attackPressed);
  }

  function botThink(bot, opp, dt) {
    if (!onFoot(bot)) return null;
    bot.botWeaponCd = Math.max(0, (bot.botWeaponCd || 0) - dt);
    const same = (p) => p.layer === bot.layer;
    let goal = null;
    if (bot.o2 < 7.5) {
      const cans = pickups.filter(p => p.kind === 'o2' && p.landed && same(p));
      cans.sort((a, b) => Math.abs(a.x - bot.x) - Math.abs(b.x - bot.x));
      if (cans[0] && Math.abs(cans[0].x - bot.x) < 7) goal = cans[0];
    }
    if (!goal && !bot.weapon) {
      const crates = pickups.filter(p => p.kind === 'crate' && same(p));
      crates.sort((a, b) => Math.abs(a.x - bot.x) - Math.abs(b.x - bot.x));
      if (crates[0] && Math.abs(crates[0].x - bot.x) < 6.5) goal = crates[0];
    }
    const out = {};
    if (goal) {
      if (goal.x > bot.x + 0.25) out.right = true;
      else if (goal.x < bot.x - 0.25) out.left = true;
      out.seek = true;
    }
    if (!bot.weapon || bot.botWeaponCd > 0) return Object.keys(out).length ? out : null;
    const dx = opp.x - bot.x;
    const adx = Math.abs(dx);
    const facingTarget = Math.sign(dx || 1) === bot.facing;
    if (!facingTarget && adx > 0.4) {
      if (dx > 0) out.right = true; else out.left = true;
      return out;
    }
    if (bot.weapon === 'emp' && opp.mode === 'mech' && adx < 4.2 && adx > 1.1) {
      out.specialPressed = false;
      out.attackPressed = true;
      bot.botWeaponCd = 1.3;
    } else if (bot.weapon === 'rocket' && adx > 2.6 && adx < 8.5) {
      out.attackPressed = true;
      bot.botWeaponCd = 1.5;
    } else if (bot.weapon === 'rail' && adx < 9) {
      out.attackPressed = true;
      bot.botWeaponCd = 0.55;
    }
    return Object.keys(out).length ? out : null;
  }

  const HAND = {
    idle0: [0.30, 0.56], idle1: [0.30, 0.54], idle2: [0.30, 0.56], idle3: [0.31, 0.55],
    run0: [0.36, 0.52], run1: [0.34, 0.48], run2: [0.34, 0.48], run3: [0.36, 0.52], run4: [0.38, 0.48], run5: [0.38, 0.48],
    jumpUp: [0.32, 0.60], jumpFall: [0.32, 0.58],
    climb0: [0.22, 0.73], climb1: [0.20, 0.76], climb2: [0.22, 0.72], climb3: [0.24, 0.74],
    poke0: [0.34, 0.54], poke1: [0.52, 0.50], poke2: [0.50, 0.52],
    holdE0: [0.28, 0.83], holdE1: [0.28, 0.80],
    hit: [0.18, 0.56], splat: [0.20, 0.06], pod: [0.30, 0.48],
  };

  function syncVisuals(fighters, nodes) {
    for (const f of fighters) {
      const node = nodes[f.id];
      if (!node) continue;
      if (!node.weaponSpr) {
        const spr = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }));
        spr.renderOrder = 42;
        spr.scale.set(1.28, 1.28, 1);
        node.grp.add(spr);
        node.weaponSpr = spr;
      }
      const show = onFoot(f) && !!f.weapon;
      node.weaponSpr.visible = show;
      if (!show) continue;
      node.weaponSpr.material.map = textures[f.weapon];
      node.weaponSpr.material.map.needsUpdate = true;
      node.weaponSpr.material.needsUpdate = true;
      const dir = f.facing >= 0 ? 1 : -1;
      const hand = HAND[node.frame] || HAND.idle0;
      const size = f.weapon === 'rocket' ? 1.9 : f.weapon === 'rail' ? 2.15 : 1.7;
      node.weaponSpr.position.set(dir * (hand[0] + 0.18), hand[1] - 0.02, 0.42);
      node.weaponSpr.scale.set(dir * size, size, 1);
      if (f.weapon === 'rocket') {
        node.weaponSpr.position.y += 0.42;
        node.weaponSpr.position.x -= dir * 0.22;
      }
    }
  }

  function drawIcon(hud, kind, x, y, s) {
    const img = textures[kind] && textures[kind].image;
    if (!img) return;
    hud.save();
    hud.imageSmoothingEnabled = false;
    hud.drawImage(img, x, y, 16 * s, 16 * s);
    hud.restore();
  }

  function drawHud(hud, W, H, s, fighters, layout) {
    for (let idx = 0; idx < fighters.length; idx++) {
      const f = fighters[idx];
      if (f.mode !== 'pilot' || !f.weapon) continue;
      const isP1 = idx === 0;
      const card = layout && layout.cards[idx];
      const x = card ? (isP1 ? card.x + 2 * s : card.x + card.cw - 68 * s) : (isP1 ? 12 * s : W - 78 * s);
      const y = card ? (layout.touch ? card.y + card.ch + 6 * s : card.y - 24 * s) : H - 58 * s;
      hud.fillStyle = 'rgba(12, 28, 40, 0.72)';
      hud.fillRect(x, y, 66 * s, 20 * s);
      drawIcon(hud, f.weapon, x + 2 * s, y + 2 * s, s);
      hud.fillStyle = '#eaffff';
      hud.font = 'bold ' + Math.round(7 * s) + 'px monospace';
      hud.textAlign = 'left';
      hud.fillText(WEAPONS[f.weapon].label + ' ' + f.ammo, x + 20 * s, y + 13 * s);
    }
    if (bayBlink > 0) {
      hud.save();
      hud.globalAlpha = 0.35 + 0.35 * Math.sin(bayBlink * 30);
      hud.fillStyle = '#b6ff8a';
      hud.fillRect(W / 2 - 40 * s, 18 * s, 80 * s, 4 * s);
      hud.restore();
    }
    for (const f of fighters) {
      if (f.mode === 'pilot' && f.o2Flash > 0) {
        hud.save();
        hud.globalAlpha = Math.min(1, f.o2Flash * 2);
        hud.strokeStyle = '#d8ffff';
        hud.lineWidth = 2 * s;
        const isP1 = f.id === 'p1';
        const card = layout && layout.cards[f.id === 'p1' ? 0 : 1];
        const cw = 118 * s, ch = 34 * s;
        const x = card ? card.x : (isP1 ? 10 * s : W - cw - 10 * s);
        const y = card ? card.y : H - ch - 10 * s;
        hud.strokeRect(x - 2 * s, y - 2 * s, cw + 4 * s, ch + 4 * s);
        hud.restore();
      }
    }
  }

  function debug() {
    return {
      pickups: pickups.map(p => ({ kind: p.kind, weapon: p.weapon, x: +p.x.toFixed(2), y: +p.y.toFixed(2), layer: p.layer, landed: p.landed })),
      shots: shots.map(p => ({ kind: p.kind, owner: p.owner, x: +p.x.toFixed(2), y: +p.y.toFixed(2) })),
    };
  }

  function spawnPickup(kind, weapon, x, y, layer) {
    const mesh = kind === 'o2' ? makeO2() : makeCrate();
    if (kind === 'crate') mesh.userData.chute.forEach(c => { c.visible = false; });
    mesh.position.set(x, y, layerZ(layer));
    scene.add(mesh);
    pickups.push({ kind, weapon: weapon || null, x, y, landY: y, layer, mesh, landed: true, vy: 0 });
  }

  return { reset, update, drawHud, syncVisuals, onScuff, clearWeapon, handlePilotInput, botThink, debug, spawnPickup, giveWeapon };
}
