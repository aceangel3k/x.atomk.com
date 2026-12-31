import * as THREE from '../vendor/three.module.js?v=15';

// Quality tiers, sky PMREM, reduced-res volumetric clouds, SSAO and SSR composite.
export function createLook(renderer, scene, camera) {
  const phone = (navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) < 820) || window.innerWidth < 700;
  const quality = {
    tier: phone ? 'phone' : 'high',
    shadowSize: phone ? 1024 : 2048,
    cloudSteps: phone ? 6 : 10,
    cloudScale: phone ? 0.25 : 0.5,
    ao: !phone,
    ssr: !phone,
  };

  // --- PMREM sky environment for metal reflections ---
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const skyGeo = new THREE.SphereGeometry(40, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {},
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      varying vec3 vP;
      void main(){
        float h = normalize(vP).y;
        vec3 top = vec3(0.07, 0.39, 0.77);
        vec3 mid = vec3(0.45, 0.80, 0.97);
        vec3 hor = vec3(0.86, 0.97, 1.0);
        vec3 grd = vec3(0.22, 0.48, 0.32);
        vec3 col = h > 0.0 ? mix(hor, mix(mid, top, smoothstep(0.15, 0.9, h)), smoothstep(0.0, 0.35, h)) : mix(hor, grd, smoothstep(0.0, -0.4, h));
        float sun = pow(max(dot(normalize(vP), normalize(vec3(0.55, 0.62, 0.45))), 0.0), 80.0);
        col += vec3(1.0, 0.96, 0.85) * sun * 2.0;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));
  const envRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = null;
  pmrem.dispose();

  scene.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of mats) {
      if (mat.isMeshStandardMaterial && !mat.map) {
        mat.envMap = envRT.texture;
        mat.envMapIntensity = 0.35;
        mat.needsUpdate = true;
      }
    }
  });

  // --- Cloud buffer ---
  const cloudRT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  cloudRT.texture.minFilter = THREE.LinearFilter;
  cloudRT.texture.magFilter = THREE.LinearFilter;
  const cloudMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSteps: { value: quality.cloudSteps },
      uInvProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uSunDir: { value: new THREE.Vector3(0.45, 0.55, -0.7).normalize() },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uSteps;
      uniform mat4 uInvProj;
      uniform mat4 uCamWorld;
      uniform vec3 uCamPos;
      uniform vec3 uSunDir;
      float hash(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x){
        vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p){
        float a = 0.5; float s = 0.0;
        for(int i=0;i<4;i++){ s += a * noise(p); p = p * 2.03 + vec3(1.7); a *= 0.5; }
        return s;
      }
      float density(vec3 p){
        vec3 q = p * 0.045 + vec3(uTime * 0.012, 0.0, uTime * 0.004);
        float f = fbm(q);
        float h = p.y;
        float layer = smoothstep(6.0, 11.0, h) * (1.0 - smoothstep(20.0, 28.0, h));
        return smoothstep(0.52, 0.74, f) * layer;
      }
      void main(){
        vec4 clip = vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
        vec4 view = uInvProj * clip; view /= view.w;
        vec3 dir = normalize((uCamWorld * vec4(view.xyz, 0.0)).xyz);
        vec3 col = vec3(0.0);
        float alpha = 0.0;
        if (dir.y > 0.02) {
          float t0 = (7.0 - uCamPos.y) / dir.y;
          float t1 = (27.0 - uCamPos.y) / dir.y;
          t0 = max(t0, 0.0);
          float steps = uSteps;
          float dt = max(0.2, (t1 - t0) / steps);
          float mu = dot(dir, uSunDir);
          float phase = 0.6 + 0.8 * pow(max(mu, 0.0), 6.0);
          for (int i = 0; i < 16; i++) {
            if (float(i) >= steps || alpha > 0.96) break;
            vec3 p = uCamPos + dir * (t0 + (float(i) + 0.5) * dt);
            float d = density(p);
            if (d > 0.001) {
              float light = 1.0 - density(p + uSunDir * 2.4) * 0.85;
              vec3 lit = mix(vec3(0.72, 0.84, 0.94), vec3(1.0, 0.99, 0.96), light);
              lit += vec3(1.0, 0.95, 0.82) * pow(max(mu, 0.0), 12.0) * light * 0.65;
              float a = 1.0 - exp(-d * dt * 0.42);
              col += (1.0 - alpha) * a * lit * phase;
              alpha += (1.0 - alpha) * a;
            }
          }
        }
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), cloudMat);
  quadScene.add(quad);


  // --- Planar reflections for the glossy deck and the water basin ---
  const reflScale = phone ? 0.28 : 0.34;
  const deckRT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true });
  const waterRT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true });
  deckRT.texture.colorSpace = THREE.NoColorSpace;
  waterRT.texture.colorSpace = THREE.NoColorSpace;
  const reflCam = new THREE.PerspectiveCamera();
  let reflFrame = 0;
  const deckTexMat = new THREE.Matrix4();
  const waterTexMat = new THREE.Matrix4();
  const clipPlane = new THREE.Plane();
  const hiddenForReflection = [];
  scene.traverse((o) => {
    if (o.name === 'deckBox' || o.name === 'waterBasin') hiddenForReflection.push(o);
  });
  if (scene.getObjectByName('tankGlass')) {
    const tg = scene.getObjectByName('tankGlass');
    tg.material.envMap = envRT.texture;
    tg.material.envMapIntensity = 0.8;
  }

  const _reflPos = new THREE.Vector3();
  const _camPos = new THREE.Vector3();
  const _look = new THREE.Vector3();
  const _target = new THREE.Vector3();
  const _up = new THREE.Vector3();
  function updatePlanar(planeY, texMat) {
    _camPos.setFromMatrixPosition(camera.matrixWorld);
    _reflPos.set(_camPos.x, 2 * planeY - _camPos.y, _camPos.z);
    camera.getWorldDirection(_look);
    _look.add(_camPos);
    _target.set(_look.x, 2 * planeY - _look.y, _look.z);
    _up.set(0, 1, 0).transformDirection(camera.matrixWorld);
    _up.y *= -1;
    reflCam.position.copy(_reflPos);
    reflCam.up.copy(_up);
    reflCam.lookAt(_target);
    reflCam.projectionMatrix.copy(camera.projectionMatrix);
    reflCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    reflCam.updateMatrixWorld(true);
    reflCam.matrixWorldInverse.copy(reflCam.matrixWorld).invert();
    texMat.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    texMat.multiply(reflCam.projectionMatrix);
    texMat.multiply(reflCam.matrixWorldInverse);
  }

  function renderPlanar(planeY, rt, texMat) {
    updatePlanar(planeY, texMat);
    clipPlane.set(new THREE.Vector3(0, 1, 0), -planeY + 0.02);
    const prevPlanes = renderer.clippingPlanes;
    renderer.clippingPlanes = [clipPlane];
    const vis = hiddenForReflection.map((o) => o.visible);
    hiddenForReflection.forEach((o) => { o.visible = false; });
    renderer.setRenderTarget(rt);
    renderer.render(scene, reflCam);
    hiddenForReflection.forEach((o, i) => { o.visible = vis[i]; });
    renderer.clippingPlanes = prevPlanes;
  }

  // --- Scene target ---
  const depthTex = new THREE.DepthTexture(4, 4);
  const sceneRT = new THREE.WebGLRenderTarget(4, 4, { depthTexture: depthTex });
  sceneRT.texture.colorSpace = THREE.NoColorSpace;

  const compMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tColor: { value: sceneRT.texture },
      tDepth: { value: depthTex },
      tCloud: { value: cloudRT.texture },
      uProj: { value: new THREE.Matrix4() },
      uInvProj: { value: new THREE.Matrix4() },
      uTexel: { value: new THREE.Vector2(1, 1) },
      uAO: { value: quality.ao ? 1 : 0 },
      uSSR: { value: quality.ssr ? 1 : 0 },
      tDeckRefl: { value: deckRT.texture },
      tWaterRefl: { value: waterRT.texture },
      uDeckTexMat: { value: deckTexMat },
      uWaterTexMat: { value: waterTexMat },
      uPlanar: { value: 1 },
      uCamWorld: { value: new THREE.Matrix4() },
      uNear: { value: camera.near },
      uFar: { value: camera.far },
      uExposure: { value: renderer.toneMappingExposure },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D tColor;
      uniform sampler2D tDepth;
      uniform sampler2D tCloud;
      uniform mat4 uProj;
      uniform mat4 uInvProj;
      uniform vec2 uTexel;
      uniform float uAO;
      uniform float uSSR;
      uniform sampler2D tDeckRefl;
      uniform sampler2D tWaterRefl;
      uniform mat4 uDeckTexMat;
      uniform mat4 uWaterTexMat;
      uniform mat4 uCamWorld;
      uniform float uPlanar;
      uniform float uNear;
      uniform float uFar;
      uniform float uExposure;
      vec3 aces(vec3 color){
        const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
        const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
        color *= uExposure / 0.6;
        color = ACESInputMat * color;
        vec3 a = color * (color + 0.0245786) - 0.000090537;
        vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
        color = ACESOutputMat * (a / b);
        return clamp(color, 0.0, 1.0);
      }

      float linearDepth(float d){
        float z = d * 2.0 - 1.0;
        return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
      }
      vec3 viewPos(vec2 uv, float d){
        vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
        vec4 v = uInvProj * clip;
        return v.xyz / v.w;
      }
      void main(){
        vec4 src = texture2D(tColor, vUv);
        vec3 col = src.rgb;
        float d = texture2D(tDepth, vUv).x;
        vec3 P = viewPos(vUv, d);
        float ld = linearDepth(d);

        // Volumetric clouds sit in the sky, behind geometry. Sky depth is far.
        vec4 cloud = texture2D(tCloud, vUv);
        float skyMask = smoothstep(70.0, 110.0, ld);
        col = mix(col, cloud.rgb + col * (1.0 - cloud.a), cloud.a * skyMask * 0.9);

        // Screen-space AO from depth neighbourhood
        if (uAO > 0.5 && d < 0.9999) {
          vec3 dx = viewPos(vUv + vec2(uTexel.x, 0.0), texture2D(tDepth, vUv + vec2(uTexel.x, 0.0)).x) - P;
          vec3 dy = viewPos(vUv + vec2(0.0, uTexel.y), texture2D(tDepth, vUv + vec2(0.0, uTexel.y)).x) - P;
          vec3 N = normalize(cross(dx, dy));
          float occ = 0.0;
          for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.785398;
            float rad = 2.0 + float(i % 3) * 2.0;
            vec2 off = vec2(cos(a), sin(a)) * uTexel * rad * 3.0;
            float sd = texture2D(tDepth, vUv + off).x;
            vec3 S = viewPos(vUv + off, sd);
            vec3 v = S - P;
            float dist = length(v);
            float nd = max(dot(N, v / max(dist, 0.0001)), 0.0);
            occ += nd * smoothstep(3.5, 0.2, dist);
          }
          occ = clamp(occ / 8.0, 0.0, 1.0);
          col *= 1.0 - occ * 0.38;
        }


        // Planar reflection fallback on the deck and water, under the SSR result.
        if (uPlanar > 0.5 && d < 0.9995) {
          vec3 dxp = viewPos(vUv + vec2(uTexel.x * 2.0, 0.0), texture2D(tDepth, vUv + vec2(uTexel.x * 2.0, 0.0)).x) - P;
          vec3 dyp = viewPos(vUv + vec2(0.0, uTexel.y * 2.0), texture2D(tDepth, vUv + vec2(0.0, uTexel.y * 2.0)).x) - P;
          vec3 Np = normalize(cross(dxp, dyp));
          float horizP = smoothstep(0.72, 0.92, abs(Np.y));
          float brightP = smoothstep(0.55, 0.78, dot(src.rgb, vec3(0.3, 0.5, 0.2)));
          float aquaP = smoothstep(0.15, 0.4, src.b - src.r) * smoothstep(0.35, 0.6, src.g);
          float maskP = horizP * max(brightP, aquaP);
          if (maskP > 0.02) {
            vec4 wp = uCamWorld * vec4(P, 1.0);
            bool isWater = wp.y < -3.5;
            vec4 pc = isWater ? uWaterTexMat * wp : uDeckTexMat * wp;
            vec2 ruv = pc.xy / pc.w;
            if (ruv.x > 0.0 && ruv.x < 1.0 && ruv.y > 0.0 && ruv.y < 1.0) {
              vec3 pref = texture2D(tDeckRefl, ruv).rgb;
              if (isWater) pref = texture2D(tWaterRefl, ruv).rgb;
              float edgeP = smoothstep(0.0, 0.06, ruv.x) * smoothstep(0.0, 0.06, 1.0 - ruv.x) * smoothstep(0.0, 0.05, ruv.y) * smoothstep(0.0, 0.05, 1.0 - ruv.y);
              float fres = 0.34 + 0.4 * pow(1.0 - abs(Np.z), 2.0);
              col = mix(col, pref, maskP * edgeP * (isWater ? 0.62 : 0.72));
            }
          }
        }

        // SSR on glossy horizontal surfaces: deck, platforms, water.
        if (uSSR > 0.5 && d < 0.9995) {
          vec3 dx = viewPos(vUv + vec2(uTexel.x * 2.0, 0.0), texture2D(tDepth, vUv + vec2(uTexel.x * 2.0, 0.0)).x) - P;
          vec3 dy = viewPos(vUv + vec2(0.0, uTexel.y * 2.0), texture2D(tDepth, vUv + vec2(0.0, uTexel.y * 2.0)).x) - P;
          vec3 N = normalize(cross(dx, dy));
          float horiz = smoothstep(0.72, 0.92, abs(N.y));
          // glossy white / aqua pixels only, so toon mechs are not smeared
          float bright = smoothstep(0.55, 0.78, dot(src.rgb, vec3(0.3, 0.5, 0.2)));
          float aqua = smoothstep(0.15, 0.4, src.b - src.r) * smoothstep(0.35, 0.6, src.g);
          float mask = horiz * max(bright, aqua);
            
          if (mask > 0.02) {
            vec3 V = normalize(P);
            vec3 R = reflect(V, N);
            float hit = 0.0;
            vec2 hitUv = vUv;
            float stepLen = 0.35;
            vec3 rp = P;
            for (int i = 0; i < 18; i++) {
              rp += R * stepLen;
              stepLen *= 1.12;
              vec4 clip = uProj * vec4(rp, 1.0);
              vec2 suv = clip.xy / clip.w * 0.5 + 0.5;
              if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) break;
              float sd = texture2D(tDepth, suv).x;
              vec3 sp = viewPos(suv, sd);
              float diff = sp.z - rp.z;
              if (diff > 0.0 && diff < stepLen * 1.6 && sd < 0.9999) {
                hit = 1.0;
                hitUv = suv;
                break;
              }
            }
            if (hit > 0.5) {
              vec3 refl = texture2D(tColor, hitUv).rgb;
              float edge = smoothstep(0.0, 0.12, hitUv.x) * smoothstep(0.0, 0.12, 1.0 - hitUv.x) * smoothstep(0.0, 0.08, hitUv.y) * smoothstep(0.0, 0.12, 1.0 - hitUv.y);
              col = mix(col, refl, mask * edge * 0.62);
            }
          }
        }
        col = aces(col);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const compScene = new THREE.Scene();
  const compQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compMat);
  compScene.add(compQuad);

  let width = 4, height = 4;
  function resize(w, h) {
    width = w; height = h;
    const pr = renderer.getPixelRatio();
    const pw = Math.max(2, Math.floor(w * pr));
    const ph = Math.max(2, Math.floor(h * pr));
    sceneRT.setSize(pw, ph);
    depthTex.image.width = pw;
    depthTex.image.height = ph;
    const cw = Math.max(2, Math.floor(pw * quality.cloudScale));
    const ch = Math.max(2, Math.floor(ph * quality.cloudScale));
    cloudRT.setSize(cw, ch);
    deckRT.setSize(Math.max(2, Math.floor(pw * reflScale)), Math.max(2, Math.floor(ph * reflScale)));
    waterRT.setSize(Math.max(2, Math.floor(pw * reflScale)), Math.max(2, Math.floor(ph * reflScale)));
    compMat.uniforms.uTexel.value.set(1 / pw, 1 / ph);
  }

  function render(time) {
    cloudMat.uniforms.uTime.value = time;
    cloudMat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
    cloudMat.uniforms.uCamWorld.value.copy(camera.matrixWorld);
    cloudMat.uniforms.uCamPos.value.copy(camera.position);
    cloudMat.uniforms.uSteps.value = quality.cloudSteps;

    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(cloudRT);
    renderer.render(quadScene, quadCam);

    camera.updateMatrixWorld();
    reflFrame++;
    if (reflFrame % (phone ? 4 : 3) === 1) {
      renderPlanar(0.0, deckRT, deckTexMat);
      renderPlanar(-7.0, waterRT, waterTexMat);
    }
    compMat.uniforms.uCamWorld.value.copy(camera.matrixWorld);

    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera);

    compMat.uniforms.uProj.value.copy(camera.projectionMatrix);
    compMat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
    compMat.uniforms.uAO.value = quality.ao ? 1 : 0;
    compMat.uniforms.uSSR.value = quality.ssr ? 1 : 0;
    renderer.setRenderTarget(null);
    renderer.render(compScene, quadCam);
    renderer.setRenderTarget(prev);
  }

  function degrade() {
    if (quality.tier === 'phone') return false;
    quality.tier = 'phone';
    quality.cloudSteps = 7;
    quality.cloudScale = 0.25;
    quality.ao = false;
    quality.ssr = false;
    quality.shadowSize = 1024;
    resize(width, height);
    return true;
  }

  return { quality, resize, render, degrade };
}
