import { color } from '../engine/color.js';
import { Node } from '../engine/node.js';
import { createReader } from '../engine/packed.js';
import { clamp, damp } from '../math.js';
import mainAgents from './agents.json';
import { bodyIndices, readBody, readDive, readEye } from './geometry.js';

const { sin, abs, PI, max } = Math;

// Each agent works in its own way. `t` is time in seconds, `job` how much of its section has passed (0 to 1)
// and `body` the node that may turn and squash.
const WORK = {
  // Alarm: shakes in bursts, like someone calling attention.
  bill: {
    hop: 0.45,
    pace: 0.8,
    move(body, t, job) {
      const k = clamp(sin(t * 2.1) * 4 - 2.2) * job;
      body.rz = sin(t * 44) * 0.09 * k;
      body.y = abs(sin(t * 22)) * 0.06 * k;
    },
  },
  // Files things away: one full turn, then lands back in place.
  invoice: {
    hop: 0.85,
    pace: 1.1,
    move(body, t, job) {
      const k = clamp(job * 2.2);
      const e = k * k * (3 - 2 * k);
      body.ry = e * PI * 2;
      body.y = sin(e * PI) * 0.35;
      body.rz = sin(t * 2.4) * 0.05;
    },
  },
  // Checks: back and forth, line by line.
  terminal: {
    hop: 0.5,
    pace: 1.6,
    move(body, t, job) {
      body.ry = sin(t * 3.2) * 0.55 * job;
      body.x = sin(t * 3.2) * 0.1 * job;
      body.rx = 0.16 * job;
    },
  },
  // Tells the week: seven bounces.
  summary: {
    hop: 1,
    pace: 1.3,
    move(body, t, job) {
      const b = abs(sin(job * PI * 7));
      const q = 1 - (1 - b) ** 4 * 0.09 * (job > 0.01 && job < 0.99 ? 1 : 0);
      body.y = b * 0.34;
      body.scale(1 + (1 - q) * 0.6, q);
    },
  },
  // Closes the package: press, press, done.
  accountant: {
    hop: 0.3,
    pace: 2.1,
    move(body, t, job) {
      const p = max(0, sin(job * PI * 3)) ** 3 * 0.12;
      body.scale(1 + p * 0.7, 1 - p, 1 + p * 0.5);
      body.y = -p * 0.9;
    },
  },
};

// The rest of the family has no job of its own on the page: it only stands, looks and hops.
const STANDING = { hop: 0.5, pace: 1.2, move() {} };

// Uploads the shapes once; every agent created later shares them.
// `manifest` describes what is packed in `buffer`: the five main agents unless told otherwise.
export function createAgentFactory(renderer, buffer, manifest = mainAgents) {
  const reader = createReader(buffer);
  const indices = bodyIndices();
  const shapes = {};
  for (const id of Object.keys(manifest)) {
    const info = manifest[id];
    const upload = ({ positions, indices }) => renderer.geometry(positions, indices);
    shapes[id] = {
      ...info,
      paint: { rgb: color(info.color) },
      body: renderer.geometry(readBody(reader), indices),
      eyes: info.eyes.map((base) => ({ base, geometry: upload(readEye(reader)) })),
      fineEye: upload(readDive(reader, info.dive.z)),
    };
  }

  createAgent.has = (id) => id in shapes;
  return createAgent;

  function createAgent(id, eyePaint) {
    const shape = shapes[id];
    const { move, hop, pace } = WORK[id] ?? STANDING;
    const eyes = shape.eyes.map(({ base, geometry }) =>
      Object.assign(new Node(geometry, eyePaint), { base }),
    );
    const figure = Object.assign(new Node(shape.body, shape.paint), { base: shape.upright });
    for (const eye of eyes) figure.add(eye);
    const body = new Node().add(figure);
    const squash = new Node().add(body);
    const holder = new Node().add(squash);
    let open = 0;

    return {
      id,
      holder,
      squash,
      body,
      eyes,
      hop,
      pace,
      dive: shape.dive,
      fineEye: shape.fineEye,
      halfWidth: shape.halfWidth,
      halfHeight: shape.halfHeight,
      animate(t, dt, { surprise, working, job }) {
        open = damp(open, surprise, 16, dt); // surprised eyes grow
        for (const eye of eyes) eye.scale(1 + open * 0.16, 1 + open * 0.22, 1);
        if (!working) {
          body.position(0, 0, 0);
          body.rotation(0, 0, 0);
          body.scale(1);
        } else move(body, t, job);
      },
    };
  }
}
