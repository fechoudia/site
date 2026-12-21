import earcut from 'earcut';
import { createReader } from '../shared/engine/packed.js';

const DEPTH = 0.2; // thickness of a letter, relative to its font size
const MIDDLE = 0.34; // height a letter turns around, relative to its font size
const CURVE_STEPS = 7;

function readOutlines(reader, unit) {
  const outlines = new Map();
  while (!reader.done()) {
    const weight = reader.next();
    for (let left = reader.next(); left > 0; left--) {
      const letter = String.fromCodePoint(reader.next());
      const shapes = Array.from({ length: reader.next() }, () =>
        Array.from({ length: reader.next() }, () =>
          Array.from(reader.deltas(reader.next() * 2, 2), (v) => v * unit),
        ),
      );
      outlines.set(weight + letter, shapes);
    }
  }
  return outlines;
}

// Contours come as [point, control, point, control, ...] in a closed loop.
function flatten(contour) {
  const points = [];
  for (let i = 0; i < contour.length; i += 4) {
    const [x0, y0, cx, cy] = contour.slice(i, i + 4);
    const x1 = contour[(i + 4) % contour.length];
    const y1 = contour[(i + 5) % contour.length];
    const steps = cx === x0 && cy === y0 ? 1 : CURVE_STEPS;
    for (let n = 0; n < steps; n++) {
      const t = n / steps;
      const u = 1 - t;
      points.push(
        u * u * x0 + 2 * u * t * cx + t * t * x1,
        u * u * y0 + 2 * u * t * cy + t * t * y1,
      );
    }
  }
  return points;
}

function extrude(shapes) {
  const flat = [];
  const faces = [];
  const sides = [];
  for (const shape of shapes) {
    const base = flat.length / 2;
    const points = [];
    const holes = [];
    for (const contour of shape) {
      const start = points.length / 2;
      if (start) holes.push(start);
      const ring = flatten(contour);
      const count = ring.length / 2;
      for (let i = 0; i < count; i++)
        sides.push([base + start + i, base + start + ((i + 1) % count)]);
      points.push(...ring);
    }
    const cut = earcut(points, holes);
    for (let i = 0; i < cut.length; i += 3) {
      const [a, b, c] = cut.slice(i, i + 3);
      const turn =
        (points[b * 2] - points[a * 2]) * (points[c * 2 + 1] - points[a * 2 + 1]) -
        (points[b * 2 + 1] - points[a * 2 + 1]) * (points[c * 2] - points[a * 2]);
      faces.push(base + a, base + (turn > 0 ? b : c), base + (turn > 0 ? c : b));
    }
    flat.push(...points);
  }

  const count = flat.length / 2;
  let left = Infinity;
  let right = -Infinity;
  for (let i = 0; i < count; i++) {
    left = Math.min(left, flat[i * 2]);
    right = Math.max(right, flat[i * 2]);
  }
  const centre = (left + right) / 2;

  // Front at z = 0: seen head-on, the solid letter matches the one in the text exactly.
  const positions = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const x = flat[i * 2] - centre;
    const y = flat[i * 2 + 1] - MIDDLE;
    positions.set([x, y, 0], i * 3);
    positions.set([x, y, -DEPTH], (count + i) * 3);
  }
  const indices = [...faces];
  for (let i = 0; i < faces.length; i += 3)
    indices.push(faces[i] + count, faces[i + 2] + count, faces[i + 1] + count);
  for (const [a, b] of sides) indices.push(a + count, b + count, b, a + count, b, a);
  const parts = [faces.length * 2, sides.length * 6];
  return { centre, positions, indices: new Uint16Array(indices), parts };
}

export function createGlyphs(renderer, buffer) {
  const reader = createReader(buffer);
  const em = reader.next();
  const ascent = reader.next() / em;
  const descent = reader.next() / em;
  const outlines = readOutlines(reader, 1 / (reader.next() * em));
  const solids = new Map();

  function solid(letter, weight) {
    const key = weight + letter;
    if (!solids.has(key)) {
      const shapes = outlines.get(key);
      // The page falls back to plain text, so no letter is ever lost.
      if (!shapes) throw new Error(`Add "${letter}" to LETTERS in tools/fonts.py`);
      const { centre, positions, indices, parts } = extrude(shapes);
      solids.set(key, { centre, geometry: renderer.geometry(positions, indices, parts) });
    }
    return solids.get(key);
  }

  // Distance from the middle of a line of text to the point a letter turns around.
  const drop = ascent - (ascent - descent) / 2 - MIDDLE;
  return { solid, drop };
}
