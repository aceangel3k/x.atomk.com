import * as THREE from '../vendor/three.module.js?v=15';

// Sculpted Realistic-Anime Mecha — Xenogears + Armored Core + Muv-Luv TSF likeness
// Sleek, lean, predatory humanoid gear:
// - Narrow aerodynamic sensor head with swept rear antennae & glowing visor slit (NO Gundam V-fin or cartoon face)
// - Tapered V-wedge layered chest armor + exposed mechanical wasp-waist & steel actuators
// - Angular blade-like swept Muv-Luv TSF shoulder armor + sleek recessed Armored Core missile pods
// - Hip-mounted twin TSF Jump Units (swept thruster pods) + dorsal aerodynamic wing-stabilizers
// - Long athletic legs (~57% height) with flared swept calf fairings, exposed knee actuators & raptor-like feet
// - Muted sophisticated palettes + custom 3-band anime cel shader + thin normal-extruded ink outlines
// +Y UP, +Z FORWARD. Height ~3.90 units.

export const MECH_PALETTES = {
  p1: {
    name: 'SHIRANUI-01',
    primary:    0xd2dee9, // Sculpted ceramic pearl (no highlight blowout)
    secondary:  0x546072, // Cool slate-graphite armor
    accent:     0x404b5e, // Machined graphite-steel plating
    trim:       0x36f0e4, // Surgical Frutiger aqua accent
    caution:    0xe89830, // Subtle industrial amber marking
    frame:      0x2c3342, // Inner mechanical skeleton
    metal:      0x9aa9bc, // Brushed titanium pistons/actuators
    visor:      0x42fff2, // Piercing aqua sensor slit
    thruster:   0x5cf0ff, // Cyan plasma burn
    missile:    0xd85838, // Muted ordnance tips
    shadowTint: 0x445a84,
    rimColor:   0xcaf4ff,
    ink:        0x121620,
  },
  p2: {
    name: 'KAGERO-02',
    primary:    0x353c4a, // Stealth obsidian charcoal (readable bevels)
    secondary:  0x484f5e, // Dark titanium plates
    accent:     0x9e2432, // Deep matte crimson
    trim:       0xd84048, // Crimson-vermilion accent
    caution:    0xe8a038, // Industrial stencil amber
    frame:      0x161920,
    metal:      0x7d8696,
    visor:      0xff8a24, // Predatory amber-orange optic slit
    thruster:   0xff6828,
    missile:    0x50e0b8,
    shadowTint: 0x1e2436,
    rimColor:   0xffd4b8,
    ink:        0x0b0e14,
  },
  spare: {
    name: 'AEGIS-07',
    primary:    0x6d7c84, // Dull dark grey-teal hibernate
    secondary:  0x2e3c44, // Dark muted aero slate
    accent:     0x32424c,
    trim:       0x3a6a68,
    caution:    0xc2ccd4,
    frame:      0x222c34,
    metal:      0x4e5c64,
    visor:      0x141d24, // Dark unlit optic slit in hibernate
    thruster:   0x42f6e8,
    missile:    0x68808e,
    shadowTint: 0x445e70,
    rimColor:   0xd0f4ff,
    ink:        0x141e26,
  },
};

// Armored Core industrial panel-line + subtle stencil/caution texture
const _texCache = new Map();
function getArmorTex(hexColor, cautionHex = null) {
  const key = `${hexColor}_${cautionHex || 0}`;
  if (_texCache.has(key)) return _texCache.get(key);
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.fillStyle = '#' + hexColor.toString(16).padStart(6, '0');
  g.fillRect(0, 0, s, s);

  const gr = g.createLinearGradient(0, 0, s, s);
  gr.addColorStop(0, 'rgba(255,255,255,0.07)');
  gr.addColorStop(1, 'rgba(0,0,0,0.08)');
  g.fillStyle = gr;
  g.fillRect(0, 0, s, s);

  // Subtle machined panel seams
  g.strokeStyle = 'rgba(14, 22, 36, 0.36)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, s * 0.42); g.lineTo(s * 0.65, s * 0.42); g.lineTo(s * 0.78, s * 0.56); g.lineTo(s, s * 0.56);
  g.moveTo(s * 0.34, 0); g.lineTo(s * 0.34, s * 0.42);
  g.stroke();

  // Micro vents & fastener dots
  g.fillStyle = 'rgba(14, 22, 36, 0.44)';
  for (let i = 0; i < 4; i++) g.fillRect(s * 0.72 + i * 7, s * 0.14, 4, 14);
  for (const [rx, ry] of [[28, 28], [228, 28], [28, 228], [228, 228]]) {
    g.beginPath(); g.arc(rx, ry, 2.2, 0, Math.PI * 2); g.fill();
  }

  // Optional subtle Armored Core caution marking strip
  if (cautionHex) {
    g.fillStyle = '#' + cautionHex.toString(16).padStart(6, '0');
    g.globalAlpha = 0.75;
    g.fillRect(14, s - 26, 36, 5);
    g.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  _texCache.set(key, tex);
  return tex;
}

// 3-band anime cel shader with soft terminator, cool shadow tint, strong rim light & tight metallic specular
function makeAnimeMat({ color, shadowTint, rimColor, spec = 0.38, shininess = 48.0, map = null, side = THREE.FrontSide }) {
  const dummyTex = map || getArmorTex(color);
  return new THREE.ShaderMaterial({
    side,
    lights: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, {
      uColor:      { value: new THREE.Color(map ? 0xffffff : color) },
      uShadowTint: { value: new THREE.Color(shadowTint) },
      uRimColor:   { value: new THREE.Color(rimColor) },
      uLightDir:   { value: new THREE.Vector3(0.55, 0.76, 0.58).normalize() },
      uSpec:       { value: spec },
      uShine:      { value: shininess },
      uHasMap:     { value: map ? 1.0 : 0.0 },
      uMap:        { value: dummyTex },
      uHitFlash:   { value: 0.0 },
      uTint:       { value: new THREE.Color(1, 1, 1) },
    }]),
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec2 vUv;
      #include <common>
      #include <shadowmap_pars_vertex>
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vec4 worldPosition = worldPos;
        vec3 transformedNormal = normalize(normalMatrix * normal);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        #include <shadowmap_vertex>
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uShadowTint;
      uniform vec3 uRimColor;
      uniform vec3 uLightDir;
      uniform float uSpec;
      uniform float uShine;
      uniform float uHasMap;
      uniform sampler2D uMap;
      uniform float uHitFlash;
      uniform vec3 uTint;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec2 vUv;
      #include <common>
      #include <packing>
      #include <shadowmap_pars_fragment>
      bool receiveShadow = true;
      #include <shadowmask_pars_fragment>
      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(vViewDir);
        vec3 L = normalize(uLightDir);
        vec3 base = (uHasMap > 0.5 ? texture2D(uMap, vUv).rgb : uColor) * uTint;

        float ndl = dot(N, L);
        float band1 = smoothstep(-0.24, -0.05, ndl);
        float band2 = smoothstep(0.26, 0.44, ndl);
        vec3 shadowCol = mix(base * 0.42, base * uShadowTint * 1.04, 0.64);
        vec3 midCol    = base * 0.78;
        vec3 litCol    = base * 0.96;
        vec3 col = mix(shadowCol, midCol, band1);
        col = mix(col, litCol, band2);

        // Controlled anime rim light (never washes out pearl)
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        float rimMask = smoothstep(0.28, 0.85, fresnel) * (0.40 + 0.60 * smoothstep(-0.25, 0.6, ndl));
        col += uRimColor * rimMask * 0.24;

        // Small tight specular glint on beveled armor & steel actuators
        vec3 H = normalize(L + V);
        float sp = pow(max(dot(N, H), 0.0), uShine);
        col += vec3(1.0) * smoothstep(0.38, 0.58, sp) * uSpec;

        // Soft highlight shoulder + subtle anime hit-flash tint (keeps bevels readable!)
        col = col / (1.0 + max(col - 0.82, vec3(0.0)) * 1.65);
        col = mix(col, vec3(0.76, 0.95, 1.0), uHitFlash * 0.48);

        // Real-time sun shadow, tinted cool so it sits inside the cel bands
        float sunShadow = getShadowMask();
        vec3 castCol = mix(col * 0.55, col * uShadowTint * 0.95, 0.55);
        col = mix(castCol, col, sunShadow);

        // Sky/ground bounce: lawn green and aqua water lift the undersides
        float under = clamp(-N.y, 0.0, 1.0);
        col += vec3(0.18, 0.42, 0.28) * under * 0.22;
        col += vec3(0.10, 0.38, 0.46) * under * 0.10;
        // Soft sky fill on upward faces
        col += vec3(0.55, 0.78, 0.95) * clamp(N.y, 0.0, 1.0) * 0.05;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// Thin normal-extruded ink outline (scaled cleanly to mesh thickness)
function makeOutlineMat(inkHex, thickness = 0.012) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uInk: { value: new THREE.Color(inkHex) },
      uThickness: { value: thickness },
    },
    vertexShader: `
      uniform float uThickness;
      void main() {
        vec3 displaced = position + normalize(normal) * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uInk;
      void main() {
        gl_FragColor = vec4(uInk, 1.0);
      }
    `,
  });
}

function makeLathe(profileXY, segs = 18, scaleX = 1.0, scaleZ = 1.0, phiStart = 0, phiLen = Math.PI * 2) {
  const pts = profileXY.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, segs, phiStart, phiLen);
  if (scaleX !== 1 || scaleZ !== 1) geo.scale(scaleX, 1, scaleZ);
  geo.computeVertexNormals();
  return geo;
}

function makeBladePlate(buildShapeFn, depth, bevel = 0.024) {
  const shape = new THREE.Shape();
  buildShapeFn(shape);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

function addPart(parent, geo, mat, inkMat, list) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, mat);
  m.userData.origMat = mat;
  if (list) list.push(m);
  g.add(m);
  if (inkMat) g.add(new THREE.Mesh(geo, inkMat));
  parent.add(g);
  return g;
}

export function createMech3D(paletteKey = 'p1', opts = {}) {
  const pal = MECH_PALETTES[paletteKey] || MECH_PALETTES.p1;

  const slotOf = new Map();
  const matPri   = makeAnimeMat({ color: pal.primary,   shadowTint: pal.shadowTint, rimColor: pal.rimColor, spec: 0.36, map: getArmorTex(pal.primary, pal.caution) });
  const matSec   = makeAnimeMat({ color: pal.secondary, shadowTint: pal.shadowTint, rimColor: pal.rimColor, spec: 0.42, map: getArmorTex(pal.secondary) });
  const matAcc   = makeAnimeMat({ color: pal.accent,    shadowTint: pal.shadowTint, rimColor: pal.rimColor, spec: 0.36 });
  const matTrim  = makeAnimeMat({ color: pal.trim,      shadowTint: 0x165258,       rimColor: 0xd8ffff,     spec: 0.65, shininess: 64.0 });
  const matFrame = makeAnimeMat({ color: pal.frame,     shadowTint: 0x12151e,       rimColor: 0x768ca8,     spec: 0.45, shininess: 40.0 });
  const matMetal = makeAnimeMat({ color: pal.metal,     shadowTint: 0x354254,       rimColor: 0xeaf6ff,     spec: 0.88, shininess: 76.0 });
  const matMiss  = makeAnimeMat({ color: pal.missile,   shadowTint: 0x4e1e18,       rimColor: 0xffccb8,     spec: 0.45 });
  const matVisor = new THREE.MeshBasicMaterial({ color: opts.darkEyes ? 0x101820 : pal.visor });
  const matFlame = new THREE.MeshBasicMaterial({ color: pal.thruster, transparent: true, opacity: 0.88 });
  const matFlash = new THREE.MeshBasicMaterial({ color: 0xffffff });
  slotOf.set(matPri, 'primary'); slotOf.set(matSec, 'secondary'); slotOf.set(matAcc, 'accent');
  slotOf.set(matTrim, 'trim'); slotOf.set(matFrame, 'frame'); slotOf.set(matMetal, 'metal'); slotOf.set(matMiss, 'missile');
  const matInk   = makeOutlineMat(pal.ink, 0.011);
  const matInkThin = makeOutlineMat(pal.ink, 0.008);

  const armorMeshes = [];
  const root = new THREE.Group();

  // ================= SLEEK PELVIS + MUV-LUV TSF HIP JUMP-UNITS (y = 2.20 — legs ~57% height!) =================
  const hips = new THREE.Group();
  hips.position.set(0, 2.20, 0);
  root.add(hips);

  addPart(hips, new THREE.SphereGeometry(0.22, 14, 10), matFrame, null, armorMeshes);

  // Sleek tapered central pelvis keel (Armored Core / Xenogears)
  const keelGeo = makeBladePlate((s) => {
    s.moveTo(-0.08, -0.26);
    s.lineTo(0.08, -0.26);
    s.lineTo(0.15, 0.14);
    s.lineTo(-0.15, 0.14);
    s.closePath();
  }, 0.34, 0.022);
  const keel = addPart(hips, keelGeo, matAcc, matInk, armorMeshes);
  keel.position.set(0, -0.02, 0.10);

  // Aqua sensor trim strip on pelvis keel
  const keelStrip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.04), matTrim);
  keelStrip.position.set(0, 0.02, 0.29);
  hips.add(keelStrip);

  // Swept aerodynamic TSF hip skirts (angular, razor-sleek, overlapping)
  const fSkirtGeo = makeBladePlate((s) => {
    s.moveTo(-0.11, -0.34);
    s.lineTo(0.04, -0.40);
    s.lineTo(0.15, 0.08);
    s.lineTo(-0.12, 0.12);
    s.closePath();
  }, 0.045, 0.014);

  // Iconic Muv-Luv TSF Hip-Mounted Jump Unit (slept aerodynamic thruster pod!)
  const jumpPodGeo = makeBladePlate((s) => {
    s.moveTo(0, -0.14);
    s.lineTo(0.72, -0.32);
    s.lineTo(0.84, -0.18);
    s.lineTo(0.32, 0.18);
    s.lineTo(-0.08, 0.12);
    s.closePath();
  }, 0.16, 0.022);

  const bellGeo = makeLathe([[0.045, 0.20], [0.08, 0.12], [0.13, 0.0], [0.105, 0.0], [0.06, 0.11]], 14);
  const flameGeo = new THREE.ConeGeometry(0.09, 0.56, 10);
  flameGeo.rotateX(Math.PI);
  flameGeo.translate(0, -0.28, 0);
  const thrusterFlames = [];
  const jumpUnits = {};

  for (const s of [-1, 1]) {
    const fsk = addPart(hips, fSkirtGeo, matPri, matInkThin, armorMeshes);
    if (s < 0) fsk.scale.x = -1;
    fsk.position.set(s * 0.20, -0.06, 0.20);
    fsk.rotation.set(-0.22, s * 0.28, s * -0.12);

    // Muv-Luv TSF Jump Unit mounted at rear hip, sweeping sharply back & out!
    const jPivot = new THREE.Group();
    jPivot.position.set(s * 0.36, 0.02, -0.20);
    jPivot.rotation.set(-0.22, s * Math.PI * 0.58, s * -0.14);
    const jPod = addPart(jPivot, jumpPodGeo, matSec, matInk, armorMeshes);
    if (s < 0) jPod.scale.x = -1;
    // White dorsal fairing cap on jump unit
    const jCap = addPart(jPivot, makeBladePlate((c) => {
      c.moveTo(0.06, 0.02); c.lineTo(0.66, -0.18); c.lineTo(0.30, 0.16); c.closePath();
    }, 0.18, 0.012), matPri, matInkThin, armorMeshes);
    if (s < 0) jCap.scale.x = -1;
    // Jump unit nozzle + thruster flame
    const jBell = addPart(jPivot, bellGeo, matMetal, matInkThin, armorMeshes);
    jBell.position.set(s * 0.68, -0.24, 0);
    jBell.rotation.z = s * 1.15;
    const jFlame = new THREE.Mesh(flameGeo, matFlame);
    jFlame.position.set(s * 0.70, -0.25, 0);
    jFlame.rotation.z = s * 1.15;
    jPivot.add(jFlame);
    thrusterFlames.push(jFlame);
    hips.add(jPivot);
    jumpUnits[s < 0 ? 'L' : 'R'] = { pivot: jPivot, rot: jPivot.rotation.clone(), flame: jFlame };
  }

  // ================= SLIM SCULPTED WASP-WAIST + PREDATORY V-WEDGE CHEST =================
  const torso = new THREE.Group();
  torso.position.set(0, 0.14, 0);
  hips.add(torso);

  // Exposed dark mechanical spine + dual angled titanium hydraulic actuators!
  const spineGeo = makeLathe([[0.14, 0], [0.12, 0.16], [0.15, 0.34], [0.20, 0.46]], 14, 1.1, 0.9);
  addPart(torso, spineGeo, matFrame, matInkThin, armorMeshes);

  // Overlapping slim armored abdomen ribs (Xenogears organic-mechanical look)
  for (let i = 0; i < 2; i++) {
    const rib = addPart(torso, makeLathe([[0.18, 0], [0.21, 0.06], [0.17, 0.11]], 14, 1.15, 0.96), i === 0 ? matSec : matPri, matInkThin, armorMeshes);
    rib.position.y = 0.07 + i * 0.13;
  }

  const pistonGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.40, 10);
  for (const s of [-1, 1]) {
    const p1 = addPart(torso, pistonGeo, matMetal, null, armorMeshes);
    p1.position.set(s * 0.19, 0.22, 0.09);
    p1.rotation.z = s * 0.24;
    const p2 = addPart(torso, pistonGeo, matMetal, null, armorMeshes);
    p2.position.set(s * 0.18, 0.22, -0.09);
    p2.rotation.z = s * 0.18;
  }

  // Sleek V-tapered Armored Core / TSF upper thorax (sharp aerodynamic wedge, NOT a box!)
  const thoraxGeo = makeBladePlate((s) => {
    s.moveTo(-0.24, 0);
    s.lineTo(0.24, 0);
    s.quadraticCurveTo(0.50, 0.28, 0.54, 0.54);
    s.lineTo(0.32, 0.72);
    s.lineTo(-0.32, 0.72);
    s.lineTo(-0.54, 0.54);
    s.quadraticCurveTo(-0.50, 0.28, -0.24, 0);
  }, 0.42, 0.036);
  const thorax = addPart(torso, thoraxGeo, matAcc, matInk, armorMeshes);
  thorax.position.set(0, 0.36, -0.02);

  // Swept V-angled layered chest cowling plates (sharp predatory angle toward sternum!)
  const cowlGeo = makeBladePlate((s) => {
    s.moveTo(-0.14, -0.18);
    s.lineTo(0.26, -0.02);
    s.lineTo(0.32, 0.20);
    s.lineTo(0.06, 0.28);
    s.lineTo(-0.18, 0.10);
    s.closePath();
  }, 0.14, 0.022);

  for (const s of [-1, 1]) {
    const cw = addPart(torso, cowlGeo, matPri, matInk, armorMeshes);
    if (s < 0) cw.scale.x = -1;
    cw.position.set(s * 0.27, 0.76, 0.22);
    cw.rotation.set(-0.24, s * -0.34, s * 0.16);

    // Armored Core recessed cooling intake slit
    const vent = addPart(torso, new THREE.BoxGeometry(0.16, 0.065, 0.06), matFrame, null, armorMeshes);
    vent.position.set(s * 0.26, 0.65, 0.31);
    vent.rotation.set(-0.20, s * -0.32, s * 0.14);
  }

  // Sharp swept central sternum prow + glowing aqua slit core
  const prowGeo = makeBladePlate((s) => {
    s.moveTo(-0.08, -0.24);
    s.lineTo(0.08, -0.24);
    s.lineTo(0.14, 0.12);
    s.lineTo(0.06, 0.34);
    s.lineTo(-0.06, 0.34);
    s.lineTo(-0.14, 0.12);
    s.closePath();
  }, 0.24, 0.022);
  const prow = addPart(torso, prowGeo, matSec, matInkThin, armorMeshes);
  prow.position.set(0, 0.68, 0.22);
  prow.rotation.x = -0.18;

  const coreSlit = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.04), matVisor);
  coreSlit.position.set(0, 0.80, 0.36);
  coreSlit.rotation.x = -0.18;
  torso.add(coreSlit);

  // High Armored Core neck shroud / collar
  const shroudGeo = makeLathe([[0.22, 0], [0.27, 0.12], [0.23, 0.20]], 14, 1.15, 1.0, Math.PI * 0.3, Math.PI * 1.4);
  const shroud = addPart(torso, shroudGeo, matPri, matInkThin, armorMeshes);
  shroud.position.set(0, 1.02, -0.04);

  // Sleek Dorsal Thruster Pack + Swept Blade Stabilizer Wings!
  const packGeo = makeBladePlate((s) => {
    s.moveTo(-0.24, -0.22); s.lineTo(0.24, -0.22); s.lineTo(0.32, 0.18); s.lineTo(0.16, 0.34); s.lineTo(-0.16, 0.34); s.lineTo(-0.32, 0.18); s.closePath();
  }, 0.22, 0.024);
  const pack = addPart(torso, packGeo, matFrame, matInk, armorMeshes);
  pack.position.set(0, 0.78, -0.32);

  const wingGeo = makeBladePlate((s) => {
    s.moveTo(0, -0.06);
    s.lineTo(0.14, -0.04);
    s.quadraticCurveTo(0.36, 0.56, 0.28, 1.24);
    s.lineTo(0.16, 1.08);
    s.quadraticCurveTo(0.10, 0.52, -0.02, 0.08);
    s.closePath();
  }, 0.045, 0.012);

  const wings = {};
  for (const s of [-1, 1]) {
    const bell = addPart(torso, bellGeo, matMetal, matInkThin, armorMeshes);
    bell.position.set(s * 0.16, 0.50, -0.44);
    bell.rotation.x = -0.38;

    const flame = new THREE.Mesh(flameGeo, matFlame);
    flame.position.set(s * 0.16, 0.48, -0.47);
    flame.rotation.x = -0.38;
    torso.add(flame);
    thrusterFlames.push(flame);

    const wPivot = new THREE.Group();
    wPivot.position.set(s * 0.24, 0.90, -0.40);
    const wm = addPart(wPivot, wingGeo, matPri, matInkThin, armorMeshes);
    if (s < 0) wm.scale.x = -1;
    // Sleek aqua trim vane along leading edge
    const wTrim = addPart(wPivot, makeBladePlate((t) => {
      t.moveTo(0.08, 0.12); t.lineTo(0.14, 0.14); t.lineTo(0.24, 0.96); t.lineTo(0.19, 0.92); t.closePath();
    }, 0.055, 0.006), matTrim, null, armorMeshes);
    if (s < 0) wTrim.scale.x = -1;
    wPivot.rotation.set(-0.36, s * -0.22, s * -0.52);
    torso.add(wPivot);
    wings[s < 0 ? 'wingL' : 'wingR'] = wPivot;
  }

  // ================= NARROW PREDATORY SENSOR HEAD (MUV-LUV TSF / ARMORED CORE — NO V-FIN, NO CARTOON FACE!) =================
  const head = new THREE.Group();
  head.position.set(0, 1.12, 0.03);
  torso.add(head);

  const neck = addPart(head, new THREE.CylinderGeometry(0.072, 0.095, 0.18, 10), matFrame, null, armorMeshes);
  neck.position.set(0, 0.08, 0);

  // Sleek narrow stealth-fighter TSF / Armored Core helmet (longer front-to-back, razor-narrow!)
  const helmGeo = makeBladePlate((s) => {
    s.moveTo(-0.105, -0.09);
    s.lineTo(0.105, -0.09);
    s.lineTo(0.155, 0.04);
    s.lineTo(0.095, 0.19);
    s.lineTo(0, 0.24);
    s.lineTo(-0.095, 0.19);
    s.lineTo(-0.155, 0.04);
    s.closePath();
  }, 0.44, 0.022);
  const helm = addPart(head, helmGeo, matPri, matInk, armorMeshes);
  helm.position.set(0, 0.25, -0.03);
  helm.rotation.x = 0.10;

  // Sharp overhanging brow visor cowl (predatory Armored Core / TSF silhouette)
  const browGeo = makeBladePlate((s) => {
    s.moveTo(-0.14, 0.04); s.lineTo(0, -0.03); s.lineTo(0.14, 0.04); s.lineTo(0.11, 0.10); s.lineTo(0, 0.05); s.lineTo(-0.11, 0.10); s.closePath();
  }, 0.16, 0.012);
  const brow = addPart(head, browGeo, matSec, matInkThin, armorMeshes);
  brow.position.set(0, 0.30, 0.15);
  brow.rotation.x = 0.16;

  // Swept central aerodynamic sensor fin pointing backward
  const crestGeo = makeBladePlate((s) => {
    s.moveTo(-0.14, 0); s.lineTo(0.30, 0.02); s.lineTo(0.14, 0.17); s.lineTo(-0.22, 0.12); s.closePath();
  }, 0.042, 0.008);
  const crest = addPart(head, crestGeo, matSec, matInkThin, armorMeshes);
  crest.rotation.y = Math.PI / 2;
  crest.position.set(0, 0.39, -0.04);

  // Dark recessed optical housing + narrow predatory V-angled glowing sensor slit!
  const visorHousing = addPart(head, new THREE.CylinderGeometry(0.135, 0.115, 0.08, 12, 1, false, -0.95, 1.9), matFrame, null, armorMeshes);
  visorHousing.position.set(0, 0.23, 0.09);

  const opticV = makeBladePlate((s) => {
    s.moveTo(-0.11, 0.022); s.lineTo(0, -0.016); s.lineTo(0.11, 0.022);
    s.lineTo(0.10, -0.008); s.lineTo(0, -0.038); s.lineTo(-0.10, -0.008); s.closePath();
  }, 0.04, 0.003);
  const opticSlit = new THREE.Mesh(opticV, matVisor);
  opticSlit.position.set(0, 0.25, 0.225);
  head.add(opticSlit);

  // Sharp angular armored mandible / chin guard (no cartoon mouth)
  const jawGeo = makeBladePlate((s) => {
    s.moveTo(-0.055, -0.09); s.lineTo(0.055, -0.09); s.lineTo(0.095, 0.04); s.lineTo(-0.095, 0.04); s.closePath();
  }, 0.16, 0.012);
  const jaw = addPart(head, jawGeo, matAcc, matInkThin, armorMeshes);
  jaw.position.set(0, 0.15, 0.16);
  jaw.rotation.x = 0.24;

  // Twin swept rear-pointing TSF sensory antennae (rabbit-ear / raptor-crest vibe, NOT a gold Gundam V-fin!)
  const antGeo = makeBladePlate((s) => {
    s.moveTo(0, 0); s.lineTo(0.045, 0); s.lineTo(0.015, 0.44); s.lineTo(-0.01, 0.40); s.closePath();
  }, 0.02, 0.005);
  for (const s of [-1, 1]) {
    const ant = addPart(head, antGeo, matPri, matInkThin, armorMeshes);
    ant.position.set(s * 0.14, 0.34, -0.04);
    ant.rotation.set(-0.62, s * 0.22, s * -0.34);
  }

  // ================= ANGULAR BLADE-LIKE MUV-LUV TSF SHOULDER ARMOR & SLEEK ARMS =================
  const joints = { hips, torso, head, ...wings, thrusterFlames };

  // Cockpit hatch (chest) - blows off during ejection
  const hatchPivot = new THREE.Group();
  hatchPivot.position.set(0, 0.62, 0.30);
  addPart(hatchPivot, makeBladePlate((h) => {
    h.moveTo(-0.17, -0.26); h.lineTo(0.17, -0.26); h.lineTo(0.21, 0.10); h.lineTo(0, 0.27); h.lineTo(-0.21, 0.10); h.closePath();
  }, 0.05, 0.012), matSec, matInkThin, armorMeshes);
  const hatchSeam = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.40, 0.02), matTrim);
  hatchSeam.position.set(0, 0, 0.035);
  hatchPivot.add(hatchSeam);
  torso.add(hatchPivot);
  joints.hatch = hatchPivot;

  // Sharp swept aerodynamic blade-pauldron (signature Muv-Luv TSF / Armored Core silhouette!)
  const bladePauldronGeo = makeBladePlate((s) => {
    s.moveTo(-0.14, -0.24);
    s.lineTo(0.24, -0.18);
    s.lineTo(0.46, 0.08);
    s.lineTo(0.32, 0.28);
    s.lineTo(-0.12, 0.22);
    s.closePath();
  }, 0.36, 0.026);

  const subPauldronGeo = makeBladePlate((s) => {
    s.moveTo(-0.10, -0.16);
    s.lineTo(0.28, -0.10);
    s.lineTo(0.36, 0.12);
    s.lineTo(-0.08, 0.16);
    s.closePath();
  }, 0.26, 0.018);

  // Compact industrial Armored Core 6-cell shoulder missile pod
  const podGeo = makeBladePlate((s) => {
    s.moveTo(-0.15, 0); s.lineTo(0.18, 0); s.lineTo(0.20, 0.22); s.lineTo(-0.13, 0.22); s.closePath();
  }, 0.30, 0.020);
  const warGeo = new THREE.ConeGeometry(0.032, 0.075, 8);
  warGeo.rotateX(Math.PI / 2);

  // Slim tapered upper arm & flared angular gauntlet
  const upperArmGeo = makeLathe([[0.092, -0.58], [0.105, -0.34], [0.120, -0.10], [0.095, 0.0]], 14, 0.92, 1.08);
  const foreArmGeo  = makeLathe([[0.125, -0.62], [0.145, -0.44], [0.130, -0.18], [0.105, 0.0]], 14, 0.88, 1.18);

  // Blade-like forearm armor shield / vibro-vane
  const vambraceGeo = makeBladePlate((s) => {
    s.moveTo(-0.03, -0.52);
    s.lineTo(0.14, -0.34);
    s.lineTo(0.16, 0.08);
    s.lineTo(0.02, 0.26);
    s.lineTo(-0.07, 0.14);
    s.lineTo(-0.07, -0.42);
    s.closePath();
  }, 0.18, 0.016);

  // Angular sculpted mecha hand (NO sphere fist!)
  const handGeo = makeBladePlate((s) => {
    s.moveTo(-0.065, -0.13); s.lineTo(0.065, -0.13); s.lineTo(0.085, 0.03); s.lineTo(-0.085, 0.03); s.closePath();
  }, 0.13, 0.014);

  for (const [key, s] of [['L', -1], ['R', 1]]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(s * 0.62, 0.92, 0.0);
    torso.add(shoulder);

    addPart(shoulder, new THREE.SphereGeometry(0.135, 14, 10), matFrame, null, armorMeshes);

    // Swept overlapping blade-like TSF pauldron
    const pMain = addPart(shoulder, bladePauldronGeo, matPri, matInk, armorMeshes);
    if (s < 0) pMain.scale.x = -1;
    pMain.position.set(s * 0.14, 0.04, 0);
    pMain.rotation.z = s * -0.16;

    const pSub = addPart(shoulder, subPauldronGeo, matSec, matInkThin, armorMeshes);
    if (s < 0) pSub.scale.x = -1;
    pSub.position.set(s * 0.18, -0.14, 0);
    pSub.rotation.z = s * -0.24;

    // Aqua trim stripe on pauldron edge
    const pTrim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.38), matTrim);
    pTrim.position.set(s * 0.36, 0.10, 0);
    pTrim.rotation.z = s * -0.45;
    shoulder.add(pTrim);

    // Compact Armored Core shoulder missile pod nestled above inner shoulder
    const pod = addPart(shoulder, podGeo, matAcc, matInkThin, armorMeshes);
    pod.position.set(s * 0.06, 0.25, -0.04);
    pod.rotation.z = s * -0.08;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const war = new THREE.Mesh(warGeo, matMiss);
        war.position.set(s * 0.06 + (col - 1) * 0.09, 0.32 + row * 0.095, 0.125);
        shoulder.add(war);
      }
    }

    const upperArm = new THREE.Group();
    upperArm.position.set(s * 0.08, -0.12, 0);
    shoulder.add(upperArm);
    addPart(upperArm, upperArmGeo, matSec, matInkThin, armorMeshes);

    // Exposed mechanical elbow actuator
    const elbow = addPart(upperArm, new THREE.SphereGeometry(0.095, 12, 10), matFrame, null, armorMeshes);
    elbow.position.set(0, -0.60, 0);
    const ePin = addPart(upperArm, new THREE.CylinderGeometry(0.04, 0.04, 0.24, 10), matMetal, null, armorMeshes);
    ePin.rotation.z = Math.PI / 2;
    ePin.position.set(0, -0.60, 0);

    const foreArm = new THREE.Group();
    foreArm.position.set(0, -0.60, 0);
    upperArm.add(foreArm);
    addPart(foreArm, foreArmGeo, matPri, matInk, armorMeshes);

    const vamb = addPart(foreArm, vambraceGeo, matSec, matInkThin, armorMeshes);
    if (s < 0) vamb.scale.x = -1;
    vamb.position.set(s * 0.11, -0.32, 0.03);

    const eStrip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.30, 0.05), matVisor);
    eStrip.position.set(s * 0.21, -0.32, 0.10);
    foreArm.add(eStrip);

    // Sculpted clenched mecha fist (armored dorsal knuckle guard + 4 curled finger ridges + wrapped thumb!)
    const hand = new THREE.Group();
    hand.position.set(0, -0.68, 0.02);
    foreArm.add(hand);
    addPart(hand, new THREE.BoxGeometry(0.16, 0.17, 0.17), matFrame, matInkThin, armorMeshes);
    const knGuard = addPart(hand, new THREE.BoxGeometry(0.175, 0.14, 0.06), matPri, matInkThin, armorMeshes);
    knGuard.position.set(s * 0.015, 0.01, 0.08);
    // 4 curled finger blocks + knuckle pins
    for (let fi = 0; fi < 4; fi++) {
      const fg = addPart(hand, new THREE.BoxGeometry(0.036, 0.11, 0.095), matSec, null, armorMeshes);
      fg.position.set(-0.054 + fi * 0.036, -0.055, 0.045);
      fg.rotation.x = 0.25;
    }
    const knBar = addPart(hand, new THREE.CylinderGeometry(0.026, 0.026, 0.17, 8), matMetal, null, armorMeshes);
    knBar.rotation.z = Math.PI / 2;
    knBar.position.set(0, -0.095, 0.075);
    // Wrapped thumb curled across front knuckles
    const thumb = addPart(hand, new THREE.BoxGeometry(0.075, 0.055, 0.105), matSec, matInkThin, armorMeshes);
    thumb.position.set(-s * 0.055, -0.035, 0.072);
    thumb.rotation.z = s * 0.35;
    joints['hand' + key] = hand;

    joints['shoulder' + key] = shoulder;
    joints['upperArm' + key] = upperArm;
    joints['foreArm' + key] = foreArm;
  }

  // ================= LONG PREDATORY LEGS (~57% OF HEIGHT: y = 2.20 -> 0.00!) =================
  // Sleek sculpted thigh with outer armor fairing
  const thighGeo = makeLathe([
    [0.120, -0.98], [0.155, -0.74], [0.205, -0.34], [0.215, -0.10], [0.15, 0.04]
  ], 16, 0.88, 1.18);

  // Tapered aerodynamic calf greave (sweeps sleekly outward toward ankle!)
  const shinGeo = makeLathe([
    [0.215, -1.00], [0.220, -0.72], [0.185, -0.38], [0.155, -0.12], [0.135, 0.02]
  ], 16, 0.84, 1.24);

  // Razor-sharp Armored Core / TSF pointed knee blade!
  const kneeBladeGeo = makeBladePlate((s) => {
    s.moveTo(-0.08, -0.16);
    s.lineTo(0.08, -0.16);
    s.lineTo(0.11, 0.12);
    s.lineTo(0, 0.40);
    s.lineTo(-0.11, 0.12);
    s.closePath();
  }, 0.12, 0.018);

  // Swept aerodynamic outer calf vane
  const calfVaneGeo = makeBladePlate((s) => {
    s.moveTo(-0.04, -0.62);
    s.lineTo(0.16, -0.46);
    s.lineTo(0.18, -0.12);
    s.lineTo(0.02, 0.16);
    s.lineTo(-0.06, 0.02);
    s.closePath();
  }, 0.18, 0.016);

  // Sleek predatory raptor-like Armored Core / TSF foot (pointed toe + high arch + heel spur!)
  const toeGeo = makeBladePlate((s) => {
    s.moveTo(-0.13, -0.10);
    s.lineTo(0.13, -0.10);
    s.lineTo(0.15, 0.02);
    s.lineTo(0.06, 0.11);
    s.lineTo(-0.06, 0.11);
    s.lineTo(-0.15, 0.02);
    s.closePath();
  }, 0.48, 0.022);

  const heelSpurGeo = makeBladePlate((s) => {
    s.moveTo(-0.08, -0.10); s.lineTo(0.08, -0.10); s.lineTo(0.06, 0.08); s.lineTo(-0.06, 0.08); s.closePath();
  }, 0.28, 0.016);

  for (const [key, s] of [['L', -1], ['R', 1]]) {
    const thigh = new THREE.Group();
    thigh.position.set(s * 0.30, -0.08, 0);
    hips.add(thigh);

    addPart(thigh, thighGeo, matPri, matInk, armorMeshes);

    // Outer thigh layered plate
    const thPlate = addPart(thigh, makeBladePlate((p) => {
      p.moveTo(-0.04, -0.70); p.lineTo(0.08, -0.58); p.lineTo(0.10, -0.12); p.lineTo(-0.03, -0.04); p.closePath();
    }, 0.24, 0.016), matSec, matInkThin, armorMeshes);
    if (s < 0) thPlate.scale.x = -1;
    thPlate.position.set(s * 0.14, 0, 0);

    // Exposed mechanical knee actuator + dual titanium pistons
    const kBall = addPart(thigh, new THREE.SphereGeometry(0.125, 14, 10), matFrame, null, armorMeshes);
    kBall.position.set(0, -0.98, 0);
    const kPin = addPart(thigh, new THREE.CylinderGeometry(0.045, 0.045, 0.28, 10), matMetal, null, armorMeshes);
    kPin.rotation.z = Math.PI / 2;
    kPin.position.set(0, -0.98, 0);

    const shin = new THREE.Group();
    shin.position.set(0, -0.98, 0);
    thigh.add(shin);

    addPart(shin, shinGeo, matPri, matInk, armorMeshes);

    // Razor-pointed knee blade (+Z forward!)
    const knee = addPart(shin, kneeBladeGeo, matSec, matInkThin, armorMeshes);
    knee.position.set(0, 0.06, 0.21);
    knee.rotation.x = -0.22;

    // Outer swept calf vane + rear calf thruster vernier
    const cVane = addPart(shin, calfVaneGeo, matAcc, matInkThin, armorMeshes);
    if (s < 0) cVane.scale.x = -1;
    cVane.position.set(s * 0.15, -0.34, -0.03);

    const cBell = addPart(shin, bellGeo, matMetal, matInkThin, armorMeshes);
    cBell.scale.setScalar(0.58);
    cBell.position.set(0, -0.36, -0.26);
    cBell.rotation.x = -0.48;

    // Exposed ankle actuator + sleek predatory foot
    const ankleBall = addPart(shin, new THREE.SphereGeometry(0.095, 12, 8), matFrame, null, armorMeshes);
    ankleBall.position.set(0, -1.00, 0);

    const foot = new THREE.Group();
    foot.position.set(0, -1.00, 0);
    shin.add(foot);

    const toe = addPart(foot, toeGeo, matAcc, matInk, armorMeshes);
    toe.position.set(0, -0.03, 0.22);
    toe.rotation.x = 0.08;

    const heel = addPart(foot, heelSpurGeo, matFrame, matInkThin, armorMeshes);
    heel.position.set(0, -0.04, -0.18);

    const instep = addPart(foot, makeBladePlate((a) => {
      a.moveTo(-0.11, 0); a.lineTo(0.11, 0); a.lineTo(0.07, 0.18); a.lineTo(-0.07, 0.18); a.closePath();
    }, 0.26, 0.018), matPri, matInkThin, armorMeshes);
    instep.position.set(0, 0.03, 0.08);
    instep.rotation.x = -0.28;

    joints['thigh' + key] = thigh;
    joints['shin' + key] = shin;
    joints['foot' + key] = foot;
  }

  let flashActive = false;
  function setFlash(on) {
    if (on === flashActive) return;
    flashActive = on;
    for (const mesh of armorMeshes) {
      if (mesh.material && mesh.material.uniforms && mesh.material.uniforms.uHitFlash) {
        mesh.material.uniforms.uHitFlash.value = on ? 1.0 : 0.0;
      }
    }
  }

  function setDarkEyes(dark) {
    matVisor.color.setHex(dark ? 0x101820 : pal.visor);
  }

  // Smooth strike envelope: anticipation (-1) -> explosive snap/overshoot (+1.10) -> impact hold (+1.0) -> recovery (0)
  function strikeCurve(t, antEnd = 0.22, snapEnd = 0.34, holdEnd = 0.66) {
    const p = Math.min(1, Math.max(0, t));
    if (p < antEnd) {
      const k = p / antEnd;
      return -Math.sin(k * Math.PI * 0.5);
    }
    if (p < snapEnd) {
      const k = (p - antEnd) / (snapEnd - antEnd);
      const ease = 1 - Math.pow(1 - k, 3);
      return -1 + ease * 2.12; // snaps past 1.0 to +1.12 overshoot!
    }
    if (p < holdEnd) {
      const k = (p - snapEnd) / (holdEnd - snapEnd);
      return 1.12 - k * 0.14; // strong comic contact hold!
    }
    const k = (p - holdEnd) / (1 - holdEnd);
    return 0.98 * (1 - k * k);
  }

  // Heroic A-stance & weighty Xenogears/TSF combat animations (+Z forward!)
  function animate(anim = 'idle', t = 0) {
    const j = joints;
    j.hips.position.set(0, 2.20, 0);
    j.hips.rotation.set(0, 0, 0);
    j.torso.rotation.set(0, 0, 0);
    j.head.rotation.set(0, 0, 0);
    j.wingL.rotation.set(-0.36, 0.22, 0.52);
    j.wingR.rotation.set(-0.36, -0.22, -0.52);
    let flameScale = 0.40;

    // Wide heroic predatory A-stance
    j.shoulderL.position.z = 0;
    j.shoulderR.position.z = 0;
    j.shoulderL.rotation.set(0, 0, -0.12);
    j.shoulderR.rotation.set(0, 0,  0.12);
    j.upperArmL.rotation.set(-0.26, 0, -0.20);
    j.foreArmL.rotation.set(-0.74, 0, 0.06);
    j.upperArmR.rotation.set(-0.20, 0,  0.20);
    j.foreArmR.rotation.set(-0.68, 0, -0.06);
    j.thighL.rotation.set(-0.14, 0.08, -0.11);
    j.shinL.rotation.set(0.24, 0, 0.08);
    j.footL.rotation.set(-0.10, 0, 0.03);
    j.thighR.rotation.set(0.10, -0.08, 0.11);
    j.shinR.rotation.set(0.18, 0, -0.08);
    j.footR.rotation.set(-0.28, 0, -0.03);

    if (anim === 'idle') {
      const b = Math.sin(t * 2.6);
      j.hips.position.y = 2.20 + b * 0.035;
      j.torso.rotation.x = 0.06 + b * 0.02;
      j.head.rotation.x = -0.05 - b * 0.015;
      j.wingL.rotation.z = 0.52 + b * 0.04;
      j.wingR.rotation.z = -0.52 - b * 0.04;
      flameScale = 0.30 + Math.sin(t * 14) * 0.07;
    } else if (anim === 'hibernate') {
      j.hips.position.y = 1.90;
      j.torso.rotation.x = 0.26;
      j.head.rotation.x = 0.52;
      j.upperArmL.rotation.set(0.10, 0, 0.08); j.foreArmL.rotation.set(-0.28, 0, 0);
      j.upperArmR.rotation.set(0.10, 0, -0.08); j.foreArmR.rotation.set(-0.28, 0, 0);
      j.thighL.rotation.set(-0.44, 0, -0.06); j.shinL.rotation.set(0.82, 0, 0.06); j.footL.rotation.set(-0.38, 0, 0);
      j.thighR.rotation.set(-0.44, 0,  0.06); j.shinR.rotation.set(0.82, 0, -0.06); j.footR.rotation.set(-0.38, 0, 0);
      j.wingL.rotation.z = 0.22; j.wingR.rotation.z = -0.22;
      flameScale = 0.0;
    } else if (anim === 'run') {
      const c = t * 10.2;
      const s = Math.sin(c);
      const cs = Math.cos(c);
      j.hips.position.y = 2.08 + Math.abs(s) * 0.12;
      j.hips.rotation.z = s * 0.065;
      j.torso.rotation.x = 0.30;
      j.torso.rotation.y = s * 0.22;
      j.head.rotation.x = -0.22;

      j.thighL.rotation.set(-s * 0.68, 0, -0.05);
      j.shinL.rotation.set(Math.max(0.08, cs * 0.68 + 0.34), 0, 0.05);
      j.footL.rotation.set(-(j.thighL.rotation.x + j.shinL.rotation.x) * 0.78, 0, 0);

      j.thighR.rotation.set(s * 0.68, 0, 0.05);
      j.shinR.rotation.set(Math.max(0.08, -cs * 0.68 + 0.34), 0, -0.05);
      j.footR.rotation.set(-(j.thighR.rotation.x + j.shinR.rotation.x) * 0.78, 0, 0);

      j.upperArmL.rotation.set(s * 0.64 - 0.12, 0, -0.16);
      j.foreArmL.rotation.set(-0.86, 0, 0);
      j.upperArmR.rotation.set(-s * 0.64 - 0.12, 0, 0.16);
      j.foreArmR.rotation.set(-0.86, 0, 0);
      j.wingL.rotation.x = -0.58;
      j.wingR.rotation.x = -0.58;
      flameScale = 1.05 + Math.sin(t * 28) * 0.16;
    } else if (anim === 'jump') {
      j.hips.position.y = 2.26;
      j.torso.rotation.x = 0.22;
      j.thighL.rotation.set(-0.60, 0, -0.08); j.shinL.rotation.set(0.98, 0, 0.08);
      j.thighR.rotation.set(0.24, 0, 0.08);   j.shinR.rotation.set(0.46, 0, -0.08);
      j.upperArmL.rotation.set(-0.30, 0, 0.44);
      j.upperArmR.rotation.set(-0.30, 0, -0.44);
      j.wingL.rotation.z = 0.78; j.wingR.rotation.z = -0.78;
      flameScale = 1.65 + Math.sin(t * 35) * 0.22;
    } else if (anim === 'jab' || anim === 'jab1') {
      // COMBO HIT 1: Lead Straight - full extension, level with the shoulder, shoulder driving forward
      const s = strikeCurve(t, 0.18, 0.30, 0.64);
      const ext = Math.max(0, s);
      const ant = Math.max(0, -s);
      j.hips.position.y = 2.10;
      j.hips.rotation.y = 0.22 * ext - 0.10 * ant;
      j.torso.rotation.y = 0.62 * ext - 0.22 * ant;
      j.torso.rotation.x = 0.16 * ext;
      j.head.rotation.y = -0.50 * ext;
      j.shoulderL.position.z = 0.20 * ext;
      j.shoulderL.rotation.set(-0.10 * ext, -0.62 * ext, -0.04);
      j.upperArmL.rotation.set(-1.57 * ext - 0.30 * ant - 0.22 * (1 - ext) * (1 - ant), 0, -0.10 * (1 - ext) - 0.02);
      j.foreArmL.rotation.set(-1.35 * (1 - ext) - 0.05, 0, 0);
      j.shoulderR.rotation.set(0.22 * ext, -0.10 * ext, 0.10);
      j.upperArmR.rotation.set(0.42 * ext - 0.20 * (1 - ext), 0, 0.16);
      j.foreArmR.rotation.set(-2.05 * ext - 0.70 * (1 - ext), 0, 0);
      j.thighL.rotation.set(-0.34 * ext - 0.14, 0.08, -0.10); j.shinL.rotation.set(0.46, 0, 0.08);
      j.thighR.rotation.set(0.26 * ext + 0.10, -0.08, 0.10);  j.shinR.rotation.set(0.26, 0, -0.08);
      flameScale = 0.85 + ext * 0.65;
    } else if (anim === 'jab2') {
      // COMBO HIT 2: Power Cross - rear arm drives to full extension, hips and torso rotate through
      const s = strikeCurve(t, 0.22, 0.34, 0.70);
      const ext = Math.max(0, s);
      const ant = Math.max(0, -s);
      j.hips.position.y = 2.06;
      j.hips.rotation.y = -0.42 * ext + 0.18 * ant;
      j.torso.rotation.y = -0.95 * ext + 0.40 * ant;
      j.torso.rotation.x = 0.22 * ext;
      j.head.rotation.y = 0.70 * ext;
      j.shoulderR.position.z = 0.24 * ext;
      j.shoulderR.rotation.set(-0.06 * ext, 1.05 * ext, 0.04);
      j.upperArmR.rotation.set(-1.50 * ext + 0.35 * ant - 0.20 * (1 - ext) * (1 - ant), 0, 0.10 * (1 - ext) + 0.02);
      j.foreArmR.rotation.set(-1.40 * (1 - ext) - 0.04, 0, 0);
      j.shoulderL.rotation.set(0.26 * ext, 0.12 * ext, -0.10);
      j.upperArmL.rotation.set(0.40 * ext - 0.26 * (1 - ext), 0, -0.16);
      j.foreArmL.rotation.set(-2.10 * ext - 0.74 * (1 - ext), 0, 0);
      j.thighL.rotation.set(-0.42, 0.10, -0.11); j.shinL.rotation.set(0.58, 0, 0.08);
      j.thighR.rotation.set(0.36, -0.10, 0.11);  j.shinR.rotation.set(0.26, 0, -0.08);
      j.footR.rotation.y = -0.55 * ext;
      flameScale = 1.05 + ext * 0.80;
    } else if (anim === 'jab3') {
      // COMBO HIT 3: Wide horizontal hook
      const s = strikeCurve(t, 0.24, 0.38, 0.72);
      const ext = Math.max(0, s);
      const ant = Math.max(0, -s);
      j.hips.position.y = 2.06;
      j.hips.rotation.y = 0.40 * ext - 0.30 * ant;
      j.torso.rotation.y = 0.95 * ext - 0.55 * ant;
      j.torso.rotation.x = 0.14 * ext;
      j.head.rotation.y = -0.70 * ext;
      j.shoulderL.position.z = 0.10 * ext;
      j.shoulderL.rotation.set(-0.10 * ext, -0.55 * ext, -0.10);
      j.upperArmL.rotation.set(-1.57 * ext - 0.25 * (1 - ext), -0.15 * ext + 0.6 * ant, -0.12 * ext - 0.05 * (1 - ext));
      j.foreArmL.rotation.set(-0.15 * ext, 1.15 * ext, 0);
      j.shoulderR.rotation.set(0.18 * ext, -0.10, 0.12);
      j.upperArmR.rotation.set(0.30 * ext - 0.20 * (1 - ext), 0, 0.18);
      j.foreArmR.rotation.set(-1.95 * ext - 0.70 * (1 - ext), 0, 0);
      j.thighL.rotation.set(-0.42, 0.12, -0.12); j.shinL.rotation.set(0.60, 0, 0.08);
      j.thighR.rotation.set(0.36, -0.12, 0.12);  j.shinR.rotation.set(0.28, 0, -0.08);
      j.wingL.rotation.z = 0.78; j.wingR.rotation.z = -0.78;
      flameScale = 1.35 + ext * 0.85;
    } else if (anim === 'smash') {
      // WOUND-UP HAYMAKER / SHOULDER-LED CROSS: Deep coil anticipation -> explosive snap -> hold -> follow-through!
      const s = strikeCurve(t, 0.34, 0.46, 0.74);
      const ext = Math.max(0, s);
      const coil = Math.max(0, -s);
      j.hips.position.y = 2.00 - coil * 0.12;
      j.hips.rotation.y = -0.34 * s;
      j.torso.rotation.y = -1.02 * s;
      j.torso.rotation.x = 0.38 * ext - 0.14 * coil;
      j.head.rotation.y = 0.76 * s;
      j.shoulderR.rotation.set(-0.42 * ext + 0.35 * coil, -0.32 * s, 0.22);
      j.upperArmR.rotation.set(-1.62 * ext + 0.88 * coil, -0.22 * ext, 0.28 * coil + 0.06);
      j.foreArmR.rotation.set(-0.10 * ext - 1.15 * coil, 0, 0);
      j.shoulderL.rotation.set(0.30 * ext - 0.25 * coil, 0.24 * ext, -0.22);
      j.upperArmL.rotation.set(0.75 * ext - 0.65 * coil, 0.22 * coil, -0.28);
      j.foreArmL.rotation.set(-1.26, 0, 0);
      j.thighL.rotation.set(-0.52, 0.12, -0.12); j.shinL.rotation.set(0.74, 0, 0.08);
      j.thighR.rotation.set(0.44, -0.12, 0.12);  j.shinR.rotation.set(0.24, 0, -0.08);
      j.wingL.rotation.z = 0.92; j.wingR.rotation.z = -0.92;
      flameScale = 1.65 + ext * 0.75;
    } else if (anim === 'uppercut') {
      // W + J RISING UPPERCUT: Deep crouch coil -> explosive skyward fist thrust straight overhead!
      const s = strikeCurve(t, 0.22, 0.36, 0.72);
      const ext = Math.max(0, s);
      const coil = Math.max(0, -s);
      j.hips.position.y = 2.18 - coil * 0.44 + ext * 0.26;
      j.hips.rotation.y = -0.24 * ext + 0.28 * coil;
      j.torso.rotation.y = -0.62 * ext + 0.48 * coil;
      j.torso.rotation.x = -0.24 * ext + 0.38 * coil;
      j.head.rotation.x = -0.36 * ext + 0.15 * coil;
      j.head.rotation.y = 0.42 * ext;
      // Right fist drives STRAIGHT OVERHEAD (vertical!)
      j.shoulderR.rotation.set(-0.18 * ext, -0.10 * ext, 0.16 * ext + 0.10);
      j.upperArmR.rotation.set(-2.78 * ext + 0.45 * coil, -0.06 * ext, 0.10 * ext);
      j.foreArmR.rotation.set(-0.10 * ext - 1.35 * coil, 0, 0);
      // Rear left fist chambered low at hip/ribs!
      j.upperArmL.rotation.set(0.48 * ext - 0.25 * coil, 0.12, -0.24);
      j.foreArmL.rotation.set(-1.32, 0, 0);
      j.thighL.rotation.set(-0.62 * coil - 0.24 * ext, 0.08, -0.10);
      j.shinL.rotation.set(1.04 * coil + 0.32 * ext, 0, 0.08);
      j.thighR.rotation.set(0.28 * ext - 0.45 * coil, -0.08, 0.10);
      j.shinR.rotation.set(0.76 * coil + 0.22 * ext, 0, -0.08);
      j.wingL.rotation.z = 0.85; j.wingR.rotation.z = -0.85;
      flameScale = 1.95 + ext * 0.55;
    } else if (anim === 'airPunch') {
      // NEUTRAL AIR J: Diving Flying Punch — whole body stretched forward, clenched fist leading!
      const s = strikeCurve(t, 0.16, 0.30, 0.72);
      const ext = Math.max(0, s);
      j.hips.position.y = 2.24;
      j.hips.rotation.x = 0.82 * ext + 0.22 * (1 - ext);
      j.torso.rotation.x = 0.30 * ext;
      j.torso.rotation.y = -0.48 * ext;
      j.head.rotation.x = -0.82 * ext; // eyes locked dead-ahead!
      j.head.rotation.y = 0.38 * ext;
      j.shoulderR.rotation.set(-0.42 * ext, -0.18 * ext, 0.12);
      j.upperArmR.rotation.set(-2.38 * ext - 0.20, -0.10 * ext, 0.06);
      j.foreArmR.rotation.set(-0.08 * ext - 0.80 * (1 - ext), 0, 0);
      // Rear arm swept back aerodynamically!
      j.upperArmL.rotation.set(0.95 * ext, 0, -0.34);
      j.foreArmL.rotation.set(-0.42, 0, 0);
      // Legs trailing heroically back in dive
      j.thighL.rotation.set(0.54 * ext - 0.35 * (1 - ext), 0, -0.08); j.shinL.rotation.set(0.42, 0, 0.06);
      j.thighR.rotation.set(0.28 * ext, 0, 0.08);                     j.shinR.rotation.set(0.68, 0, -0.06);
      j.wingL.rotation.set(-0.72, 0.2, 0.82); j.wingR.rotation.set(-0.72, -0.2, -0.82);
      flameScale = 2.15;
    } else if (anim === 'airKick') {
      // FORWARD AIR J: Classic Flying Side Kick (quick knee chamber -> full hip-height leg extension + flaring thrusters!)
      const p = Math.min(1, Math.max(0, t));
      const chamber = p < 0.22 ? p / 0.22 : (p < 0.32 ? 1 - (p - 0.22) / 0.10 : 0);
      const ext = p < 0.22 ? 0 : (p < 0.32 ? (p - 0.22) / 0.10 : (p < 0.72 ? 1.0 : Math.max(0, 1 - (p - 0.72) / 0.28)));
      j.hips.position.y = 2.28;
      j.hips.rotation.x = -0.22 * ext;
      j.hips.rotation.y = -0.28 * ext;
      j.torso.rotation.x = -0.18 * ext;
      j.torso.rotation.y = -0.52 * ext;
      j.head.rotation.y = 0.56 * ext;
      j.head.rotation.x = 0.14 * ext;
      // Lead right leg: quick knee chamber -> snaps fully straight at hip height with foot blade leading!
      j.thighR.rotation.set(-1.56 * ext - 1.32 * chamber, -0.12 * ext, 0.16 * ext);
      j.shinR.rotation.set(0.05 * ext + 1.68 * chamber + 0.18 * (1 - ext - chamber), 0, -0.05);
      j.footR.rotation.set(0.46 * ext, 0, 0);
      // Rear left leg tucked tightly underneath with knee bent!
      j.thighL.rotation.set(0.52 * ext - 0.25 * (1 - ext), 0.12, -0.18);
      j.shinL.rotation.set(1.64 * ext + 0.45 * (1 - ext), 0, 0.10);
      j.footL.rotation.set(0.32 * ext, 0, 0);
      // Lead right arm extended out over the kick, rear left fist guarding the chest!
      j.shoulderR.rotation.set(-0.22 * ext, -0.15 * ext, 0.16);
      j.upperArmR.rotation.set(-1.46 * ext - 0.20 * (1 - ext), -0.10 * ext, 0.14);
      j.foreArmR.rotation.set(-0.08 * ext - 0.75 * (1 - ext), 0, 0);
      j.upperArmL.rotation.set(-0.68 * ext - 0.20 * (1 - ext), 0.48 * ext, -0.14);
      j.foreArmL.rotation.set(-1.38 * ext - 0.65 * (1 - ext), 0, 0);
      j.wingL.rotation.set(-0.68, 0.25, 0.90); j.wingR.rotation.set(-0.68, -0.25, -0.90);
      flameScale = 2.45; // Jump-unit thrusters BLAZE during flying side kick!
    } else if (anim === 'special') {
      const p = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
      j.hips.position.y = 2.02;
      j.torso.rotation.x = -0.18 * p;
      j.shoulderL.rotation.x = -0.26 * p;
      j.shoulderR.rotation.x = -0.26 * p;
      j.upperArmL.rotation.set(-0.42, 0, 0.50 + 0.18 * p);
      j.upperArmR.rotation.set(-0.42, 0, -0.50 - 0.18 * p);
      j.thighL.rotation.set(-0.36, 0, -0.12); j.shinL.rotation.set(0.60, 0, 0.10);
      j.thighR.rotation.set(0.28, 0, 0.12);   j.shinR.rotation.set(0.42, 0, -0.10);
      flameScale = 1.20;
    } else if (anim === 'shield') {
      j.hips.position.y = 2.00;
      j.torso.rotation.x = 0.16;
      j.upperArmL.rotation.set(-1.05, 0.52, -0.22); j.foreArmL.rotation.set(-1.15, 0, 0);
      j.upperArmR.rotation.set(-1.05, -0.52, 0.22); j.foreArmR.rotation.set(-1.15, 0, 0);
      j.thighL.rotation.set(-0.36, 0, -0.10); j.shinL.rotation.set(0.66, 0, 0.08);
      j.thighR.rotation.set(-0.24, 0, 0.10);  j.shinR.rotation.set(0.52, 0, -0.08);
      flameScale = 0.28;
    } else if (anim === 'sweep') {
      const p = Math.min(1, Math.max(0, t));
      const sw = p < 0.38 ? -(p / 0.38) * 0.78 : Math.sin(((p - 0.38) / 0.62) * Math.PI) * 1.12;
      j.hips.position.y = 1.64;
      j.torso.rotation.x = 0.58;
      j.torso.rotation.y = -0.96 * sw;
      j.upperArmR.rotation.set(-0.88 * sw - 0.2, 0, -0.34);
      j.foreArmR.rotation.set(-0.18, 0, 0);
      j.thighL.rotation.set(-0.84, 0, -0.12); j.shinL.rotation.set(1.24, 0, 0.10);
      j.thighR.rotation.set(0.48, 0, 0.12);   j.shinR.rotation.set(0.34, 0, -0.10);
      flameScale = 1.0;
    } else if (anim === 'hit') {
      j.torso.rotation.x = -0.48;
      j.hips.rotation.z = Math.sin(t * 28) * 0.14;
      j.upperArmL.rotation.set(-0.9, 0, 0.65);
      j.upperArmR.rotation.set(-0.9, 0, -0.65);
      j.thighL.rotation.set(0.26, 0, -0.08); j.shinL.rotation.set(0.56, 0, 0);
      j.thighR.rotation.set(-0.2, 0, 0.08);  j.shinR.rotation.set(0.50, 0, 0);
      flameScale = 0.2;
    }

    for (const fl of thrusterFlames) {
      fl.visible = flameScale > 0.05;
      fl.scale.set(0.75, Math.max(0.1, flameScale), 0.75);
    }
  }

  const tintMats = [matPri, matSec, matAcc, matTrim, matFrame, matMetal, matMiss];
  const tmpA = new THREE.Color(), tmpB = new THREE.Color();
  function setPaletteBlend(targetKey, t) {
    const to = MECH_PALETTES[targetKey] || pal;
    const k = Math.max(0, Math.min(1, t));
    const hib = targetKey === 'spare' ? null : [0.50, 0.62, 0.66];
    for (const mat of tintMats) {
      const slot = slotOf.get(mat);
      tmpA.setHex(pal[slot]); tmpB.setHex(to[slot]);
      const r = tmpA.r > 0.01 ? tmpB.r / tmpA.r : 1, g = tmpA.g > 0.01 ? tmpB.g / tmpA.g : 1, b = tmpA.b > 0.01 ? tmpB.b / tmpA.b : 1;
      if (targetKey === 'spare') {
        mat.uniforms.uTint.value.setRGB(0.72, 0.78, 0.80);
      } else {
        // Start from the dull hibernate tint, pass through a bright energy flash, then settle on the claimant.
        const sr = 0.72, sg = 0.78, sb = 0.80;
        const flash = targetKey === 'p2' ? [1.35, 0.95, 0.85] : [1.15, 1.55, 1.6];
        let rr, gg, bb;
        if (k < 0.45) {
          const u = k / 0.45;
          rr = sr + (flash[0] - sr) * u;
          gg = sg + (flash[1] - sg) * u;
          bb = sb + (flash[2] - sb) * u;
        } else {
          const u = (k - 0.45) / 0.55;
          rr = flash[0] + (r - flash[0]) * u;
          gg = flash[1] + (g - flash[1]) * u;
          bb = flash[2] + (b - flash[2]) * u;
        }
        mat.uniforms.uTint.value.setRGB(rr, gg, bb);
      }
    }
    tmpA.setHex(pal.visor); tmpB.setHex(to.visor);
    matVisor.color.copy(tmpA).lerp(tmpB, k);
    tmpA.setHex(pal.thruster); tmpB.setHex(to.thruster);
    matFlame.color.copy(tmpA).lerp(tmpB, k);
  }
  function setEyeColor(hex) { matVisor.color.setHex(hex); }

  function animateWake(p, time) {
    animate('hibernate', time);
    const j = joints;
    const unfold = Math.min(1, Math.max(0, (p - 0.18) / 0.42));
    const e = unfold * unfold * (3 - 2 * unfold);
    const lock = Math.min(1, Math.max(0, (p - 0.55) / 0.2));
    const settle = lock < 1 ? Math.sin(lock * Math.PI) * 0.08 : 0;
    j.hips.position.y = 1.90 + 0.30 * e;
    j.torso.rotation.x = 0.26 * (1 - e) + 0.04 * e;
    j.head.rotation.x = 0.52 * (1 - e) - 0.04 * e;
    j.shoulderL.rotation.set(-0.35 * (1 - e) - settle, 0.5 * (1 - e), -0.12 - 0.55 * (1 - e));
    j.shoulderR.rotation.set(-0.35 * (1 - e) - settle, -0.5 * (1 - e), 0.12 + 0.55 * (1 - e));
    j.upperArmL.rotation.set(0.10 * (1 - e) - 0.26 * e, 0, 0.08 * (1 - e) - 0.20 * e);
    j.upperArmR.rotation.set(0.10 * (1 - e) - 0.20 * e, 0, -0.08 * (1 - e) + 0.20 * e);
    j.foreArmL.rotation.set(-0.28 * (1 - e) - 0.74 * e, 0, 0);
    j.foreArmR.rotation.set(-0.28 * (1 - e) - 0.68 * e, 0, 0);
    const legE = Math.min(1, e * 1.15);
    j.thighL.rotation.set(-0.44 * (1 - legE) - 0.14 * legE, 0.08 * legE, -0.06 - 0.05 * legE);
    j.shinL.rotation.set(0.82 * (1 - legE) + 0.24 * legE, 0, 0.06);
    j.footL.rotation.set(-0.38 * (1 - legE) - 0.10 * legE, 0, 0);
    j.thighR.rotation.set(-0.44 * (1 - legE) + 0.10 * legE, -0.08 * legE, 0.06 + 0.05 * legE);
    j.shinR.rotation.set(0.82 * (1 - legE) + 0.18 * legE, 0, -0.06);
    j.footR.rotation.set(-0.38 * (1 - legE) - 0.28 * legE, 0, 0);
    j.wingL.rotation.set(-0.36 - 0.35 * (1 - e), 0.22 + 0.55 * (1 - e), 0.02 + 0.72 * e + settle);
    j.wingR.rotation.set(-0.36 - 0.35 * (1 - e), -0.22 - 0.55 * (1 - e), -0.02 - 0.72 * e - settle);
    const dep = Math.min(1, Math.max(0, (p - 0.30) / 0.35));
    const de = dep * dep * (3 - 2 * dep);
    for (const key of ['L', 'R']) {
      const u = jumpUnits[key];
      if (!u) continue;
      const s = key === 'L' ? -1 : 1;
      u.pivot.rotation.set(u.rot.x + 0.9 * (1 - de), u.rot.y - s * 0.85 * (1 - de), u.rot.z + s * 0.5 * (1 - de));
      u.pivot.position.z = -0.20 + 0.22 * (1 - de);
    }
    const flare = p > 0.45 ? Math.min(1, (p - 0.45) / 0.25) : 0;
    for (const fl of thrusterFlames) {
      fl.visible = flare > 0.02;
      fl.scale.set(0.75, Math.max(0.1, 0.3 + flare * 1.6 + Math.sin(time * 30) * 0.12 * flare), 0.75);
    }
  }

  const boltMat = new THREE.MeshBasicMaterial({ color: 0xffe08a });
  const bolts = [];
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), boltMat);
    b.visible = false;
    torso.add(b);
    bolts.push(b);
  }
  const blownPlate = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 1.35, 0.12),
    new THREE.MeshBasicMaterial({ color: 0xf4f7fb })
  );
  const blownEdge = new THREE.Mesh(
    new THREE.BoxGeometry(1.32, 1.52, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x1a2230 })
  );
  blownEdge.position.z = -0.03;
  blownPlate.add(blownEdge);
  blownPlate.visible = false;
  torso.add(blownPlate);
  const cavity = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.52, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x141820 })
  );
  cavity.position.set(0, 0.62, 0.34);
  cavity.visible = false;
  torso.add(cavity);

  const hatchGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff2c4, transparent: true, opacity: 0.0 })
  );
  hatchGlow.position.set(0, 0.62, 0.42);
  torso.add(hatchGlow);

  function setHatchOpen(k) {
    hatchPivot.rotation.x = -1.4 * k;
    hatchPivot.rotation.z = 1.1 * k;
    hatchPivot.scale.setScalar(1 + 1.6 * k);
    hatchPivot.position.x = 0.95 * k;
    hatchPivot.position.z = 0.30 + 0.7 * k;
    hatchPivot.position.y = 0.62 + 1.7 * k;
    blownPlate.visible = k > 0.05;
    cavity.visible = k > 0.08;
    blownPlate.position.set(1.7 * k + 0.6 * k * k, 0.85 + 2.6 * k, 0.7 + 0.4 * k);
    blownPlate.rotation.set(-1.6 * k - 2.4 * k * k, 1.2 * k, 2.8 * k + 1.6 * k * k);
    hatchGlow.material.opacity = k > 0 && k < 1 ? 0.85 * (1 - k) : (k >= 1 ? 0.25 : 0);
    hatchGlow.scale.setScalar(0.6 + 2.2 * k);
    for (let i = 0; i < bolts.length; i++) {
      const b = bolts[i];
      b.visible = k > 0.02;
      const side = i < 2 ? -1 : 1;
      const up = i % 2 === 0 ? 1 : -1;
      b.position.set(side * (0.22 + 1.3 * k), 0.62 + up * (0.18 + 1.1 * k), 0.38 + 0.4 * k);
    }
  }

  return { root, joints, setDarkEyes, setFlash, animate, setPaletteBlend, setEyeColor, animateWake, setHatchOpen };
}
