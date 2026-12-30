import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function installGroveDetail(ctx) {
  const {
    scene, renderer, camera,
    U, makeCanvas, fbm, terrainHeight,
    POND_CENTER, POND_RADIUS, WATER_LEVEL,
    terrain, terrainMat, water, waterMat, barkMat,
    fernInst, grassInst, reedInst, lilyInst, particles, trees
  } = ctx;

  // ---------- helpers ----------
  const rng = (() => {
    let s = 1337;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  })();
  const rand = (a, b) => a + (b - a) * rng();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------- remove old instanced organics ----------
  for (const o of [fernInst, grassInst, reedInst]) {
    if (o && o.parent) o.parent.remove(o);
    if (o) scene.remove(o);
    if (o) { o.geometry?.dispose?.(); }
  }

  // ---------- shared wind uniforms ----------
  const windUniforms = {
    uTime: U.time,
    uWindStrength: U.windStrength,
    uWindDir: U.windDir
  };

  function injectWind(mat, opts = {}) {
    const amp = opts.amp ?? 0.35;
    const freq = opts.freq ?? 1.6;
    const gust = opts.gust ?? 0.6;
    const heightRef = opts.heightRef ?? 1.2;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = U.time;
      shader.uniforms.uWindStrength = U.windStrength;
      shader.uniforms.uWindDir = U.windDir;
      shader.vertexShader = `
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
      ` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        {
          vec3 wp = (modelMatrix * vec4(transformed, 1.0)).xyz;
          float h = max(transformed.y, 0.0);
          float w = smoothstep(0.0, ${heightRef.toFixed(3)}, h);
          float phase = dot(wp.xz, vec2(0.35, 0.22)) * ${freq.toFixed(3)};
          float t = uTime * 1.35;
          float gustWave = sin(t * 0.7 + phase * 0.6) * 0.5 + 0.5;
          gustWave = pow(gustWave, 2.0);
          float s1 = sin(t * 1.7 + phase) * 0.6 + sin(t * 2.9 + phase * 1.7) * 0.4;
          float sway = (s1 * 0.7 + gustWave * ${gust.toFixed(3)}) * uWindStrength * ${amp.toFixed(3)};
          vec2 dir = normalize(uWindDir + vec2(0.0001));
          transformed.x += dir.x * sway * w;
          transformed.z += dir.y * sway * w;
          transformed.y -= abs(sway) * w * 0.15;
        }
        `
      );
    };
    mat.customProgramCacheKey = () => 'wind_' + amp + '_' + freq + '_' + gust + '_' + heightRef;
    return mat;
  }

  // ---------- BARK ----------
  function makeBarkTextures() {
    const W = 512, H = 1024;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    // lighter warm brown base
    g.fillStyle = '#6b5540';
    g.fillRect(0, 0, W, H);

    // broad vertical fissures (dark, deep)
    for (let i = 0; i < 70; i++) {
      const x = rand(0, W);
      const y0 = rand(-40, H * 0.3);
      const len = rand(H * 0.4, H * 1.0);
      const w = rand(3, 9);
      g.strokeStyle = `rgba(${18 + rand(0, 14) | 0},${12 + rand(0, 10) | 0},${8 + rand(0, 6) | 0},${0.75 + rand(0, 0.2)})`;
      g.lineWidth = w;
      g.beginPath();
      let px = x, py = y0;
      g.moveTo(px, py);
      const segs = 16;
      for (let s = 0; s < segs; s++) {
        px += rand(-10, 10);
        py += len / segs;
        g.lineTo(px, py);
      }
      g.stroke();
    }

    // lighter ridges between fissures
    for (let i = 0; i < 90; i++) {
      const x = rand(0, W);
      const y = rand(0, H);
      const w = rand(10, 34);
      const h = rand(30, 110);
      const grad = g.createLinearGradient(x, y, x + w, y + h);
      const l = 110 + rand(0, 50) | 0;
      grad.addColorStop(0, `rgba(${l + 40},${l + 25},${l + 5},0.7)`);
      grad.addColorStop(1, `rgba(${l - 30},${l - 35},${l - 40},0.0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + w, y + rand(-8, 8));
      g.lineTo(x + w + rand(-6, 6), y + h);
      g.lineTo(x + rand(-6, 6), y + h + rand(-8, 8));
      g.closePath();
      g.fill();
    }

    // dark cracks
    for (let i = 0; i < 180; i++) {
      const x = rand(0, W);
      const y = rand(0, H);
      const len = rand(12, 80);
      g.strokeStyle = `rgba(10,7,4,${0.6 + rand(0, 0.35)})`;
      g.lineWidth = rand(1.0, 2.8);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + rand(-10, 10), y + len);
      g.stroke();
    }

    // moss patches, stronger toward bottom (v=0)
    for (let i = 0; i < 260; i++) {
      const y = Math.pow(rng(), 2.0) * H;
      const x = rand(0, W);
      const r = rand(8, 34);
      const a = 0.25 + rand(0, 0.45) * (1 - y / H);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(${70 + rand(0, 35) | 0},${110 + rand(0, 45) | 0},${50 + rand(0, 25) | 0},${a})`);
      grad.addColorStop(1, 'rgba(60,90,40,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }

    // fine grain noise
    const img = g.getImageData(0, 0, W, H);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rng() - 0.5) * 34;
      d[i] = clamp(d[i] + n, 0, 255);
      d[i + 1] = clamp(d[i + 1] + n, 0, 255);
      d[i + 2] = clamp(d[i + 2] + n, 0, 255);
    }
    g.putImageData(img, 0, 0);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;

    // normal map derived from luminance
    const nW = 256, nH = 512;
    const nc = makeCanvas(nW, nH);
    const ng = nc.getContext('2d');
    const src = g.getImageData(0, 0, W, H);
    const lum = (x, y) => {
      x = clamp(x, 0, W - 1); y = clamp(y, 0, H - 1);
      const i = (y * W + x) * 4;
      return (src.data[i] * 0.3 + src.data[i + 1] * 0.59 + src.data[i + 2] * 0.11) / 255;
    };
    const nimg = ng.createImageData(nW, nH);
    for (let y = 0; y < nH; y++) {
      for (let x = 0; x < nW; x++) {
        const sx = Math.floor(x * W / nW);
        const sy = Math.floor(y * H / nH);
        const dx = (lum(sx + 1, sy) - lum(sx - 1, sy)) * 5.0;
        const dy = (lum(sx, sy + 1) - lum(sx, sy - 1)) * 5.0;
        const nx = -dx, ny = -dy, nz = 1.0;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        const i = (y * nW + x) * 4;
        nimg.data[i] = clamp((nx / len * 0.5 + 0.5) * 255, 0, 255);
        nimg.data[i + 1] = clamp((ny / len * 0.5 + 0.5) * 255, 0, 255);
        nimg.data[i + 2] = clamp((nz / len * 0.5 + 0.5) * 255, 0, 255);
        nimg.data[i + 3] = 255;
      }
    }
    ng.putImageData(nimg, 0, 0);
    const ntex = new THREE.CanvasTexture(nc);
    ntex.wrapS = ntex.wrapT = THREE.RepeatWrapping;
    ntex.anisotropy = 8;

    return { map: tex, normalMap: ntex };
  }

  const barkTex = makeBarkTextures();
  if (barkMat) {
    barkMat.map = barkTex.map;
    barkMat.normalMap = barkTex.normalMap;
    barkMat.normalScale = new THREE.Vector2(2.4, 2.4);
    barkMat.roughness = 0.9;
    barkMat.metalness = 0.0;
    barkMat.color = new THREE.Color(0xc8b89a);
    barkMat.needsUpdate = true;
  }

  // ---------- GROUND ----------
  function makeGroundTextures() {
    const S = 512;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    // muted olive moss base
    g.fillStyle = '#5a5c3a';
    g.fillRect(0, 0, S, S);

    // moss patches (olive/green)
    for (let i = 0; i < 2600; i++) {
      const x = rand(0, S), y = rand(0, S);
      const r = rand(4, 22);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      const t = rng();
      const rr = 70 + rand(0, 30) | 0;
      const gg = 90 + rand(0, 40) | 0;
      const bb = 45 + rand(0, 25) | 0;
      grad.addColorStop(0, `rgba(${rr},${gg},${bb},${0.35 + t * 0.35})`);
      grad.addColorStop(1, `rgba(${rr - 20},${gg - 20},${bb - 15},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }

    // brown soil patches
    for (let i = 0; i < 500; i++) {
      const x = rand(0, S), y = rand(0, S);
      const r = rand(6, 26);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      const rr = 80 + rand(0, 30) | 0;
      const gg = 62 + rand(0, 22) | 0;
      const bb = 40 + rand(0, 18) | 0;
      grad.addColorStop(0, `rgba(${rr},${gg},${bb},${0.4 + rand(0, 0.3)})`);
      grad.addColorStop(1, `rgba(${rr - 20},${gg - 15},${bb - 10},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }

    // fine moss speckle
    for (let i = 0; i < 14000; i++) {
      const x = rand(0, S), y = rand(0, S);
      const r = rand(0.5, 1.8);
      const t = rng();
      let col;
      if (t < 0.55) col = `rgba(${70 + rand(0, 25) | 0},${95 + rand(0, 35) | 0},${50 + rand(0, 20) | 0},${0.4 + rand(0, 0.4)})`;
      else if (t < 0.8) col = `rgba(${85 + rand(0, 25) | 0},${65 + rand(0, 20) | 0},${42 + rand(0, 15) | 0},${0.4 + rand(0, 0.35)})`;
      else col = `rgba(${45 + rand(0, 18) | 0},${38 + rand(0, 14) | 0},${26 + rand(0, 10) | 0},${0.4 + rand(0, 0.3)})`;
      g.fillStyle = col;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }

    // small stones
    for (let i = 0; i < 260; i++) {
      const x = rand(0, S), y = rand(0, S);
      const r = rand(1.5, 4.5);
      const l = 100 + rand(0, 60) | 0;
      const grad = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
      grad.addColorStop(0, `rgba(${l + 30},${l + 25},${l + 15},0.9)`);
      grad.addColorStop(1, `rgba(${l - 40},${l - 40},${l - 45},0.85)`);
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(x, y, r, r * rand(0.6, 1.0), rand(0, Math.PI), 0, Math.PI * 2);
      g.fill();
    }

    // leaf litter
    for (let i = 0; i < 500; i++) {
      const x = rand(0, S), y = rand(0, S);
      const w = rand(2, 6), h = rand(1, 3);
      g.save();
      g.translate(x, y);
      g.rotate(rand(0, Math.PI));
      g.fillStyle = `rgba(${100 + rand(0, 40) | 0},${70 + rand(0, 25) | 0},${35 + rand(0, 15) | 0},${0.5 + rand(0, 0.3)})`;
      g.fillRect(-w / 2, -h / 2, w, h);
      g.restore();
    }

    // fine grain
    const img = g.getImageData(0, 0, S, S);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rng() - 0.5) * 20;
      d[i] = clamp(d[i] + n, 0, 255);
      d[i + 1] = clamp(d[i + 1] + n, 0, 255);
      d[i + 2] = clamp(d[i + 2] + n, 0, 255);
    }
    g.putImageData(img, 0, 0);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  if (terrainMat) {
    terrainMat.map = makeGroundTextures();
    terrainMat.color = new THREE.Color(0xb8b09a);
    terrainMat.roughness = 0.95;
    terrainMat.metalness = 0.0;
    terrainMat.needsUpdate = true;
  }

  // ---------- WATER ----------
  const waterShader = {
    uniforms: {
      uTime: U.time,
      uSunDir: U.sunDir,
      uWindDir: U.windDir,
      uWindStrength: U.windStrength,
      uShallow: { value: new THREE.Color(0x2c4a42) },
      uDeep: { value: new THREE.Color(0x16302c) },
      uSky: { value: new THREE.Color(0xd7c2a4) },
      uSun: { value: new THREE.Color(0xffe0b0) }
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec2 uWindDir;
      uniform float uWindStrength;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSky;
      uniform vec3 uSun;
      varying vec3 vWorldPos;
      varying vec3 vNormal;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }
      vec3 rippleNormal(vec2 p, float t) {
        float e = 0.05;
        vec2 dir = normalize(uWindDir + vec2(0.0001));
        float w = 0.6 + uWindStrength * 0.8;
        float n1 = fbm(p * 2.2 + dir * t * 0.35 * w);
        float n2 = fbm(p * 5.1 - dir * t * 0.55 * w + vec2(11.3, 7.1));
        float nx = (fbm((p + vec2(e, 0.0)) * 2.2 + dir * t * 0.35 * w) - n1) / e;
        float ny = (fbm((p + vec2(0.0, e)) * 2.2 + dir * t * 0.35 * w) - n1) / e;
        float nx2 = (fbm((p + vec2(e, 0.0)) * 5.1 - dir * t * 0.55 * w + vec2(11.3, 7.1)) - n2) / e;
        float ny2 = (fbm((p + vec2(0.0, e)) * 5.1 - dir * t * 0.55 * w + vec2(11.3, 7.1)) - n2) / e;
        vec3 n = normalize(vec3(-(nx * 0.55 + nx2 * 0.45), 1.0, -(ny * 0.55 + ny2 * 0.45)));
        return n;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        vec3 N = rippleNormal(p * 0.35, uTime);
        N = normalize(vec3(N.x * 0.35, 1.0, N.z * 0.35));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        fres = clamp(fres, 0.0, 0.85);

        float d = length(p - vec2(0.0, -6.0));
        float shallow = smoothstep(11.5, 4.0, d);
        vec3 base = mix(uDeep, uShallow, shallow * 0.7);

        vec3 R = reflect(-V, N);
        vec3 skyCol = mix(uSky * 0.6, uSky * 1.1, clamp(R.y * 0.5 + 0.5, 0.0, 1.0));
        vec3 col = mix(base, skyCol, 0.18 + fres * 0.42);

        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 260.0);
        col += uSun * spec * 1.4;

        float sparkle = pow(max(dot(N, H), 0.0), 60.0) * 0.12;
        col += uSun * sparkle;

        col *= 0.94 + 0.06 * shallow;

        gl_FragColor = vec4(col, 0.94);
      }
    `,
    transparent: true,
    depthWrite: false
  };

  if (water) {
    const wm = new THREE.ShaderMaterial(waterShader);
    water.material = wm;
    water.renderOrder = 2;
  }

  // ---------- FERN GEOMETRY ----------
  function buildFernCrownGeometry() {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    const pushTri = (a, b, c, na, nb, nc, ua, ub, uc) => {
      const base = positions.length / 3;
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      normals.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
      uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
      indices.push(base, base + 1, base + 2);
    };

    const frondCount = 15;
    for (let f = 0; f < frondCount; f++) {
      const az = (f / frondCount) * Math.PI * 2 + rand(-0.2, 0.2);
      const inner = f % 3 === 0;
      const len = inner ? rand(0.42, 0.72) : rand(0.95, 1.45);
      const droop = inner ? rand(0.04, 0.16) : rand(0.28, 0.52);
      const rise = inner ? rand(0.85, 1.2) : rand(0.5, 0.82);
      const segs = 22;
      const pairs = 20;

      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const r = len * t;
        const y = Math.sin(t * Math.PI * 0.5) * rise - Math.pow(t, 2.2) * droop;
        pts.push(new THREE.Vector3(Math.cos(az) * r, y, Math.sin(az) * r));
      }

      // rachis ribbon
      const rw = 0.010;
      for (let i = 0; i < segs; i++) {
        const a = pts[i], b = pts[i + 1];
        const dir = new THREE.Vector3().subVectors(b, a).normalize();
        const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(rw);
        const a1 = a.clone().add(side), a2 = a.clone().sub(side);
        const b1 = b.clone().add(side), b2 = b.clone().sub(side);
        const n = new THREE.Vector3(0, 1, 0);
        pushTri(a1, a2, b2, n, n, n, [0, 0], [1, 0], [1, 1]);
        pushTri(a1, b2, b1, n, n, n, [0, 0], [1, 1], [0, 1]);
      }

      // pinnae: narrow, numerous, curved, cupped, pointed
      for (let i = 1; i < segs; i++) {
        const t = i / segs;
        const p = pts[i];
        const dir = new THREE.Vector3().subVectors(pts[i + 1], pts[i - 1]).normalize();
        const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
        const up = new THREE.Vector3(0, 1, 0);

        const sizeFactor = Math.pow(1.0 - t, 0.75) * 0.95 + 0.05;
        const leafLen = 0.34 * sizeFactor + 0.03;
        const leafW = 0.026 * sizeFactor + 0.005;

        for (let s = -1; s <= 1; s += 2) {
          const basePos = p.clone();
          const outDir = side.clone().multiplyScalar(s).add(dir.clone().multiplyScalar(0.4)).normalize();
          const tipPos = basePos.clone().add(outDir.clone().multiplyScalar(leafLen));
          tipPos.y -= leafLen * 0.16;

          const mid = basePos.clone().lerp(tipPos, 0.55);
          mid.y += leafLen * 0.10;

          const perp = new THREE.Vector3().crossVectors(outDir, up).normalize().multiplyScalar(leafW * 0.5);
          const fold = up.clone().multiplyScalar(leafW * 0.35);

          const bL = basePos.clone().add(perp);
          const bR = basePos.clone().sub(perp);
          const mL = mid.clone().add(perp).add(fold);
          const mR = mid.clone().sub(perp).add(fold);
          const tL = tipPos.clone().add(perp.clone().multiplyScalar(0.12));
          const tR = tipPos.clone().sub(perp.clone().multiplyScalar(0.12));

          const nUp = up.clone();

          pushTri(bL, bR, mR, nUp, nUp, nUp, [0, 0], [1, 0], [1, 0.5]);
          pushTri(bL, mR, mL, nUp, nUp, nUp, [0, 0], [1, 0.5], [0, 0.5]);
          pushTri(mL, mR, tR, nUp, nUp, nUp, [0, 0.5], [1, 0.5], [1, 1]);
          pushTri(mL, tR, tL, nUp, nUp, nUp, [0, 0.5], [1, 1], [0, 1]);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  const fernGeo = buildFernCrownGeometry();
  const fernMat = injectWind(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.0,
    side: THREE.DoubleSide,
    vertexColors: false
  }), { amp: 0.85, freq: 1.2, gust: 0.85, heightRef: 1.0 });

  const fernCount = 380;
  const fernMesh = new THREE.InstancedMesh(fernGeo, fernMat, fernCount);
  fernMesh.castShadow = true;
  fernMesh.receiveShadow = true;
  fernMesh.frustumCulled = false;

  {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let placed = 0;
    let attempts = 0;
    while (placed < fernCount && attempts < fernCount * 8) {
      attempts++;
      const x = rand(-38, 38);
      const z = rand(-38, 38);
      const dx = x - POND_CENTER.x, dz = z - POND_CENTER.y;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < POND_RADIUS + 1.5) continue;
      if (d > 42) continue;
      const y = terrainHeight(x, z);
      if (y < WATER_LEVEL + 0.15) continue;
      dummy.position.set(x, y, z);
      dummy.rotation.y = rand(0, Math.PI * 2);
      const s = rand(0.7, 1.3);
      dummy.scale.set(s, s * rand(0.85, 1.15), s);
      dummy.updateMatrix();
      fernMesh.setMatrixAt(placed, dummy.matrix);
      const t = rng();
      col.setRGB(
        lerp(0.12, 0.24, t),
        lerp(0.28, 0.42, t),
        lerp(0.10, 0.18, t),
        THREE.SRGBColorSpace
      );
      fernMesh.setColorAt(placed, col);
      placed++;
    }
    fernMesh.count = placed;
    fernMesh.instanceMatrix.needsUpdate = true;
    if (fernMesh.instanceColor) fernMesh.instanceColor.needsUpdate = true;
  }
  scene.add(fernMesh);

  // ---------- GRASS ----------
  function buildGrassBladeGeometry() {
    const segs = 7;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    const widthBase = 0.040;
    const height = 1.0;
    const bend = 0.38;

    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const w = widthBase * (1 - t * 0.94);
      const y = height * t;
      const z = Math.pow(t, 2.2) * bend;
      pts.push({ w, y, z, t });
    }

    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[i + 1];
      const foldA = a.w * 0.4;
      const foldB = b.w * 0.4;
      const aL = [-a.w, a.y, a.z];
      const aR = [a.w, a.y, a.z];
      const aC = [0, a.y + foldA * 0.5, a.z + foldA];
      const bL = [-b.w, b.y, b.z];
      const bR = [b.w, b.y, b.z];
      const bC = [0, b.y + foldB * 0.5, b.z + foldB];

      const base = positions.length / 3;
      positions.push(
        ...aL, ...aC, ...bC,
        ...aL, ...bC, ...bL,
        ...aC, ...aR, ...bR,
        ...aC, ...bR, ...bC
      );
      for (let k = 0; k < 12; k++) normals.push(0, 1, 0);
      uvs.push(
        0, a.t, 0.5, a.t, 0.5, b.t,
        0, a.t, 0.5, b.t, 0, b.t,
        0.5, a.t, 1, a.t, 1, b.t,
        0.5, a.t, 1, b.t, 0.5, b.t
      );
      indices.push(
        base, base + 1, base + 2,
        base + 3, base + 4, base + 5,
        base + 6, base + 7, base + 8,
        base + 9, base + 10, base + 11
      );
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  const grassGeo = buildGrassBladeGeometry();
  const bladeCanvas = makeCanvas(64, 256);
  {
    const bg = bladeCanvas.getContext('2d');
    const grad = bg.createLinearGradient(0, 256, 0, 0);
    grad.addColorStop(0, '#243818');
    grad.addColorStop(0.45, '#3d5a28');
    grad.addColorStop(1, '#6d8440');
    bg.fillStyle = grad;
    bg.fillRect(0, 0, 64, 256);
    const mid = bg.createLinearGradient(0, 0, 64, 0);
    mid.addColorStop(0, 'rgba(20,30,12,0.45)');
    mid.addColorStop(0.42, 'rgba(20,30,12,0)');
    mid.addColorStop(0.5, 'rgba(190,210,130,0.55)');
    mid.addColorStop(0.58, 'rgba(20,30,12,0)');
    mid.addColorStop(1, 'rgba(16,24,10,0.5)');
    bg.fillStyle = mid;
    bg.fillRect(0, 0, 64, 256);
  }
  const bladeMap = new THREE.CanvasTexture(bladeCanvas);
  bladeMap.colorSpace = THREE.SRGBColorSpace;
  const grassMat = injectWind(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
    vertexColors: false
  }), { amp: 0.22, freq: 1.6, gust: 0.4, heightRef: 0.7 });

  const clumpCount = 2600;
  const bladesPerClump = 26;
  const grassCount = clumpCount * bladesPerClump;
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  grassMesh.castShadow = true;
  grassMesh.receiveShadow = true;
  grassMesh.frustumCulled = false;

  {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let idx = 0;
    let clumpsPlaced = 0;
    let attempts = 0;
    const clearX = 1.2, clearZ = 17.2, clearR = 2.0;
    while (clumpsPlaced < clumpCount && attempts < clumpCount * 12) {
      attempts++;
      const cx = rand(-42, 42);
      const cz = rand(-42, 42);
      const dx = cx - POND_CENTER.x, dz = cz - POND_CENTER.y;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < POND_RADIUS + 0.8) continue;
      if (d > 46) continue;
      // small clearing at camera start
      const cdx = cx - clearX, cdz = cz - clearZ;
      if (Math.sqrt(cdx * cdx + cdz * cdz) < clearR) continue;
      const cy = terrainHeight(cx, cz);
      if (cy < WATER_LEVEL + 0.08) continue;

      const edge = smoothstep(POND_RADIUS + 0.8, POND_RADIUS + 5.0, d);
      if (rng() > 0.45 + edge * 0.55) continue;

      for (let b = 0; b < bladesPerClump; b++) {
        const ang = rand(0, Math.PI * 2);
        const rad = rand(0, 0.32);
        const x = cx + Math.cos(ang) * rad;
        const z = cz + Math.sin(ang) * rad;
        const y = terrainHeight(x, z);
        dummy.position.set(x, y, z);
        dummy.rotation.y = rand(0, Math.PI * 2);
        dummy.rotation.x = rand(-0.22, 0.22);
        dummy.rotation.z = rand(-0.22, 0.22);
        const h = rand(0.32, 0.92);
        const w = rand(0.65, 1.15);
        dummy.scale.set(w, h, w);
        dummy.updateMatrix();
        grassMesh.setMatrixAt(idx, dummy.matrix);

        const t = rng();
        if (t < 0.6) {
          col.setRGB(lerp(0.28, 0.42, rng()), lerp(0.46, 0.62, rng()), lerp(0.16, 0.26, rng()), THREE.SRGBColorSpace);
        } else if (t < 0.88) {
          col.setRGB(lerp(0.40, 0.54, rng()), lerp(0.50, 0.64, rng()), lerp(0.18, 0.28, rng()), THREE.SRGBColorSpace);
        } else {
          col.setRGB(lerp(0.42, 0.55, rng()), lerp(0.40, 0.50, rng()), lerp(0.18, 0.28, rng()), THREE.SRGBColorSpace);
        }
        grassMesh.setColorAt(idx, col);
        idx++;
      }
      clumpsPlaced++;
    }
    grassMesh.count = idx;
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  }
  scene.add(grassMesh);

  // ---------- REEDS ----------
  function buildReedGeometry() {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const segs = 8;
    const height = 1.6;
    const w = 0.035;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      const y0 = height * t0, y1 = height * t1;
      const z0 = Math.pow(t0, 2) * 0.25, z1 = Math.pow(t1, 2) * 0.25;
      const w0 = w * (1 - t0 * 0.7), w1 = w * (1 - t1 * 0.7);
      const base = positions.length / 3;
      positions.push(
        -w0, y0, z0, w0, y0, z0, w1, y1, z1,
        -w0, y0, z0, w1, y1, z1, -w1, y1, z1
      );
      for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
      uvs.push(0, t0, 1, t0, 1, t1, 0, t0, 1, t1, 0, t1);
      indices.push(base, base + 1, base + 2, base + 3, base + 4, base + 5);
    }
    // seed head: small ellipsoid at top
    const headY = height;
    const headR = 0.05;
    const headH = 0.14;
    const hSegs = 6;
    for (let i = 0; i < hSegs; i++) {
      const t0 = i / hSegs, t1 = (i + 1) / hSegs;
      const y0 = headY + headH * t0, y1 = headY + headH * t1;
      const r0 = headR * Math.sin(Math.PI * t0), r1 = headR * Math.sin(Math.PI * t1);
      const base = positions.length / 3;
      positions.push(
        -r0, y0, 0.25, r0, y0, 0.25, r1, y1, 0.25,
        -r0, y0, 0.25, r1, y1, 0.25, -r1, y1, 0.25
      );
      for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
      uvs.push(0, t0, 1, t0, 1, t1, 0, t0, 1, t1, 0, t1);
      indices.push(base, base + 1, base + 2, base + 3, base + 4, base + 5);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  const reedGeo = buildReedGeometry();
  const reedMat = injectWind(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.0,
    side: THREE.DoubleSide
  }), { amp: 0.5, freq: 1.1, gust: 0.6, heightRef: 1.4 });

  const reedCount = 300;
  const reedMesh = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
  reedMesh.castShadow = true;
  reedMesh.receiveShadow = true;
  reedMesh.frustumCulled = false;
  {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let placed = 0;
    let attempts = 0;
    while (placed < reedCount && attempts < reedCount * 12) {
      attempts++;
      const ang = rand(0, Math.PI * 2);
      const rad = POND_RADIUS + rand(-1.2, 1.8);
      const x = POND_CENTER.x + Math.cos(ang) * rad;
      const z = POND_CENTER.y + Math.sin(ang) * rad;
      const y = terrainHeight(x, z);
      if (y < WATER_LEVEL - 0.15) continue;
      dummy.position.set(x, y, z);
      dummy.rotation.y = rand(0, Math.PI * 2);
      const s = rand(0.7, 1.3);
      dummy.scale.set(s, s * rand(0.8, 1.2), s);
      dummy.updateMatrix();
      reedMesh.setMatrixAt(placed, dummy.matrix);
      const t = rng();
      col.setRGB(lerp(0.28, 0.42, t), lerp(0.38, 0.52, t), lerp(0.18, 0.28, t));
      reedMesh.setColorAt(placed, col);
      placed++;
    }
    reedMesh.count = placed;
    reedMesh.instanceMatrix.needsUpdate = true;
    if (reedMesh.instanceColor) reedMesh.instanceColor.needsUpdate = true;
  }
  scene.add(reedMesh);

  // ---------- MOSS on trees ----------
  const mossMat = new THREE.MeshStandardMaterial({
    color: 0x4a6b3a,
    roughness: 1.0,
    metalness: 0.0
  });
  const mossGeo = new THREE.SphereGeometry(1, 8, 6);
  mossGeo.scale(1, 0.35, 1);

  for (const tree of trees) {
    if (!tree) continue;
    let trunk = null;
    let best = 0;
    tree.traverse((o) => {
      if (o.isMesh && o.geometry) {
        o.geometry.computeBoundingBox?.();
        const bb = o.geometry.boundingBox;
        if (bb) {
          const h = bb.max.y - bb.min.y;
          if (h > best) { best = h; trunk = o; }
        }
      }
    });
    if (!trunk) continue;
    const baseY = trunk.position.y;
    const patches = 6;
    for (let i = 0; i < patches; i++) {
      const m = new THREE.Mesh(mossGeo, mossMat);
      const ang = rand(0, Math.PI * 2);
      const r = rand(0.25, 0.55);
      const y = baseY + rand(0.05, 0.7);
      m.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
      const s = rand(0.18, 0.35);
      m.scale.set(s, s * rand(0.6, 1.0), s);
      m.rotation.y = rand(0, Math.PI * 2);
      m.castShadow = false;
      m.receiveShadow = true;
      tree.add(m);
    }
  }

  // ---------- SEEDS / POLLEN ----------
  const seedCount = 90;
  const seedGeo = new THREE.BufferGeometry();
  const seedPos = new Float32Array(seedCount * 3);
  const seedPhase = new Float32Array(seedCount);
  for (let i = 0; i < seedCount; i++) {
    seedPos[i * 3] = rand(-30, 30);
    seedPos[i * 3 + 1] = rand(0.4, 4.5);
    seedPos[i * 3 + 2] = rand(-30, 30);
    seedPhase[i] = rand(0, Math.PI * 2);
  }
  seedGeo.setAttribute('position', new THREE.BufferAttribute(seedPos, 3));
  seedGeo.setAttribute('aPhase', new THREE.BufferAttribute(seedPhase, 1));

  const seedMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.time,
      uWindDir: U.windDir,
      uWindStrength: U.windStrength,
      uColor: { value: new THREE.Color(0xd8c8a0) }
    },
    vertexShader: `
      uniform float uTime;
      uniform vec2 uWindDir;
      uniform float uWindStrength;
      attribute float aPhase;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        vec2 dir = normalize(uWindDir + vec2(0.0001));
        float t = uTime;
        float drift = t * (0.4 + uWindStrength * 0.8);
        p.x += dir.x * drift + sin(t * 0.7 + aPhase) * 0.4;
        p.z += dir.y * drift + cos(t * 0.6 + aPhase * 1.3) * 0.4;
        p.y += sin(t * 0.9 + aPhase * 2.0) * 0.25;
        p.x = mod(p.x + 30.0, 60.0) - 30.0;
        p.z = mod(p.z + 30.0, 60.0) - 30.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(1.5 * (300.0 / -mv.z), 1.0, 3.0);
        vAlpha = 0.5 + 0.35 * sin(t * 1.5 + aPhase);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.15, d) * vAlpha;
        gl_FragColor = vec4(uColor, a * 0.6);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const seedPoints = new THREE.Points(seedGeo, seedMat);
  seedPoints.frustumCulled = false;
  scene.add(seedPoints);

  if (particles) {
    particles.visible = false;
  }

  return {
    fernMesh,
    grassMesh,
    reedMesh,
    seedPoints
  };
}