// Tiny optional WebAudio synth (OFF by default, toggled via Sound button)
let audioCtx = null;
let enabled = false;

export function setSoundEnabled(on) {
  enabled = !!on;
  if (enabled && !audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === 'suspended' && enabled) {
    audioCtx.resume().catch(() => {});
  }
  if (enabled) tone(660, 990, 0.12, 'triangle', 0.16);
}

export function isSoundEnabled() {
  return enabled;
}

function tone(freq, endFreq, dur, type = 'square', gain = 0.12) {
  if (!enabled || !audioCtx) return;
  try {
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + dur);
  } catch {}
}

export const sfx = {
  hit() { tone(240, 75, 0.09, 'sawtooth', 0.09); },
  smash() { tone(190, 42, 0.22, 'sawtooth', 0.14); },
  missile() { tone(520, 260, 0.12, 'triangle', 0.07); },
  pop() { tone(160, 520, 0.18, 'sine', 0.12); },
  scuff() { tone(360, 120, 0.11, 'square', 0.09); },
  splat() { tone(200, 45, 0.26, 'sawtooth', 0.13); },
  cutIn() { tone(440, 880, 0.26, 'triangle', 0.12); },
  dropIn() { tone(140, 38, 0.30, 'sawtooth', 0.15); },
  jump() { tone(260, 460, 0.08, 'sine', 0.05); },
  pickup() { tone(520, 980, 0.12, 'triangle', 0.08); },
  rail() { tone(980, 420, 0.07, 'square', 0.06); },
  rocket() { tone(180, 90, 0.16, 'sawtooth', 0.08); },
  boom() { tone(120, 36, 0.28, 'sawtooth', 0.14); },
  emp() { tone(740, 180, 0.22, 'square', 0.08); },
};
