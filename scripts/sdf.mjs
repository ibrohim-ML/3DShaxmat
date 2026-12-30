// Signed distance helpers for sculpting statues in code. Negative is inside.
const { sqrt, abs, max, min, sin, cos, atan2, PI } = Math;

export const smin = (a, b, k) => {
  const h = max(k - abs(a - b), 0) / k;
  return min(a, b) - h * h * k * 0.25;
};
export const clamp = (v, lo = 0, hi = 1) => max(lo, min(hi, v));
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const sphere = ([cx, cy, cz], r) => (x, y, z) => sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) - r;

export const ellipsoid = ([cx, cy, cz], [rx, ry, rz]) => (x, y, z) => {
  const a = x - cx, b = y - cy, c = z - cz;
  const k0 = sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2);
  const k1 = sqrt((a / rx ** 2) ** 2 + (b / ry ** 2) ** 2 + (c / rz ** 2) ** 2);
  return k1 < 1e-9 ? -min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};

/** Capsule whose radius changes from ra at a to rb at b. */
export const capsule = (a, b, ra, rb = ra) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const bb = bx * bx + by * by + bz * bz || 1e-9;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    const h = clamp((px * bx + py * by + pz * bz) / bb);
    return sqrt((px - bx * h) ** 2 + (py - by * h) ** 2 + (pz - bz * h) ** 2) - (ra + (rb - ra) * h);
  };
};

export const box = ([cx, cy, cz], [hx, hy, hz], r = 0.01) => (x, y, z) => {
  const qx = abs(x - cx) - hx + r, qy = abs(y - cy) - hy + r, qz = abs(z - cz) - hz + r;
  const ox = max(qx, 0), oy = max(qy, 0), oz = max(qz, 0);
  return sqrt(ox * ox + oy * oy + oz * oz) + min(max(qx, qy, qz), 0) - r;
};

export const cylinder = ([cx, cy, cz], radius, half, r = 0.02) => (x, y, z) => {
  const dr = sqrt((x - cx) ** 2 + (z - cz) ** 2) - radius + r, dy = abs(y - cy) - half + r;
  return min(max(dr, dy), 0) + sqrt(max(dr, 0) ** 2 + max(dy, 0) ** 2) - r;
};

/** Horizontal ring, optionally squashed along z. */
export const ring = ([cx, cy, cz], R, r, sz = 1, sy = 1) => (x, y, z) => {
  const q = sqrt((x - cx) ** 2 + ((z - cz) / sz) ** 2) - R;
  return (sqrt(q * q + ((y - cy) / sy) ** 2) - r) * min(sz, sy, 1);
};

export const union = (...fs) => (x, y, z) => {
  let d = 1e9;
  for (const f of fs) d = min(d, f(x, y, z));
  return d;
};
export const blend = (k, ...fs) => (x, y, z) => {
  let d = fs[0](x, y, z);
  for (let i = 1; i < fs.length; i++) d = smin(d, fs[i](x, y, z), k);
  return d;
};
export const cut = (a, b, k = 0.02) => (x, y, z) => -smin(-a(x, y, z), b(x, y, z), k);
export const both = (a, b, k = 0.02) => (x, y, z) => -smin(-a(x, y, z), -b(x, y, z), k);
export const mirror = (f) => (x, y, z) => f(abs(x), y, z);
export const displace = (f, g) => (x, y, z) => {
  const d = f(x, y, z);
  return d < 0.2 ? d - g(x, y, z) : d;
};

/** Moves and rotates a shape. Rotation is Euler XYZ, matching three.js. */
export const place = (f, [px, py, pz], [rx, ry, rz] = [0, 0, 0]) => {
  const m = eulerMatrix(rx, ry, rz);
  return (x, y, z) => {
    const a = x - px, b = y - py, c = z - pz;
    return f(m[0] * a + m[3] * b + m[6] * c, m[1] * a + m[4] * b + m[7] * c, m[2] * a + m[5] * b + m[8] * c);
  };
};
function eulerMatrix(x, y, z) {
  const a = cos(x), b = sin(x), c = cos(y), d = sin(y), e = cos(z), f = sin(z);
  return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c];
}

/** Smooth curve through [y, value] points (monotone cubic, so it never overshoots). */
export const curve = (points) => {
  const n = points.length;
  const ys = points.map((p) => p[0]), vs = points.map((p) => p[1]);
  const slope = Array.from({ length: n - 1 }, (_, i) => (vs[i + 1] - vs[i]) / (ys[i + 1] - ys[i]));
  const m = vs.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    return slope[i - 1] * slope[i] <= 0 ? 0 : (2 * slope[i - 1] * slope[i]) / (slope[i - 1] + slope[i]);
  });
  return (y) => {
    if (y <= ys[0]) return vs[0];
    if (y >= ys[n - 1]) return vs[n - 1];
    let i = 0;
    while (y > ys[i + 1]) i++;
    const h = ys[i + 1] - ys[i], t = (y - ys[i]) / h;
    return (
      (1 + 2 * t) * (1 - t) ** 2 * vs[i] + t * (1 - t) ** 2 * h * m[i] +
      t * t * (3 - 2 * t) * vs[i + 1] + t * t * (t - 1) * h * m[i + 1]
    );
  };
};

/** Angle around the vertical axis: 0 at the front (+z), +-PI at the back. */
export const around = (x, z) => atan2(x, z);

/** Cloth folds: rounded ridges with tight valleys, 0..1. */
export const folds = (angle, count, seed = 0) => {
  const warped = angle + 0.16 * sin(3 * angle + seed) + 0.07 * sin(5 * angle + seed * 2.3);
  return abs(sin((warped * count) / 2 + seed)) ** 0.75;
};

/** Solid of revolution, squashed by sx/sz. relief(angle, y) pushes the surface outwards. */
export const lathe = (points, { sx = 1, sz = 1, relief, round = 0.03 } = {}) => {
  const radius = curve(points);
  const y0 = points[0][0], y1 = points.at(-1)[0], s = min(sx, sz);
  return (x, y, z) => {
    const a = x / sx, b = z / sz;
    let r = radius(y);
    if (relief) r += relief(atan2(a, b), y);
    const dr = (sqrt(a * a + b * b) - r) * s * 0.9, dy = max(y0 - y, y - y1);
    return min(max(dr, dy), 0) + sqrt(max(dr + round, 0) ** 2 + max(dy + round, 0) ** 2) - (max(dr, dy) > -round ? round : 0);
  };
};

/** Curved sheet around the vertical axis, covering angles further than `from` from the front. */
export const cape = (points, { from = 1.7, thickness = 0.05, sx = 1, sz = 1, count = 13, depth = 0.05, seed = 0 } = {}) => {
  const radius = curve(points);
  const y0 = points[0][0], y1 = points.at(-1)[0], s = min(sx, sz);
  return (x, y, z) => {
    const a = x / sx, b = z / sz, q = sqrt(a * a + b * b), angle = atan2(a, b);
    const low = 1 - smooth(y0, y1, y) * 0.75;
    const r = radius(y) + (folds(angle, count, seed) - 0.5) * depth * low;
    const sheet = (abs(q - r) - thickness) * s;
    const edge = (from - abs(angle)) * max(q, 0.1);
    return max(sheet, edge, y0 - y, y - y1) * 0.85;
  };
};

/** Cheap repeatable noise, used for fur, rock and chipped stone. */
export const bumps = (x, y, z, f) =>
  (sin(x * f + 1.7 * sin(y * f * 0.7)) * sin(y * f * 1.1 + 1.3 * sin(z * f * 0.8)) + sin(z * f * 0.9 + 2.1 * sin(x * f * 0.6))) * 0.5;

export { PI };
