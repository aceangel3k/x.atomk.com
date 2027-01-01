import * as THREE from '../vendor/three.module.js?v=17';

export const PILOT_FRAMES = [
  'idle0', 'idle1', 'idle2', 'idle3',
  'run0', 'run1', 'run2', 'run3', 'run4', 'run5',
  'jumpUp', 'jumpFall',
  'climb0', 'climb1', 'climb2', 'climb3',
  'poke0', 'poke1', 'poke2',
  'holdE0', 'holdE1',
  'hit', 'splat', 'pod',
];

const FRAME_INDEX = Object.fromEntries(PILOT_FRAMES.map((n, i) => [n, i]));
const FRAME_COUNT = PILOT_FRAMES.length;

export function createPilotSheets() {
  const loader = new THREE.TextureLoader();
  const make = (url) => {
    const tex = loader.load(url);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(1 / FRAME_COUNT, 0.5);
    tex.offset.set(0, 0.5); // row 0 (top) = facing Right ('R')
    return tex;
  };
  return {
    p1: make('./assets/pilot-p1.png?v=17'),
    p2: make('./assets/pilot-p2.png?v=17'),
  };
}

export function setPilotFrame(tex, dir, frameName) {
  const idx = FRAME_INDEX[frameName] ?? 0;
  tex.offset.set(idx / FRAME_COUNT, dir === 'R' ? 0.5 : 0.0);
}
