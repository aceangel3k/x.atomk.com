import { createRenderer, RES } from './core.js?v=5';
import { buildRig } from './rig.js?v=5';
import { createCharacter } from './model.js?v=5';
import { BPM, TOTAL_BEATS, SECTIONS, sampleDance } from './dance.js?v=5';
import { createSliceRenderer, sliceView, SLICE_EXPANSION, expandedHeight, layerProgress, easeInOutCubic, smooth } from './slices.js?v=5';

const canvas = document.getElementById('stage');
const frame = canvas.parentElement;
const loadingEl = document.getElementById('loading');
const hintEl = document.getElementById('hint');
const playBtn = document.getElementById('playBtn');
const playLabel = document.getElementById('playLabel');
const resetBtn = document.getElementById('resetBtn');
const soundBtn = document.getElementById('soundBtn');
const scrub = document.getElementById('scrub');
const ticksEl = document.getElementById('ticks');
const sectionNameEl = document.getElementById('sectionName');
const timeReadout = document.getElementById('timeReadout');
const orbitToggle = document.getElementById('orbitToggle');
const slicesToggle = document.getElementById('slicesToggle');

const ctx = canvas.getContext('2d', { alpha: true });
const mainCtx = ctx;
ctx.imageSmoothingEnabled = false;

const renderer = createRenderer();
let sliceRenderer = null;
const RW = renderer.aw || 240;
const RH = renderer.ah || 270;
const ORIGIN_X = renderer.originX ?? 120;
const ORIGIN_Y = renderer.originY ?? 246;
const SQUASH = 0.27;

// Source crop of the renderer canvas that contains the character.
// Character + raised hands occupy roughly y=35..246; we keep a little headroom.
const SRC_X = 0;
const SRC_Y = 22 * RES;
const SRC_W = RW;
const SRC_H = (278 - 22) * RES;

const state = {
  beat: 0,
  playing: false,
  yaw: 0,
  speed: 1,
  orbit: false,
  slices: false,
  sliceProgress: 0,
  sliceFrom: 0,
  sliceElapsed: 1,
  sliceStart: 0,
  sliceDuration: 850,
  orbitPhase: 0,
  renderMs: 0,
  dragging: false,
  dragStartX: 0,
  dragStartYaw: 0,
  lastT: 0,
  ready: false,
  soundOn: false,
  reducedMotion: false,
};

let character = null;
let parts = null;
let instances = null;
let pose = null;
let pelvis = [0, 0, 0];

/* ---------------- Stage drawing ---------------- */

function drawStage(ctx = mainCtx, amount = sliceAmount()) {
  const SQUASH = sliceView(amount).squash;
  ctx.save();
  ctx.translate(ORIGIN_X, ORIGIN_Y);
  ctx.scale(RES, RES);
  const rx=91, ry=rx*SQUASH;
  const ellipse=(x,y,a,b,fill,stroke,width=1)=>{
    ctx.beginPath();ctx.ellipse(x,y,a,b,0,0,Math.PI*2);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
  };

  // A soft pool of warm light behind the performer.
  ctx.save();
  ctx.translate(0,-83);
  ctx.scale(1,1.45);
  const light=ctx.createRadialGradient(0,0,4,0,0,105);
  light.addColorStop(0,'rgba(255,252,243,.88)');
  light.addColorStop(.55,'rgba(255,252,243,.42)');
  light.addColorStop(1,'rgba(255,252,243,0)');
  ctx.fillStyle=light;
  ctx.fillRect(-105,-105,210,210);
  ctx.restore();

  ctx.save();ctx.filter='blur(4px)';
  ellipse(0,6,rx,ry,'rgba(40,35,26,.10)');
  ctx.restore();

  ellipse(0,3,rx,ry,'#eae5da','rgba(27,26,23,.24)',.6);
  const top=ctx.createRadialGradient(0,-2,3,0,0,rx);
  top.addColorStop(0,'#fbf8f0');
  top.addColorStop(1,'#f3efe6');
  ellipse(0,0,rx,ry,top,'rgba(27,26,23,.48)',.7);
  ellipse(0,0,rx-5,(rx-5)*SQUASH,null,'rgba(27,26,23,.16)',.5);

  // Tick marks turn with the platform to show its orientation.
  for(let i=0;i<24;i++){
    const a=sliceView(amount,state.yaw).yaw+i*Math.PI/12;
    const inner=i%6===0?rx-9:rx-5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a)*inner,Math.sin(a)*inner*SQUASH);
    ctx.lineTo(Math.cos(a)*rx,Math.sin(a)*ry);
    ctx.strokeStyle=i===0?'#c8401f':'rgba(27,26,23,.27)';
    ctx.lineWidth=i===0?1.1:.5;
    ctx.stroke();
  }

  const phase=((state.beat%TOTAL_BEATS)+TOTAL_BEATS)%TOTAL_BEATS/TOTAL_BEATS*Math.PI*2;
  for(let i=0;i<8;i++){
    const a=sliceView(amount,state.yaw).yaw+i*2.39996+.6;
    const radius=.62+(i%3)*.055;
    const tw=.5+.5*Math.sin(phase*(8+i%4)+i*1.7);
    const x=Math.cos(a)*rx*radius;
    const y=Math.sin(a)*ry*radius-1-tw*2;
    const size=.6+1.1*tw;
    ctx.fillStyle='rgba(104,88,68,'+(.18+.30*tw)+')';
    ctx.beginPath();
    ctx.moveTo(x,y-size*1.4);ctx.lineTo(x+size*.3,y-size*.3);
    ctx.lineTo(x+size,y);ctx.lineTo(x+size*.3,y+size*.3);
    ctx.lineTo(x,y+size*1.4);ctx.lineTo(x-size*.3,y+size*.3);
    ctx.lineTo(x-size,y);ctx.lineTo(x-size*.3,y-size*.3);
    ctx.closePath();ctx.fill();
  }
  ctx.restore();
}

function drawShadow(ctx = mainCtx, amount = sliceAmount()){
  const view=sliceView(amount,state.yaw);
  const SQUASH=view.squash;
  if(!pelvis)return;
  const shadow=(x,y,rx,ry,alpha)=>{
    ctx.save();ctx.translate(x,y);ctx.scale(1,ry/rx);
    const g=ctx.createRadialGradient(0,0,0,0,0,rx);
    g.addColorStop(0,'rgba(40,35,26,'+alpha+')');
    g.addColorStop(1,'rgba(40,35,26,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,rx,0,Math.PI*2);ctx.fill();
    ctx.restore();
  };
  const [px,py]=renderer.project([pelvis[0],pelvis[1],0],view.yaw,SQUASH);
  shadow(px,py,32*RES,32*RES*SQUASH,.20);
  for(const s of ['L','R']){
    const f=pose['foot'+s];
    const [x,y]=renderer.project([f[0],f[1]+3,0],view.yaw,SQUASH);
    shadow(x,y,9*RES,4.3*RES,.32/(1+f[2]*.16));
  }
}

/* ---------------- Render pipeline ---------------- */

function sliceAmount() {
  return state.sliceProgress;
}


const mixCanvas = document.createElement('canvas');
const mixCtx = mixCanvas.getContext('2d');

function currentFraming(t) {
  const cw = canvas.width, ch = canvas.height;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const availH = Math.max(1, ch - 43 * dpr);
  const normalScale = Math.min(cw / SRC_W, availH / SRC_H);
  const normalX = (cw - SRC_W * normalScale) / 2 + ORIGIN_X * normalScale;
  const normalY = (availH - SRC_H * normalScale) / 2 + 3 * dpr + (ORIGIN_Y - SRC_Y) * normalScale;

  const full = sliceView(1, 0);
  const fullTop = 211 * (1 + SLICE_EXPANSION) * full.lift / Math.sqrt(1 - SQUASH * SQUASH) * RES;
  const fullBottom = (48 + (full.squash - SQUASH) * 91) * RES;
  const fitScale = Math.min(normalScale, availH / (fullTop + fullBottom));
  const fullY = 3 * dpr + (availH - (fullTop + fullBottom) * fitScale) / 2 + fullTop * fitScale;

  const scale = normalScale + (fitScale - normalScale) * t;
  const x = normalX;
  const y = normalY + (fullY - normalY) * t;
  const fullPlatform = Math.max(fitScale, Math.min(normalScale * .82, cw / (200 * RES)));
  const platformScale = normalScale + (fullPlatform - normalScale) * t;
  return {scale, x, y, platformScale};
}

function setFraming(c, f) {
  c.setTransform(f.scale, 0, 0, f.scale, f.x - ORIGIN_X * f.scale, f.y - ORIGIN_Y * f.scale);
}

function drawPlatform(f, c = ctx, amount = sliceAmount()) {
  c.setTransform(f.platformScale, 0, 0, f.platformScale,
    f.x - ORIGIN_X * f.platformScale, f.y - ORIGIN_Y * f.platformScale);
  drawStage(c, amount);
  drawShadow(c, amount);
  setFraming(c, f);
}

function renderFrame() {
  if (!instances || !parts) return;
  const t0 = performance.now();
  const cw = canvas.width, ch = canvas.height;
  if (cw <= 0 || ch <= 0) return;

  const t = sliceAmount();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, cw, ch);
  ctx.imageSmoothingEnabled = false;

  if (t <= 0) {
    const f = currentFraming(0);
    setFraming(ctx, f);
    drawStage();
    drawShadow();
    renderer.render(parts, instances, {yaw: state.yaw, squash: SQUASH, spread: 0});
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(renderer.canvas, 0, 0, RW, RH);
  } else if (t >= 1) {
    const f = currentFraming(1);
    drawPlatform(f);
    if (!sliceRenderer) sliceRenderer = createSliceRenderer();
    const src = sliceRenderer.render(parts, instances, 1, state.yaw);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, ORIGIN_X - sliceRenderer.originX, ORIGIN_Y - sliceRenderer.originY);
  } else {
    if (!sliceRenderer) sliceRenderer = createSliceRenderer();

    const f = currentFraming(t);
    const view = sliceView(t, state.yaw);
    drawPlatform(f);
    // Composite at the renderer's art resolution to keep transitions
    // inexpensive on high-density phone screens.
    const m = prepareMix(sliceRenderer.aw, sliceRenderer.ah);
    m.setTransform(1, 0, 0, 1, sliceRenderer.originX - ORIGIN_X, sliceRenderer.originY - ORIGIN_Y);
    m.imageSmoothingEnabled = false;
    m.globalCompositeOperation = 'lighter';

    // Each region opens from the solid figure into slices according to
    // its own staggered progress, derived from the same tween value.
    const src = sliceRenderer.render(parts, instances, t, state.yaw);
    const wide = 1 + .28 * t;
    const heightAt = y => (ORIGIN_Y - y) / view.lift / RES;
    const mapY = y => ORIGIN_Y - expandedHeight(heightAt(y), t) * RES * view.lift;
    const dx = ORIGIN_X - sliceRenderer.originX;
    const dy = ORIGIN_Y - sliceRenderer.originY;

    // Top and bottom padding of the slice canvas, outside the solid image.
    const regions = [];
    for (let y = 0; y < RH; y += 10) {
      const h = Math.min(10, RH - y);
      regions.push([y, y + h, mapY(y), mapY(y + h)]);
    }
    const needsSolid = regions.some(([y0, y1]) => layerProgress(t, heightAt((y0 + y1) / 2)) < .68);
    const solid = needsSolid
      ? renderer.render(parts, instances, {yaw: view.yaw, squash: view.squash, spread: 0})
      : null;
    for (const [y0, y1, a0, a1] of regions) {
      const z = heightAt((y0 + y1) / 2);
      const local = smooth(layerProgress(t, z) / .68);
      if (local < 1) {
        m.globalAlpha = 1 - local;
        m.drawImage(solid, 0, y0, RW, y1 - y0,
          ORIGIN_X - ORIGIN_X * wide, a0, RW * wide, a1 - a0);
      }
      if (local > 0) {
        const sy0 = Math.max(0, a0 - dy);
        const sy1 = Math.min(sliceRenderer.ah, a1 - dy);
        if (sy1 > sy0) {
          m.globalAlpha = local;
          m.drawImage(src, 0, sy0, sliceRenderer.aw, sy1 - sy0,
            dx, sy0 + dy, sliceRenderer.aw, sy1 - sy0);
        }
      }
    }
    // Include any slice pixels beyond the original renderer bounds.
    const topEnd = Math.max(0, mapY(0) - dy);
    const bottomStart = Math.min(sliceRenderer.ah, mapY(RH) - dy);
    if (topEnd > 0) {
      m.globalAlpha = smooth(layerProgress(t, heightAt(0)) / .68);
      m.drawImage(src, 0, 0, sliceRenderer.aw, topEnd, dx, dy, sliceRenderer.aw, topEnd);
    }
    if (bottomStart < sliceRenderer.ah) {
      m.globalAlpha = smooth(layerProgress(t, heightAt(RH)) / .68);
      m.drawImage(src, 0, bottomStart, sliceRenderer.aw, sliceRenderer.ah - bottomStart,
        dx, bottomStart + dy, sliceRenderer.aw, sliceRenderer.ah - bottomStart);
    }
    m.globalAlpha = 1;
    m.globalCompositeOperation = 'source-over';
    setFraming(ctx, f);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mixCanvas, ORIGIN_X - sliceRenderer.originX, ORIGIN_Y - sliceRenderer.originY);
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  state.renderMs = performance.now() - t0;
}

function prepareMix(cw, ch) {
  if (mixCanvas.width !== cw || mixCanvas.height !== ch) {
    mixCanvas.width = cw;
    mixCanvas.height = ch;
  }
  mixCtx.setTransform(1, 0, 0, 1, 0, 0);
  mixCtx.globalAlpha = 1;
  mixCtx.globalCompositeOperation = 'source-over';
  mixCtx.clearRect(0, 0, cw, ch);
  return mixCtx;
}

/* ---------------- Pose sampling ---------------- */

function updatePose() {
  const beat = ((state.beat % TOTAL_BEATS) + TOTAL_BEATS) % TOTAL_BEATS;
  const rig = buildRig(beat);
  instances = rig.instances;
  pose = rig.pose;
  pelvis = rig.pelvis || [0, 0, 0];
}

/* ---------------- UI sync ---------------- */

function sectionAt(beat) {
  const b = ((beat % TOTAL_BEATS) + TOTAL_BEATS) % TOTAL_BEATS;
  if (!SECTIONS || !SECTIONS.length) return { name: 'Loop', start: 0, end: TOTAL_BEATS };
  for (let i = 0; i < SECTIONS.length; i++) {
    const s = SECTIONS[i];
    const start = s.start ?? s.from ?? 0;
    const end = SECTIONS[i + 1]?.start ?? TOTAL_BEATS;
    if (b >= start && b < end) return { name: s.name || s.label || 'Loop', start, end };
  }
  const last = SECTIONS[SECTIONS.length - 1];
  return { name: last.name || last.label || 'Loop', start: last.start ?? 0, end: TOTAL_BEATS };
}

function syncUI() {
  const beat = ((state.beat % TOTAL_BEATS) + TOTAL_BEATS) % TOTAL_BEATS;
  const sec = sectionAt(beat);
  sectionNameEl.textContent = sec.name;

  const secPerBeat = 60 / BPM;
  const totalSec = TOTAL_BEATS * secPerBeat;
  const curSec = beat * secPerBeat;
  timeReadout.textContent = `${curSec.toFixed(1)} / ${totalSec.toFixed(1)} s`;

  const frac = beat / TOTAL_BEATS;
  if (document.activeElement !== scrub) {
    scrub.value = String(Math.round(frac * 1000));
  }
  scrub.style.setProperty('--progress', `${(frac * 100).toFixed(2)}%`);

  playBtn.classList.toggle('playing', state.playing);
  playBtn.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
  playLabel.textContent = state.playing ? 'Pause' : 'Play';
}

function buildTicks() {
  ticksEl.innerHTML = '';
  if (!SECTIONS || !SECTIONS.length) return;
  for (const s of SECTIONS) {
    const start = s.start ?? s.from ?? 0;
    const frac = start / TOTAL_BEATS;
    if (frac <= 0.001) continue;
    const el = document.createElement('span');
    el.style.left = `${(frac * 100).toFixed(2)}%`;
    ticksEl.appendChild(el);
  }
}

/* ---------------- Audio (original synthesized beat) ---------------- */

const audio = {
  ctx: null,
  master: null,
  timer: null,
  nextTime: 0,
  step: 0,
  running: false,
};

function ensureAudio() {
  if (audio.ctx) return audio.ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  audio.ctx = new AC();
  audio.master = audio.ctx.createGain();
  audio.master.gain.value = 0.0;
  audio.master.connect(audio.ctx.destination);
  return audio.ctx;
}

function blip(time, freq, dur, type, gain) {
  const c = audio.ctx;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, time);
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(gain, time + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  o.connect(g);
  g.connect(audio.master);
  o.start(time);
  o.stop(time + dur + 0.02);
}

function noiseHit(time, dur, gain) {
  const c = audio.ctx;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = (seed / 0x7fffffff) * 2 - 1;
    data[i] = n * Math.pow(1 - i / len, 3);
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(g);
  g.connect(audio.master);
  src.start(time);
}

// A cheerful original 8-step pattern in C major-ish
const MELODY = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.0, 698.46];
const BASS = [130.81, 130.81, 146.83, 146.83, 164.81, 164.81, 146.83, 146.83];

function scheduleStep(step, time) {
  const s = step % 8;
  // Kick on 0 and 4
  if (s === 0 || s === 4) {
    const o = audio.ctx.createOscillator();
    const g = audio.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, time);
    o.frequency.exponentialRampToValueAtTime(48, time + 0.14);
    g.gain.setValueAtTime(0.9, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    o.connect(g);
    g.connect(audio.master);
    o.start(time);
    o.stop(time + 0.2);
  }
  // Hat on odd steps
  if (s % 2 === 1) noiseHit(time, 0.05, 0.16);
  // Snare-ish on 2 and 6
  if (s === 2 || s === 6) noiseHit(time, 0.12, 0.26);
  // Melody
  blip(time, MELODY[s], 0.22, 'triangle', 0.14);
  // Bass
  blip(time, BASS[s], 0.28, 'sine', 0.22);
}

function startAudio() {
  const c = ensureAudio();
  if (!c) return;
  if (c.state === 'suspended') c.resume();
  audio.master.gain.cancelScheduledValues(c.currentTime);
  audio.master.gain.setValueAtTime(0.0001, c.currentTime);
  audio.master.gain.linearRampToValueAtTime(0.55, c.currentTime + 0.15);
  audio.nextTime = c.currentTime + 0.06;
  audio.step = 0;
  audio.running = true;
  const stepDur = (60 / BPM) / 2; // eighth notes
  const tick = () => {
    if (!audio.running) return;
    const c2 = audio.ctx;
    while (audio.nextTime < c2.currentTime + 0.15) {
      scheduleStep(audio.step, audio.nextTime);
      audio.nextTime += stepDur / state.speed;
      audio.step++;
    }
  };
  audio.timer = setInterval(tick, 40);
  tick();
}

function stopAudio() {
  audio.running = false;
  if (audio.timer) { clearInterval(audio.timer); audio.timer = null; }
  if (audio.ctx && audio.master) {
    const c = audio.ctx;
    audio.master.gain.cancelScheduledValues(c.currentTime);
    audio.master.gain.setValueAtTime(audio.master.gain.value, c.currentTime);
    audio.master.gain.linearRampToValueAtTime(0.0001, c.currentTime + 0.12);
  }
}

/* ---------------- Playback ---------------- */

function play() {
  state.playing = true;
  if (state.soundOn && !audio.running) startAudio();
  state.lastT = performance.now();
  syncUI();
}
function pause() {
  state.playing = false;
  if (typeof audio !== 'undefined' && audio.running) stopAudio();
  syncUI();
}

function seek(beat, yaw) {
  pause();
  state.playing = false;
  state.beat = ((beat % TOTAL_BEATS) + TOTAL_BEATS) % TOTAL_BEATS;
  if (typeof yaw === 'number') state.yaw = yaw;
  updatePose();
  renderFrame();
  syncUI();
}

/* ---------------- Loop ---------------- */

function loop(now) {
  requestAnimationFrame(loop);
  if (document.hidden) return;

  const dt = Math.min(0.05, (now - state.lastT) / 1000);
  state.lastT = now;

  if (state.playing) {
    const secPerBeat = 60 / BPM;
    state.beat += (dt / secPerBeat) * state.speed;
    if (state.beat >= TOTAL_BEATS) state.beat -= TOTAL_BEATS;
  }

  updateSliceTween(performance.now());

  if (state.orbit) {
    state.orbitPhase += dt * 0.18;
    state.yaw = state.orbitPhase;
  }

  updatePose();
  renderFrame();
  syncUI();
}

/* ---------------- Input ---------------- */

function setYaw(y) {
  state.yaw = y;
}

function onPointerDown(e) {
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
  state.dragging = true;
  state.dragStartX = e.clientX;
  state.dragStartYaw = state.yaw;
  frame.classList.add('dragging');
  try { frame.setPointerCapture?.(e.pointerId); } catch {}
  e.preventDefault();
}

function onPointerMove(e) {
  if (!state.dragging) return;
  const dx = e.clientX - state.dragStartX;
  const sensitivity = 0.012;
  state.yaw = state.dragStartYaw + dx * sensitivity;
  if (state.orbit) state.orbitPhase = state.yaw;
  e.preventDefault();
}

function onPointerUp(e) {
  if (!state.dragging) return;
  state.dragging = false;
  frame.classList.remove('dragging');
  if (frame.hasPointerCapture?.(e.pointerId)) frame.releasePointerCapture(e.pointerId);
}

frame.addEventListener('pointerdown', onPointerDown);
frame.addEventListener('pointerdown', e => {
 if (e.pointerType === 'touch') hintEl.textContent = 'Swipe to rotate';
});
frame.addEventListener('pointermove', onPointerMove);
frame.addEventListener('pointerup', onPointerUp);
frame.addEventListener('pointercancel', onPointerUp);
frame.addEventListener('pointerleave', (e) => { if (state.dragging && e.pointerType === 'mouse') onPointerUp(e); });

playBtn.addEventListener('click', () => {
  if (state.playing) pause(); else play();
});

resetBtn.addEventListener('click', () => {
  state.yaw = 0;
  state.orbitPhase = 0;
  state.orbit = false;
  orbitToggle.checked = false;
  updatePose();
  renderFrame();
  syncUI();
});

soundBtn.addEventListener('click', () => {
  state.soundOn = !state.soundOn;
  soundBtn.setAttribute('aria-pressed', String(state.soundOn));
  soundBtn.textContent = state.soundOn ? 'Sound on' : 'Sound off';
  if (state.soundOn) { if (!state.playing) play(); if (!audio.running) startAudio(); } else stopAudio();
});

scrub.addEventListener('input', () => {
  const v = Number(scrub.value) / 1000;
  state.beat = v * TOTAL_BEATS;
  scrub.style.setProperty('--progress', `${(v * 100).toFixed(2)}%`);
  updatePose();
  renderFrame();
  syncUI();
});

document.querySelectorAll('input[name="speed"]').forEach((el) => {
  el.addEventListener('change', () => {
    if (el.checked) state.speed = Number(el.value);
  });
});

const SLICE_DURATION = 850;

function updateSliceTween(now) {
  if (state.sliceElapsed >= 1) return;
  const u = Math.max(0, Math.min(1, (now - state.sliceStart) / state.sliceDuration));
  const target = state.slices ? 1 : 0;
  const eased = easeInOutCubic(u);
  state.sliceProgress = state.sliceFrom + (target - state.sliceFrom) * eased;
  state.sliceElapsed = u;
}

slicesToggle.addEventListener('change', () => {
  const now = performance.now();
  updateSliceTween(now);
  state.slices = slicesToggle.checked;
  state.sliceFrom = state.sliceProgress;
  state.sliceStart = now;
  state.sliceElapsed = 0;
  const distance = Math.abs((state.slices ? 1 : 0) - state.sliceFrom);
  state.sliceDuration = SLICE_DURATION * (.55 + .45 * distance);
  renderFrame();
});

orbitToggle.addEventListener('change', () => {
  state.orbit = orbitToggle.checked;
  if (state.orbit) state.orbitPhase = state.yaw;
});

window.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || '';
  const interactive = tag === 'INPUT' || tag === 'BUTTON' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable);
  if (interactive) return;

  if (e.key === 'ArrowLeft') {
    state.yaw -= 0.12;
    if (state.orbit) state.orbitPhase = state.yaw;
    e.preventDefault();
  } else if (e.key === 'ArrowRight') {
    state.yaw += 0.12;
    if (state.orbit) state.orbitPhase = state.yaw;
    e.preventDefault();
  } else if (e.key === ' ' || e.code === 'Space') {
    if (state.playing) pause(); else play();
    e.preventDefault();
  } else if (e.key === 'r' || e.key === 'R') {
    state.yaw = 0;
    state.orbitPhase = 0;
    state.orbit = false;
    orbitToggle.checked = false;
    updatePose();
    renderFrame();
    syncUI();
    e.preventDefault();
  }
});

/* ---------------- Resize / DPR ---------------- */

function resize() {
  const rect = frame.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const cssW = Math.max(1, rect.width);
  const cssH = Math.max(1, rect.height);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = cssW + 'px';
  canvas.style.height = cssH + 'px';
  ctx.imageSmoothingEnabled = false;
  renderFrame();
}

const ro = new ResizeObserver(resize);
ro.observe(frame);
window.addEventListener('resize', resize);

/* ---------------- Hint text ---------------- */

function setHint() {
  const isTouch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  hintEl.textContent = isTouch ? 'Swipe to rotate' : 'Drag to rotate';
}
setHint();
window.addEventListener('resize', setHint);

/* ---------------- Boot ---------------- */

function boot() {
  // Let the loading state paint first
  requestAnimationFrame(() => {
    setTimeout(() => {
      try {
        character = createCharacter();
        parts = character.parts || character;
        updatePose();
        buildTicks();
        resize();
        renderFrame();
        syncUI();

        loadingEl.classList.add('hidden');
        setTimeout(() => { loadingEl.style.display = 'none'; }, 500);

        state.ready = true;
        window.preview.ready = true;
        // Allocate the slice buffers before the first toggle.
        setTimeout(() => { if (!sliceRenderer) sliceRenderer = createSliceRenderer(); }, 300);
        state.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!state.reducedMotion) {
          play();
        } else {
          pause();
        }
        state.lastT = performance.now();
        requestAnimationFrame(loop);
      } catch (err) {
        console.error('Initialization failed:', err);
        loadingEl.textContent = 'Unable to load';
      }
    }, 30);
  });
}

window.preview = {
  ready: false,
  seek(beat, yaw = 0) {
    seek(beat, yaw);
  },
  setSlices(amount) {
    state.slices = amount > 0;
    slicesToggle.checked = state.slices;
    state.sliceProgress = Math.max(0, Math.min(1, amount));
    state.sliceElapsed = 1;
    renderFrame();
  },
  updateSlices() {
    updateSliceTween(performance.now());
    renderFrame();
  },
  play() { play(); },
  pause() { pause(); },
  getState() {
    return {
      beat: state.beat,
      playing: state.playing,
      yaw: state.yaw,
      renderMs: state.renderMs,
      slices: state.slices,
      sliceProgress: state.sliceProgress,
      sliceDuration: state.sliceDuration,
      sliceAnimating: state.sliceElapsed < 1,
    };
  },
};

boot();
window.preview.ready = state.ready;
