import { createVolume, BAYER4, clamp, packRgba } from '../vendor/ply2d/index.js?v=15';

export { BAYER4, clamp, packRgba };
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const mixColor = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export function hex(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
};

export const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export function mm(a, b) {
  const o = new Array(9);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    }
  }
  return o;
}
export const mv = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
export const rx = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
export const ry = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
export const rz = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
export const orient = (yaw = 0, lean = 0, bend = 0) => mm(rz(yaw), mm(ry(lean), rx(-bend)));

export const sdf = {
  box(x, y, z, cx, cy, cz, bx, by, bz) {
    const dx = Math.abs(x - cx) - bx;
    const dy = Math.abs(y - cy) - by;
    const dz = Math.abs(z - cz) - bz;
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dy, dz), 0);
  },
  rbox(x, y, z, cx, cy, cz, bx, by, bz, r = 0.6) {
    return sdf.box(x, y, z, cx, cy, cz, Math.max(0.05, bx - r), Math.max(0.05, by - r), Math.max(0.05, bz - r)) - r;
  },
  ell(x, y, z, cx, cy, cz, a, b, c) {
    const X = (x - cx) / a, Y = (y - cy) / b, Z = (z - cz) / c;
    const k0 = Math.sqrt(X * X + Y * Y + Z * Z);
    if (k0 < 1e-6) return -Math.min(a, b, c);
    const k1 = Math.sqrt((X * X) / (a * a) + (Y * Y) / (b * b) + (Z * Z) / (c * c));
    return (k0 * (k0 - 1)) / k1;
  },
  cap(x, y, z, a, b, r1, r2 = r1) {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
    const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1), 0, 1);
    return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - lerp(r1, r2, t);
  },
  union(a, b, k = 0) {
    if (k <= 0) return Math.min(a, b);
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  },
  sub(a, b) {
    return Math.max(a, -b);
  },
};

export const VOX_RES = 1.0;

export function sculpt(name, min, max, field, paint, res = VOX_RES) {
  const w = Math.ceil((max[0] - min[0]) * res) + 1;
  const l = Math.ceil((max[1] - min[1]) * res) + 1;
  const h = Math.ceil((max[2] - min[2]) * res) + 1;
  const vol = createVolume(w, l, h);
  for (let k = 0; k < h; k++) {
    for (let j = 0; j < l; j++) {
      for (let i = 0; i < w; i++) {
        const x = i / res + min[0];
        const y = j / res + min[1];
        const z = k / res + min[2];
        if (field(x, y, z) <= 0) {
          let c = paint(x, y, z);
          let e = false;
          let mat = 0;
          if (!Array.isArray(c)) {
            e = !!c.e;
            mat = c.mat || 0;
            c = c.c;
          }
          const q = [
            clamp(Math.round(c[0] / 4) * 4, 0, 255),
            clamp(Math.round(c[1] / 4) * 4, 0, 255),
            clamp(Math.round(c[2] / 4) * 4, 0, 255),
          ];
          vol.set(i, j, k, q, mat, e);
        }
      }
    }
  }
  const pivot = [-min[0] * res, -min[1] * res, -min[2] * res];
  return { name, vol: vol.build({ normals: true, name, pivot }), pivot };
}
