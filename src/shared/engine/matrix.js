// Column-major 4x4 matrices for affine transforms (the last row is always 0 0 0 1).
export const identity = (m = new Float64Array(16)) => {
  m.fill(0);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
};

// out = a * b. `out` may be the same matrix as `a` or `b`.
export function multiply(out, a, b) {
  const a0 = a[0];
  const a1 = a[1];
  const a2 = a[2];
  const a4 = a[4];
  const a5 = a[5];
  const a6 = a[6];
  const a8 = a[8];
  const a9 = a[9];
  const a10 = a[10];
  const a12 = a[12];
  const a13 = a[13];
  const a14 = a[14];
  for (let c = 0; c < 16; c += 4) {
    const x = b[c];
    const y = b[c + 1];
    const z = b[c + 2];
    const w = b[c + 3];
    out[c] = a0 * x + a4 * y + a8 * z + a12 * w;
    out[c + 1] = a1 * x + a5 * y + a9 * z + a13 * w;
    out[c + 2] = a2 * x + a6 * y + a10 * z + a14 * w;
    out[c + 3] = w;
  }
  return out;
}

// Each of these applies the operation in the local space of `m` (m = m * operation).
export function translate(m, x, y, z) {
  m[12] += m[0] * x + m[4] * y + m[8] * z;
  m[13] += m[1] * x + m[5] * y + m[9] * z;
  m[14] += m[2] * x + m[6] * y + m[10] * z;
  return m;
}

export function scale(m, x, y, z) {
  for (let i = 0; i < 3; i++) {
    m[i] *= x;
    m[i + 4] *= y;
    m[i + 8] *= z;
  }
  return m;
}

const AXES = { x: [4, 8], y: [8, 0], z: [0, 4] };
export function rotate(m, axis, angle) {
  const [u, v] = AXES[axis];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  for (let i = 0; i < 3; i++) {
    const a = m[u + i];
    const b = m[v + i];
    m[u + i] = a * c + b * s;
    m[v + i] = b * c - a * s;
  }
  return m;
}

// Position, rotation (applied in x, y, z order) and scale in a single step.
export function compose(m, n) {
  const a = Math.cos(n.rx);
  const b = Math.sin(n.rx);
  const c = Math.cos(n.ry);
  const d = Math.sin(n.ry);
  const e = Math.cos(n.rz);
  const f = Math.sin(n.rz);
  m[0] = c * e * n.sx;
  m[1] = (a * f + b * e * d) * n.sx;
  m[2] = (b * f - a * e * d) * n.sx;
  m[4] = -c * f * n.sy;
  m[5] = (a * e - b * f * d) * n.sy;
  m[6] = (b * e + a * f * d) * n.sy;
  m[8] = d * n.sz;
  m[9] = -b * c * n.sz;
  m[10] = a * c * n.sz;
  m[12] = n.x;
  m[13] = n.y;
  m[14] = n.z;
  m[3] = m[7] = m[11] = 0;
  m[15] = 1;
  return m;
}
