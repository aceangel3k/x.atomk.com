import * as THREE from 'three';

export function upgradeGrove(ctx) {
  const { scene, renderer, U, makeCanvas, terrainHeight, POND_CENTER, POND_RADIUS, WATER_LEVEL, terrainMat, barkMat, trees, detail } = ctx;

  const rng = (() => { let s = 90210; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  const rand = (a, b) => a + (b - a) * rng();

  if (detail && detail.fernMesh) {
    scene.remove(detail.fernMesh);
    detail.fernMesh.visible = false;
  }

  // ---------- fern texture: pinnate frond with serrated pinnae ----------
  function makeFernTexture() {
    const W = 512, H = 1024;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);

    const pts = [];
    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      pts.push({ x: W / 2 + Math.sin(t * 2.2) * 8, y: H - 8 - t * (H - 22), t });
    }
    g.lineCap = 'round';
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      g.strokeStyle = a.t < 0.5 ? '#2c3a1c' : '#5c6a34';
      g.lineWidth = 8 * (1 - a.t) + 1.6;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }

    function leaflet(cx, cy, ang, length, width, shade) {
      g.save();
      g.translate(cx, cy);
      g.rotate(ang);
      const steps = 16;
      g.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const env = Math.pow(Math.sin(t * Math.PI), 0.65);
        const wob = 0.12 * Math.sin(t * Math.PI * 7);
        const ww = env * width * (1 + wob);
        const yy = t * length;
        if (i === 0) g.moveTo(ww, yy); else g.lineTo(ww, yy);
      }
      for (let i = steps; i >= 0; i--) {
        const t = i / steps;
        const env = Math.pow(Math.sin(t * Math.PI), 0.65);
        const wob = 0.1 * Math.sin(t * Math.PI * 7 + 1.2);
        const ww = env * width * (1 + wob);
        g.lineTo(-ww, t * length);
      }
      g.closePath();
      const grd = g.createLinearGradient(-width, 0, width, length);
      const r0 = 24 + shade * 26, g0 = 52 + shade * 40, b0 = 18 + shade * 14;
      grd.addColorStop(0, 'rgb(' + (r0|0) + ',' + (g0|0) + ',' + (b0|0) + ')');
      grd.addColorStop(1, 'rgb(' + ((r0 + 48)|0) + ',' + ((g0 + 58)|0) + ',' + ((b0 + 24)|0) + ')');
      g.fillStyle = grd;
      g.fill();
      g.strokeStyle = 'rgba(36, 58, 24, 0.55)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, length * 0.08);
      g.lineTo(0, length * 0.88);
      g.stroke();
      g.restore();
    }

    const n = 24;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.4) / n;
      const p = pts[Math.min(pts.length - 1, Math.floor(t * (pts.length - 1)))];
      let plen = Math.pow(Math.sin((0.08 + t * 0.9) * Math.PI), 0.55) * 200;
      plen *= (1 - Math.max(0, t - 0.78) * 1.6);
      plen = Math.max(22, plen);
      for (const side of [-1, 1]) {
        const ang = (-90 + side * (68 - t * 10)) * Math.PI / 180;
        g.strokeStyle = 'rgba(70, 88, 38, 0.95)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x + Math.cos(ang) * plen, p.y + Math.sin(ang) * plen);
        g.stroke();
        const leaflets = Math.max(5, Math.floor(plen / 15));
        for (let k = 0; k < leaflets; k++) {
          const u = (k + 0.35) / leaflets;
          const px = p.x + Math.cos(ang) * plen * u;
          const py = p.y + Math.sin(ang) * plen * u;
          const llen = (1 - u * 0.72) * 30 + 11;
          const lwid = (1 - u * 0.55) * 8.2 + 3.6;
          for (const s2 of [-1, 1]) {
            const la = ang + s2 * (52 * Math.PI / 180) - (8 * Math.PI / 180);
            const shade = Math.min(1, 0.25 + 0.5 * t + 0.25 * rng());
            leaflet(px, py, la, llen, lwid, shade);
          }
        }
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }

  function buildFrond(length, width, bend, segs = 18, across = 6) {
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const out = length * t;
      const y = Math.sin(t * Math.PI * 0.85) * length * 0.55 - Math.pow(t, 1.8) * length * bend * 1.3;
      const w = width * (0.92 + 0.08 * Math.sin(t * Math.PI));
      for (let j = 0; j <= across; j++) {
        const u = j / across;
        const s = (u - 0.5) * w;
        const cup = Math.pow((u - 0.5) * 2, 2) * width * 0.16 * Math.sin(t * Math.PI);
        const twist = Math.sin(t * Math.PI) * s * 0.08;
        positions.push(s, y + cup, out + twist);
        // texture v: base of fern is bottom of image. CanvasTexture flipY means v=0 is bottom.
        uvs.push(u, t);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < across; j++) {
        const a = i * (across + 1) + j;
        const b = a + across + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function buildCrown() {
    const parts = [];
    const fronds = 11;
    for (let f = 0; f < fronds; f++) {
      const inner = f >= 8;
      const length = inner ? rand(0.55, 0.85) : rand(1.15, 1.65);
      const width = length * 0.48;
      const bend = inner ? rand(0.05, 0.16) : rand(0.22, 0.42);
      const geo = buildFrond(length, width, bend);
      const az = (f / (inner ? 3 : 8)) * Math.PI * 2 + rand(-0.25, 0.25) + (inner ? 0.4 : 0);
      const tilt = inner ? rand(-0.35, -0.12) : rand(-1.05, -0.62);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler(tilt, az, rand(-0.18, 0.18), 'YXZ');
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(0, inner ? 0.08 : 0.02, 0), q, new THREE.Vector3(1, 1, 1));
      geo.applyMatrix4(m);
      parts.push(geo);
    }
    // merge
    let vCount = 0, iCount = 0;
    for (const p of parts) { vCount += p.attributes.position.count; iCount += p.index.count; }
    const pos = new Float32Array(vCount * 3);
    const nor = new Float32Array(vCount * 3);
    const uv = new Float32Array(vCount * 2);
    const idx = new Uint32Array(iCount);
    let vo = 0, io = 0;
    for (const p of parts) {
      pos.set(p.attributes.position.array, vo * 3);
      nor.set(p.attributes.normal.array, vo * 3);
      uv.set(p.attributes.uv.array, vo * 2);
      for (let k = 0; k < p.index.count; k++) idx[io + k] = p.index.array[k] + vo;
      io += p.index.count;
      vo += p.attributes.position.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    return geo;
  }

  const fernTex = makeFernTexture();
  const fernMat = new THREE.MeshStandardMaterial({
    map: fernTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.62,
    metalness: 0.0,
    color: 0xb7c894
  });
  fernMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = U.time;
    shader.uniforms.uWindStrength = U.windStrength;
    shader.uniforms.uWindDir = U.windDir;
    shader.vertexShader = 'uniform float uTime;\nuniform float uWindStrength;\nuniform vec2 uWindDir;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      {
        vec3 wp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        float h = clamp(length(transformed.xz) * 0.55 + max(transformed.y, 0.0) * 0.25, 0.0, 1.4);
        float phase = dot(wp.xz, vec2(0.31, 0.23));
        float t = uTime;
        float s1 = sin(t * 1.15 + phase) * 0.62 + sin(t * 2.05 + phase * 1.7) * 0.28 + sin(t * 0.47 + phase * 0.4) * 0.35;
        float sway = s1 * uWindStrength * 0.34 * h;
        vec2 dir = normalize(uWindDir + vec2(0.0001));
        transformed.x += dir.x * sway;
        transformed.z += dir.y * sway;
        transformed.y += sin(t * 1.6 + phase * 1.3) * 0.045 * h * uWindStrength;
      }
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `
      #include <lights_fragment_end>
      {
        float back = pow(max(dot(normalize(vViewPosition), -normal), 0.0), 1.4);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.35, 0.55, 0.18) * 0.35;
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.35, 0.5, 0.18) * back * 0.18;
      }
    `);
  };
  fernMat.customProgramCacheKey = () => 'fern_upgrade_v1';

  const crown = buildCrown();
  const fernCount = 520;
  const fernMesh = new THREE.InstancedMesh(crown, fernMat, fernCount);
  fernMesh.castShadow = true;
  fernMesh.receiveShadow = true;
  fernMesh.frustumCulled = false;
  {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let placed = 0, attempts = 0;
    while (placed < fernCount && attempts < fernCount * 10) {
      attempts++;
      const x = rand(-36, 36);
      const z = rand(-34, 36);
      const dx = x - POND_CENTER.x, dz = z - POND_CENTER.y;
      const d = Math.hypot(dx, dz);
      if (d < POND_RADIUS + 1.2) continue;
      const y = terrainHeight(x, z);
      if (y < WATER_LEVEL + 0.12) continue;
      // bias some toward the foreground path
      dummy.position.set(x, y - 0.02, z);
      dummy.rotation.set(rand(-0.06, 0.06), rand(0, Math.PI * 2), rand(-0.06, 0.06));
      const s = rand(0.78, 1.12);
      dummy.scale.set(s, s * rand(0.9, 1.12), s);
      dummy.updateMatrix();
      fernMesh.setMatrixAt(placed, dummy.matrix);
      const t = rng();
      col.setRGB(0.78 + t * 0.22, 0.86 + t * 0.14, 0.62 + t * 0.2);
      fernMesh.setColorAt(placed, col);
      placed++;
    }
    fernMesh.count = placed;
    fernMesh.instanceMatrix.needsUpdate = true;
    if (fernMesh.instanceColor) fernMesh.instanceColor.needsUpdate = true;
  }
  scene.add(fernMesh);

  // ---------- wider grass clumps ----------
  function buildBlade() {
    const segs = 6;
    const positions = [];
    const uvs = [];
    const indices = [];
    const widthBase = 0.085;
    const height = 1.0;
    const bend = 0.42;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const w = widthBase * (1 - t * 0.92);
      const y = height * t;
      const z = Math.pow(t, 1.8) * bend;
      const fold = w * 0.55;
      positions.push(-w, y, z, 0, y, z + fold, w, y, z);
      uvs.push(0, t, 0.5, t, 1, t);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 3;
      const b = (i + 1) * 3;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
      indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  const bladeCanvas = makeCanvas(64, 256);
  {
    const bg = bladeCanvas.getContext('2d');
    const grad = bg.createLinearGradient(0, 256, 0, 0);
    grad.addColorStop(0, '#1d3014');
    grad.addColorStop(0.4, '#3c5c28');
    grad.addColorStop(0.78, '#6a8640');
    grad.addColorStop(1, '#b7c878');
    bg.fillStyle = grad;
    bg.fillRect(0, 0, 64, 256);
    const mid = bg.createLinearGradient(0, 0, 64, 0);
    mid.addColorStop(0, 'rgba(12, 22, 8, 0.55)');
    mid.addColorStop(0.45, 'rgba(12, 22, 8, 0)');
    mid.addColorStop(0.5, 'rgba(220, 230, 160, 0.45)');
    mid.addColorStop(0.58, 'rgba(12, 22, 8, 0)');
    mid.addColorStop(1, 'rgba(10, 18, 8, 0.5)');
    bg.fillStyle = mid;
    bg.fillRect(0, 0, 64, 256);
  }
  const bladeMap = new THREE.CanvasTexture(bladeCanvas);
  bladeMap.colorSpace = THREE.SRGBColorSpace;

  const grassMat = new THREE.MeshStandardMaterial({
    map: bladeMap,
    roughness: 0.78,
    metalness: 0,
    side: THREE.DoubleSide
  });
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = U.time;
    shader.uniforms.uWindStrength = U.windStrength;
    shader.uniforms.uWindDir = U.windDir;
    shader.vertexShader = 'uniform float uTime;\nuniform float uWindStrength;\nuniform vec2 uWindDir;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      {
        vec3 wp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        float h = clamp(transformed.y, 0.0, 1.2);
        float phase = dot(wp.xz, vec2(0.42, 0.27));
        float t = uTime;
        float wave = sin(t * 1.7 + phase) * 0.55 + sin(t * 2.8 + phase * 1.6) * 0.3 + sin(t * 0.55 + phase * 0.5) * 0.4;
        float sway = wave * uWindStrength * 0.46 * h * h;
        vec2 dir = normalize(uWindDir + vec2(0.0001));
        transformed.x += dir.x * sway;
        transformed.z += dir.y * sway;
        transformed.y -= abs(sway) * 0.12;
      }
    `);
  };
  grassMat.customProgramCacheKey = () => 'grass_upgrade_v1';

  const blade = buildBlade();
  const extraCount = 1;
  const grassMesh = new THREE.InstancedMesh(blade, grassMat, extraCount);
  grassMesh.frustumCulled = false;
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = true;
  {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let idx = 0;
    let clumps = 0;
    let attempts = 0;
    const clumpTarget = 1800;
    while (clumps < clumpTarget && attempts < clumpTarget * 8 && idx < extraCount) {
      attempts++;
      const cx = rand(-30, 32);
      const cz = rand(-28, 28);
      const d = Math.hypot(cx - POND_CENTER.x, cz - POND_CENTER.y);
      if (d < POND_RADIUS + 0.4) continue;
      const cy = terrainHeight(cx, cz);
      if (cy < WATER_LEVEL + 0.06) continue;
      const blades = 22;
      for (let b = 0; b < blades && idx < extraCount; b++) {
        const ang = rand(0, Math.PI * 2);
        const rad = Math.pow(rand(0, 1), 0.6) * 0.42;
        const x = cx + Math.cos(ang) * rad;
        const z = cz + Math.sin(ang) * rad;
        dummy.position.set(x, terrainHeight(x, z) - 0.01, z);
        dummy.rotation.set(rand(-0.35, 0.35), rand(0, Math.PI * 2), rand(-0.45, 0.45));
        const h = rand(0.28, 0.85);
        const w = rand(0.8, 1.6);
        dummy.scale.set(w, h, w);
        dummy.updateMatrix();
        grassMesh.setMatrixAt(idx, dummy.matrix);
        const t = rng();
        if (t < 0.7) col.setRGB(rand(0.55, 0.85), rand(0.75, 1.0), rand(0.38, 0.62));
        else col.setRGB(rand(0.75, 0.95), rand(0.78, 0.95), rand(0.4, 0.58));
        grassMesh.setColorAt(idx, col);
        idx++;
      }
      clumps++;
    }
    grassMesh.count = idx;
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  }
  if (extraCount > 0) scene.add(grassMesh);

  // ---------- bark: deeper grooves and richer color ----------
  if (barkMat && barkMat.map && barkMat.map.image) {
    const canvas = barkMat.map.image;
    const g = canvas.getContext('2d');
    const img = g.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data;
    const W = canvas.width, H = canvas.height;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const u = x / W;
        const v = y / H;
        const fissure = Math.pow(Math.abs(Math.sin(u * Math.PI * 14 + Math.sin(v * 18) * 0.8)), 0.45);
        const fine = 0.5 + 0.5 * Math.sin(u * Math.PI * 46 + Math.sin(v * 40) * 1.4);
        const ridge = fissure * 0.72 + fine * 0.28;
        let r = d[i], gg = d[i + 1], b = d[i + 2];
        const shade = 0.42 + ridge * 0.85;
        r = r * shade * 0.92;
        gg = gg * shade * 0.82;
        b = b * shade * 0.7;
        const moss = Math.max(0, 0.42 - v) * (0.35 + 0.4 * (1 - ridge));
        r = r * (1 - moss) + 46 * moss;
        gg = gg * (1 - moss) + 78 * moss;
        b = b * (1 - moss) + 32 * moss;
        d[i] = Math.max(0, Math.min(255, r));
        d[i + 1] = Math.max(0, Math.min(255, gg));
        d[i + 2] = Math.max(0, Math.min(255, b));
      }
    }
    g.putImageData(img, 0, 0);
    barkMat.map.needsUpdate = true;
    barkMat.color = new THREE.Color(0xd8c4a4);
    barkMat.normalScale = new THREE.Vector2(4.6, 4.6);
    barkMat.roughness = 0.92;
    barkMat.needsUpdate = true;
  }

  if (trees) {
    for (const tree of trees) {
      tree.traverse((obj) => {
        if (!obj.isMesh || obj.material !== barkMat) return;
        const geo = obj.geometry;
        const pos = geo.attributes.position;
        if (!pos) return;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          const rad = Math.hypot(x, z);
          if (rad < 0.03) continue;
          const ang = Math.atan2(z, x);
          const ridge = Math.sin(ang * 11 + y * 0.55) * 0.07 + Math.sin(ang * 23 - y * 1.1) * 0.028;
          const scale = 1 + ridge / Math.max(rad, 0.1);
          pos.setX(i, x * scale);
          pos.setZ(i, z * scale);
        }
        pos.needsUpdate = true;
        geo.computeVertexNormals();
      });
    }
  }

  // ---------- ground detail ----------
  if (terrainMat && terrainMat.map && terrainMat.map.image) {
    const canvas = terrainMat.map.image;
    const g = canvas.getContext('2d');
    const S = canvas.width;
    for (let i = 0; i < 1800; i++) {
      const x = rand(0, S), y = rand(0, S);
      const r = rand(3, 14);
      g.fillStyle = 'rgba(' + (40 + rand(0, 30) | 0) + ',' + (58 + rand(0, 36) | 0) + ',' + (28 + rand(0, 18) | 0) + ',' + (0.18 + rand(0, 0.25)) + ')';
      g.beginPath();
      g.ellipse(x, y, r, r * rand(0.5, 1), rand(0, Math.PI), 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 700; i++) {
      const x = rand(0, S), y = rand(0, S);
      g.save();
      g.translate(x, y);
      g.rotate(rand(0, Math.PI));
      g.fillStyle = 'rgba(' + (90 + rand(0, 50) | 0) + ',' + (62 + rand(0, 28) | 0) + ',' + (28 + rand(0, 16) | 0) + ',0.55)';
      g.beginPath();
      g.ellipse(0, 0, rand(3, 8), rand(1.2, 3), 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    terrainMat.map.needsUpdate = true;
    terrainMat.color = new THREE.Color(0xa8a486);
  }

  // ---------- canopy leaves ----------
  const leafCanvas = makeCanvas(512, 512);
  {
    const g = leafCanvas.getContext('2d');
    g.clearRect(0, 0, 512, 512);
    for (let i = 0; i < 220; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.pow(rng(), 0.55) * 230;
      const cx = 256 + Math.cos(a) * r;
      const cy = 256 + Math.sin(a) * r;
      const len = 16 + rng() * 22;
      const wid = 7 + rng() * 8;
      g.save();
      g.translate(cx, cy);
      g.rotate(rng() * Math.PI * 2);
      const shade = rng();
      const grd = g.createLinearGradient(-len, -wid, len, wid);
      grd.addColorStop(0, 'rgb(' + (28 + shade * 24 | 0) + ',' + (52 + shade * 36 | 0) + ',' + (22 + shade * 14 | 0) + ')');
      grd.addColorStop(0.55, 'rgb(' + (48 + shade * 30 | 0) + ',' + (86 + shade * 40 | 0) + ',' + (32 + shade * 16 | 0) + ')');
      grd.addColorStop(1, 'rgb(' + (110 + shade * 40 | 0) + ',' + (140 + shade * 36 | 0) + ',' + (58 + shade * 20 | 0) + ')');
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(-len, 0);
      g.bezierCurveTo(-len * 0.4, -wid * 1.15, len * 0.35, -wid, len, 0);
      g.bezierCurveTo(len * 0.3, wid * 0.85, -len * 0.45, wid * 1.05, -len, 0);
      g.fill();
      g.strokeStyle = 'rgba(190, 210, 120, 0.35)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-len * 0.85, 0);
      g.lineTo(len * 0.8, 0);
      g.stroke();
      g.restore();
    }
  }
  const leafTex = new THREE.CanvasTexture(leafCanvas);
  leafTex.colorSpace = THREE.SRGBColorSpace;
  leafTex.anisotropy = 8;
  const seen = new Set();
  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m || !m.map || seen.has(m)) continue;
      const img = m.map.image;
      if (img && img.width === 256 && img.height === 256 && m.alphaTest > 0.2) {
        m.map = leafTex;
        m.color = new THREE.Color(0xe7f0c8);
        m.needsUpdate = true;
        seen.add(m);
      }
    }
  });


  if (detail && detail.grassMesh) {
    const mesh = detail.grassMesh;
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      m.decompose(pos, quat, scl);
      scl.x *= 1.15;
      scl.z *= 1.2;
      scl.y *= 1.15;
      m.compose(pos, quat, scl);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }


  // lily pads above the reflector
  {
    const lc = makeCanvas(256, 256);
    const g = lc.getContext('2d');
    g.clearRect(0, 0, 256, 256);
    const grd = g.createRadialGradient(118, 110, 10, 128, 128, 118);
    grd.addColorStop(0, '#6f8f45');
    grd.addColorStop(0.55, '#3f6a32');
    grd.addColorStop(1, '#244820');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(128, 128);
    g.arc(128, 128, 112, 0.35, Math.PI * 2 - 0.15);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(180, 200, 110, 0.35)';
    g.lineWidth = 1.4;
    for (let i = 0; i < 14; i++) {
      const a = 0.4 + i * 0.42;
      g.beginPath();
      g.moveTo(128, 128);
      g.lineTo(128 + Math.cos(a) * 104, 128 + Math.sin(a) * 104);
      g.stroke();
    }
    const lt = new THREE.CanvasTexture(lc);
    lt.colorSpace = THREE.SRGBColorSpace;
    const lg = new THREE.CircleGeometry(0.55, 28);
    lg.rotateX(-Math.PI / 2);
    const lm = new THREE.MeshStandardMaterial({ map: lt, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.0, color: 0xf2ffd0, emissive: 0x1a3010, emissiveIntensity: 0.35 });
    const pads = new THREE.InstancedMesh(lg, lm, 28);
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < 80 && placed < 28; i++) {
      const a = rand(0, Math.PI * 2);
      const rr = rand(1.5, POND_RADIUS * 0.72);
      dummy.position.set(POND_CENTER.x + Math.cos(a) * rr, WATER_LEVEL + 0.12, POND_CENTER.y + Math.sin(a) * rr);
      dummy.rotation.set(0, rand(0, Math.PI * 2), 0);
      const sc = rand(1.1, 1.9);
      dummy.scale.set(sc, 1, sc);
      dummy.updateMatrix();
      pads.setMatrixAt(placed++, dummy.matrix);
    }
    pads.count = placed;
    pads.instanceMatrix.needsUpdate = true;
    pads.renderOrder = 3;
    scene.add(pads);
  }

  return { fernMesh, grassMesh };
}
