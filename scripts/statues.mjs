// The six statues. All face +z and stand on y = 0. One board square is 2 units wide.
// Every part is rigid and turns around `pivot`, like stone with real joints.
import {
  PI, around, blend, both, box, bumps, cape, capsule, cut, cylinder, displace, ellipsoid, folds, lathe,
  mirror, place, ring, smin, smooth, sphere, union,
} from './sdf.mjs';

const { abs, max, min, sin, cos, sqrt } = Math;

const pedestal = (r) =>
  blend(0.03,
    cylinder([0, 0.09, 0], r, 0.09, 0.03),
    ring([0, 0.19, 0], r - 0.07, 0.04),
    cylinder([0, 0.24, 0], r - 0.08, 0.08, 0.03),
  );

const bounds = (x0, y0, z0, x1, y1, z1) => ({ min: [x0, y0, z0], max: [x1, y1, z1] });

// ---------- shared anatomy ----------

function arm({ shoulder, elbow, hand, r = 0.13, cuff = 0.14, armored = false }) {
  const mid = elbow.map((v, i) => v + (hand[i] - v) * 0.72);
  const upper = [capsule(shoulder, elbow, r * 1.05, r * 0.9), sphere(elbow, r * 0.95)];
  const lower = [
    capsule(elbow, hand, r * 0.88, r * 0.62),
    capsule(elbow, mid, r * 0.8, cuff),
    ellipsoid(hand, [0.085, 0.095, 0.085]),
  ];
  if (armored) {
    const third = elbow.map((v, i) => v + (hand[i] - v) * 0.3);
    lower.push(sphere(elbow, r * 1.12), capsule(third, mid, r * 0.95, r * 0.95));
  }
  const pad = 0.28;
  const span = (a, b) => ({
    min: a.map((v, i) => min(v, b[i]) - pad),
    max: a.map((v, i) => max(v, b[i]) + pad),
  });
  return {
    upper: { sdf: blend(0.05, ...upper), bounds: span(shoulder, elbow), pivot: shoulder, edge: 0.028 },
    lower: { sdf: blend(0.045, ...lower), bounds: span(elbow, hand), pivot: elbow, edge: 0.024 },
  };
}

function face(y, z, { s = 1, beard = 0, female = false } = {}) {
  const skull = blend(0.06 * s,
    ellipsoid([0, y + 0.04 * s, z], [0.185 * s, 0.22 * s, 0.205 * s]),
    ellipsoid([0, y - 0.1 * s, z + 0.045 * s], [(female ? 0.115 : 0.14) * s, 0.14 * s, 0.14 * s]),
  );
  const brow = mirror(capsule([0.02 * s, y + 0.075 * s, z + 0.2 * s], [0.12 * s, y + 0.085 * s, z + 0.15 * s], 0.026 * s));
  const nose = capsule([0, y + 0.06 * s, z + 0.195 * s], [0, y - 0.04 * s, z + 0.245 * s], 0.02 * s, 0.034 * s);
  const cheeks = mirror(ellipsoid([0.085 * s, y - 0.02 * s, z + 0.145 * s], [0.05 * s, 0.045 * s, 0.05 * s]));
  const lips = capsule([-0.035 * s, y - 0.105 * s, z + 0.185 * s], [0.035 * s, y - 0.105 * s, z + 0.185 * s], 0.017 * s);
  const eyes = mirror(ellipsoid([0.075 * s, y + 0.03 * s, z + 0.205 * s], [0.042 * s, 0.026 * s, 0.05 * s]));
  const lids = mirror(ellipsoid([0.073 * s, y + 0.03 * s, z + 0.158 * s], [0.034 * s, 0.022 * s, 0.03 * s]));
  let head = blend(0.03 * s, skull, brow, nose, cheeks, lips);
  head = blend(0.008, cut(head, eyes, 0.025 * s), lids);
  if (beard) {
    const hair = displace(
      blend(0.06,
        ellipsoid([0, y - 0.2 * s, z + 0.12 * s], [0.13 * s, 0.13 * s, 0.1 * s]),
        capsule([0, y - 0.22 * s, z + 0.15 * s], [0, y - (0.22 + beard) * s, z + 0.17 * s], 0.105 * s, 0.03 * s),
        mirror(capsule([0.02 * s, y - 0.075 * s, z + 0.225 * s], [0.11 * s, y - 0.15 * s, z + 0.16 * s], 0.03 * s, 0.016 * s)),
        mirror(capsule([0.155 * s, y + 0.02 * s, z + 0.05 * s], [0.11 * s, y - 0.17 * s, z + 0.1 * s], 0.045 * s, 0.05 * s)),
      ),
      (x, yy) => 0.011 * sin(x * 95 + 9 * sin(yy * 11)),
    );
    head = blend(0.015, head, hair);
  }
  return head;
}

const neck = (y0, y1, r) => capsule([0, y0, -0.01], [0, y1, 0.02], r * 1.15, r);

// ---------- weapons: grip at the origin, business end towards +y ----------

const sword = (length, width, guard) => {
  const blade = (x, y, z) => {
    const t = smooth(0.1, length, y), w = width * (1 - 0.38 * t), tip = max(0, y - (length - width * 2.2)) * 0.46;
    const edge = abs(x) - (w - tip), thick = abs(z) - (0.034 - 0.02 * min(1, abs(x) / w));
    const fuller = max(0, 0.009 * (1 - (abs(x) / (width * 0.3)) ** 2)) * (y < length * 0.7 ? 1 : 0);
    return max(edge * 0.8, thick + fuller, 0.08 - y, y - length) * 0.9;
  };
  return {
    sdf: blend(0.012,
      blade,
      capsule([-guard, 0.1, 0], [guard, 0.1, 0], 0.034),
      mirror(sphere([guard, 0.1, 0], 0.05)),
      displace(capsule([0, -0.24, 0], [0, 0.1, 0], 0.036), (x, y) => 0.005 * sin(y * 90)),
      ellipsoid([0, -0.28, 0], [0.065, 0.065, 0.045]),
    ),
    bounds: bounds(-guard - 0.1, -0.4, -0.12, guard + 0.1, length + 0.05, 0.12),
    edge: 0.016,
  };
};

const mace = {
  sdf: blend(0.02,
    capsule([0, -0.72, 0], [0, 0.86, 0], 0.034, 0.03),
    ring([0, 0.72, 0], 0.03, 0.035),
    sphere([0, -0.74, 0], 0.055),
    sphere([0, 1.0, 0], 0.1),
    (x, y, z) => {
      const a = Math.atan2(x, z), sector = PI / 4, local = ((a + sector / 2 + PI * 2) % sector) - sector / 2;
      const q = sqrt(x * x + z * z), side = abs(sin(local) * q) - 0.017;
      const outline = sqrt(((q - 0.05) / 0.17) ** 2 + ((y - 1.0) / 0.2) ** 2) - 1;
      return max(side, outline * 0.15);
    },
    capsule([0, 1.1, 0], [0, 1.27, 0], 0.045, 0.008),
  ),
  bounds: bounds(-0.28, -0.85, -0.28, 0.28, 1.32, 0.28),
  edge: 0.018,
};

const crozier = (() => {
  const shapes = [
    capsule([0, -1.38, 0], [0, 1.12, 0], 0.036, 0.032),
    ring([0, 0.98, 0], 0.03, 0.04),
    ring([0, 1.08, 0], 0.028, 0.032),
    ring([0, 0.2, 0], 0.026, 0.024),
  ];
  let previous = [0, 1.12, 0];
  for (let i = 1; i <= 26; i++) {
    const t = i / 26, a = PI - t * PI * 2.15, r = 0.25 - 0.15 * t;
    const p = [0.25 + cos(a) * r - 0.05 * t, 1.3 + sin(a) * r, 0];
    shapes.push(capsule(previous, p, 0.036 - 0.01 * t, 0.036 - 0.01 * t));
    previous = p;
  }
  shapes.push(sphere(previous, 0.055));
  return { sdf: blend(0.02, ...shapes), bounds: bounds(-0.12, -1.46, -0.1, 0.6, 1.66, 0.1), edge: 0.018 };
})();

const kiteShield = {
  sdf: (() => {
    const outline = (x, y) => {
      const w = y > 0 ? 0.31 - 0.25 * max(0, y - 0.22) : 0.31 * sqrt(max(0, 1 - (y / -0.62) ** 2 * 0.98));
      return max(abs(x) - w, y - 0.38, -0.62 - y);
    };
    const curveZ = (x, y) => 0.1 - x * x * 1.1 - y * y * 0.12;
    const slab = (x, y, z) => max(outline(x, y) * 0.8, abs(z - curveZ(x, y)) - 0.028);
    const rim = (x, y, z) => sqrt(max(abs(outline(x, y)) - 0.012, 0) ** 2 + (z - curveZ(x, y)) ** 2) - 0.034;
    const cross = (x, y, z) => max(min(abs(x) - 0.03, abs(y - 0.08) - 0.03), outline(x, y), abs(z - curveZ(x, y) - 0.03) - 0.018);
    return blend(0.015, slab, rim, cross, ellipsoid([0, 0.08, 0.13], [0.1, 0.1, 0.07]));
  })(),
  bounds: bounds(-0.42, -0.72, -0.2, 0.42, 0.48, 0.26),
  edge: 0.02,
};

// ---------- statues ----------

function king() {
  const R = arm({ shoulder: [-0.5, 2.36, 0], elbow: [-0.66, 1.94, 0.1], hand: [-0.05, 1.68, 0.66], r: 0.145, cuff: 0.17 });
  const L = arm({ shoulder: [0.5, 2.36, 0], elbow: [0.66, 1.98, 0.1], hand: [0.05, 1.84, 0.64], r: 0.145, cuff: 0.17 });
  const crownPoints = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * PI * 2, big = i % 2 === 0, r = 0.265;
    const top = [sin(a) * (r + 0.05), big ? 3.56 : 3.44, cos(a) * (r + 0.05) + 0.02];
    return [capsule([sin(a) * r, 3.24, cos(a) * r + 0.02], top, 0.055, 0.016), sphere(top, big ? 0.036 : 0.026)];
  }).flat();
  return {
    height: 3.6, radius: 0.8, victimHeight: 2.2,
    parts: {
      base: {
        pivot: [0, 0, 0], edge: 0.03, bounds: bounds(-0.9, -0.02, -0.9, 0.9, 1.86, 0.9),
        sdf: blend(0.03, pedestal(0.82), lathe([[0.28, 0.66], [0.5, 0.6], [1.0, 0.5], [1.5, 0.405], [1.82, 0.36]], {
          sz: 0.86,
          relief: (a, y) => {
            const tabard = smooth(0.36, 0.3, abs(a)), low = 1 - smooth(0.3, 1.7, y);
            const cloth = folds(a, 11, 0.6) * 0.075 * low * (1 - tabard) + 0.05 * tabard * (0.4 + 0.6 * low);
            const trim = smooth(0.4, 0.33, abs(a)) * smooth(0.24, 0.3, abs(a)) * 0.022;
            return cloth + trim + smooth(0.47, 0.43, y) * 0.03;
          },
        })),
      },
      torso: {
        pivot: [0, 1.72, 0], parent: 'base', edge: 0.03, bounds: bounds(-0.95, 0.3, -0.95, 0.95, 2.82, 0.72),
        sdf: union(
          blend(0.04,
            lathe([[1.6, 0.37], [1.8, 0.385], [2.1, 0.45], [2.36, 0.47], [2.54, 0.32], [2.64, 0.17]], {
              sx: 1.06, sz: 0.74,
              relief: (a, y) => 0.02 * smooth(0.1, 0.05, abs(a)) + 0.012 * folds(a, 9, 1.1) * smooth(2.4, 1.9, y),
            }),
            ring([0, 1.78, 0], 0.385, 0.05, 0.8, 1.25),
            box([0, 1.78, 0.33], [0.09, 0.085, 0.045], 0.02),
            mirror(ellipsoid([0.5, 2.43, 0], [0.24, 0.16, 0.25])),
            mirror(ring([0.53, 2.36, 0], 0.2, 0.035)),
            sphere([0, 2.2, 0.35], 0.065),
          ),
          displace(ring([0, 2.6, -0.02], 0.27, 0.1, 0.9, 0.85), (x, y, z) => 0.022 * bumps(x, y, z, 34)),
          cape([[0.33, 0.77], [0.8, 0.7], [1.5, 0.6], [2.1, 0.53], [2.45, 0.42], [2.62, 0.28]], { from: 1.75, sz: 0.94, count: 13, depth: 0.12, thickness: 0.045, seed: 0.9 }),
        ),
      },
      head: {
        pivot: [0, 2.62, 0], parent: 'torso', edge: 0.018, bounds: bounds(-0.42, 2.44, -0.42, 0.42, 3.64, 0.48),
        sdf: union(
          blend(0.03, neck(2.5, 2.82, 0.12), face(2.97, 0.02, { s: 1.06, beard: 0.17 })),
          displace(blend(0.05, ellipsoid([0, 2.98, -0.06], [0.235, 0.25, 0.2]), ellipsoid([0, 2.78, -0.13], [0.21, 0.2, 0.12])), (x, y) => 0.012 * sin(x * 70 + 6 * sin(y * 9))),
          cut(lathe([[3.1, 0.25], [3.2, 0.262], [3.34, 0.3]]), lathe([[3.14, 0.2], [3.36, 0.262]])),
          ring([0, 3.13, 0.0], 0.255, 0.03), ...crownPoints,
          ellipsoid([0, 3.2, 0], [0.21, 0.17, 0.21]),
        ),
      },
      armR: { ...R.upper, parent: 'torso' },
      foreR: { ...R.lower, parent: 'armR' },
      armL: { ...L.upper, parent: 'torso' },
      foreL: { ...L.lower, parent: 'armL' },
    },
    props: { weapon: { ...sword(1.3, 0.1, 0.27), parent: 'foreR', at: [0, 1.68, 0.72], rot: [PI, 0, 0] } },
  };
}

function queen() {
  const R = arm({ shoulder: [-0.36, 2.2, 0], elbow: [-0.55, 1.8, 0.04], hand: [-0.6, 1.72, 0.46], r: 0.1, cuff: 0.13 });
  const L = arm({ shoulder: [0.36, 2.2, 0], elbow: [0.55, 1.8, 0.08], hand: [0.12, 1.66, 0.4], r: 0.1, cuff: 0.13 });
  const rays = Array.from({ length: 9 }, (_, i) => {
    const t = (i - 4) / 4, a = t * 1.25, h = 0.62 - 0.2 * abs(t) - (i % 2 ? 0.13 : 0);
    const root = [sin(a) * 0.18, 2.98 + cos(a) * 0.12, -0.05], tip = [sin(a) * (0.2 + h * 0.72), 2.98 + cos(a) * (0.16 + h), -0.13];
    return capsule(root, tip, 0.036, 0.01);
  });
  return {
    height: 3.55, radius: 0.78, victimHeight: 2.05,
    parts: {
      base: {
        pivot: [0, 0, 0], edge: 0.03, bounds: bounds(-0.9, -0.02, -0.9, 0.9, 1.78, 0.9),
        sdf: blend(0.03, pedestal(0.8), lathe([[0.28, 0.67], [0.5, 0.6], [0.95, 0.46], [1.4, 0.32], [1.74, 0.25]], {
          sz: 0.95,
          relief: (a, y) => folds(a, 15, 0.2) * 0.1 * (1 - smooth(0.3, 1.65, y)) + smooth(0.42, 0.38, y) * 0.02,
        })),
      },
      torso: {
        pivot: [0, 1.66, 0], parent: 'base', edge: 0.026, bounds: bounds(-0.95, 0.3, -0.98, 0.95, 2.98, 0.6),
        sdf: union(
          blend(0.05,
            lathe([[1.56, 0.255], [1.74, 0.24], [2.0, 0.31], [2.2, 0.325], [2.36, 0.22], [2.46, 0.11]], {
              sx: 1.08, sz: 0.76, relief: (a, y) => 0.016 * smooth(0.12, 0.07, abs(abs(a) - 0.42 * smooth(1.6, 2.3, y))),
            }),
            mirror(ellipsoid([0.115, 2.08, 0.18], [0.115, 0.115, 0.1])),
            mirror(ellipsoid([0.35, 2.24, 0], [0.15, 0.11, 0.15])),
            displace(ring([0, 1.68, 0], 0.265, 0.035, 0.85), (x, y, z) => 0.008 * bumps(x, y, z, 60)),
            capsule([0, 1.66, 0.24], [0, 1.4, 0.32], 0.05, 0.02),
            sphere([0, 2.26, 0.23], 0.04),
          ),
          // Standing collar behind the head.
          cape([[2.28, 0.26], [2.5, 0.33], [2.72, 0.43], [2.9, 0.5]], { from: 1.35, thickness: 0.024, count: 10, depth: 0.07, seed: 0.4 }),
          cape([[0.33, 0.78], [0.8, 0.66], [1.4, 0.5], [2.0, 0.4], [2.3, 0.28]], { from: 1.95, sz: 1.0, count: 14, depth: 0.12, thickness: 0.036, seed: 2.2 }),
        ),
      },
      head: {
        pivot: [0, 2.44, 0], parent: 'torso', edge: 0.017, bounds: bounds(-0.72, 2.32, -0.42, 0.72, 3.8, 0.4),
        sdf: union(
          blend(0.03, neck(2.36, 2.68, 0.08), face(2.84, 0.02, { s: 0.9, female: true })),
          displace(blend(0.05, ellipsoid([0, 2.9, -0.05], [0.2, 0.21, 0.185]), ellipsoid([0, 2.72, -0.15], [0.14, 0.15, 0.1]), mirror(capsule([0.155, 2.92, 0.03], [0.15, 2.7, -0.02], 0.05, 0.03))), (x, y) => 0.01 * sin(x * 80 + 5 * sin(y * 12))),
          ring([0, 3.0, -0.02], 0.19, 0.028, 1.0), ...rays,
          sphere([0, 3.02, 0.18], 0.038),
        ),
      },
      armR: { ...R.upper, parent: 'torso' },
      foreR: { ...R.lower, parent: 'armR' },
      armL: { ...L.upper, parent: 'torso' },
      foreL: { ...L.lower, parent: 'armL' },
    },
    props: { weapon: { ...mace, parent: 'foreR', at: [-0.6, 1.72, 0.5], rot: [0.05, 0, 0.04] } },
  };
}

function bishop() {
  const R = arm({ shoulder: [-0.42, 2.18, 0], elbow: [-0.6, 1.78, 0.02], hand: [-0.6, 1.8, 0.46], r: 0.125, cuff: 0.19 });
  const L = arm({ shoulder: [0.42, 2.18, 0], elbow: [0.6, 1.76, 0.08], hand: [0.42, 2.02, 0.46], r: 0.125, cuff: 0.19 });
  const mitre = (x, y, z) => {
    const v = y - 2.96, ax = abs(x);
    const arch = sqrt((ax + 0.3) ** 2 + max(v, 0) ** 2) - 0.565;
    const depth = abs(z + 0.01) - max(0.05, 0.225 - 0.34 * max(v, 0));
    const trim = 0.014 * smooth(0.045, 0.03, ax) + 0.014 * smooth(0.11, 0.095, v);
    return max(-smin(-arch, -depth, 0.09) - trim, -v) * 0.8;
  };
  return {
    height: 3.5, radius: 0.76, victimHeight: 2.1,
    parts: {
      base: {
        pivot: [0, 0, 0], edge: 0.03, bounds: bounds(-0.88, -0.02, -0.88, 0.88, 1.8, 0.88),
        sdf: blend(0.03, pedestal(0.78), lathe([[0.28, 0.6], [0.6, 0.53], [1.1, 0.44], [1.78, 0.36]], {
          sz: 0.86,
          relief: (a, y) => folds(a, 13, 1.4) * 0.07 * (1 - smooth(0.3, 1.8, y)) + smooth(0.44, 0.4, y) * 0.025,
        })),
      },
      torso: {
        pivot: [0, 1.62, 0], parent: 'base', edge: 0.027, bounds: bounds(-0.8, 0.62, -0.72, 0.8, 2.66, 0.8),
        sdf: blend(0.025,
          // Outer vestment, pointed at the front and back.
          cut(lathe([[0.7, 0.6], [1.2, 0.56], [1.7, 0.5], [2.05, 0.46], [2.3, 0.35], [2.46, 0.17]], {
            sx: 1.08, sz: 0.86,
            relief: (a, y) => folds(a, 9, 0.3) * 0.045 * (1 - smooth(1.0, 2.2, y)) + 0.024 * smooth(0.13, 0.09, abs(a)),
          }), (x, y) => (y - (0.72 + abs(x) * 1.15)) * 0.7, 0.02),
          displace(ring([0, 2.42, 0], 0.21, 0.065, 0.9), (x, y, z) => 0.01 * bumps(x, y, z, 40)),
          mirror(capsule([0.17, 2.36, 0.28], [0.17, 1.3, 0.5], 0.042, 0.05)),
          mirror(box([0.17, 1.2, 0.51], [0.06, 0.1, 0.03], 0.015)),
        ),
      },
      head: {
        pivot: [0, 2.44, 0], parent: 'torso', edge: 0.018, bounds: bounds(-0.36, 2.28, -0.4, 0.36, 3.56, 0.44),
        sdf: union(
          blend(0.03, neck(2.36, 2.68, 0.1), face(2.82, 0.02, { s: 0.98, beard: 0.3 })),
          mitre,
          ring([0, 3.0, -0.005], 0.232, 0.026, 0.92),
          mirror(capsule([0.08, 2.98, -0.2], [0.1, 2.5, -0.27], 0.035, 0.045)),
          ellipsoid([0, 2.86, -0.04], [0.2, 0.22, 0.19]),
        ),
      },
      armR: { ...R.upper, parent: 'torso' },
      foreR: { ...R.lower, parent: 'armR' },
      armL: { ...L.upper, parent: 'torso' },
      foreL: { ...L.lower, parent: 'armL' },
    },
    props: { weapon: { ...crozier, parent: 'foreR', at: [-0.62, 1.8, 0.5], rot: [0, 0, 0] } },
  };
}

function pawn() {
  const R = arm({ shoulder: [-0.41, 1.66, 0], elbow: [-0.56, 1.3, -0.02], hand: [-0.52, 1.14, 0.36], r: 0.115, cuff: 0.11, armored: true });
  const L = arm({ shoulder: [0.41, 1.66, 0], elbow: [0.56, 1.32, 0.06], hand: [0.36, 1.26, 0.4], r: 0.115, cuff: 0.11, armored: true });
  const legs = mirror(blend(0.04,
    capsule([0.16, 1.02, 0], [0.2, 0.72, 0.07], 0.145, 0.115),
    sphere([0.2, 0.72, 0.1], 0.115),
    capsule([0.2, 0.7, 0.05], [0.22, 0.42, -0.01], 0.12, 0.095),
    ellipsoid([0.23, 0.38, 0.1], [0.1, 0.08, 0.2]),
  ));
  const helmet = blend(0.02,
    cut(
      blend(0.03, ellipsoid([0, 2.05, 0], [0.225, 0.25, 0.245]), lathe([[1.84, 0.2], [2.0, 0.23], [2.06, 0.228]], { sz: 1.06 })),
      union(box([0, 2.04, 0.24], [0.17, 0.026, 0.13], 0.01), box([0, 1.93, 0.27], [0.018, 0.1, 0.1], 0.005)),
      0.012),
    ring([0, 2.12, 0], 0.235, 0.024, 1.07),
    // Crest running front to back.
    (x, y, z) => max(abs(x) - 0.03, sqrt(((y - 2.1) / 0.36) ** 2 + ((z + 0.03) / 0.34) ** 2) * 0.33 - 0.33, 2.1 - y),
  );
  return {
    height: 2.5, radius: 0.72, victimHeight: 1.5,
    parts: {
      base: {
        pivot: [0, 0, 0], edge: 0.026, bounds: bounds(-0.82, -0.02, -0.82, 0.82, 1.28, 0.82),
        sdf: blend(0.025, pedestal(0.74), legs, lathe([[0.8, 0.44], [0.95, 0.4], [1.24, 0.31]], {
          sz: 0.86, relief: (a, y) => folds(a, 16, 0) * 0.05 * (1 - smooth(0.8, 1.25, y)),
        })),
      },
      torso: {
        pivot: [0, 1.18, 0], parent: 'base', edge: 0.024, bounds: bounds(-0.72, 1.04, -0.45, 0.72, 1.98, 0.5),
        sdf: blend(0.025,
          lathe([[1.08, 0.3], [1.3, 0.335], [1.55, 0.385], [1.7, 0.32], [1.84, 0.16]], {
            sx: 1.05, sz: 0.78,
            relief: (a, y) => 0.02 * smooth(0.09, 0.0, abs(a)) + 0.012 * smooth(0.5, 0.8, sin(y * 42)) * smooth(1.44, 1.38, y),
          }),
          ring([0, 1.18, 0], 0.32, 0.042, 0.82),
          box([0, 1.18, 0.27], [0.06, 0.06, 0.03], 0.015),
          mirror(blend(0.01, ellipsoid([0.42, 1.72, 0], [0.19, 0.12, 0.2]), ellipsoid([0.47, 1.63, 0], [0.17, 0.1, 0.18]))),
          ring([0, 1.8, 0], 0.17, 0.05, 0.95),
        ),
      },
      head: { pivot: [0, 1.84, 0], parent: 'torso', edge: 0.018, bounds: bounds(-0.32, 1.72, -0.44, 0.32, 2.52, 0.38), sdf: union(neck(1.76, 1.96, 0.13), helmet) },
      armR: { ...R.upper, parent: 'torso' },
      foreR: { ...R.lower, parent: 'armR' },
      armL: { ...L.upper, parent: 'torso' },
      foreL: { ...L.lower, parent: 'armL' },
    },
    props: {
      weapon: { ...sword(0.92, 0.075, 0.15), parent: 'foreR', at: [-0.52, 1.14, 0.4], rot: [0.35, 0, 0.1] },
      shield: { ...kiteShield, parent: 'foreL', at: [0.34, 1.24, 0.46], rot: [0, 0.12, 0] },
    },
  };
}

function knight() {
  const R = arm({ shoulder: [-0.31, 2.4, -0.2], elbow: [-0.6, 2.2, -0.12], hand: [-0.6, 2.42, 0.2], r: 0.095, cuff: 0.1, armored: true });
  const L = arm({ shoulder: [0.31, 2.4, -0.2], elbow: [0.5, 2.12, -0.08], hand: [0.32, 2.02, 0.2], r: 0.095, cuff: 0.1, armored: true });
  const mane = (x, y, z) => 0.02 * sin(y * 46 + z * 20 + 4 * sin(x * 20));
  return {
    height: 3.35, radius: 0.82, victimHeight: 2.0,
    parts: {
      base: {
        pivot: [0, 0, 0], edge: 0.027, bounds: bounds(-0.92, -0.02, -0.92, 0.92, 1.12, 0.92),
        sdf: blend(0.03,
          pedestal(0.84),
          displace(ellipsoid([0, 0.28, -0.1], [0.55, 0.2, 0.52]), (x, y, z) => 0.03 * bumps(x, y, z, 13)),
          mirror(blend(0.05,
            capsule([0.24, 0.92, -0.2], [0.25, 0.72, 0.02], 0.19, 0.12),
            capsule([0.25, 0.72, 0.02], [0.24, 0.58, -0.34], 0.115, 0.075),
            capsule([0.24, 0.58, -0.34], [0.25, 0.42, -0.24], 0.075, 0.07),
            cylinder([0.25, 0.38, -0.21], 0.1, 0.07, 0.02),
          )),
        ),
      },
      horse: {
        pivot: [0, 0.98, -0.28], parent: 'base', edge: 0.028, bounds: bounds(-0.6, 0.36, -1.0, 0.6, 2.2, 1.12),
        sdf: blend(0.05,
          capsule([0, 1.05, -0.3], [0, 1.66, 0.14], 0.35, 0.36),
          mirror(ellipsoid([0.2, 1.0, -0.28], [0.2, 0.3, 0.28])),
          ellipsoid([0, 1.72, 0.26], [0.29, 0.3, 0.25]),
          mirror(blend(0.03,
            capsule([0.18, 1.62, 0.32], [0.2, 1.62, 0.78], 0.135, 0.085),
            capsule([0.2, 1.62, 0.78], [0.2, 1.24, 0.72], 0.08, 0.055),
            cylinder([0.2, 1.17, 0.71], 0.08, 0.065, 0.02),
          )),
          // Caparison with a scalloped edge, and the rider's legs over it.
          displace(cut(ellipsoid([0, 1.34, -0.12], [0.43, 0.56, 0.5]), (x, y, z) => y + z * 0.75 - 0.95 - 0.05 * sin(z * 24), 0.02), (x, y, z) => 0.012 * sin(z * 24)),
          mirror(blend(0.03, capsule([0.2, 1.78, -0.12], [0.44, 1.56, 0.16], 0.14, 0.11), capsule([0.44, 1.56, 0.16], [0.47, 1.16, 0.08], 0.105, 0.08), ellipsoid([0.48, 1.12, 0.16], [0.075, 0.07, 0.15]))),
          displace(blend(0.05, capsule([0, 1.12, -0.6], [0, 0.95, -0.82], 0.08, 0.12), capsule([0, 0.95, -0.82], [0, 0.48, -0.78], 0.12, 0.04)), (x, y) => 0.015 * sin(x * 60 + y * 12)),
        ),
      },
      neck: {
        pivot: [0, 1.82, 0.24], parent: 'horse', edge: 0.021, bounds: bounds(-0.4, 1.56, -0.2, 0.4, 2.98, 1.16),
        sdf: blend(0.03,
          capsule([0, 1.8, 0.22], [0, 2.42, 0.44], 0.265, 0.165),
          capsule([0, 2.46, 0.46], [0, 2.24, 0.88], 0.17, 0.095),
          ellipsoid([0, 2.38, 0.54], [0.15, 0.17, 0.2]),
          ellipsoid([0, 2.2, 0.92], [0.095, 0.09, 0.09]),
          mirror(capsule([0.085, 2.58, 0.4], [0.115, 2.78, 0.4], 0.05, 0.012)),
          // Face armour with a short spike.
          capsule([0, 2.58, 0.6], [0, 2.38, 0.92], 0.06, 0.045),
          capsule([0, 2.56, 0.68], [0, 2.76, 0.86], 0.045, 0.008),
          mirror(sphere([0.135, 2.45, 0.6], 0.04)),
          mirror(sphere([0.055, 2.2, 0.99], 0.026)),
          displace((x, y, z) => max(abs(x) - 0.05, capsule([0, 1.86, 0.04], [0, 2.62, 0.3], 0.13, 0.11)(x * 0.2, y, z)), mane),
          ring([0, 2.0, 0.28], 0.25, 0.03, 0.95),
        ),
      },
      torso: {
        pivot: [0, 1.86, -0.16], parent: 'horse', edge: 0.023, bounds: bounds(-0.6, 0.98, -0.85, 0.6, 2.74, 0.24),
        sdf: union(
          blend(0.025,
            place(lathe([[-0.12, 0.23], [0.1, 0.23], [0.4, 0.3], [0.52, 0.25], [0.64, 0.12]], { sx: 1.05, sz: 0.76, relief: (a) => 0.018 * smooth(0.1, 0, abs(a)) }), [0, 1.9, -0.18]),
            mirror(blend(0.01, ellipsoid([0.32, 2.44, -0.19], [0.16, 0.1, 0.16]), ellipsoid([0.36, 2.37, -0.19], [0.14, 0.085, 0.145]))),
            place(ring([0, 0, 0], 0.235, 0.035, 0.85), [0, 1.92, -0.18]),
          ),
          place(cape([[-0.85, 0.52], [-0.4, 0.42], [0.1, 0.33], [0.55, 0.22]], { from: 2.0, count: 11, depth: 0.09, thickness: 0.03, seed: 1.2 }), [0, 1.95, -0.16]),
        ),
      },
      head: {
        pivot: [0, 2.56, -0.18], parent: 'torso', edge: 0.017, bounds: bounds(-0.28, 2.44, -0.62, 0.28, 3.4, 0.16),
        sdf: place(blend(0.018,
          neck(-0.1, 0.1, 0.1),
          cut(blend(0.03, ellipsoid([0, 0.2, 0], [0.18, 0.205, 0.195]), lathe([[0.02, 0.155], [0.18, 0.186]], { sz: 1.05 })),
            union(box([0, 0.2, 0.2], [0.14, 0.02, 0.1], 0.006), box([0, 0.1, 0.2], [0.09, 0.008, 0.1], 0.003), box([0, 0.06, 0.2], [0.07, 0.008, 0.1], 0.003)), 0.01),
          mirror(sphere([0.18, 0.2, 0.02], 0.04)),
          displace(blend(0.05, capsule([0, 0.38, 0.02], [0, 0.62, -0.12], 0.045, 0.085), capsule([0, 0.62, -0.12], [0, 0.42, -0.34], 0.085, 0.03)), (x, y, z) => 0.014 * sin(z * 50 + y * 25)),
        ), [0, 2.58, -0.18]),
      },
      armR: { ...R.upper, parent: 'torso' },
      foreR: { ...R.lower, parent: 'armR' },
      armL: { ...L.upper, parent: 'torso' },
      foreL: { ...L.lower, parent: 'armL' },
    },
    props: { weapon: { ...sword(1.05, 0.07, 0.15), parent: 'foreR', at: [-0.6, 2.42, 0.24], rot: [0.5, 0, 0.12] } },
  };
}

function rook() {
  // Staggered stone courses.
  const bricks = (a, y) => {
    const course = 0.21, row = Math.floor(y / course), v = y / course - row;
    const count = 12, u = ((a / (PI * 2)) * count + (row % 2) * 0.5 + 100) % 1;
    const joint = max(smooth(0.09, 0.02, min(v, 1 - v)), smooth(0.05, 0.012, min(u, 1 - u)));
    const uneven = 0.014 * sin(row * 12.9 + Math.floor((a / (PI * 2)) * count + (row % 2) * 0.5 + 100) * 7.3);
    return -0.032 * joint + uneven;
  };
  const slit = (a, y) => place(box([0, 0, 0], [0.045, 0.17, 0.3], 0.03), [sin(a) * 0.55, y, cos(a) * 0.55], [0, a, 0]);
  const door = blend(0.02, box([0, 0.62, 0.6], [0.17, 0.26, 0.16], 0.02), place(cylinder([0, 0, 0], 0.17, 0.16, 0.02), [0, 0.88, 0.6], [PI / 2, 0, 0]));
  const gate = union(...[-0.1, 0, 0.1].map((x) => capsule([x, 0.3, 0.5], [x, 1.02, 0.5], 0.02)), ...[0.5, 0.68, 0.86].map((y) => capsule([-0.17, y, 0.5], [0.17, y, 0.5], 0.017)));
  const crenels = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * PI * 2 + PI / 6;
    return place(box([0, 0, 0], [0.12, 0.2, 0.32], 0.02), [sin(a) * 0.64, 2.86, cos(a) * 0.64], [0, a, 0]);
  });
  return {
    height: 2.95, radius: 0.82, victimHeight: 1.7,
    parts: {
      base: { pivot: [0, 0, 0], edge: 0.03, bounds: bounds(-0.92, -0.02, -0.92, 0.92, 0.42, 0.92), sdf: pedestal(0.84) },
      torso: {
        pivot: [0, 0.32, 0], parent: 'base', edge: 0.023, bounds: bounds(-0.85, 0.24, -0.85, 0.85, 2.36, 0.85),
        sdf: union(
          cut(
            blend(0.03,
              lathe([[0.27, 0.68], [0.5, 0.62], [1.0, 0.545], [1.7, 0.52], [2.1, 0.55], [2.34, 0.64]], { relief: bricks }),
              ...[0, 1, 2, 3].map((i) => {
                const a = PI / 4 + (i * PI) / 2;
                return capsule([sin(a) * 0.7, 0.3, cos(a) * 0.7], [sin(a) * 0.52, 1.35, cos(a) * 0.52], 0.12, 0.05);
              }),
              place(ring([0, 0, 0], 0.2, 0.035), [0, 0.88, 0.58], [PI / 2, 0, 0]),
            ),
            union(door, slit(0, 1.62), slit(PI / 2, 1.3), slit(-PI / 2, 1.3), slit(PI, 1.5)), 0.015),
          gate,
          ring([0, 1.2, 0], 0.55, 0.03),
        ),
      },
      head: {
        pivot: [0, 2.32, 0], parent: 'torso', edge: 0.024, bounds: bounds(-0.85, 2.26, -0.85, 0.85, 3.0, 0.85),
        sdf: union(
          cut(cut(lathe([[2.3, 0.64], [2.42, 0.7], [2.94, 0.72]], { relief: bricks }), cylinder([0, 2.86, 0], 0.5, 0.28, 0.03)), union(...crenels), 0.02),
          ring([0, 2.4, 0], 0.7, 0.036),
        ),
      },
    },
    props: {},
  };
}

export const STATUES = { k: king, q: queen, b: bishop, n: knight, r: rook, p: pawn };
export { around };
