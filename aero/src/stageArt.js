// Aero Atrium, Deck 07 — Frutiger Aero pixel-art stage (480x270)
// Adapted & completed from spark0's stageArt draft.

export const STAGE_GEOM = {
  W: 480,
  H: 270,
  mainDeck: { x: 84, y: 204, w: 312, h: 18 },
  platforms: [
    { x: 46, y: 152, w: 88, h: 8 },   // left
    { x: 346, y: 152, w: 88, h: 8 },  // right
    { x: 194, y: 56, w: 92, h: 8 },   // top-center (above bay)
  ],
  gantry: { x: 144, y: 126, w: 192, h: 8 },
  ladders: [
    { x: 154, y: 126, w: 10, h: 78 }, // left ladder (gantry to mainDeck)
    { x: 316, y: 126, w: 10, h: 78 }, // right ladder
  ],
  bay: { x: 240, y: 126, r: 24 },
  blastZones: { left: -64, right: 544, top: -72, bottom: 332 },
};

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map(row => row.map(v => (v + 0.5) / 16));

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const hexRgb = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

function renderStaticBackdrop() {
  const { W, H } = STAGE_GEOM;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(W, H);
  const d = img.data;

  const top = hexRgb('#5EC9F0');
  const mid = hexRgb('#8EE0F9');
  const bot = hexRgb('#BDEBFB');
  const low = hexRgb('#D8F7F2');

  for (let y = 0; y < H; y++) {
    const t = clamp(y / 210, 0, 1);
    const row = BAYER4[y & 3];
    for (let x = 0; x < W; x++) {
      const thr = row[x & 3];
      const steps = 8;
      const q = clamp(Math.floor(t * steps + thr) / steps, 0, 1);
      let c;
      if (q < 0.45) c = [lerp(top[0], mid[0], q / 0.45), lerp(top[1], mid[1], q / 0.45), lerp(top[2], mid[2], q / 0.45)];
      else if (q < 0.85) c = [lerp(mid[0], bot[0], (q - 0.45) / 0.4), lerp(mid[1], bot[1], (q - 0.45) / 0.4), lerp(mid[2], bot[2], (q - 0.45) / 0.4)];
      else c = [lerp(bot[0], low[0], (q - 0.85) / 0.15), lerp(bot[1], low[1], (q - 0.85) / 0.15), lerp(bot[2], low[2], (q - 0.85) / 0.15)];
      const idx = (y * W + x) * 4;
      d[idx] = c[0] | 0;
      d[idx + 1] = c[1] | 0;
      d[idx + 2] = c[2] | 0;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Soft Frutiger Aero sun-flare & diagonal glass rays
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.arc(385, 34, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.arc(385, 34, 22, 0, Math.PI * 2);
  ctx.fill();

  // Diagonal light shafts through the conservatory dome
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  for (const [rx, rw] of [[75, 34], [190, 48], [320, 40]]) {
    ctx.beginPath();
    ctx.moveTo(rx, 0);
    ctx.lineTo(rx + rw, 0);
    ctx.lineTo(rx + rw - 70, H);
    ctx.lineTo(rx - 70, H);
    ctx.closePath();
    ctx.fill();
  }

  // Soft clouds
  const clouds = [
    [68, 44, 28, 10], [108, 52, 20, 8], [260, 36, 36, 11], [312, 46, 22, 8], [428, 62, 26, 9],
  ];
  for (const [cx, cy, rx, ry] of clouds) {
    ctx.fillStyle = 'rgba(255,255,255,0.58)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.beginPath();
    ctx.ellipse(cx - 4, cy - 2, rx * 0.72, ry * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant Frutiger Aero white eco-towers & green terrace silhouettes
  const towers = [
    [18, 134, 26, 90], [52, 148, 22, 76], [398, 140, 28, 86], [434, 126, 30, 100],
  ];
  for (const [tx, ty, tw, th] of towers) {
    ctx.fillStyle = 'rgba(225,248,255,0.55)';
    ctx.fillRect(tx, ty, tw, th);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(tx, ty, 3, th);
    // aqua window bands
    ctx.fillStyle = 'rgba(94,201,240,0.45)';
    for (let wy = ty + 6; wy < ty + th - 10; wy += 9) {
      ctx.fillRect(tx + 5, wy, tw - 9, 4);
    }
  }

  // Glass Conservatory Dome Arches (iconic Frutiger Aero curved glass ribs)
  ctx.strokeStyle = 'rgba(255,255,255,0.68)';
  ctx.lineWidth = 3;
  for (const r of [248, 198, 146]) {
    ctx.beginPath();
    ctx.ellipse(240, 212, r, r * 0.84, 0, Math.PI, 0);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(130,225,245,0.48)';
  ctx.lineWidth = 1;
  for (const r of [245, 195, 143]) {
    ctx.beginPath();
    ctx.ellipse(240, 212, r, r * 0.84, 0, Math.PI, 0);
    ctx.stroke();
  }
  // Radial glass mullions
  for (let i = -3; i <= 3; i++) {
    const ang = -Math.PI / 2 + i * 0.34;
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(240 + Math.cos(ang) * 90, 212 + Math.sin(ang) * 76);
    ctx.lineTo(240 + Math.cos(ang) * 265, 212 + Math.sin(ang) * 222);
    ctx.stroke();
  }

  // Glossy Aqua Aquarium Wall frame (lower background)
  const aqX = 56, aqY = 148, aqW = 368, aqH = 88;
  ctx.fillStyle = 'rgba(28, 158, 198, 0.30)';
  ctx.fillRect(aqX, aqY, aqW, aqH);
  // Top specular reflection strip on aquarium glass
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.fillRect(aqX, aqY, aqW, 4);
  ctx.fillStyle = 'rgba(125,249,255,0.38)';
  ctx.fillRect(aqX, aqY + 4, aqW, 2);
  // Glass vertical seams
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  for (const sx of [aqX, aqX + 92, aqX + 184, aqX + 276, aqX + aqW - 2]) {
    ctx.fillRect(sx, aqY, 2, aqH);
  }

  // Lush fresh green planters on far left & right ledges
  for (const [px, pw] of [[14, 58], [408, 58]]) {
    ctx.fillStyle = '#e8f5f8';
    ctx.fillRect(px, 214, pw, 16);
    ctx.fillStyle = '#7df9ff';
    ctx.fillRect(px, 214, pw, 2);
    // Fresh Aero greens
    for (let x = px + 2; x < px + pw - 2; x += 5) {
      const h = 7 + ((x * 13) % 7);
      ctx.fillStyle = '#24a85a';
      ctx.fillRect(x, 214 - h, 4, h);
      ctx.fillStyle = '#7ef29d';
      ctx.fillRect(x, 214 - h, 2, Math.max(2, h - 3));
    }
  }
  ctx.restore();
  return cv;
}

export function createStageArt() {
  const staticBg = renderStaticBackdrop();

  // Animated tropical fish inside the aquarium wall
  const fish = [
    { x: 96,  y: 170, vx: 11,  col: '#ff7b29', stripe: '#ffffff', dir: 1,  sz: 5 }, // clownfish
    { x: 210, y: 184, vx: -14, col: '#2266ee', stripe: '#ffdd33', dir: -1, sz: 6 }, // blue tang
    { x: 315, y: 168, vx: 9,   col: '#ff5277', stripe: '#99f6ff', dir: 1,  sz: 4 }, // neon tetra
    { x: 350, y: 192, vx: -10, col: '#ffb82e', stripe: '#ffffff', dir: -1, sz: 5 }, // yellow tang
    { x: 148, y: 196, vx: 13,  col: '#32e6c8', stripe: '#ffffff', dir: 1,  sz: 4 }, // aqua chromis
    { x: 268, y: 176, vx: -8,  col: '#ff6a33', stripe: '#fff2cc', dir: -1, sz: 5 }, // clownfish 2
  ];

  // Floating Frutiger Aero glossy bubbles
  const bubbles = Array.from({ length: 18 }, (_, i) => ({
    x: 24 + ((i * 53) % 432),
    y: (i * 37) % 250,
    r: 2 + (i % 4),
    vy: 9 + (i % 5) * 3.2,
    phase: i * 1.1,
  }));

  function drawBackdrop(ctx, time) {
    ctx.drawImage(staticBg, 0, 0);

    // Swaying aquatic kelp inside aquarium wall
    for (const kx of [74, 132, 188, 294, 362, 404]) {
      const sway = Math.sin(time * 1.8 + kx * 0.05) * 2.5;
      ctx.fillStyle = 'rgba(40, 198, 126, 0.52)';
      for (let s = 0; s < 6; s++) {
        ctx.fillRect(Math.round(kx + sway * (s / 6)), 230 - s * 6, 3, 6);
      }
      ctx.fillStyle = 'rgba(134, 244, 178, 0.55)';
      ctx.fillRect(Math.round(kx + sway), 196, 2, 10);
    }

    // Tropical fish swimming smoothly
    for (const f of fish) {
      const fx = 66 + (((f.x + f.vx * time - 66) % 348) + 348) % 348;
      const fy = Math.round(f.y + Math.sin(time * 2.6 + f.x) * 2.5);
      const ix = Math.round(fx);
      const dir = f.vx >= 0 ? 1 : -1;
      ctx.fillStyle = f.col;
      ctx.fillRect(ix - 3, fy - 2, f.sz + 1, 4);
      // Tail
      ctx.fillRect(ix - dir * (f.sz - 1) - (dir > 0 ? 2 : -1), fy - 3, 2, 6);
      // Stripe
      ctx.fillStyle = f.stripe;
      ctx.fillRect(ix, fy - 2, 1, 4);
      // Tiny eye
      ctx.fillStyle = '#122030';
      ctx.fillRect(ix + (dir > 0 ? f.sz - 3 : -2), fy - 1, 1, 1);
    }

    // Iridescent Frutiger Aero rising bubbles
    for (const b of bubbles) {
      const by = 264 - (((b.y + b.vy * time) % 274) + 274) % 274;
      const bx = b.x + Math.sin(time * 1.4 + b.phase) * 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.68)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(Math.round(bx) + 0.5, Math.round(by) + 0.5, b.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(180,248,255,0.22)';
      ctx.fill();
      // Specular glint pixel
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(bx - b.r * 0.45), Math.round(by - b.r * 0.45), 1, 1);
    }
  }

  function drawGantry(ctx, time, bayState, spareCanvas) {
    const { gantry, ladders, bay } = STAGE_GEOM;

    ctx.save();
    // Subtle atmospheric veil behind gantry for depth separation
    ctx.fillStyle = 'rgba(220, 245, 255, 0.14)';
    ctx.fillRect(gantry.x - 10, gantry.y - 64, gantry.w + 20, 76);

    // Ladders connecting Main Deck up to Gantry
    for (const l of ladders) {
      ctx.fillStyle = '#6f8ea0';
      ctx.fillRect(l.x, l.y, 2, l.h);
      ctx.fillRect(l.x + l.w - 2, l.y, 2, l.h);
      ctx.fillStyle = '#d4f3fa';
      ctx.fillRect(l.x, l.y, 1, l.h);
      ctx.fillRect(l.x + l.w - 2, l.y, 1, l.h);
      for (let ry = l.y + 5; ry < l.y + l.h - 2; ry += 7) {
        ctx.fillStyle = '#84a8bc';
        ctx.fillRect(l.x + 2, ry, l.w - 4, 2);
        ctx.fillStyle = '#e8fbff';
        ctx.fillRect(l.x + 2, ry, l.w - 4, 1);
      }
    }

    // Background Gantry Catwalk (desaturated glass-and-chrome aero rail)
    ctx.fillStyle = '#b9d4df';
    ctx.fillRect(gantry.x, gantry.y, gantry.w, gantry.h);
    ctx.fillStyle = '#eaf8fc';
    ctx.fillRect(gantry.x, gantry.y, gantry.w, 2);
    ctx.fillStyle = '#6a8fa2';
    ctx.fillRect(gantry.x, gantry.y + gantry.h - 2, gantry.w, 2);
    // Safety handrail posts
    ctx.fillStyle = 'rgba(235, 250, 255, 0.65)';
    ctx.fillRect(gantry.x, gantry.y - 10, gantry.w, 1);
    for (let rx = gantry.x; rx <= gantry.x + gantry.w; rx += 24) {
      ctx.fillRect(rx, gantry.y - 10, 1, 10);
    }

    // Spare Mech Bay: Glass Refill Tank behind the socket
    const tankX = bay.x - 24;
    const tankY = bay.y - 58;
    const tankW = 48;
    const tankH = 56;
    ctx.fillStyle = 'rgba(25, 58, 76, 0.34)';
    ctx.fillRect(tankX, tankY, tankW, tankH);

    // Liquid refill gauge when on cooldown (or full glow when ready)
    const fill = bayState.state === 'ready' ? 1 : clamp(bayState.refillProgress, 0, 1);
    const liqH = Math.round((tankH - 4) * fill);
    if (liqH > 0) {
      ctx.fillStyle = bayState.state === 'ready'
        ? 'rgba(72, 238, 224, 0.22)'
        : 'rgba(56, 208, 240, 0.42)';
      ctx.fillRect(tankX + 2, tankY + tankH - 2 - liqH, tankW - 4, liqH);
      // Bright meniscus line
      ctx.fillStyle = '#9efeff';
      ctx.fillRect(tankX + 2, tankY + tankH - 2 - liqH, tankW - 4, 2);
    }
    // Glass cylinder specular edges
    ctx.strokeStyle = 'rgba(235, 252, 255, 0.72)';
    ctx.lineWidth = 1;
    ctx.strokeRect(tankX + 0.5, tankY + 0.5, tankW - 1, tankH - 1);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(tankX + 4, tankY + 2, 4, tankH - 4);

    // Socket Ring on gantry floor
    const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);
    ctx.fillStyle = bayState.state === 'ready'
      ? `rgba(72, 248, 232, ${(0.35 + 0.25 * pulse).toFixed(2)})`
      : 'rgba(130, 165, 180, 0.28)';
    ctx.fillRect(bay.x - bay.r, bay.y - 2, bay.r * 2, 4);

    // Hibernating Spare Mech rendered at ~0.85 scale inside the bay when ready
    if (bayState.state === 'ready' && spareCanvas) {
      ctx.save();
      ctx.globalAlpha = 0.92;
      const sw = Math.round(spareCanvas.width * 0.85);
      const sh = Math.round(spareCanvas.height * 0.85);
      ctx.drawImage(
        spareCanvas,
        Math.round(bay.x - sw / 2),
        Math.round(bay.y - sh + 12),
        sw,
        sh
      );
      // Subtle atmospheric desaturation tint on gantry layer
      ctx.fillStyle = 'rgba(180, 224, 240, 0.16)';
      ctx.fillRect(tankX + 2, tankY + 2, tankW - 4, tankH - 4);
      ctx.restore();
    }

    // "HIBERNATE" / "REFILLING" stencil label
    ctx.font = 'bold 6px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = bayState.state === 'ready' ? '#123846' : '#325060';
    ctx.fillRect(bay.x - 24, tankY - 10, 48, 9);
    ctx.fillStyle = bayState.state === 'ready' ? '#7df9ff' : '#c6e6f2';
    const label = bayState.state === 'ready'
      ? 'HIBERNATE'
      : `REFILL ${Math.round(fill * 100)}%`;
    ctx.fillText(label, bay.x, tankY - 3);

    // Hold-E Radial Progress Ring when a pilot is commandeering!
    if (bayState.holdProgress > 0) {
      const cx = bay.x;
      const cy = bay.y - 24;
      const r = 16;
      ctx.strokeStyle = 'rgba(20, 32, 44, 0.72)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#38f8e8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(bayState.holdProgress, 0, 1));
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 7px monospace';
      ctx.fillText('WAKE [E]', cx, cy + 3);
    } else if (bayState.state === 'ready') {
      // Subtle prompt if ready
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = 'bold 6px monospace';
      ctx.fillText('HOLD E', bay.x, bay.y + 15);
    }

    ctx.restore();
  }

  function drawForeground(ctx, time, wrecks = []) {
    const { mainDeck, platforms } = STAGE_GEOM;

    // 3 Drop-through Platforms (glossy white plastic + aqua specular rim)
    for (const p of platforms) {
      // Soft under-glow shadow
      ctx.fillStyle = 'rgba(24, 96, 128, 0.24)';
      ctx.fillRect(p.x + 2, p.y + p.h, p.w - 4, 3);
      // White glossy plastic body
      ctx.fillStyle = '#f6fcff';
      ctx.fillRect(p.x, p.y, p.w, p.h);
      // Top pure specular highlight
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(p.x + 1, p.y, p.w - 2, 2);
      // Aqua rim glow (#7DF9FF)
      ctx.fillStyle = '#7df9ff';
      ctx.fillRect(p.x, p.y + 2, p.w, 2);
      // Cool shaded underside
      ctx.fillStyle = '#b4d6e6';
      ctx.fillRect(p.x + 1, p.y + p.h - 2, p.w - 2, 2);
      // Crisp ink outline
      ctx.strokeStyle = '#1d3244';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x + 0.5, p.y + 0.5, p.w - 1, p.h - 1);
    }

    // Main Deck: "AERO ATRIUM · DECK 07"
    const d = mainDeck;
    // Underside structural truss
    ctx.fillStyle = '#335266';
    ctx.fillRect(d.x + 16, d.y + d.h, d.w - 32, 10);
    ctx.fillStyle = '#4e7890';
    for (let tx = d.x + 26; tx < d.x + d.w - 26; tx += 36) {
      ctx.fillRect(tx, d.y + d.h, 10, 10);
    }

    // Main glossy white plastic deck
    ctx.fillStyle = '#f4fbff';
    ctx.fillRect(d.x, d.y, d.w, d.h);
    // Top specular band + aqua LED rim
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(d.x + 2, d.y + 1, d.w - 4, 3);
    ctx.fillStyle = '#7df9ff';
    ctx.fillRect(d.x + 1, d.y + 4, d.w - 2, 2);
    // Lower bevel
    ctx.fillStyle = '#c0dce8';
    ctx.fillRect(d.x + 1, d.y + d.h - 5, d.w - 2, 4);
    // Fresh green planter strips inset at deck corners
    for (const gx of [d.x + 10, d.x + d.w - 34]) {
      ctx.fillStyle = '#2dc66d';
      ctx.fillRect(gx, d.y + 8, 24, 5);
      ctx.fillStyle = '#8ef5aa';
      ctx.fillRect(gx + 1, d.y + 8, 22, 2);
    }
    // Crisp "DECK 07" stencil
    ctx.fillStyle = '#2c4c60';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('AERO ATRIUM · DECK 07', d.x + d.w / 2, d.y + 14);

    // Outer crisp border
    ctx.strokeStyle = '#182b3a';
    ctx.lineWidth = 1;
    ctx.strokeRect(d.x + 0.5, d.y + 0.5, d.w - 1, d.h - 1);

    // Destroyed Mech Wrecks (set dressing on the deck!)
    for (const w of wrecks) {
      ctx.save();
      ctx.translate(Math.round(w.x), Math.round(w.y));
      // Charred armor chunk + broken V-fin/pod
      ctx.fillStyle = '#2a3240';
      ctx.fillRect(-10, -7, 20, 7);
      ctx.fillStyle = w.color || '#c8d6e0';
      ctx.fillRect(-8, -9, 13, 5);
      ctx.fillStyle = '#e04828';
      ctx.fillRect(-2, -10, 4, 3);
      ctx.strokeStyle = '#161b26';
      ctx.strokeRect(-10.5, -7.5, 21, 8);
      // Rising smoke puffs
      const s = (time * 18 + w.seed) % 16;
      ctx.fillStyle = `rgba(80, 95, 110, ${(0.5 - s / 36).toFixed(2)})`;
      ctx.fillRect(-3 + Math.round(Math.sin(time * 3 + w.seed) * 3), Math.round(-11 - s), 4, 4);
      ctx.restore();
    }
  }

  return { drawBackdrop, drawGantry, drawForeground };
}
