import * as THREE from '../vendor/three.module.js?v=3';
import { mulberry32 } from './util.js?v=3';

// ---------------------------------------------------------------------------
// Procedural texture helpers (canvas 2D + DataTexture normal maps)
// All maps are tileable (wrapped noise / periodic functions).
// ---------------------------------------------------------------------------

const TEX_SIZE = 256; // fast, tileable, plenty for PBR variation

// Tileable value-noise helper: sample a periodic lattice with wrap.
function makeNoise2D(seed) {
  const rnd = mulberry32(seed);
  const N = 64;
  const grid = new Float32Array(N * N);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  const at = (x, y) => grid[((y % N + N) % N) * N + ((x % N + N) % N)];
  const smooth = (t) => t * t * (3 - 2 * t);
  return function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = smooth(xf), v = smooth(yf);
    const a = at(xi, yi), b = at(xi + 1, yi);
    const c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
}

// Tileable fBm using periodic noise (period in lattice cells).
function fbm(noise, x, y, octaves, period) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const px = ((x * freq) % period + period) % period;
    const py = ((y * freq) % period + period) % period;
    sum += amp * noise(px, py);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

// Build a canvas-backed texture from a per-pixel callback.
// cb(u, v, x, y) -> [r, g, b] in 0..255 (or scalar for grayscale).
function makeCanvasTexture(size, cb, { srgb = false, repeat = 1 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const c = cb(u, v, x, y);
      const i = (y * size + x) * 4;
      if (typeof c === 'number') {
        data[i] = data[i + 1] = data[i + 2] = Math.max(0, Math.min(255, c * 255));
      } else {
        data[i] = Math.max(0, Math.min(255, c[0]));
        data[i + 1] = Math.max(0, Math.min(255, c[1]));
        data[i + 2] = Math.max(0, Math.min(255, c[2]));
      }
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// Height field -> normal map via Sobel filter. height is Float32Array size*size.
function heightToNormalTexture(height, size, strength = 2.0, repeat = 1) {
  const data = new Uint8Array(size * size * 4);
  const H = (x, y) => height[((y % size + size) % size) * size + ((x % size + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = H(x - 1, y - 1), t = H(x, y - 1), tr = H(x + 1, y - 1);
      const l = H(x - 1, y), r = H(x + 1, y);
      const bl = H(x - 1, y + 1), b = H(x, y + 1), br = H(x + 1, y + 1);
      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      const nx = -dx * strength;
      const ny = -dy * strength;
      const nz = 1.0;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      const i = (y * size + x) * 4;
      data[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.repeat.set(repeat, repeat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// Build a height field from a callback, then produce a normal map texture.
function makeNormalFromHeight(size, heightCb, strength = 2.0, repeat = 1) {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      h[y * size + x] = heightCb(x / size, y / size, x, y);
    }
  }
  return heightToNormalTexture(h, size, strength, repeat);
}

// ---------------------------------------------------------------------------
// Surface recipes. Each returns { color, roughness, normal, ... } textures.
// Blue-hour palette: dark saturated glass, cool concrete, warm wood.
// ---------------------------------------------------------------------------

function buildGlass(seed, tint) {
  const noise = makeNoise2D(seed);
  const size = TEX_SIZE;
  // Color: deep saturated teal/cyan with subtle vertical gradient + faint mottling.
  // tint is [r,g,b] in 0..1 (linear-ish sRGB values).
  const color = makeCanvasTexture(size, (u, v) => {
    const grad = 0.86 + 0.14 * (1 - v); // slightly lighter at top
    const n = (fbm(noise, u * 8, v * 8, 3, 8) - 0.5) * 0.05;
    const r = Math.max(0, (tint[0] + n) * grad) * 255;
    const g = Math.max(0, (tint[1] + n) * grad) * 255;
    const b = Math.max(0, (tint[2] + n) * grad) * 255;
    return [r, g, b];
  }, { srgb: true, repeat: 1 });

  // Roughness: very low with subtle variation (dark reflective glass).
  const roughness = makeCanvasTexture(size, (u, v) => {
    const n = fbm(noise, u * 6 + 3, v * 6 + 7, 3, 6);
    return 0.04 + n * 0.05;
  }, { repeat: 1 });

  // Normal: slight waviness (glass isn't perfectly flat).
  const normal = makeNormalFromHeight(size, (u, v) => {
    return fbm(noise, u * 5 + 11, v * 5 + 13, 3, 5) * 0.5;
  }, 0.5, 1);

  return { color, roughness, normal };
}

function buildMetal(seed) {
  const noise = makeNoise2D(seed);
  const size = TEX_SIZE;
  // Brushed streaks: high-frequency noise stretched horizontally.
  const streak = (u, v) => {
    const a = fbm(noise, u * 2, v * 40, 2, 40);
    const b = fbm(noise, u * 3 + 5, v * 60 + 2, 2, 60);
    return a * 0.6 + b * 0.4;
  };
  // Dark blue-grey brushed metal.
  const color = makeCanvasTexture(size, (u, v) => {
    const s = streak(u, v);
    const base = 0.55 + s * 0.10;
    return [base * 0.86 * 255, base * 0.92 * 255, base * 1.00 * 255];
  }, { srgb: true, repeat: 1 });

  const roughness = makeCanvasTexture(size, (u, v) => {
    const s = streak(u, v);
    return 0.28 + s * 0.16;
  }, { repeat: 1 });

  const normal = makeNormalFromHeight(size, (u, v) => streak(u, v), 1.2, 1);

  return { color, roughness, normal };
}

function buildConcrete(seed) {
  const noise = makeNoise2D(seed);
  const size = TEX_SIZE;
  // Mid-dark cool grey concrete (#6d7a86 range).
  const color = makeCanvasTexture(size, (u, v) => {
    const n = fbm(noise, u * 12, v * 12, 4, 12);
    const fine = fbm(noise, u * 48, v * 48, 2, 48) * 0.04;
    const base = 0.42 + n * 0.08 + fine;
    const seamU = Math.abs(((u * 4) % 1) - 0.5) < 0.01 ? 0.90 : 1;
    const seamV = Math.abs(((v * 4) % 1) - 0.5) < 0.01 ? 0.90 : 1;
    const k = base * seamU * seamV;
    // cool grey with slight blue cast
    return [k * 0.94 * 255, k * 0.98 * 255, k * 1.04 * 255];
  }, { srgb: true, repeat: 1 });

  const roughness = makeCanvasTexture(size, (u, v) => {
    const n = fbm(noise, u * 10 + 4, v * 10 + 9, 3, 10);
    return 0.68 + n * 0.16;
  }, { repeat: 1 });

  const normal = makeNormalFromHeight(size, (u, v) => {
    const n = fbm(noise, u * 14 + 1, v * 14 + 3, 3, 14);
    const seamU = Math.abs(((u * 4) % 1) - 0.5) < 0.015 ? -0.6 : 0;
    const seamV = Math.abs(((v * 4) % 1) - 0.5) < 0.015 ? -0.6 : 0;
    return n * 0.4 + seamU + seamV;
  }, 1.4, 1);

  return { color, roughness, normal };
}

function buildWood(seed) {
  const noise = makeNoise2D(seed);
  const size = TEX_SIZE;
  // Planks run along u; seams every 1/6 in v.
  const plankV = (v) => (v * 6) % 1;
  const grain = (u, v) => {
    const pv = plankV(v);
    const g = fbm(noise, u * 3, pv * 18 + Math.floor(v * 6) * 7, 3, 18);
    return g;
  };
  // Warm medium wood, darkened for blue hour.
  const color = makeCanvasTexture(size, (u, v) => {
    const pv = plankV(v);
    const seam = pv < 0.03 ? 0.45 : 1.0;
    const g = grain(u, v);
    const r = (0.62 + g * 0.14) * seam;
    const gr = (0.44 + g * 0.12) * seam;
    const b = (0.26 + g * 0.10) * seam;
    return [r * 255, gr * 255, b * 255];
  }, { srgb: true, repeat: 1 });

  const roughness = makeCanvasTexture(size, (u, v) => {
    const pv = plankV(v);
    const seam = pv < 0.03 ? 0.88 : 0.58;
    const g = grain(u, v);
    return seam + g * 0.12;
  }, { repeat: 1 });

  const normal = makeNormalFromHeight(size, (u, v) => {
    const pv = plankV(v);
    const seam = pv < 0.03 ? -1.0 : 0;
    const g = grain(u, v) * 0.5;
    return g + seam;
  }, 1.6, 1);

  return { color, roughness, normal };
}

function buildFoliage(seed) {
  const noise = makeNoise2D(seed);
  const size = TEX_SIZE;
  // Dark green, slightly blue-green at night.
  const color = makeCanvasTexture(size, (u, v) => {
    const n = fbm(noise, u * 10, v * 10, 4, 10);
    const n2 = fbm(noise, u * 22 + 5, v * 22 + 3, 3, 22);
    const k = 0.35 + n * 0.30 + n2 * 0.12;
    const r = 0.10 + k * 0.18;
    const g = 0.26 + k * 0.32;
    const b = 0.14 + k * 0.22;
    return [r * 255, g * 255, b * 255];
  }, { srgb: true, repeat: 1 });

  const roughness = makeCanvasTexture(size, (u, v) => {
    const n = fbm(noise, u * 12 + 2, v * 12 + 6, 3, 12);
    return 0.74 + n * 0.18;
  }, { repeat: 1 });

  const normal = makeNormalFromHeight(size, (u, v) => {
    const n = fbm(noise, u * 16 + 1, v * 16 + 4, 4, 16);
    const n2 = fbm(noise, u * 40, v * 40, 2, 40);
    return n * 0.8 + n2 * 0.3;
  }, 2.2, 1);

  return { color, roughness, normal };
}

function buildTrunk(seed) {
  const noise = makeNoise2D(seed);
  const size = TEX_SIZE;
  const ridge = (u, v) => {
    const n = fbm(noise, u * 30, v * 4, 3, 30);
    return n;
  };
  // Dark bark, cool-toned.
  const color = makeCanvasTexture(size, (u, v) => {
    const n = ridge(u, v);
    const k = 0.20 + n * 0.20;
    return [k * 0.95 * 255, (k * 0.82) * 255, (k * 0.68) * 255];
  }, { srgb: true, repeat: 1 });

  const roughness = makeCanvasTexture(size, (u, v) => {
    const n = ridge(u, v);
    return 0.78 + n * 0.15;
  }, { repeat: 1 });

  const normal = makeNormalFromHeight(size, (u, v) => ridge(u, v), 2.0, 1);

  return { color, roughness, normal };
}

function buildHull(seed) {
  const noise = makeNoise2D(seed);
  const size = TEX_SIZE;
  // White-ish hull but not glowing: ~#9aa8b3.
  const color = makeCanvasTexture(size, (u, v) => {
    const n = fbm(noise, u * 8, v * 8, 3, 8);
    const k = 0.62 + n * 0.05;
    return [k * 0.94 * 255, k * 0.99 * 255, k * 1.06 * 255];
  }, { srgb: true, repeat: 1 });

  const roughness = makeCanvasTexture(size, (u, v) => {
    const n = fbm(noise, u * 6 + 3, v * 6 + 1, 3, 6);
    return 0.22 + n * 0.12;
  }, { repeat: 1 });

  const normal = makeNormalFromHeight(size, (u, v) => {
    return fbm(noise, u * 5 + 7, v * 5 + 9, 3, 5) * 0.3;
  }, 0.5, 1);

  return { color, roughness, normal };
}

function buildSail(seed) {
  const noise = makeNoise2D(seed);
  const size = TEX_SIZE;
  // Fine woven fabric: crossing threads.
  const weave = (u, v) => {
    const a = Math.sin(u * Math.PI * 2 * 64) * 0.5 + 0.5;
    const b = Math.sin(v * Math.PI * 2 * 64) * 0.5 + 0.5;
    return (a + b) * 0.5;
  };
  // Off-white ~#b8c2cc.
  const color = makeCanvasTexture(size, (u, v) => {
    const w = weave(u, v);
    const n = fbm(noise, u * 6, v * 6, 3, 6);
    const k = 0.72 + w * 0.04 + n * 0.03;
    return [k * 0.94 * 255, k * 0.98 * 255, k * 1.04 * 255];
  }, { srgb: true, repeat: 1 });

  const roughness = makeCanvasTexture(size, (u, v) => {
    const w = weave(u, v);
    return 0.80 + w * 0.08;
  }, { repeat: 1 });

  const normal = makeNormalFromHeight(size, (u, v) => weave(u, v) * 0.6, 1.4, 1);

  return { color, roughness, normal };
}

function buildRoof(seed) {
  const noise = makeNoise2D(seed);
  const size = TEX_SIZE;
  // Dark metal panels with seams every 1/4 in u.
  const seamU = (u) => {
    const f = (u * 4) % 1;
    return f < 0.04 ? 0.55 : 1.0;
  };
  const color = makeCanvasTexture(size, (u, v) => {
    const n = fbm(noise, u * 8, v * 8, 3, 8);
    const k = (0.30 + n * 0.06) * seamU(u);
    return [k * 0.92 * 255, k * 0.98 * 255, k * 1.06 * 255];
  }, { srgb: true, repeat: 1 });

  const roughness = makeCanvasTexture(size, (u, v) => {
    const n = fbm(noise, u * 6 + 2, v * 6 + 5, 3, 6);
    return 0.34 + n * 0.14;
  }, { repeat: 1 });

  const normal = makeNormalFromHeight(size, (u, v) => {
    const f = (u * 4) % 1;
    const seam = f < 0.04 ? -1.0 : 0;
    const n = fbm(noise, u * 10 + 1, v * 10 + 2, 3, 10) * 0.3;
    return seam + n;
  }, 1.6, 1);

  return { color, roughness, normal };
}

// ---------------------------------------------------------------------------
// Material factory
// ---------------------------------------------------------------------------

export function createMaterials(opts = {}) {
  const tier = (typeof opts.tier === 'string') ? 2 : (opts.tier ?? 2);
  const renderer = opts.renderer ?? null;

  // Deterministic seeds per surface so layout is stable across layers.
  const S = {
    glass: 101, glassTint: 102, metal: 103, concrete: 104, wood: 105,
    foliage: 106, trunk: 107, hull: 108, sail: 109, roof: 110,
  };

  const textures = {};

  // Build texture sets (only when tier >= 2; tier 0/1 fall back to flat materials).
  const build = (name, fn) => {
    if (tier >= 2) {
      const t = fn();
      textures[name] = t;
      return t;
    }
    return null;
  };

  // Blue-hour glass tints: deep saturated teal/cyan (#1d6f86 to #2a8fa6 range).
  const glassTex = build('glass', () => buildGlass(S.glass, [0.11, 0.44, 0.53]));
  const glassTintTex = build('glassTint', () => buildGlass(S.glassTint, [0.10, 0.31, 0.48]));
  const metalTex = build('metal', () => buildMetal(S.metal));
  const concreteTex = build('concrete', () => buildConcrete(S.concrete));
  const woodTex = build('wood', () => buildWood(S.wood));
  const foliageTex = build('foliage', () => buildFoliage(S.foliage));
  const trunkTex = build('trunk', () => buildTrunk(S.trunk));
  const hullTex = build('hull', () => buildHull(S.hull));
  const sailTex = build('sail', () => buildSail(S.sail));
  const roofTex = build('roof', () => buildRoof(S.roof));

  // Helper to attach maps when present.
  const attach = (mat, tex, repeat) => {
    if (!tex) return mat;
    if (repeat) {
      const clone = (t) => {
        const c = t.clone();
        c.needsUpdate = true;
        c.repeat.set(repeat, repeat);
        return c;
      };
      mat.map = clone(tex.color);
      mat.roughnessMap = clone(tex.roughness);
      mat.normalMap = clone(tex.normal);
    } else {
      mat.map = tex.color;
      mat.roughnessMap = tex.roughness;
      mat.normalMap = tex.normal;
    }
    return mat;
  };

  const bySurface = {};

  // --- glass: dark saturated teal/cyan reflective glass, never chalk white ---
  bySurface.glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.15,
    roughness: 0.22,
    clearcoat: 0.35,
    clearcoatRoughness: 0.05,
    envMapIntensity: 0.12,
    reflectivity: 0.9,
    transparent: false,
    opacity: 1.0,
    normalScale: new THREE.Vector2(0.35, 0.35),
  });
  attach(bySurface.glass, glassTex, 1);

  // --- glassTint: deeper blue glass variant ---
  bySurface.glassTint = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.15,
    roughness: 0.22,
    clearcoat: 0.35,
    clearcoatRoughness: 0.06,
    envMapIntensity: 0.12,
    reflectivity: 0.88,
    transparent: false,
    opacity: 1.0,
    normalScale: new THREE.Vector2(0.4, 0.4),
  });
  attach(bySurface.glassTint, glassTintTex, 1);

  // --- metal: darker blue-grey brushed metal ---
  bySurface.metal = new THREE.MeshStandardMaterial({
    color: 0x283b50,
    metalness: 0.25,
    roughness: 0.65,
    envMapIntensity: 0.25,
    normalScale: new THREE.Vector2(0.5, 0.5),
  });
  attach(bySurface.metal, metalTex, 1);

  // --- concrete: mid-dark cool grey concrete ---
  bySurface.concrete = new THREE.MeshStandardMaterial({
    color: 0x35465c,
    metalness: 0.0,
    roughness: 0.72,
    envMapIntensity: 0.6,
    normalScale: new THREE.Vector2(0.6, 0.6),
  });
  attach(bySurface.concrete, concreteTex, 1);

  // --- wood: warm pier deck planks ---
  bySurface.wood = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.62,
    envMapIntensity: 0.5,
    normalScale: new THREE.Vector2(0.8, 0.8),
  });
  attach(bySurface.wood, woodTex, 1);

  // --- foliage: dark green, slightly blue-green at night ---
  bySurface.foliage = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.84,
    envMapIntensity: 0.4,
    normalScale: new THREE.Vector2(0.9, 0.9),
  });
  attach(bySurface.foliage, foliageTex, 1);

  // --- trunk: dark bark ---
  bySurface.trunk = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.86,
    envMapIntensity: 0.35,
    normalScale: new THREE.Vector2(1.0, 1.0),
  });
  attach(bySurface.trunk, trunkTex, 1);

  // --- hull: white-ish fiberglass, not glowing ---
  bySurface.hull = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.28,
    clearcoat: 0.7,
    clearcoatRoughness: 0.18,
    envMapIntensity: 0.9,
    normalScale: new THREE.Vector2(0.3, 0.3),
  });
  attach(bySurface.hull, hullTex, 1);

  // --- sail: off-white woven fabric, double-sided ---
  bySurface.sail = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.82,
    envMapIntensity: 0.12,
    side: THREE.DoubleSide,
    normalScale: new THREE.Vector2(0.7, 0.7),
  });
  attach(bySurface.sail, sailTex, 1);

  // --- roof: dark metal panels ---
  bySurface.roof = new THREE.MeshStandardMaterial({
    color: 0x344052,
    metalness: 0.75,
    roughness: 0.36,
    envMapIntensity: 0.9,
    normalScale: new THREE.Vector2(0.6, 0.6),
  });
  attach(bySurface.roof, roofTex, 1);

  // --- lamp: warm emissive ---
  bySurface.lamp = new THREE.MeshStandardMaterial({
    color: 0xffe6b8,
    emissive: 0xffa94a,
    emissiveIntensity: 2.4,
    metalness: 0.0,
    roughness: 0.4,
    envMapIntensity: 0.3,
  });

  // --- window: lit window quads, strong warm HDR emissive ---
  bySurface.window = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xffb45a).multiplyScalar(1.25),
    toneMapped: true,
  });

  // Tier 0/1: strip maps, keep flat colors (still valid materials).
  if (tier < 2) {
    for (const key of Object.keys(bySurface)) {
      const m = bySurface[key];
      if (m.map !== undefined) m.map = null;
      if (m.roughnessMap !== undefined) m.roughnessMap = null;
      if (m.normalMap !== undefined) m.normalMap = null;
      m.needsUpdate = true;
    }
  }

  // Subtle per-frame animation hook (kept for future use; no Date.now).
  function update(t) {
    // Intentionally a no-op at L2 so layout is deterministic.
  }

  return { bySurface, update, textures };
}