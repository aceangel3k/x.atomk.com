import * as THREE from '../vendor/three.module.js?v=3';
import { mulberry32 } from './util.js?v=3';

// ---------------------------------------------------------------------------
// Shared anchors
// ---------------------------------------------------------------------------
export const LAUNCH_POINTS = [
  new THREE.Vector3(-18, 1.6, 22),
  new THREE.Vector3(6, 1.6, 26),
  new THREE.Vector3(24, 1.6, 20),
];

const KIOSK_ANCHOR = new THREE.Vector3(-26, 1.2, 18);

// ---------------------------------------------------------------------------
// Fallback materials (L0/L1). L2+ swaps these via applyMaterials().
// ---------------------------------------------------------------------------
const SURFACE_COLORS = {
  glass: 0xbfe9f2,
  glassTint: 0x9fd8e6,
  metal: 0xd8e2e8,
  concrete: 0xe6e9ea,
  wood: 0xb98a5a,
  foliage: 0x6fbf73,
  trunk: 0x7a5a3a,
  hull: 0xf2f4f5,
  sail: 0xfbfdfd,
  roof: 0xcfd8dc,
  lamp: 0xfff2c2,
};

function makeFallbackMaterial(surface) {
  const color = SURFACE_COLORS[surface] ?? 0xcccccc;
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: surface === 'glass' || surface === 'glassTint' ? 0.15 : 0.75,
    metalness: surface === 'metal' ? 0.6 : 0.0,
  });
  if (surface === 'glass' || surface === 'glassTint') {
    m.transparent = true;
    m.opacity = 0.82;
  }
  if (surface === 'lamp') {
    m.emissive = new THREE.Color(0xffe6a8);
    m.emissiveIntensity = 0.6;
  }
  return m;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function tagSurface(mesh, surface) {
  mesh.userData.surface = surface;
  return mesh;
}

function collectBySurface(root) {
  const map = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const s = o.userData.surface;
    if (!s) return;
    if (!map.has(s)) map.set(s, []);
    map.get(s).push(o);
  });
  return map;
}

// Rounded box-ish tower profile via lathe-like extrusion is heavy; instead
// use a cylinder with many segments and a slight taper for "soft" towers.
function makeTaperedTower(radiusBottom, radiusTop, height, radialSegs = 24) {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegs, 1, false);
  geo.translate(0, height / 2, 0);
  return geo;
}

function roundedBox(w, d, h, r) {
  const s = new THREE.Shape();
  const x = w / 2, y = d / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 6 });
  g.rotateX(-Math.PI / 2);
  return g;
}

// Extruded hull profile: a boat-shaped polygon in XZ, extruded up in Y.
function makeHullGeometry(length, beam, depth) {
  const shape = new THREE.Shape();
  const L = length / 2, B = beam / 2;
  shape.moveTo(-L, 0);
  shape.lineTo(-L * 0.85, B);
  shape.lineTo(L * 0.5, B);
  shape.quadraticCurveTo(L * 0.95, B * 0.4, L, 0);
  shape.quadraticCurveTo(L * 0.95, -B * 0.4, L * 0.5, -B);
  shape.lineTo(-L * 0.85, -B);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.15,
    bevelSize: 0.15,
    bevelSegments: 2,
    curveSegments: 8,
  });
  // Extrude is along +Z; rotate so depth becomes +Y (up) and shape lies in XZ.
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, 0);
  return geo;
}

// Curved sail: a plane bent along its length.
function makeSailGeometry(width, height, curve = 0.35) {
  const geo = new THREE.PlaneGeometry(width, height, 8, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = (x / width) + 0.5; // 0..1 across width
    const bulge = Math.sin(t * Math.PI) * curve;
    pos.setZ(i, bulge);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// L0: deliberately plain skyline
// ---------------------------------------------------------------------------
function buildPlainCity(rng) {
  const group = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0xd7dde0 });
  const count = 26;
  for (let i = 0; i < count; i++) {
    const w = 8 + rng() * 14;
    const d = 8 + rng() * 14;
    const h = 25 + rng() * 85;
    const x = -160 + (i / (count - 1)) * 320 + (rng() - 0.5) * 10;
    const z = -140 - rng() * 110;
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, h / 2, z);
    group.add(mesh);
  }
  // Plain pier
  const pier = new THREE.Mesh(
    new THREE.BoxGeometry(100, 1.2, 22),
    new THREE.MeshLambertMaterial({ color: 0x9aa0a4 })
  );
  pier.position.set(-10, 0.6, 23);
  group.add(pier);

  return group;
}

// ---------------------------------------------------------------------------
// L1+: detailed skyline
// ---------------------------------------------------------------------------
function buildTower(rng, opts) {
  const {
    x, z, height, width, depth, style, surfaceGlass, surfaceConcrete,
    surfaceMetal, surfaceFoliage, surfaceTrunk, surfaceRoof,
    instancedMullions, instancedSlabs, instancedWindows,
  } = opts;

  const tower = new THREE.Group();
  tower.position.set(x, 0, z);

  const glassMat = makeFallbackMaterial(surfaceGlass);
  const concreteMat = makeFallbackMaterial(surfaceConcrete);
  const metalMat = makeFallbackMaterial(surfaceMetal);
  const foliageMat = makeFallbackMaterial(surfaceFoliage);
  const trunkMat = makeFallbackMaterial(surfaceTrunk);
  const roofMat = makeFallbackMaterial(surfaceRoof);

  let bodyMesh;
  let bodyHeight = height;

  if (style === 'cylinder') {
    const r = Math.min(width, depth) / 2;
    const geo = makeTaperedTower(r, r * 0.82, height, 24);
    bodyMesh = new THREE.Mesh(geo, glassMat);
    bodyMesh.userData.surface = surfaceGlass;
    tower.add(bodyMesh);
    // Rounded cap
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.82, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), roofMat);
    cap.position.y = height;
    cap.userData.surface = surfaceRoof;
    tower.add(cap);
  } else if (style === 'setback') {
    // Stacked tiers shrinking upward
    const tiers = 3 + Math.floor(rng() * 2);
    let y = 0;
    let w = width, d = depth;
    for (let i = 0; i < tiers; i++) {
      const tierH = height / tiers * (0.85 + rng() * 0.3);
      const geo = new THREE.BoxGeometry(w, tierH, d);
      const m = new THREE.Mesh(geo, glassMat);
      m.position.y = y + tierH / 2;
      m.userData.surface = surfaceGlass;
      tower.add(m);
      // Spandrel band
      const band = new THREE.Mesh(new THREE.BoxGeometry(w * 1.02, 0.6, d * 1.02), concreteMat);
      band.position.y = y + tierH;
      band.userData.surface = surfaceConcrete;
      tower.add(band);
      y += tierH;
      w *= 0.78;
      d *= 0.78;
    }
    bodyHeight = y;
    // Rooftop garden
    const garden = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.5, d * 0.9), foliageMat);
    garden.position.y = bodyHeight + 0.25;
    garden.userData.surface = surfaceFoliage;
    tower.add(garden);
    // Small trees on roof
    for (let i = 0; i < 3; i++) {
      const tree = makeSmallTree(rng, trunkMat, foliageMat, surfaceTrunk, surfaceFoliage);
      tree.position.set((rng() - 0.5) * w * 0.6, bodyHeight + 0.5, (rng() - 0.5) * d * 0.6);
      tree.scale.setScalar(0.7 + rng() * 0.4);
      tower.add(tree);
    }
  } else if (style === 'sail') {
    // Curved leaf/sail shape: a tapered, slightly twisted box
    const geo = new THREE.BoxGeometry(width, height, depth, 4, 8, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) + height / 2;
      const t = y / height;
      const taper = 1 - t * 0.55;
      pos.setX(i, pos.getX(i) * taper);
      pos.setZ(i, pos.getZ(i) * taper + Math.sin(t * Math.PI) * 2.5);
    }
    geo.computeVertexNormals();
    geo.translate(0, height / 2, 0);
    bodyMesh = new THREE.Mesh(geo, glassMat);
    bodyMesh.userData.surface = surfaceGlass;
    tower.add(bodyMesh);
  } else {
    // Default: softly tapered rounded box (use cylinder with 4 radial segments? no—use box with rounded look via bevel)
    const geo = roundedBox(width, depth, height, Math.min(width, depth) * 0.18);
    bodyMesh = new THREE.Mesh(geo, glassMat);
    bodyMesh.position.y = 0;
    bodyMesh.userData.surface = surfaceGlass;
    tower.add(bodyMesh);
  }

  // Spire / antenna
  if (rng() < 0.45) {
    const spireH = 6 + rng() * 14;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.35, spireH, 6), metalMat);
    spire.position.y = bodyHeight + spireH / 2;
    spire.userData.surface = surfaceMetal;
    tower.add(spire);
  }

  // Facade detail: horizontal slabs and vertical mullions as instanced boxes.
  // We accumulate instance transforms into shared arrays.
  const slabCount = Math.floor(bodyHeight / 3.6);
  const isCyl = style === 'cylinder';
  const rc = Math.min(width, depth) / 2;
  for (let i = 1; i < slabCount; i++) {
    const y = i * 3.6;
    if (y > bodyHeight - 1.5) break;
    const m = new THREE.Matrix4();
    m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    if (isCyl) {
      const rr = rc * (1 - 0.18 * (y / height));
      m.scale(new THREE.Vector3(rr * 2 + 0.5, 0.22, rr * 2 + 0.5));
    } else if (style === 'setback') {
      const k = 1 - 0.22 * Math.floor(y / (height / 3.5));
      m.scale(new THREE.Vector3(width * k + 0.5, 0.22, depth * k + 0.5));
    } else {
      const taper = style === 'sail' ? 1 - 0.55 * (y / height) : 1;
      m.scale(new THREE.Vector3(width * taper + 0.4, 0.18, depth * taper + 0.4));
    }
    instancedSlabs.push({ m, cyl: isCyl });
  }

  const mullionCount = (style === 'cylinder') ? 0 : Math.max(2, Math.floor(width / 2.5));
  for (let i = 0; i < mullionCount; i++) {
    const u = (i / (mullionCount - 1) - 0.5) * width;
    const m = new THREE.Matrix4();
    m.makeTranslation(x + u, bodyHeight / 2, z + depth / 2 + 0.1);
    const taper = style === 'sail' ? 0.75 : (style === 'setback' ? 0.8 : 1);
    const scale = new THREE.Matrix4().makeScale(0.14, bodyHeight * (style === 'setback' ? 0.95 : 1), 0.14);
    m.multiply(scale);
    m.setPosition(x + u * taper, bodyHeight / 2, z + depth / 2 * taper + 0.08);
    instancedMullions.push(m);
  }

  // Window emissive variation: a few small quads on the front face.
  const windowRows = Math.floor(bodyHeight / 4);
  const windowCols = Math.max(2, Math.floor(width / 3));
  for (let r = 0; r < windowRows; r++) {
    for (let c = 0; c < windowCols; c++) {
      if (rng() < 0.55) continue; // sparse lit windows
      const wx = x + (c / (windowCols - 1) - 0.5) * width * 0.85;
      const wy = 2 + r * 4;
      if (wy > bodyHeight - 2) continue;
      const m = new THREE.Matrix4();
      m.makeTranslation(wx, wy, z + depth / 2 + 0.12);
      const scale = new THREE.Matrix4().makeScale(1.1, 1.6, 0.05);
      m.multiply(scale);
      const warm = rng() < 0.5;
      instancedWindows.push({ matrix: m, color: warm ? 0xffe0a0 : 0xcfefff });
    }
  }

  return tower;
}

function makeSmallTree(rng, trunkMat, foliageMat, surfaceTrunk, surfaceFoliage) {
  const g = new THREE.Group();
  const trunkH = 1.2 + rng() * 0.8;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, trunkH, 6), trunkMat);
  trunk.position.y = trunkH / 2;
  trunk.userData.surface = surfaceTrunk;
  g.add(trunk);
  const lobes = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < lobes; i++) {
    const r = 0.6 + rng() * 0.5;
    const geo = new THREE.IcosahedronGeometry(r, 1);
    geo.scale(1, 0.8, 1);
    const lobe = new THREE.Mesh(geo, foliageMat);
    lobe.position.set((rng() - 0.5) * 0.6, trunkH + 0.3 + i * 0.35, (rng() - 0.5) * 0.6);
    lobe.userData.surface = surfaceFoliage;
    g.add(lobe);
  }
  return g;
}

function buildDetailedCity(rng, tier) {
  const group = new THREE.Group();
  const isPhone = tier === 'phone';
  const towerCount = isPhone ? 18 : 30;

  // Shared instanced arrays
  const instancedMullions = [];
  const instancedSlabs = [];
  const instancedWindows = [];

  // Tower placement: 2-3 depth rows
  const rows = [
    { zMin: -130, zMax: -170, count: Math.floor(towerCount * 0.45) },
    { zMin: -190, zMax: -220, count: Math.floor(towerCount * 0.35) },
    { zMin: -230, zMax: -250, count: Math.floor(towerCount * 0.2) },
  ];

  const styles = ['cylinder', 'setback', 'sail', 'box'];
  let placed = 0;
  for (const row of rows) {
    for (let i = 0; i < row.count && placed < towerCount; i++) {
      const t = i / Math.max(1, row.count - 1);
      const x = -150 + t * 300 + (rng() - 0.5) * 14;
      const z = row.zMin + rng() * (row.zMax - row.zMin);
      // Tallest near center-left
      const centerBias = 1 - Math.abs(x + 30) / 180;
      const height = 30 + (centerBias * 0.6 + rng() * 0.4) * 90;
      const width = 10 + rng() * 14;
      const depth = 10 + rng() * 14;
      const style = styles[Math.floor(rng() * styles.length)];

      const tower = buildTower(rng, {
        x, z, height, width, depth, style,
        surfaceGlass: rng() < 0.5 ? 'glass' : 'glassTint',
        surfaceConcrete: 'concrete',
        surfaceMetal: 'metal',
        surfaceFoliage: 'foliage',
        surfaceTrunk: 'trunk',
        surfaceRoof: 'roof',
        instancedMullions, instancedSlabs, instancedWindows,
      });
      group.add(tower);
      placed++;
    }
  }

  // Sky bridges between a couple of towers (simple curved tubes)
  const bridgeMat = makeFallbackMaterial('glass');
  for (let i = 0; i < 2; i++) {
    const bridge = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 1.2, 30, 8, 1, true),
      bridgeMat
    );
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(-40 + i * 60, 55 + i * 10, -150 - i * 20);
    bridge.userData.surface = 'glass';
    group.add(bridge);
  }

  // Build instanced meshes
  if (instancedSlabs.length > 0) {
    const slabMat = makeFallbackMaterial('concrete');
    for (const cyl of [false, true]) {
      const list = instancedSlabs.filter(s => s.cyl === cyl);
      if (!list.length) continue;
      const slabGeo = cyl ? new THREE.CylinderGeometry(0.5, 0.5, 1, 28) : new THREE.BoxGeometry(1, 1, 1);
      const im = new THREE.InstancedMesh(slabGeo, slabMat, list.length);
      im.userData.surface = 'concrete';
      for (let i = 0; i < list.length; i++) im.setMatrixAt(i, list[i].m);
      im.instanceMatrix.needsUpdate = true;
      group.add(im);
    }
  }
  if (instancedMullions.length > 0) {
    const mulGeo = new THREE.BoxGeometry(1, 1, 1);
    const mulMat = makeFallbackMaterial('metal');
    const im = new THREE.InstancedMesh(mulGeo, mulMat, instancedMullions.length);
    im.userData.surface = 'metal';
    for (let i = 0; i < instancedMullions.length; i++) im.setMatrixAt(i, instancedMullions[i]);
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  }
  if (instancedWindows.length > 0) {
    const winGeo = new THREE.BoxGeometry(1, 1, 1);
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const im = new THREE.InstancedMesh(winGeo, winMat, instancedWindows.length);
    im.userData.surface = 'window';
    const color = new THREE.Color();
    for (let i = 0; i < instancedWindows.length; i++) {
      im.setMatrixAt(i, instancedWindows[i].matrix);
      color.setHex(instancedWindows[i].color);
      im.setColorAt(i, color);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
  }

  // Waterfront promenade
  const promenadeMat = makeFallbackMaterial('concrete');
  const promenade = new THREE.Mesh(new THREE.BoxGeometry(340, 1.5, 8), promenadeMat);
  promenade.position.set(0, 0.75, -115);
  promenade.userData.surface = 'concrete';
  group.add(promenade);

  // Row of small trees along promenade
  const trunkMat = makeFallbackMaterial('trunk');
  const foliageMat = makeFallbackMaterial('foliage');
  const treeCount = isPhone ? 12 : 24;
  for (let i = 0; i < treeCount; i++) {
    const x = -160 + (i / (treeCount - 1)) * 320;
    const tree = makeSmallTree(rng, trunkMat, foliageMat, 'trunk', 'foliage');
    tree.position.set(x, 1.5, -112);
    tree.scale.setScalar(0.9 + rng() * 0.5);
    group.add(tree);
  }

  // Lamp posts along promenade
  const lampMat = makeFallbackMaterial('lamp');
  const metalMat = makeFallbackMaterial('metal');
  for (let i = 0; i < 10; i++) {
    const x = -150 + i * 33;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 5, 6), metalMat);
    post.position.set(x, 4, -110);
    post.userData.surface = 'metal';
    group.add(post);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), lampMat);
    lamp.position.set(x, 6.6, -110);
    lamp.userData.surface = 'lamp';
    group.add(lamp);
  }

  // Foreground pier
  const pierGroup = buildPier(rng, isPhone);
  group.add(pierGroup);

  // Boats
  const boatCount = isPhone ? 4 : 6;
  for (let i = 0; i < boatCount; i++) {
    const boat = buildBoat(rng);
    const spots = [[-62, -18], [58, -30], [-40, -52], [78, 2], [40, -62], [-84, 4]];
    const bx = spots[i % 6][0] + (rng() - 0.5) * 4;
    const bz = spots[i % 6][1] + (rng() - 0.5) * 4;
    boat.scale.setScalar(1.6);
    boat.position.set(bx, 0, bz);
    boat.rotation.y = (rng() - 0.5) * 0.6;
    group.add(boat);
  }

  // Distant headlands
  const hillMat = makeFallbackMaterial('concrete');
  hillMat.color = new THREE.Color(0x9fb8c4);
  for (const side of [-1, 1]) {
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(60, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      hillMat
    );
    hill.scale.set(1.5, 0.35, 1);
    hill.position.set(side * 260, -2, -200);
    hill.userData.surface = 'concrete';
    group.add(hill);
  }

  return group;
}

function buildPier(rng, isPhone) {
  const pier = new THREE.Group();
  const woodMat = makeFallbackMaterial('wood');
  const metalMat = makeFallbackMaterial('metal');
  const lampMat = makeFallbackMaterial('lamp');

  // Deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(100, 0.4, 22), woodMat);
  deck.position.set(-10, 1.2, 23);
  deck.userData.surface = 'wood';
  pier.add(deck);

  // Pilings
  const pilingCount = isPhone ? 8 : 14;
  for (let i = 0; i < pilingCount; i++) {
    const x = -58 + (i / (pilingCount - 1)) * 96;
    for (const z of [13, 33]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 3, 6), woodMat);
      piling.position.set(x, 0, z);
      piling.userData.surface = 'wood';
      pier.add(piling);
    }
  }

  // Railings
  for (const z of [12.5, 33.5]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(100, 0.12, 0.12), metalMat);
    rail.position.set(-10, 2.2, z);
    rail.userData.surface = 'metal';
    pier.add(rail);
    const postCount = isPhone ? 6 : 12;
    for (let i = 0; i < postCount; i++) {
      const x = -58 + (i / (postCount - 1)) * 96;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 5), metalMat);
      post.position.set(x, 1.7, z);
      post.userData.surface = 'metal';
      pier.add(post);
    }
  }

  // Benches
  for (let i = 0; i < 3; i++) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(3, 0.15, 0.8), woodMat);
    bench.position.set(-40 + i * 25, 1.55, 20);
    bench.userData.surface = 'wood';
    pier.add(bench);
    const back = new THREE.Mesh(new THREE.BoxGeometry(3, 0.6, 0.1), woodMat);
    back.position.set(-40 + i * 25, 1.85, 20.4);
    back.userData.surface = 'wood';
    pier.add(back);
  }

  // Lamp posts
  for (const x of [-50, -10, 30]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4, 6), metalMat);
    post.position.set(x, 3.2, 32);
    post.userData.surface = 'metal';
    pier.add(post);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), lampMat);
    lamp.position.set(x, 5.4, 32);
    lamp.userData.surface = 'lamp';
    pier.add(lamp);
  }

  // Launch racks at LAUNCH_POINTS
  for (const p of LAUNCH_POINTS) {
    const rack = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 1.2, 8), metalMat);
    rack.position.set(p.x, p.y - 0.6, p.z);
    rack.userData.surface = 'metal';
    pier.add(rack);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.9, 8), metalMat);
    tube.position.set(p.x, p.y + 0.3, p.z);
    tube.rotation.x = 0.2;
    tube.userData.surface = 'metal';
    pier.add(tube);
  }

  return pier;
}

function buildBoat(rng) {
  const boat = new THREE.Group();
  const hullMat = makeFallbackMaterial('hull');
  const woodMat = makeFallbackMaterial('wood');
  const sailMat = makeFallbackMaterial('sail');
  const metalMat = makeFallbackMaterial('metal');

  const length = 6 + rng() * 4;
  const beam = 2 + rng() * 1;
  const depth = 1.2 + rng() * 0.4;

  const hullGeo = makeHullGeometry(length, beam, depth);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.userData.surface = 'hull';
  boat.add(hull);

  // Deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(length * 0.7, 0.1, beam * 0.7), woodMat);
  deck.position.set(0, depth + 0.05, 0);
  deck.userData.surface = 'wood';
  boat.add(deck);

  // Cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(length * 0.3, 0.8, beam * 0.5), hullMat);
  cabin.position.set(-length * 0.1, depth + 0.5, 0);
  cabin.userData.surface = 'hull';
  boat.add(cabin);

  // Mast
  const mastH = 5 + rng() * 3;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, mastH, 6), metalMat);
  mast.position.set(0, depth + mastH / 2, 0);
  mast.userData.surface = 'metal';
  boat.add(mast);

  // Furled sail (curved plane)
  const sailGeo = makeSailGeometry(beam * 0.9, mastH * 0.7, 0.3);
  const sail = new THREE.Mesh(sailGeo, sailMat);
  sail.position.set(0.2, depth + mastH * 0.45, 0);
  sail.rotation.y = Math.PI / 2;
  sail.userData.surface = 'sail';
  boat.add(sail);

  // Small flag
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), sailMat);
  flag.position.set(0, depth + mastH - 0.2, 0.3);
  flag.userData.surface = 'sail';
  boat.add(flag);

  return boat;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export function buildCity(opts = {}) {
  const layer = opts.layer ?? 0;
  const tier = opts.tier ?? 'desktop';
  const seed = opts.seed ?? 1337;
  const rng = mulberry32(seed);

  const group = new THREE.Group();
  group.name = 'city';

  let currentLayer = layer;
  let detailedGroup = null;
  let plainGroup = null;

  function rebuild(l) {
    // Clear
    while (group.children.length) {
      const c = group.children.pop();
      c.traverse?.((o) => {
        if (o.geometry) o.geometry.dispose?.();
      });
    }
    if (false) {
    } else {
      detailedGroup = buildDetailedCity(mulberry32(seed), tier);
      group.add(detailedGroup);
      plainGroup = null;
    }
  }

  rebuild(currentLayer);

  // Flash tint state
  let flashColor = new THREE.Color(0xffffff);
  let flashIntensity = 0;

  function update(t, flash) {
    if (flash) {
      flashColor.set(flash.color ?? 0xffffff);
      flashIntensity = flash.intensity ?? 0;
    } else {
      flashIntensity = 0;
    }
    // Subtle emissive pulse on lamp surfaces during flash
    if (detailedGroup && flashIntensity > 0.01) {
      detailedGroup.traverse((o) => {
        if (o.isMesh && o.userData.surface === 'lamp' && o.material.emissive) {
          o.material.emissive.copy(flashColor);
          o.material.emissiveIntensity = 0.6 + flashIntensity * 0.8;
        }
      });
    }
  }

  function setLayer(n) {
    if (n === currentLayer) return;
    currentLayer = n;
    rebuild(n);
  }

  return {
    group,
    update,
    setLayer,
    kioskAnchor: KIOSK_ANCHOR.clone(),
  };
}

// ---------------------------------------------------------------------------
// Material swap (L2+)
// ---------------------------------------------------------------------------
export function applyMaterials(city, materialsBySurface) {
  if (!city || !city.group) return;
  const bySurface = collectBySurface(city.group);
  for (const [surface, meshes] of bySurface) {
    const mat = materialsBySurface?.[surface];
    if (!mat) continue;
    for (const mesh of meshes) {
      mesh.material = mat;
    }
  }
}