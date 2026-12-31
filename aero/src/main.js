import { createGame3D } from './game3d.js?v=15';
import { setSoundEnabled, isSoundEnabled } from './sfx.js?v=15';

const canvas3d = document.getElementById('stage3d');
const hudCanvas = document.getElementById('hud2d');
const frame = document.getElementById('stageFrame');

const game = createGame3D(canvas3d, hudCanvas);

function fitStage() {
  const maxW = Math.max(280, frame.clientWidth - 12);
  const maxH = Math.max(160, window.innerHeight - 175);
  const w = Math.min(maxW, Math.floor((maxH * 16) / 9), 960);
  const h = Math.floor((w * 9) / 16);
  const wrap = document.getElementById('canvasStack');
  wrap.style.width = w + 'px';
  wrap.style.height = h + 'px';
  game.resize(w, h);
}
window.addEventListener('resize', fitStage);
fitStage();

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
