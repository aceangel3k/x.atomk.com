import * as THREE from '../vendor/three.module.js';

// Frutiger Aero Utopia City & Glass Atrium Deck 07
// Inspired by the attached reference: glossy curved chrome-and-glass towers,
// central tapered observation spire with cantilevered glass rings, giant geodesic dome,
// curved elevated monorail with moving train, floating silver craft, lush emerald lawns,
// reflective turquoise water basin with white arches, bright sunlit sky + lens flare.

export const WORLD_GEOM = {
  mainDeck: { x: -7.8, y: 0, w: 15.6, h: 0.9 },
  platforms: [
    { x: -9.6, y: 2.6, w: 4.4, h: 0.32 },  // left
    { x: 5.2,  y: 2.6, w: 4.4, h: 0.32 },  // right
    { x: -2.3, y: 6.95, w: 4.6, h: 0.26 }, // top-center (cleanly above spare bay!)
  ],
  gantry: { x: -4.8, y: 3.6, w: 9.6, h: 0.30, z: -3.6 },
  ladders: [
    { x: -4.2, y0: 0, y1: 3.6 },
    { x: 4.2,  y0: 0, y1: 3.6 },
  ],
  bay: { x: 0, y: 3.6, z: -3.6, r: 1.35 },
  blastZones: { left: -15.0, right: 15.0, top: 12.6, bottom: -6.8 },
};

function makeCanvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSkyTex() {
  return makeCanvasTex(512, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0.0,  '#1264c4');
    gr.addColorStop(0.28, '#38a6ea');
    gr.addColorStop(0.55, '#7cd4fa');
    gr.addColorStop(0.76, '#c4eefc');
    gr.addColorStop(1.0,  '#eefcff');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
}

function makeSunFlareTex() {
  return makeCanvasTex(256, 256, (g, w, h) => {
    const cx = w / 2, cy = h / 2;
    const gr = g.createRadialGradient(cx, cy, 4, cx, cy, w * 0.48);
    gr.addColorStop(0.0,  'rgba(255,255,255,1.0)');
    gr.addColorStop(0.16, 'rgba(255,253,230,0.85)');
    gr.addColorStop(0.38, 'rgba(180,240,255,0.28)');
    gr.addColorStop(0.72, 'rgba(120,220,255,0.08)');
    gr.addColorStop(1.0,  'rgba(120,220,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    // Crisp star rays
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * (w * 0.46), cy + Math.sin(a) * (h * 0.46));
      g.stroke();
    }
  });
}

function makeGlassTowerTex() {
  return makeCanvasTex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, '#eefaff');
    gr.addColorStop(0.3, '#88d6f4');
    gr.addColorStop(0.65, '#3b98cc');
    gr.addColorStop(1, '#1a5e94');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    // Glossy reflection bands
    g.fillStyle = 'rgba(255,255,255,0.26)';
    g.beginPath();
    g.moveTo(0, h * 0.15); g.lineTo(w, 0); g.lineTo(w, h * 0.25); g.lineTo(0, h * 0.42);
    g.closePath(); g.fill();
    // Window mullion grid
    g.strokeStyle = 'rgba(235, 250, 255, 0.55)';
    g.lineWidth = 2;
    for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y <= h; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
}

function makeGrassTex() {
  return makeCanvasTex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#5ad66a');
    gr.addColorStop(0.5, '#36b04b');
    gr.addColorStop(1, '#1e8238');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 650; i++) {
      const x = (i * 97) % w, y = (i * 53) % h;
      g.fillStyle = i % 2 === 0 ? 'rgba(170,255,150,0.22)' : 'rgba(18,88,34,0.18)';
      g.fillRect(x, y, 2, 5);
    }
  });
}

function makeCloudTex() {
  return makeCanvasTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (const [px, py, r] of [[0.26, 0.62, 46], [0.46, 0.48, 58], [0.66, 0.56, 48], [0.80, 0.66, 34]]) {
      const gr = g.createRadialGradient(px * w, py * h, 4, px * w, py * h, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.92)');
      gr.addColorStop(0.55, 'rgba(240,252,255,0.48)');
      gr.addColorStop(1, 'rgba(240,252,255,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(px * w, py * h, r, 0, Math.PI * 2); g.fill();
    }
  });
}

function makeDeckLabelTex() {
  return makeCanvasTex(512, 64, (g, w, h) => {
    g.fillStyle = '#f2f9fc';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#6cf6ff';
    g.fillRect(0, 0, w, 10);
    g.fillStyle = '#b6d8e8';
    g.fillRect(0, h - 10, w, 10);
    // Fresh green eco-strips
    g.fillStyle = '#2dc66d';
    g.fillRect(26, 22, 64, 18);
    g.fillRect(w - 90, 22, 64, 18);
    g.fillStyle = '#1d4056';
    g.font = 'bold 24px monospace';
    g.textAlign = 'center';
    g.fillText('AERO ATRIUM · DECK 07', w / 2, 40);
  });
}

export function createAeroWorld(scene) {
  const skyTex = makeSkyTex();
  const glassTex = makeGlassTowerTex();
  glassTex.wrapS = glassTex.wrapT = THREE.RepeatWrapping;
  glassTex.repeat.set(2, 3);
  const grassTex = makeGrassTex();
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(6, 4);

  // 1. Sky Backdrop Dome (far behind city)
  const skyMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 95),
    new THREE.MeshBasicMaterial({ map: skyTex, depthWrite: false })
  );
  skyMesh.position.set(0, 18, -56);
  scene.add(skyMesh);

  // Radiant Sun + Lens Flare Sprite (top-right, like the reference image!)
  const sunSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: makeSunFlareTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  sunSprite.position.set(16, 17, -42);
  sunSprite.scale.set(18, 18, 1);
  scene.add(sunSprite);

  // Drifting Frutiger Aero Clouds (multi-depth parallax!)
  const cloudTex = makeCloudTex();
  const clouds = [];
  for (let i = 0; i < 9; i++) {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.72, depthWrite: false })
    );
    const x = -38 + i * 10 + (i % 3) * 3;
    const y = 9 + (i % 4) * 3.2;
    const z = -44 + (i % 3) * 6;
    sp.position.set(x, y, z);
    sp.scale.set(13 + (i % 3) * 4, 6.2 + (i % 2) * 1.8, 1);
    sp.visible = false;
    scene.add(sp);
    clouds.push({ mesh: sp, speed: 0.28 + (i % 3) * 0.14 });
  }

  // Materials for Frutiger Aero City
  const matChrome = new THREE.MeshStandardMaterial({ color: 0xe6f2f8, metalness: 0.78, roughness: 0.18 });
  const matWhiteGloss = new THREE.MeshStandardMaterial({ color: 0xf8fdff, emissive: 0x1a3848, emissiveIntensity: 0.22, metalness: 0.18, roughness: 0.16 });
  const matTowerGlass = new THREE.MeshStandardMaterial({ map: glassTex, metalness: 0.45, roughness: 0.14 });
  const matAquaGlow = new THREE.MeshBasicMaterial({ color: 0x6ef6ff });
  const matGrass = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.72, metalness: 0.05 });
  const matWater = new THREE.MeshStandardMaterial({ color: 0x3ecae8, metalness: 0.55, roughness: 0.12, transparent: true, opacity: 0.86 });

  // 2. Lush Emerald Rolling Lawn & Reflective Turquoise Water Basin (mid/far ground)
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(140, 62), matGrass);
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(-14, -7.2, -26);
  scene.add(lawn);

  const water = new THREE.Mesh(new THREE.PlaneGeometry(66, 36), matWater);
  water.rotation.x = -Math.PI / 2;
  water.name = 'waterBasin';
  water.position.set(18, -7.0, -20);
  scene.add(water);

  // Curved white stone walkway bordering the water (like the reference image!)
  const pathMesh = new THREE.Mesh(
    new THREE.RingGeometry(11.5, 13.4, 36, 1, 0.2, Math.PI * 0.85),
    matWhiteGloss
  );
  pathMesh.rotation.x = -Math.PI / 2;
  pathMesh.position.set(14, -6.92, -16);
  scene.add(pathMesh);

  // 3. Central Tapered Observation Spire with Cantilevered Glass Rings (iconic centerpiece!)
  const spireGroup = new THREE.Group();
  spireGroup.position.set(2.5, -7.2, -30);
  const spireCore = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.72, 17, 16), matTowerGlass);
  spireCore.position.y = 8.5;
  spireGroup.add(spireCore);
  for (const [ry, rTop, rBot] of [[7.5, 3.6, 2.2], [13.5, 4.2, 2.6], [16.2, 2.8, 3.8]]) {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 1.1, 20), matChrome);
    disc.position.y = ry;
    spireGroup.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry((rTop + rBot) * 0.5, 0.14, 8, 24), matAquaGlow);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = ry;
    spireGroup.add(rim);
  }
  const needle = new THREE.Mesh(new THREE.ConeGeometry(0.28, 4.2, 8), matChrome);
  needle.position.y = 19.0;
  spireGroup.add(needle);
  scene.add(spireGroup);

  // 4. Giant Glowing Geodesic Dome (left-center mid-distance!)
  const domeGroup = new THREE.Group();
  domeGroup.position.set(-10.5, -7.2, -32);
  const domeGeo = new THREE.SphereGeometry(7.2, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const domeSolid = new THREE.Mesh(domeGeo, new THREE.MeshStandardMaterial({
    color: 0xb6eefc, metalness: 0.4, roughness: 0.15, transparent: true, opacity: 0.62,
  }));
  const domeWire = new THREE.Mesh(domeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.55 }));
  domeGroup.add(domeSolid, domeWire);
  scene.add(domeGroup);

  // 5. Flanking Curved Glass & Chrome Skyscrapers
  const towerSpecs = [
    [-26, -34, 4.4, 24, 3.8],
    [-20, -30, 3.6, 18, 3.2],
    [-16, -36, 3.8, 15, 3.6],
    [14,  -33, 4.2, 19, 3.8],
    [22,  -29, 4.8, 22, 4.0],
    [29,  -35, 5.2, 26, 4.4],
  ];
  for (const [tx, tz, tw, th, td] of towerSpecs) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(tw, th, td), matTowerGlass);
    b.position.set(tx, -7.2 + th / 2, tz);
    scene.add(b);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.3, 0.45, td + 0.3), matChrome);
    cap.position.set(tx, -7.2 + th + 0.2, tz);
    scene.add(cap);
  }

  // Right-side Curved White Aero Pavilion Arch over water (echoing the reference foreground dome!)
  for (let i = 0; i < 4; i++) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.35, 10, 28, Math.PI), matWhiteGloss);
    arch.position.set(17 + i * 2.2, -7.0, -16 - i * 1.6);
    arch.rotation.y = -0.35;
    scene.add(arch);
  }

  // 6. Elevated Curved Monorail Track + Moving White/Gold Monorail Train!
  const railCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-36, 2.2, -22),
    new THREE.Vector3(-12, 3.4, -18),
    new THREE.Vector3(8,   4.0, -17),
    new THREE.Vector3(36,  2.8, -21),
  ]);
  const railMesh = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 40, 0.32, 8, false), matChrome);
  scene.add(railMesh);
  // Support pylons
  for (const t of [0.18, 0.42, 0.68, 0.88]) {
    const pt = railCurve.getPoint(t);
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, pt.y + 7.5, 8), matWhiteGloss);
    pylon.position.set(pt.x, (pt.y - 7.5) / 2, pt.z);
    scene.add(pylon);
  }

  // Sleek Monorail Train (3 linked streamlined cars!)
  const trainGroup = new THREE.Group();
  for (let c = -1; c <= 1; c++) {
    const car = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 2.4, 6, 12), matWhiteGloss);
    car.rotation.z = Math.PI / 2;
    car.position.x = c * 3.1;
    trainGroup.add(car);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.94), new THREE.MeshBasicMaterial({ color: 0xf0c23c }));
    stripe.position.set(c * 3.1, 0.02, 0);
    trainGroup.add(stripe);
  }
  scene.add(trainGroup);

  // 7. Floating Silver Hover-Craft cruising across the sky!
  const craftList = [];
  const craftGeo = new THREE.CapsuleGeometry(0.28, 1.15, 6, 10);
  craftGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(craftGeo, matChrome);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.10, 0.58), matAquaGlow);
    glow.position.y = -0.10;
    g.add(hull, glow);
    const z = -15 - (i % 4) * 6;
    const y = 5.5 + (i % 4) * 2.6;
    const dir = i % 2 === 0 ? 1 : -1;
    g.position.set(-28 + i * 8, y, z);
    g.scale.setScalar(0.65 + (i % 3) * 0.28);
    scene.add(g);
    craftList.push({ mesh: g, baseY: y, dir, speed: (2.2 + (i % 3) * 1.1) * dir, phase: i * 1.4 });
  }

  // 8. FOREGROUND STAGE: AERO ATRIUM, DECK 07 + 3 DROP-THROUGH PLATFORMS
  const d = WORLD_GEOM.mainDeck;
  const deckGroup = new THREE.Group();
  const deckMat = new THREE.MeshStandardMaterial({ map: makeDeckLabelTex(), roughness: 0.22, metalness: 0.18 });
  const deckBox = new THREE.Mesh(new THREE.BoxGeometry(d.w, d.h, 3.0), [
    matWhiteGloss, matWhiteGloss, matWhiteGloss, matChrome, deckMat, matWhiteGloss,
  ]);
  deckBox.name = 'deckBox';
  deckBox.position.set(0, -d.h / 2, 0);
  deckGroup.add(deckBox);

  // Glowing aqua LED trim along deck front edge
  const deckRim = new THREE.Mesh(new THREE.BoxGeometry(d.w + 0.08, 0.10, 0.08), matAquaGlow);
  deckRim.position.set(0, -0.10, 1.52);
  deckGroup.add(deckRim);

  // Structural chrome underside keel
  const keel = new THREE.Mesh(new THREE.BoxGeometry(d.w - 2.4, 0.65, 2.0), new THREE.MeshStandardMaterial({ color: 0x304a5e, metalness: 0.6, roughness: 0.35 }));
  keel.position.set(0, -d.h - 0.32, 0);
  deckGroup.add(keel);
  scene.add(deckGroup);

  // 3 Glossy Drop-Through Platforms
  for (const p of WORLD_GEOM.platforms) {
    const pg = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, 2.0), matWhiteGloss);
    top.position.set(p.x + p.w / 2, p.y - p.h / 2, 0);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.06, 0.08, 2.04), matAquaGlow);
    rim.position.set(p.x + p.w / 2, p.y - 0.10, 0);
    pg.add(top, rim);
    scene.add(pg);
  }

  // 9. BACKGROUND GANTRY LAYER (z = -3.6, pilots only) + LADDERS + GLASS REFILL TANK + SOCKET RING
  const gn = WORLD_GEOM.gantry;
  const gantryCatwalk = new THREE.Mesh(
    new THREE.BoxGeometry(gn.w, gn.h, 1.8),
    new THREE.MeshStandardMaterial({ color: 0xd0e6f0, metalness: 0.45, roughness: 0.25 })
  );
  gantryCatwalk.position.set(0, gn.y - gn.h / 2, gn.z);
  scene.add(gantryCatwalk);

  // Handrail along gantry
  const railBar = new THREE.Mesh(new THREE.BoxGeometry(gn.w, 0.06, 0.06), matChrome);
  railBar.position.set(0, gn.y + 0.52, gn.z - 0.85);
  scene.add(railBar);

  // Two glowing chrome ladders connecting Main Deck (z=0, y=0) to Background Gantry (z=-3.6, y=3.6)
  for (const l of WORLD_GEOM.ladders) {
    const lg = new THREE.Group();
    const h = l.y1 - l.y0;
    for (const ox of [-0.22, 0.22]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, h, 8), matChrome);
      post.position.set(l.x + ox, h / 2, -1.7);
      lg.add(post);
    }
    for (let ry = 0.4; ry < h - 0.1; ry += 0.52) {
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.44, 6), matAquaGlow);
      rung.rotation.z = Math.PI / 2;
      rung.position.set(l.x, ry, -1.7);
      lg.add(rung);
    }
    scene.add(lg);
  }

  // Glass Refill Tank behind Spare Mech Bay
  const tankH = 3.8;
  const tankGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(1.42, 1.42, tankH, 20, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x9ef4ff, metalness: 0.2, roughness: 0.1, transparent: true, opacity: 0.24, side: THREE.DoubleSide })
  );
  tankGlass.position.set(WORLD_GEOM.bay.x, WORLD_GEOM.bay.y + tankH / 2, WORLD_GEOM.bay.z - 0.2);
  tankGlass.name = 'tankGlass';
  scene.add(tankGlass);

  const tankCapTop = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.52, 0.22, 20), matChrome);
  tankCapTop.position.set(WORLD_GEOM.bay.x, WORLD_GEOM.bay.y + tankH + 0.1, WORLD_GEOM.bay.z - 0.2);
  scene.add(tankCapTop);

  const tankLiquid = new THREE.Mesh(
    new THREE.CylinderGeometry(1.30, 1.30, tankH - 0.2, 20),
    new THREE.MeshBasicMaterial({ color: 0x38e4f5, transparent: true, opacity: 0.36 })
  );
  tankLiquid.position.set(WORLD_GEOM.bay.x, WORLD_GEOM.bay.y + (tankH - 0.2) / 2, WORLD_GEOM.bay.z - 0.2);
  scene.add(tankLiquid);

  // Glowing Socket Ring on gantry floor
  const bayRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.36, 28),
    new THREE.MeshBasicMaterial({ color: 0x48f8e8, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  bayRing.rotation.x = -Math.PI / 2;
  bayRing.position.set(WORLD_GEOM.bay.x, WORLD_GEOM.bay.y + 0.04, WORLD_GEOM.bay.z);
  scene.add(bayRing);

  // Destroyed Mech Wrecks container
  const wreckGroup = new THREE.Group();
  scene.add(wreckGroup);

  function addWreck(x, colorHex) {
    const wg = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.45, 0),
      new THREE.MeshToonMaterial({ color: colorHex || 0xb8c8d4 })
    );
    body.scale.set(1.4, 0.65, 1.1);
    const scorch = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.28, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x242a34, roughness: 0.8 })
    );
    scorch.position.set(0.22, 0.14, 0.1);
    scorch.rotation.set(0.3, 0.5, -0.2);
    wg.add(body, scorch);
    wg.position.set(Math.max(-6.8, Math.min(6.8, x)), 0.18, 0.85);
    wreckGroup.add(wg);
    if (wreckGroup.children.length > 5) wreckGroup.remove(wreckGroup.children[0]);
  }

  function clearWrecks() {
    while (wreckGroup.children.length > 0) wreckGroup.remove(wreckGroup.children[0]);
  }

  function update(time, bayState) {
    // Animate drifting clouds
    for (const c of clouds) {
      c.mesh.position.x += c.speed * 0.016;
      if (c.mesh.position.x > 46) c.mesh.position.x = -46;
    }

    // Animate monorail gliding smoothly along curved track
    const mt = ((time * 0.045) % 1 + 1) % 1;
    const pt = railCurve.getPoint(mt);
    const tan = railCurve.getTangent(mt);
    trainGroup.position.copy(pt);
    trainGroup.rotation.y = Math.atan2(-tan.z, tan.x);

    // Animate floating silver hover-craft
    for (const c of craftList) {
      c.mesh.position.x += c.speed * 0.016;
      c.mesh.position.y = c.baseY + Math.sin(time * 1.6 + c.phase) * 0.28;
      if (c.dir > 0 && c.mesh.position.x > 36) c.mesh.position.x = -36;
      if (c.dir < 0 && c.mesh.position.x < -36) c.mesh.position.x = 36;
    }

    // Animate bay refill glass tank & socket ring pulse
    const fill = bayState.state === 'ready' ? 1 : Math.max(0.02, Math.min(1, bayState.refillProgress));
    tankLiquid.scale.y = fill;
    tankLiquid.position.y = WORLD_GEOM.bay.y + ((tankH - 0.2) * fill) / 2;
    tankLiquid.material.opacity = bayState.state === 'ready' ? 0.16 : 0.44;
    bayRing.material.opacity = bayState.state === 'ready' ? 0.55 + 0.35 * Math.sin(time * 5) : 0.18;
    bayRing.material.color.setHex(bayState.holdProgress > 0 ? 0xffffff : 0x48f8e8);
  }

  return { update, addWreck, clearWrecks };
}
