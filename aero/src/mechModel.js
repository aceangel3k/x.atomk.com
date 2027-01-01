import { clamp, lerp, hex, mixColor, V, I, mm, mv, rx, ry, rz, orient, sdf, sculpt } from './math.js?v=17';

// Original heroic mecha frame:
// - Xenogears: tall lean waist, long articulated greaves, angled wing-like shoulder fins
// - Gundam: sharp V-fin crest, recessed faceplate, glowing visor/eyes, chest intake vents, knee guards
// - MechWarrior: chunky shoulder missile pods with warhead tips, layered heavy armor plates, twin backpack verniers

export const PALETTES = {
  p1: {
    name: 'AERO-01',
    primary:      hex('#eef4f8'), // glossy ceramic aero white
    primaryShade: hex('#b9cad8'), // cool aero shadow
    secondary:    hex('#2364c8'), // heroic Gundam cobalt
    darkFrame:    hex('#242b38'), // gunmetal inner skeleton
    accent:       hex('#e04828'), // vermilion trim
    accentLite:   hex('#f5c842'), // gold V-fin / vents
    visor:        hex('#38f8e8'), // bright Frutiger aqua visor
    thruster:     hex('#58e8ff'), // cyan plasma burn
    missileTip:   hex('#ff5a36'), // warhead red-orange
    panelLine:    hex('#3b4a5e'),
  },
  p2: {
    name: 'VALKYR-02',
    primary:      hex('#343c4a'), // titanium charcoal
    primaryShade: hex('#212632'), // deep slate
    secondary:    hex('#c8382e'), // crimson armor plates
    darkFrame:    hex('#171a22'), // carbon frame
    accent:       hex('#f29c24'), // amber trim
    accentLite:   hex('#ffd458'), // gold V-fin
    visor:        hex('#ffcf38'), // predatory gold visor
    thruster:     hex('#ff7238'), // orange plasma burn
    missileTip:   hex('#50f0c8'), // mint warhead tips
    panelLine:    hex('#141820'),
  },
  spare: {
    name: 'SPARE-07',
    primary:      hex('#e2ecf2'), // pearl ceramic
    primaryShade: hex('#a5bac8'),
    secondary:    hex('#3c8aa8'), // aero teal-slate
    darkFrame:    hex('#2a3442'),
    accent:       hex('#48d8c8'), // aqua trim
    accentLite:   hex('#d0dce6'), // brushed silver V-fin
    visor:        hex('#1c2630'), // unlit dark visor in hibernate
    thruster:     hex('#3c5264'),
    missileTip:   hex('#688496'),
    panelLine:    hex('#4a5e70'),
  },
};

function groove(c, pal, cond) {
  return cond ? mixColor(c, pal.panelLine, 0.45) : c;
}

export function buildMechParts(pal, opts = {}) {
  const darkEyes = !!opts.darkEyes;
  const parts = {};

  // 1. PELVIS & SKIRT ARMOR (local origin at hip center)
  parts.pelvis = sculpt('pelvis', [-7.5, -5.5, -5], [7.5, 5.5, 5], (x, y, z) => {
    const core = sdf.rbox(x, y, z, 0, 0, 0, 4.8, 3.6, 3.4, 0.9);
    // Front Gundam-style crotch block + V-emblem
    const front = sdf.rbox(x, y, z, 0, 2.8, -0.5, 2.2, 1.8, 3.4, 0.6);
    // Angled side hip skirts (Xenogears/Gundam)
    const skirtL = sdf.rbox(x - 0.15 * z, y, z, -5.4, 0.2, -1.2, 1.5, 3.4, 3.2, 0.5);
    const skirtR = sdf.rbox(x + 0.15 * z, y, z,  5.4, 0.2, -1.2, 1.5, 3.4, 3.2, 0.5);
    return sdf.union(sdf.union(core, front, 0.5), Math.min(skirtL, skirtR), 0.4);
  }, (x, y, z) => {
    if (Math.abs(x) < 1.3 && y > 3.2 && z > -1.5 && z < 1.2) return pal.accentLite;
    if (Math.abs(x) < 2.1 && y > 2.2) return pal.accent;
    if (Math.abs(x) > 4.2) return groove(pal.primary, pal, Math.abs(z + 1.5) < 0.45);
    return z < -1.8 ? pal.darkFrame : pal.primaryShade;
  });

  // 2. TORSO + CHEST VENTS + TWIN BACKPACK THRUSTERS (origin at waist joint)
  parts.torso = sculpt('torso', [-9.5, -10.5, 0], [9.5, 7.5, 16.5], (x, y, z) => {
    // Lean tapered Xenogears waist
    const waist = sdf.rbox(x, y, z, 0, 0, 3.0, 3.6, 3.1, 3.6, 0.8);
    // Broad sculpted Gundam upper chest
    const chest = sdf.rbox(x, y, z, 0, 0.6, 10.2, 7.2, 4.8, 4.8, 1.2);
    // Sloped pectoral armor plates
    const pecL = sdf.rbox(x, y - 0.2 * (z - 10), z, -3.6, 3.6, 10.8, 3.1, 2.2, 3.0, 0.7);
    const pecR = sdf.rbox(x, y - 0.2 * (z - 10), z,  3.6, 3.6, 10.8, 3.1, 2.2, 3.0, 0.7);
    // Center cockpit hatch
    const cockpit = sdf.rbox(x, y, z, 0, 4.2, 10.0, 2.0, 2.0, 3.5, 0.5);
    // Collar guard
    const collar = sdf.rbox(x, y, z, 0, -0.3, 14.8, 4.4, 3.2, 1.4, 0.5);
    // MechWarrior / Gundam heavy backpack + twin angled vernier thrusters
    const pack = sdf.rbox(x, y, z, 0, -5.2, 10.6, 5.4, 2.6, 4.5, 0.9);
    const thrustL = sdf.cap(x, y, z, [-3.4, -7.2, 11.5], [-4.8, -9.2, 6.2], 2.0, 1.3);
    const thrustR = sdf.cap(x, y, z, [ 3.4, -7.2, 11.5], [ 4.8, -9.2, 6.2], 2.0, 1.3);
    // Twin dorsal wing-fins (Xenogears flair)
    const wingL = sdf.rbox(x + 0.35 * (z - 12), y, z, -5.6, -6.2, 14.2, 1.1, 2.4, 3.6, 0.4);
    const wingR = sdf.rbox(x - 0.35 * (z - 12), y, z,  5.6, -6.2, 14.2, 1.1, 2.4, 3.6, 0.4);

    let d = sdf.union(waist, chest, 1.1);
    d = sdf.union(d, Math.min(pecL, pecR), 0.6);
    d = sdf.union(d, cockpit, 0.5);
    d = sdf.union(d, collar, 0.4);
    d = sdf.union(d, pack, 0.6);
    d = sdf.union(d, Math.min(thrustL, thrustR), 0.5);
    d = sdf.union(d, Math.min(wingL, wingR), 0.4);
    return d;
  }, (x, y, z) => {
    // Glowing twin thruster nozzles
    if (y < -7.4 && z < 8.0 && Math.abs(x) > 2.8) {
      return darkEyes ? pal.darkFrame : { c: pal.thruster, e: true };
    }
    // Glowing aero core on chest
    if (Math.abs(x) < 1.3 && y > 4.9 && z > 10.6 && z < 12.6) {
      return darkEyes ? pal.darkFrame : { c: pal.visor, e: true };
    }
    // Chest intake vents (gold/accent)
    if (Math.abs(x) > 2.2 && Math.abs(x) < 5.4 && y > 4.4 && z > 8.6 && z < 10.8) {
      return (Math.round(z) % 2 === 0) ? pal.accentLite : pal.darkFrame;
    }
    // Cockpit red/accent hatch
    if (Math.abs(x) < 1.8 && y > 4.1 && z > 6.8 && z < 11.2) return pal.accent;
    // Backpack & waist dark frame
    if (y < -3.6) return groove(pal.darkFrame, pal, Math.abs(x) > 4.6 && z > 12.5);
    if (z < 5.8) return pal.darkFrame;
    // Collar white
    if (z > 13.8) return pal.primary;
    // Main chest secondary armor with panel seams
    return groove(pal.secondary, pal, Math.abs(Math.abs(x) - 3.6) < 0.35 || Math.abs(z - 12.2) < 0.35);
  });

  // 3. HEAD with GUNDAM V-FIN, CREST CAMERA, AND GLOWING VISOR
  function makeHead(isDark) {
    return sculpt(isDark ? 'headDark' : 'head', [-7.5, -5.5, 0], [7.5, 6.5, 11.5], (x, y, z) => {
      // Neck
      const neck = sdf.cap(x, y, z, [0, 0, 0], [0, 0, 2.2], 1.7, 1.5);
      // Helmet dome
      const helm = sdf.rbox(x, y, z, 0, -0.2, 5.2, 3.6, 3.8, 3.3, 1.3);
      // Cheek guards & sharp chin
      const chin = sdf.rbox(x, y, z, 0, 2.6, 2.8, 1.6, 1.4, 1.2, 0.4);
      // Central sensor crest
      const crest = sdf.rbox(x, y, z, 0, 0.3, 8.2, 1.1, 3.5, 1.4, 0.4);
      // Iconic V-fin sweeping outward & upward
      const vfinL = sdf.cap(x, y, z, [-0.5, 3.8, 6.5], [-6.6, 2.4, 10.2], 0.85, 0.45);
      const vfinR = sdf.cap(x, y, z, [ 0.5, 3.8, 6.5], [ 6.6, 2.4, 10.2], 0.85, 0.45);
      // Side ear antennae
      const earL = sdf.rbox(x, y, z, -3.7, -0.4, 5.4, 0.8, 1.6, 1.8, 0.3);
      const earR = sdf.rbox(x, y, z,  3.7, -0.4, 5.4, 0.8, 1.6, 1.8, 0.3);
      let d = sdf.union(neck, helm, 0.5);
      d = sdf.union(d, chin, 0.4);
      d = sdf.union(d, crest, 0.3);
      d = sdf.union(d, Math.min(vfinL, vfinR), 0.2);
      d = sdf.union(d, Math.min(earL, earR), 0.2);
      return d;
    }, (x, y, z) => {
      // V-fin center jewel + gold fins
      if (y > 2.2 && z > 6.2 && Math.abs(x) < 1.1 && y > 3.2) return pal.accent;
      if (z > 6.6 && Math.abs(x) > 1.0 && y > 1.5) return pal.accentLite;
      // Glowing visor band (or dark unlit visor for hibernate!)
      if (y > 2.4 && z > 4.2 && z < 6.0 && Math.abs(x) < 2.8) {
        return isDark ? hex('#151c24') : { c: pal.visor, e: true };
      }
      // Crest camera
      if (Math.abs(x) < 0.9 && y > 2.2 && z > 7.8) {
        return isDark ? hex('#1a2430') : { c: pal.visor, e: true };
      }
      // Chin accent
      if (y > 2.7 && z < 3.4 && Math.abs(x) < 1.2) return pal.accent;
      if (z < 2.0) return pal.darkFrame;
      return groove(pal.primary, pal, Math.abs(x) > 3.2);
    });
  }
  parts.head = makeHead(darkEyes);
  parts.headDark = makeHead(true);

  // 4. SHOULDERS: LAYERED XENOGEARS PAULDRONS + MECHWARRIOR MISSILE PODS
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'L' : 'R';
    parts['shoulder' + s] = sculpt('shoulder' + s, [-6.5, -5.5, -4.5], [6.5, 5.5, 8.5], (x, y, z) => {
      const sx = x * side; // positive = outward
      // Heavy layered pauldron
      const pauldron = sdf.rbox(sx, y, z, 1.4, 0, 0.5, 4.2, 4.2, 3.6, 1.0);
      // Angled Xenogears outer wing plate
      const wing = sdf.rbox(sx - 0.3 * z, y, z, 4.4, -0.3, 2.2, 1.5, 3.2, 3.4, 0.5);
      // MechWarrior chunky top missile pod!
      const pod = sdf.rbox(sx, y, z, 1.8, -0.6, 5.0, 3.4, 3.2, 2.4, 0.7);
      return sdf.union(sdf.union(pauldron, wing, 0.5), pod, 0.5);
    }, (x, y, z) => {
      const sx = x * side;
      // Missile warhead grid on front face of pod!
      if (z > 3.4 && y > 1.8 && sx > -0.6 && sx < 4.2) {
        const gx = Math.abs(((sx + 0.6) % 1.6) - 0.8);
        const gz = Math.abs(((z - 3.4) % 1.6) - 0.8);
        if (gx < 0.55 && gz < 0.55) return pal.missileTip;
        return pal.darkFrame;
      }
      if (z > 3.1) return groove(pal.secondary, pal, Math.abs(z - 5.0) < 0.35);
      if (sx > 3.8) return pal.accent;
      return groove(pal.primary, pal, Math.abs(z + 0.5) < 0.35);
    });
  }

  // 5. ARMS: UPPER ARM + HEAVY FOREARM GAUNTLET (with energy buckler on L)
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'L' : 'R';
    parts['upperArm' + s] = sculpt('upperArm' + s, [-3.5, -3.5, -9.5], [3.5, 3.5, 2], (x, y, z) => {
      const shaft = sdf.cap(x, y, z, [0, 0, 0], [0, 0, -8.0], 2.2, 1.9);
      const cuff = sdf.rbox(x, y, z, 0, 0, -4.0, 2.4, 2.5, 2.6, 0.6);
      return sdf.union(shaft, cuff, 0.4);
    }, (x, y, z) => (z > -2.0 || z < -6.5) ? pal.darkFrame : pal.primaryShade);

    parts['foreArm' + s] = sculpt('foreArm' + s, [-5.0, -4.5, -11.5], [5.0, 4.5, 2], (x, y, z) => {
      const gaun = sdf.rbox(x, y, z, 0, 0.2, -4.5, 2.5, 2.7, 4.6, 0.8);
      const fist = sdf.rbox(x, y, z, 0, 0.3, -9.6, 2.0, 2.1, 1.8, 0.6);
      // Forearm shield fin on outer edge
      const fin = sdf.rbox(x * side, y, z, 2.8, 0.4, -4.8, 1.1, 2.6, 4.2, 0.4);
      return sdf.union(sdf.union(gaun, fist, 0.4), fin, 0.4);
    }, (x, y, z) => {
      if (z < -8.2) return pal.darkFrame;
      if (x * side > 2.4) {
        if (z > -6.5 && z < -3.0 && y > 1.2) return darkEyes ? pal.darkFrame : { c: pal.visor, e: true };
        return pal.secondary;
      }
      return groove(pal.primary, pal, Math.abs(z + 4.5) < 0.35);
    });
  }

  // 6. LEGS: LONG HEROIC THIGH + ARMORED GREAVE SHIN WITH KNEE GUARD + MECH FOOT
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'L' : 'R';
    parts['thigh' + s] = sculpt('thigh' + s, [-4.0, -4.5, -12.5], [4.0, 4.5, 2.5], (x, y, z) => {
      const leg = sdf.rbox(x, y, z, 0, 0, -5.2, 2.8, 3.3, 5.8, 1.1);
      const joint = sdf.ell(x, y, z, 0, 0, -11.0, 2.2, 2.4, 2.0);
      return sdf.union(leg, joint, 0.5);
    }, (x, y, z) => {
      if (z < -9.8 || z > 0.6) return pal.darkFrame;
      return groove(pal.primary, pal, Math.abs(z + 5.2) < 0.35 || Math.abs(y) < 0.35);
    });

    parts['shin' + s] = sculpt('shin' + s, [-4.5, -5.5, -14.5], [4.5, 5.5, 3.0], (x, y, z) => {
      // Flared mecha greave
      const greave = sdf.rbox(x, y, z, 0, -0.2, -6.5, 3.1 + (-z) * 0.04, 3.6 + (-z) * 0.06, 6.8, 1.0);
      // Tall pointed Gundam/Xenogears knee guard
      const knee = sdf.rbox(x, y, z, 0, 3.4, 0.4, 2.1, 1.8, 2.8, 0.6);
      // Rear calf thruster vernier
      const calf = sdf.cap(x, y, z, [0, -3.5, -3.5], [0, -4.8, -7.8], 1.5, 1.1);
      return sdf.union(sdf.union(greave, knee, 0.5), calf, 0.4);
    }, (x, y, z) => {
      if (y < -4.0 && z < -6.5) return darkEyes ? pal.darkFrame : { c: pal.thruster, e: true };
      if (y > 2.8 && z > -1.5) return pal.secondary;
      if (Math.abs(x) > 2.8 && z < -3 && z > -10) return pal.accent;
      return groove(pal.primary, pal, Math.abs(z + 7.5) < 0.35);
    });

    parts['foot' + s] = sculpt('foot' + s, [-4.0, -4.5, -4.0], [4.0, 7.5, 2.0], (x, y, z) => {
      const toe = sdf.rbox(x, y, z, 0, 2.2, -1.6, 2.9, 4.4, 1.8, 0.6);
      const heel = sdf.rbox(x, y, z, 0, -2.2, -1.6, 2.5, 2.0, 1.6, 0.5);
      const ankle = sdf.rbox(x, y, z, 0, 0, 0.4, 2.2, 2.2, 1.3, 0.4);
      return sdf.union(sdf.union(toe, heel, 0.4), ankle, 0.4);
    }, (x, y, z) => {
      if (z < -2.4) return pal.darkFrame;
      if (y > 0.5) return pal.accent;
      return pal.primaryShade;
    });
  }

  return parts;
}

// Returns array of { name, M, p } instances in mech local space (feet around z=0, head top around z=53)
export function poseMech(anim = 'idle', t = 0, opts = {}) {
  const darkHead = !!opts.darkHead;
  let bob = Math.sin(t * 3.2) * 0.9;
  let torsoLean = 0.04;
  let torsoTwist = 0.08;
  let torsoBend = 0.05;
  let headYaw = -0.06;
  let headNod = 0.04;

  // Limb angles [pitch(bend), roll(out)]
  let lArm = [-0.25, -0.18], lFore = [-0.55, 0];
  let rArm = [-0.22,  0.18], rFore = [-0.55, 0];
  let lThigh = [0.12, -0.08], lShin = [-0.22, 0];
  let rThigh = [-0.10, 0.08], rShin = [-0.18, 0];

  if (anim === 'hibernate') {
    bob = -3.8;
    torsoBend = 0.22;
    torsoTwist = 0;
    headNod = 0.36;
    lArm = [0.18, -0.08]; lFore = [-0.35, 0];
    rArm = [0.18,  0.08]; rFore = [-0.35, 0];
    lThigh = [0.35, -0.06]; lShin = [-0.65, 0];
    rThigh = [0.35,  0.06]; rShin = [-0.65, 0];
  } else if (anim === 'run') {
    const cyc = t * 11.5;
    bob = Math.abs(Math.sin(cyc)) * 2.2 - 1.2;
    torsoBend = 0.26;
    torsoTwist = Math.sin(cyc) * 0.26;
    lThigh = [Math.sin(cyc) * 0.72, -0.06];
    lShin  = [Math.min(0, -0.35 - Math.cos(cyc) * 0.55), 0];
    rThigh = [-Math.sin(cyc) * 0.72, 0.06];
    rShin  = [Math.min(0, -0.35 + Math.cos(cyc) * 0.55), 0];
    lArm   = [-Math.sin(cyc) * 0.75, -0.22];
    lFore  = [-0.75, 0];
    rArm   = [Math.sin(cyc) * 0.75, 0.22];
    rFore  = [-0.75, 0];
  } else if (anim === 'jump') {
    bob = 2.0;
    torsoBend = 0.14;
    lThigh = [0.55, -0.14]; lShin = [-0.95, 0];
    rThigh = [-0.20, 0.14]; rShin = [-0.45, 0];
    lArm = [-0.45, -0.45]; lFore = [-0.5, 0];
    rArm = [-0.45,  0.45]; rFore = [-0.5, 0];
  } else if (anim === 'jab') {
    const p = Math.sin(clamp(t, 0, 1) * Math.PI);
    torsoTwist = -0.45 * p;
    torsoBend = 0.18 * p;
    rArm = [-1.45 * p - 0.15, 0.15];
    rFore = [-0.15 * (1 - p), 0];
    lArm = [0.45 * p, -0.3];
    lFore = [-0.85, 0];
  } else if (anim === 'smash') {
    const p = clamp(t, 0, 1);
    const swing = p < 0.35 ? -p / 0.35 : Math.sin(((p - 0.35) / 0.65) * Math.PI);
    torsoTwist = -0.75 * swing;
    torsoBend = 0.30 * Math.max(0, swing);
    rArm = [-1.65 * swing - 0.2, 0.35];
    rFore = [-0.25, 0];
    lArm = [-1.1 * swing, -0.35];
    lFore = [-0.4, 0];
    lThigh = [0.45, -0.12]; lShin = [-0.55, 0];
    rThigh = [-0.35, 0.12]; rShin = [-0.25, 0];
  } else if (anim === 'special') {
    const p = Math.sin(clamp(t, 0, 1) * Math.PI);
    torsoBend = -0.18 * p; // bracing back as shoulder missile pods fire!
    lArm = [-0.5, -0.55 - 0.2 * p]; lFore = [-0.8, 0];
    rArm = [-0.5,  0.55 + 0.2 * p]; rFore = [-0.8, 0];
    lThigh = [0.3, -0.16]; lShin = [-0.45, 0];
    rThigh = [-0.25, 0.16]; rShin = [-0.35, 0];
  } else if (anim === 'shield') {
    bob = -1.8;
    torsoBend = 0.16;
    lArm = [-1.05, 0.42]; lFore = [-1.1, 0];
    rArm = [-1.05, -0.42]; rFore = [-1.1, 0];
    lThigh = [0.32, -0.12]; lShin = [-0.55, 0];
    rThigh = [0.22,  0.12]; rShin = [-0.48, 0];
  } else if (anim === 'sweep') {
    // Low telegraphed Ground Sweep built to hunt tiny pilots!
    const p = clamp(t, 0, 1);
    const wind = p < 0.4 ? -p / 0.4 : Math.sin(((p - 0.4) / 0.6) * Math.PI);
    bob = -5.5;
    torsoBend = 0.52;
    torsoTwist = -0.85 * wind;
    rArm = [-0.95 * wind + 0.2, 0.45];
    rFore = [-0.2, 0];
    lArm = [0.5, -0.5]; lFore = [-0.7, 0];
    lThigh = [0.75, -0.22]; lShin = [-1.1, 0];
    rThigh = [-0.45, 0.25]; rShin = [-0.25, 0];
  } else if (anim === 'hit') {
    torsoBend = -0.48;
    torsoLean = Math.sin(t * 24) * 0.2;
    lArm = [-1.2, -0.7]; lFore = [-0.3, 0];
    rArm = [-1.2,  0.7]; rFore = [-0.3, 0];
    lThigh = [-0.35, -0.2]; lShin = [-0.6, 0];
    rThigh = [0.25,   0.2]; rShin = [-0.5, 0];
  }

  const out = [];
  const put = (name, M, p) => out.push({ name, M, p });

  const pelZ = 25.5 + bob;
  const pelM = orient(torsoTwist * 0.35, torsoLean * 0.4, torsoBend * 0.3);
  const pelP = [0, 0, pelZ];
  put('pelvis', pelM, pelP);

  const torsoM = orient(torsoTwist, torsoLean, torsoBend);
  const torsoP = V.add(pelP, mv(pelM, [0, 0, 2.2]));
  put('torso', torsoM, torsoP);

  const headM = mm(torsoM, orient(headYaw, 0, headNod));
  const headP = V.add(torsoP, mv(torsoM, [0, 0.2, 15.2]));
  put(darkHead ? 'headDark' : 'head', headM, headP);

  // Arms
  for (const [s, side, armA, foreA] of [['L', -1, lArm, lFore], ['R', 1, rArm, rFore]]) {
    const shP = V.add(torsoP, mv(torsoM, [side * 8.6, 0.0, 12.6]));
    const shM = mm(torsoM, mm(rx(armA[0] * 0.35), ry(armA[1] * 0.5)));
    put('shoulder' + s, shM, shP);

    const uaM = mm(torsoM, mm(rx(armA[0]), ry(armA[1])));
    const uaP = V.add(shP, mv(shM, [side * 1.4, 0, -1.6]));
    put('upperArm' + s, uaM, uaP);

    const faM = mm(uaM, rx(foreA[0]));
    const faP = V.add(uaP, mv(uaM, [0, 0, -8.2]));
    put('foreArm' + s, faM, faP);
  }

  // Legs
  for (const [s, side, thA, shA] of [['L', -1, lThigh, lShin], ['R', 1, rThigh, rShin]]) {
    const hipP = V.add(pelP, mv(pelM, [side * 4.0, 0, -1.8]));
    const thM = mm(pelM, mm(rx(thA[0]), ry(thA[1])));
    put('thigh' + s, thM, hipP);

    const knP = V.add(hipP, mv(thM, [0, 0, -11.2]));
    const knM = mm(thM, rx(shA[0]));
    put('shin' + s, knM, knP);

    const ftP = V.add(knP, mv(knM, [0, 0, -13.2]));
    const ftM = orient(torsoTwist * 0.35, 0, 0);
    put('foot' + s, ftM, ftP);
  }

  return out;
}
