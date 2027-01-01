import { createGame3D } from './game3d.js?v=17';
import { setSoundEnabled, isSoundEnabled } from './sfx.js?v=17';

const canvas3d = document.getElementById('stage3d');
const hudCanvas = document.getElementById('hud2d');
const frame = document.getElementById('stageFrame');

const game = createGame3D(canvas3d, hudCanvas);

const wrap = document.getElementById('canvasStack');
let fitRaf = 0;
let fitTimers = [];

function fitStage() {
  const w = Math.max(1, window.innerWidth || document.documentElement.clientWidth);
  const h = Math.max(1, window.innerHeight || document.documentElement.clientHeight);
  wrap.style.width = '100%';
  wrap.style.height = '100%';
  game.resize(w, h);
}
function scheduleFit() {
  if (fitRaf) return;
  fitRaf = requestAnimationFrame(() => {
    fitRaf = 0;
    fitStage();
  });
}
function settleLayout() {
  fitStage();
  scheduleFit();
  for (const t of fitTimers) clearTimeout(t);
  fitTimers = [80, 250, 600].map(ms => setTimeout(fitStage, ms));
}
window.addEventListener('resize', scheduleFit);
window.addEventListener('orientationchange', settleLayout);
window.addEventListener('pageshow', settleLayout);
if (window.visualViewport) window.visualViewport.addEventListener('resize', scheduleFit);
if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', settleLayout);
if (window.ResizeObserver) new ResizeObserver(scheduleFit).observe(frame);
const layoutQuery = window.matchMedia('(max-width: 780px), (hover: none) and (pointer: coarse)');
if (layoutQuery.addEventListener) layoutQuery.addEventListener('change', scheduleFit);
else if (layoutQuery.addListener) layoutQuery.addListener(scheduleFit);

function watchPixelRatio() {
  const mq = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
  const changed = () => { scheduleFit(); watchPixelRatio(); };
  if (mq.addEventListener) mq.addEventListener('change', changed, { once: true });
  else if (mq.addListener) {
    const legacy = () => { mq.removeListener(legacy); changed(); };
    mq.addListener(legacy);
  }
}
watchPixelRatio();
fitStage();

// Fullscreen, including Safari's prefixed API.
const fullscreenBtn = document.getElementById('fullscreenBtn');
const fullscreenNotice = document.getElementById('fullscreenNotice');
const controlsBtn = document.getElementById('controlsBtn');
const controlsLegend = document.getElementById('controlsLegend');
let expandedFallback = false;
let enteringFullscreen = false;
let lockedOrientation = false;
let orientationAttempted = false;
let noticeTimer = 0;
let fullscreenGeneration = 0;

const activeFullscreen = () => document.fullscreenElement || document.webkitFullscreenElement || document.webkitCurrentFullScreenElement || null;
const isFullscreen = () => !!activeFullscreen() || expandedFallback;

function isPhoneDevice() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPod/i.test(ua)) return true;
  if (/Android/i.test(ua) && /Mobile/i.test(ua)) return true;
  return navigator.maxTouchPoints > 0 && window.matchMedia('(pointer: coarse)').matches &&
    Math.min(screen.width, screen.height) <= 600;
}
function showFullscreenNotice(message) {
  clearTimeout(noticeTimer);
  fullscreenNotice.textContent = message;
  fullscreenNotice.hidden = false;
  noticeTimer = setTimeout(() => { fullscreenNotice.hidden = true; }, 3500);
}
function releaseOrientation() {
  orientationAttempted = false;
  if (!lockedOrientation) return;
  lockedOrientation = false;
  try {
    if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
    else if (screen.unlockOrientation) screen.unlockOrientation();
    else if (screen.webkitUnlockOrientation) screen.webkitUnlockOrientation();
  } catch (_) {}
}
function syncFullscreen() {
  const on = isFullscreen();
  document.body.classList.toggle('is-fullscreen', on);
  fullscreenBtn.setAttribute('aria-pressed', String(on));
  const label = on ? 'Exit fullscreen' : 'Enter fullscreen';
  fullscreenBtn.setAttribute('aria-label', label);
  fullscreenBtn.title = label + (on ? ' (Esc / F)' : ' (F)');
  if (!on) releaseOrientation();
  settleLayout();
}
async function lockLandscape(generation) {
  if (!isPhoneDevice() || !activeFullscreen() || orientationAttempted) return;
  orientationAttempted = true;
  try {
    const orientation = screen.orientation;
    if (orientation && typeof orientation.lock === 'function') {
      await orientation.lock('landscape');
    } else {
      const legacy = screen.lockOrientation || screen.webkitLockOrientation;
      if (!legacy) return;
      legacy.call(screen, 'landscape');
    }
    lockedOrientation = true;
    if (!activeFullscreen() || generation !== fullscreenGeneration) releaseOrientation();
    settleLayout();
  } catch (_) {
    // Orientation locking is optional; fullscreen remains usable without it.
  }
}
function useExpandedFallback(unsupported) {
  expandedFallback = true;
  syncFullscreen();
  showFullscreenNotice(unsupported
    ? 'This browser does not support fullscreen. The game is filling the window.'
    : 'Fullscreen could not start. The game is filling the window.');
}
async function exitGameFullscreen() {
  fullscreenGeneration++;
  enteringFullscreen = false;
  expandedFallback = false;
  fullscreenNotice.hidden = true;
  releaseOrientation();
  try {
    if (activeFullscreen()) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      else if (document.webkitCancelFullScreen) document.webkitCancelFullScreen();
    }
  } catch (_) {
    showFullscreenNotice('Press Esc or use the browser controls to exit fullscreen.');
  }
  syncFullscreen();
}
async function toggleFullscreen() {
  if (isFullscreen() || enteringFullscreen) {
    await exitGameFullscreen();
    return;
  }
  const root = document.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen || root.webkitRequestFullScreen;
  if (!request) {
    useExpandedFallback(true);
    return;
  }
  const generation = ++fullscreenGeneration;
  enteringFullscreen = true;
  fullscreenNotice.hidden = true;
  try {
    const pending = root.requestFullscreen
      ? root.requestFullscreen({ navigationUI: 'hide' })
      : request.call(root);
    if (pending && typeof pending.then === 'function') await pending;
    if (generation !== fullscreenGeneration) {
      if (activeFullscreen()) await exitGameFullscreen();
      return;
    }
    enteringFullscreen = false;
    syncFullscreen();
    if (activeFullscreen()) void lockLandscape(generation);
  } catch (_) {
    if (generation === fullscreenGeneration) {
      enteringFullscreen = false;
      useExpandedFallback(false);
    }
  }
}
let lastNativeFullscreen = false;
function onFullscreenChange() {
  const native = !!activeFullscreen();
  if (native) {
    expandedFallback = false;
    enteringFullscreen = false;
  }
  const entered = native && !lastNativeFullscreen;
  lastNativeFullscreen = native;
  syncFullscreen();
  if (entered && !lockedOrientation) void lockLandscape(fullscreenGeneration);
}
document.addEventListener('fullscreenchange', onFullscreenChange);
document.addEventListener('webkitfullscreenchange', onFullscreenChange);
function onFullscreenError() {
  if (!activeFullscreen() && enteringFullscreen) {
    enteringFullscreen = false;
    useExpandedFallback(false);
  }
}
document.addEventListener('fullscreenerror', onFullscreenError);
document.addEventListener('webkitfullscreenerror', onFullscreenError);
fullscreenBtn.addEventListener('click', () => {
  void toggleFullscreen();
  fullscreenBtn.blur();
});

function setControlsOpen(open) {
  controlsLegend.hidden = !open;
  controlsBtn.setAttribute('aria-expanded', String(open));
}
controlsBtn.addEventListener('click', () => {
  setControlsOpen(controlsLegend.hidden);
  controlsBtn.blur();
});
document.addEventListener('pointerdown', (e) => {
  if (!controlsLegend.hidden && !e.target.closest('.controls')) setControlsOpen(false);
});

window.addEventListener('keydown', (e) => {
  const target = e.target;
  if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyF') {
    e.preventDefault();
    if (!e.repeat) void toggleFullscreen();
  } else if (e.code === 'Escape') {
    setControlsOpen(false);
    if (isFullscreen() || enteringFullscreen) void exitGameFullscreen();
  }
});

// Keyboard bindings
const KEY_MAP = {
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  Space: 'jump',
  KeyJ: 'attack', KeyZ: 'attack',
  KeyK: 'special', KeyX: 'special',
  KeyL: 'shield', ShiftLeft: 'shield', ShiftRight: 'shield',
  KeyE: 'interact', KeyC: 'interact',
};

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyR') { game.reset(); return; }
  if (e.code === 'KeyW' || e.code === 'ArrowUp') {
    game.keys.up = true;
    game.keys.jump = true;
    e.preventDefault();
    return;
  }
  const act = KEY_MAP[e.code];
  if (act) { game.keys[act] = true; e.preventDefault(); }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') {
    game.keys.up = false;
    game.keys.jump = false;
    return;
  }
  const act = KEY_MAP[e.code];
  if (act) game.keys[act] = false;
});

const restartBtn = document.getElementById('restartBtn');
const soundBtn = document.getElementById('soundBtn');

restartBtn.addEventListener('click', () => { game.reset(); restartBtn.blur(); });
soundBtn.addEventListener('click', () => {
  const next = !isSoundEnabled();
  setSoundEnabled(next);
  soundBtn.setAttribute('aria-pressed', String(next));
  soundBtn.textContent = next ? 'Sound on' : 'Sound off';
  soundBtn.blur();
});

// Touch controls
document.querySelectorAll('[data-key]').forEach((btn) => {
  const k = btn.getAttribute('data-key');
  const setKey = (val) => {
    if (k === 'up') { game.keys.up = val; game.keys.jump = val; }
    else game.keys[k] = val;
    btn.classList.toggle('active', val);
  };
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); btn.setPointerCapture(e.pointerId); setKey(true); });
  btn.addEventListener('pointerup', (e) => { e.preventDefault(); setKey(false); });
  btn.addEventListener('pointercancel', () => setKey(false));
});

function clearInput() {
  for (const k of Object.keys(game.keys)) game.keys[k] = false;
  document.querySelectorAll('[data-key]').forEach(btn => btn.classList.remove('active'));
}
window.addEventListener('blur', clearInput);
window.addEventListener('orientationchange', clearInput);
document.addEventListener('fullscreenchange', clearInput);
document.addEventListener('webkitfullscreenchange', clearInput);
