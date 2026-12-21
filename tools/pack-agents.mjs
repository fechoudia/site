// Packs the agents used on the site: the five main ones into src/shared/agents/agents.{bin,json}
// and the rest of the family, shown only in the list of agents, into more.{bin,json}.
// Run with: npm run assets:agents
//
// Every body produced by model.py shares the same topology: RINGS rings of SLICES points around a
// centre, with a mirrored back. Only the outline and the front relief are stored; the rest is rebuilt
// in the browser (see src/shared/agents/geometry.js).
import { readFile, writeFile } from 'node:fs/promises';
import { CatmullRomCurve3, Matrix4, Quaternion, Vector3 } from 'three';
import { RINGS, SLICES, bodyIndices } from '../src/shared/agents/geometry.js';
import { STEP } from '../src/shared/engine/packed.js';

const root = new URL('../', import.meta.url);
const AGENTS = {
  bill: { model: 'img6-04' },
  invoice: { model: 'img3-06' },
  terminal: { model: 'img2-05' },
  summary: { model: 'img3-01', facing: 'front' },
  accountant: { model: 'img1-06', facing: 'roll', halfSize: 0.84 },
};
const MORE = {
  ads: { model: 'img1-03' },
  reviews: { model: 'img1-07' },
  winback: { model: 'img3-04' },
  catalog: { model: 'img3-07' },
  site: { model: 'img1-04' },
  collect: { model: 'img1-01' },
  cash: { model: 'img3-02' },
  books: { model: 'img5-03' },
  purchasing: { model: 'img2-06' },
  email: { model: 'img2-02' },
  calendar: { model: 'img5-02' },
  contracts: { model: 'img1-08' },
  files: { model: 'img6-02' },
  team: { model: 'img1-09' },
  research: { model: 'img1-05' },
};

const bytes = [];
function write(value) {
  let n = value < 0 ? -value * 2 - 1 : value * 2; // zigzag + varint: small numbers take one byte
  while (n > 127) {
    bytes.push((n & 127) | 128);
    n = Math.floor(n / 128);
  }
  bytes.push(n);
}
function writeDeltas(values, stride = 1) {
  values.forEach((v, i) => write(v - (i < stride ? 0 : values[i - stride])));
}
const quantise = (v) => Math.round(v / STEP);
const round = (v) => Number(v.toFixed(7));

async function readModel(name) {
  const file = await readFile(new URL(`library/models/${name}.glb`, root));
  const jsonLength = file.readUInt32LE(12);
  const gltf = JSON.parse(file.toString('utf8', 20, 20 + jsonLength));
  const blob = file.subarray(28 + jsonLength);
  const read = (index) => {
    const { count, type, componentType, bufferView } = gltf.accessors[index];
    const { byteOffset } = gltf.bufferViews[bufferView];
    const size = componentType === 5126 ? 4 : 2;
    const total = count * (type === 'VEC3' ? 3 : 1);
    return Array.from({ length: total }, (_, i) =>
      size === 4 ? blob.readFloatLE(byteOffset + i * 4) : blob.readUInt16LE(byteOffset + i * 2),
    );
  };
  const parts = gltf.nodes.slice(1).map((node) => {
    const { attributes, indices } = gltf.meshes[node.mesh].primitives[0];
    return { ...node, positions: read(attributes.POSITION), indices: read(indices) };
  });
  return { info: gltf.nodes[0].extras, body: parts[0], eyes: parts.slice(1) };
}

// Some characters were drawn tilted. This turns them upright so they can look at the visitor.
function upright({ up, front }, facing) {
  if (!facing) return new Quaternion();
  const u = new Vector3(...up);
  const z = new Vector3(...front);
  if (facing === 'roll')
    return new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.atan2(u.x, u.y));
  u.addScaledVector(z, -u.dot(z)).normalize();
  const basis = new Matrix4().makeBasis(new Vector3().crossVectors(u, z), u, z);
  return new Quaternion().setFromRotationMatrix(basis).invert();
}

function packBody({ positions, indices }) {
  const expected = bodyIndices();
  if (indices.length !== expected.length || indices.some((v, i) => v !== expected[i]))
    throw new Error('Unexpected body topology');
  const rim = 1 + SLICES * (RINGS - 1);
  const outline = [];
  for (let i = rim; i < rim + SLICES; i++)
    outline.push(quantise(positions[i * 3]), quantise(positions[i * 3 + 1]));
  write(quantise(positions[0]));
  write(quantise(positions[1]));
  writeDeltas(outline, 2);
  const z = (ring, slice) =>
    ring < 0
      ? quantise(positions[2])
      : quantise(positions[(1 + ring * SLICES + ((slice + SLICES) % SLICES)) * 3 + 2]);
  write(z(-1, 0));
  for (let r = 0; r < RINGS - 1; r++)
    for (let s = 0; s < SLICES; s++)
      write(z(r, s) - z(r - 1, s) - (s ? z(r, s - 1) - z(r - 1, s - 1) : 0));
}

// Up close the eye needs a smooth outline: same shape, many more points.
function smoothOutline({ positions }) {
  const points = [];
  for (let i = 0; i < positions.length; i += 3) points.push([positions[i], positions[i + 1]]);
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const hull = [];
    for (const q of list) {
      const cross = () => {
        const [a, b] = [hull.at(-2), hull.at(-1)];
        return (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
      };
      while (hull.length > 1 && cross() <= 0) hull.pop();
      hull.push(q);
    }
    hull.pop();
    return hull;
  };
  const hull = [...half(points), ...half([...points].reverse())].map((q) => new Vector3(...q, 0));
  let ring = new CatmullRomCurve3(hull, true, 'centripetal').getSpacedPoints(72).slice(0, -1);
  for (let n = 0; n < 5; n++)
    ring = ring.map((q, i) =>
      q
        .clone()
        .multiplyScalar(2)
        .add(ring.at(i - 1))
        .add(ring[(i + 1) % ring.length])
        .multiplyScalar(0.25),
    );
  return new CatmullRomCurve3(ring, true).getPoints(360).slice(0, -1);
}

function packAgent({ info, body, eyes }, { facing, halfSize }) {
  packBody(body);
  for (const eye of eyes) {
    write(eye.positions.length / 3);
    writeDeltas(eye.positions.map(quantise), 3);
    write(eye.indices.length / 3);
    writeDeltas(eye.indices);
  }

  const turn = upright(info, facing);
  const base = (position, rotation) =>
    new Matrix4().compose(position, rotation, new Vector3(1, 1, 1)).elements.map(round);

  // The camera dives into the eye that looks biggest from the front.
  let dive = null;
  eyes.forEach((eye, index) => {
    const axis = (k) => eye.positions.filter((_, i) => i % 3 === k);
    const size = (k) => Math.max(...axis(k)) - Math.min(...axis(k));
    const q = turn.clone().multiply(new Quaternion(...eye.rotation));
    const x = new Vector3(size(0) / 2, 0, 0).applyQuaternion(q);
    const y = new Vector3(0, size(1) / 2, 0).applyQuaternion(q);
    const centre = new Vector3(...eye.translation).applyQuaternion(turn);
    const across = Math.hypot(x.x, x.y);
    const along = Math.hypot(y.x, y.y);
    if (dive && across * along <= dive.across * dive.along) return;
    dive = {
      eye: index,
      across,
      along,
      tilt: Math.atan2(-y.x, y.y),
      x: centre.x,
      y: centre.y,
      z: Math.max(...axis(2)) + 0.004,
    };
  });
  const outline = smoothOutline(eyes[dive.eye]).flatMap((p) => [
    quantise(p.x * 8),
    quantise(p.y * 8),
  ]);
  write(outline.length / 2);
  writeDeltas(outline, 2);

  return {
    color: info.color,
    halfWidth: halfSize ?? round(info.halfWidth),
    halfHeight: halfSize ?? round(info.halfHeight),
    upright: facing ? base(new Vector3(), turn) : null,
    eyes: eyes.map((e) => base(new Vector3(...e.translation), new Quaternion(...e.rotation))),
    dive: Object.fromEntries(Object.entries(dive).map(([k, v]) => [k, round(v)])),
  };
}

const out = new URL('src/shared/agents/', root);
for (const [file, agents] of Object.entries({ agents: AGENTS, more: MORE })) {
  bytes.length = 0;
  const manifest = {};
  for (const [name, options] of Object.entries(agents))
    manifest[name] = packAgent(await readModel(options.model), options);
  await writeFile(new URL(`${file}.bin`, out), Uint8Array.from(bytes));
  await writeFile(new URL(`${file}.json`, out), `${JSON.stringify(manifest)}\n`);
  console.log(`${file}.bin: ${(bytes.length / 1024).toFixed(1)} KB`);
}
