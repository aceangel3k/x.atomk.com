import { createStage, drawVolumeInverse, makeLight, packRgba } from '../vendor/ply2d/index.js?v=19';
import { clamp, lerp, I, mm, mv, rz, V } from './math.js?v=19';

const EDGES = [];
for (let a = 0; a < 8; a++) for (let b = 1; b <= 4; b *= 2) if (!(a & b)) EDGES.push([a, a | b]);

const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// Creates an offscreen ply2d sprite-stack renderer for a single mech.
// Supports both live fast solid sprite-stack rendering and Senna-style slice-explode planes!
export function createMechRenderer(w = 96, h = 116) {
  const stage = createStage(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const out = new Uint32Array(img.data.buffer);
  const originX = Math.round(w * 0.5);
  const originY = Math.round(h - 14);

  function render(parts, instances, opts = {}) {
    const yaw = opts.yaw ?? 0.55;
    const sliceT = clamp(opts.sliceT || 0, 0, 1);
    const scale = opts.scale ?? 1.0;
    const squash = lerp(0.24, 0.44, sliceT);
    const lift = Math.sqrt(1 - squash * squash);
    const C = rz(yaw);
    const light = makeLight([-0.46, 0.65, 0.66], squash, { ambient: 1, emissiveBoost: 1 });

    stage.clear(0);

    if (sliceT <= 0.015) {
      // Standard crisp ply2d sprite-stack pass
      let id = 0;
      for (const ins of instances) {
        const part = parts[ins.name];
        if (!part) continue;
        id++;
        const M = mm(C, ins.M || I);
        const p = V.mul(mv(C, ins.p), scale);
        const off = mv(M, part.pivot);
        const shade = (r, g, b, nx, ny, nz, mat, emi) => {
          if (emi) return packRgba(r, g, b);
          const ndl = nx * light.lx + ny * light.ly + nz * light.lz;
          // Crisp anime-mecha 3-band cel shading with cool aqua-slate shadow & bright rim
          const band = ndl > 0.36 ? 1.14 : ndl > -0.18 ? 0.96 : 0.72;
          const cool = ndl <= -0.18 ? 14 : 0;
          return packRgba(
            clamp(Math.round(r * band), 0, 255),
            clamp(Math.round(g * band + cool * 0.4), 0, 255),
            clamp(Math.round(b * band + cool), 0, 255)
          );
        };
        drawVolumeInverse(stage, part.vol, {
          M,
          bx: p[0] - off[0],
          by: p[1] - off[1],
          bz: p[2] - off[2],
          partId: id,
        }, { originX, originY, squash, lift, light, shadeFn: shade });
      }
    } else {
      // Senna-style horizontal slice-explode pass! Cuts the whole mech into separated ply2d planes.
      const { buf32, zBuf, idBuf } = stage;
      const step = 3.2;
      const expansion = 0.78;
      let id = 0;
      for (const ins of instances) {
        const part = parts[ins.name];
        if (!part) continue;
        id++;
        const vol = part.vol;
        const { w: vw, l: vl, h: vh, strideZ, voxId, vPal, vNorm, vMeta, palRgb } = vol;
        const M = mm(C, ins.M || I);
        const p = V.mul(mv(C, ins.p), scale);
        const off = mv(M, part.pivot);
        const bx = p[0] - off[0], by = p[1] - off[1], bz = p[2] - off[2];
        const corners = [];
        for (let c = 0; c < 8; c++) {
          const q = mv(M, [(c & 1) ? vw - 0.5 : -0.5, (c & 2) ? vl - 0.5 : -0.5, (c & 4) ? vh - 0.5 : -0.5]);
          corners.push([bx + q[0], by + q[1], bz + q[2]]);
        }
        let zmin = Infinity, zmax = -Infinity;
        for (const c of corners) { if (c[2] < zmin) zmin = c[2]; if (c[2] > zmax) zmax = c[2]; }
        const first = Math.floor(zmin / step), last = Math.ceil(zmax / step);
        const lx = M[0] * light.lx + M[3] * light.ly + M[6] * light.lz;
        const ly = M[1] * light.lx + M[4] * light.ly + M[7] * light.lz;
        const lz = M[2] * light.lx + M[5] * light.ly + M[8] * light.lz;

        for (let k = first; k <= last; k++) {
          const worldZ = k * step;
          const hFrac = clamp(worldZ / 56, 0, 1);
          const lag = 0.34;
          const lp = lerp(sliceT, smooth((sliceT - lag * hFrac) / (1 - lag)), 0.72);
          const expZ = worldZ * (1 + expansion * lp);

          let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
          for (let e = 0; e < 12; e++) {
            const a = corners[EDGES[e][0]], b = corners[EDGES[e][1]];
            const da = a[2] - worldZ, db = b[2] - worldZ;
            if ((da > 0 && db > 0) || (da < 0 && db < 0)) continue;
            if (Math.abs(a[2] - b[2]) < 1e-6) {
              if (a[0] < x0) x0 = a[0]; if (a[0] > x1) x1 = a[0];
              if (a[1] < y0) y0 = a[1]; if (a[1] > y1) y1 = a[1];
            } else {
              const f = da / (a[2] - b[2]);
              const ix = a[0] + (b[0] - a[0]) * f;
              const iy = a[1] + (b[1] - a[1]) * f;
              if (ix < x0) x0 = ix; if (ix > x1) x1 = ix;
              if (iy < y0) y0 = iy; if (iy > y1) y1 = iy;
            }
          }
          if (x0 > x1) continue;
          const minX = Math.max(1, Math.floor(originX + x0));
          const maxX = Math.min(w - 2, Math.ceil(originX + x1));
          const screenY = originY - expZ * lift;
          const minY = Math.max(1, Math.floor(screenY + y0 * squash));
          const maxY = Math.min(h - 2, Math.ceil(screenY + y1 * squash));
          if (minX > maxX || minY > maxY) continue;

          const sid = ((id & 31) << 10) | ((k + 32) & 1023);
          const dz = worldZ - bz;
          const baseX = M[6] * dz - M[0] * bx - M[3] * by;
          const baseY = M[7] * dz - M[1] * bx - M[4] * by;
          const baseZ = M[8] * dz - M[2] * bx - M[5] * by;

          for (let sy = minY; sy <= maxY; sy++) {
            const y = (sy - screenY) / squash;
            const row = sy * w;
            const depth = y * light.cosE + expZ * light.sinE;
            const xStart = minX - originX;
            let a = baseX + M[3] * y + M[0] * xStart;
            let b = baseY + M[4] * y + M[1] * xStart;
            let c = baseZ + M[5] * y + M[2] * xStart;
            for (let sx = minX; sx <= maxX; sx++, a += M[0], b += M[1], c += M[2]) {
              const vx = Math.round(a), vy = Math.round(b), vz = Math.round(c);
              if (vx >= 0 && vx < vw && vy >= 0 && vy < vl && vz >= 0 && vz < vh) {
                const vid = voxId[vz * strideZ + vy * vw + vx];
                if (vid !== 0) {
                  const px = row + sx;
                  if (depth > zBuf[px]) {
                    zBuf[px] = depth;
                    idBuf[px] = sid;
                    const p3 = vPal[vid] * 3;
                    const r = palRgb[p3], g = palRgb[p3 + 1], bl = palRgb[p3 + 2];
                    const isEmi = vMeta ? (vMeta[vid] & 4) !== 0 : false;
                    if (isEmi) {
                      buf32[px] = packRgba(r, g, bl);
                    } else {
                      const n3 = vid * 3;
                      const ndl = (vNorm[n3] * lx + vNorm[n3 + 1] * ly + vNorm[n3 + 2] * lz) / 127;
                      const band = ndl > 0.32 ? 1.12 : ndl > -0.2 ? 0.96 : 0.74;
                      buf32[px] = packRgba(
                        clamp(Math.round(r * band), 0, 255),
                        clamp(Math.round(g * band), 0, 255),
                        clamp(Math.round(bl * band + (ndl <= -0.2 ? 12 : 0)), 0, 255)
                      );
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    // Crisp manga-ink outer contour + internal panel-line depth separation
    const src = stage.buf32;
    const zb = stage.zBuf;
    const ids = stage.idBuf;
    out.set(src);
    const ink = packRgba(20, 26, 36);
    const flash = opts.flash ? packRgba(255, 255, 255) : 0;

    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        const c = src[i];
        if ((c >>> 24) === 0) {
          if ((src[i - 1] >>> 24) || (src[i + 1] >>> 24) || (src[i - w] >>> 24) || (src[i + w] >>> 24)) {
            out[i] = ink;
          }
        } else if (flash) {
          out[i] = flash;
        } else if (zb[i] > -1e8) {
          let diff = 0;
          const myId = ids[i];
          if ((src[i - 1] >>> 24) && ids[i - 1] !== myId) diff = Math.max(diff, zb[i - 1] - zb[i]);
          if ((src[i + 1] >>> 24) && ids[i + 1] !== myId) diff = Math.max(diff, zb[i + 1] - zb[i]);
          if ((src[i - w] >>> 24) && ids[i - w] !== myId) diff = Math.max(diff, zb[i - w] - zb[i]);
          if ((src[i + w] >>> 24) && ids[i + w] !== myId) diff = Math.max(diff, zb[i + w] - zb[i]);
          if (diff > 2.2) {
            const a = diff > 5.0 ? 0.42 : 0.24;
            out[i] = packRgba(
              Math.round((c & 255) * (1 - a) + 22 * a),
              Math.round(((c >>> 8) & 255) * (1 - a) + 28 * a),
              Math.round(((c >>> 16) & 255) * (1 - a) + 38 * a)
            );
          }
        }
      }
    }

    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  return { render, canvas, w, h, originX, originY };
}
