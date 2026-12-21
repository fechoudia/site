import { STEP } from '../engine/packed.js';

// Shape shared by every body: rings of points around a centre, front and mirrored back.
export const SLICES = 160;
export const RINGS = 16;
const FRONT = 1 + SLICES * RINGS;
const RIM = FRONT - SLICES; // the outermost ring belongs to both sides

export function bodyIndices() {
  const front = [];
  for (let s = 0; s < SLICES; s++) front.push(0, 1 + ((s + 1) % SLICES), 1 + s);
  for (let r = 0; r < RINGS - 1; r++)
    for (let s = 0; s < SLICES; s++) {
      const a = 1 + r * SLICES + s;
      const b = 1 + r * SLICES + ((s + 1) % SLICES);
      front.push(a, b, a + SLICES, b, b + SLICES, a + SLICES);
    }
  const behind = (v) => (v < RIM ? v + FRONT : v);
  const back = [];
  for (let i = 0; i < front.length; i += 3)
    back.push(behind(front[i]), behind(front[i + 2]), behind(front[i + 1]));
  return new Uint16Array([...front, ...back]);
}

export function readBody(reader) {
  const cx = reader.next();
  const cy = reader.next();
  const outline = reader.deltas(SLICES * 2, 2);
  const positions = new Float32Array((FRONT + RIM) * 3);
  const relief = new Int32Array(RIM);
  relief[0] = reader.next();
  for (let r = 0; r < RINGS - 1; r++)
    for (let s = 0; s < SLICES; s++) {
      const at = 1 + r * SLICES + s;
      const inner = r ? at - SLICES : 0;
      const before = s ? relief[at - 1] - relief[r ? inner - 1 : 0] : 0;
      relief[at] = reader.next() + relief[inner] + before;
    }

  const put = (at, x, y, z) => {
    positions[at * 3] = x * STEP;
    positions[at * 3 + 1] = y * STEP;
    positions[at * 3 + 2] = z * STEP;
  };
  put(0, cx, cy, relief[0]);
  put(FRONT, cx, cy, -relief[0]);
  for (let r = 0; r < RINGS; r++) {
    const spread = Math.sin(((r + 1) / RINGS) * (Math.PI / 2));
    for (let s = 0; s < SLICES; s++) {
      const at = 1 + r * SLICES + s;
      const x = cx + (outline[s * 2] - cx) * spread;
      const y = cy + (outline[s * 2 + 1] - cy) * spread;
      put(at, x, y, at < RIM ? relief[at] : 0);
      if (at < RIM) put(at + FRONT, x, y, -relief[at]);
    }
  }
  return positions;
}

export function readEye(reader) {
  const positions = Float32Array.from(reader.deltas(reader.next() * 3, 3), (v) => v * STEP);
  const indices = Uint16Array.from(reader.deltas(reader.next() * 3));
  return { positions, indices };
}

// Smooth outline of the eye the camera dives into, filled as a fan around its centre.
export function readDive(reader, z) {
  const count = reader.next();
  const outline = reader.deltas(count * 2, 2);
  const positions = new Float32Array((count + 1) * 3);
  const indices = new Uint16Array(count * 3);
  positions[2] = z;
  for (let i = 0; i < count; i++) {
    positions.set([(outline[i * 2] * STEP) / 8, (outline[i * 2 + 1] * STEP) / 8, z], (i + 1) * 3);
    indices.set([0, i + 1, ((i + 1) % count) + 1], i * 3);
  }
  return { positions, indices };
}
