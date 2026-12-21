import { identity, multiply, rotate, scale, translate } from '../shared/engine/matrix.js';
import { clamp, mix } from '../shared/math.js';
import { eager, overshoot, smooth } from './easing.js';

const { sin, cos, exp, log, PI, max, min } = Math;
// How much a scene leans towards the next one while it is being read.
// The clock stays up for long, and there the lean reads as the text sliding sideways.
const tilt = (s) => (s.name === 'clock' ? 0 : 0.02);

export function createTransitions(view) {
  const scratch = identity();
  const half = { cube: () => view.width * 0.62, tumble: () => view.height * 0.62 };

  // One face of a turning cube.
  function face(m, axis, angle, depth) {
    translate(identity(m), 0, 0, -depth);
    translate(rotate(m, axis, angle), 0, 0, depth);
  }

  // How much a face looks at the camera: facing away it does not exist, from the side it starts to show.
  const facing = (angle, depth) => {
    const { distance } = view;
    return smooth((cos(angle) * (1 + depth / distance) - depth / distance - 0.04) / 0.5);
  };

  // While a scene is read it keeps moving a little with the scroll, towards the next transition.
  function drift(s) {
    if (s.leave === 0 && s.enter === 1) {
      const lean = (type) => (s.entry === type ? 1 - s.dwell : 0) - (s.exit === type ? s.dwell : 0);
      const yaw = lean('cube');
      const pitch = lean('tumble');
      if (yaw) {
        face(scratch, 'y', yaw * tilt(s), half.cube());
        multiply(s.matrix, scratch, s.matrix);
      }
      if (pitch) {
        face(scratch, 'x', pitch * tilt(s), half.tumble());
        multiply(s.matrix, scratch, s.matrix);
      }
    }
    const from = s.name === 'hero' ? 0 : s.name === 'price' ? 1 : 0.5;
    const k = 1 + 0.045 * (s.dwell - from);
    multiply(s.matrix, scale(identity(scratch), k, k, k), s.matrix);
  }

  function turn(axis, depth) {
    return (e, from, to) => {
      const angle = mix(tilt(from), PI / 2 - tilt(to), eager(e));
      face(from.matrix, axis, -angle, depth());
      face(to.matrix, axis, PI / 2 - angle, depth());
      from.fade = from.alpha = facing(angle, depth());
      to.fade = to.alpha = facing(PI / 2 - angle, depth());
    };
  }

  const PASS = {
    // The camera goes through the eye of the agent; the next scene lives inside it.
    eye(e, from, to) {
      const { x, y, grow, turn } = from.dive;
      const s = exp(log(grow) * (e * e * (3 - 2 * e) * 0.6 + e * 0.4));
      const centred = smooth(e * 1.7);
      const angle = turn * smooth(e * 1.25);
      const cx = x * (1 - centred);
      const cy = y * (1 - centred);
      const c = cos(angle);
      const d = sin(angle);
      translate(identity(from.matrix), cx - (x * c - y * d) * s, cy - (x * d + y * c) * s, 0);
      scale(rotate(from.matrix, 'z', angle), s, s, min(s, 1.15));
      const z = (s / grow) * smooth((e - 0.03) / 0.2) || 1e-5;
      translate(identity(to.matrix), cx, cy, 0);
      scale(rotate(to.matrix, 'z', angle - turn), z, z, z);
      from.calm = smooth(e * 4);
      from.fade = 1 - clamp(e * 5);
      to.fade = smooth((e - 0.72) / 0.28);
    },
    cube: turn('y', half.cube),
    tumble: turn('x', half.tumble),
    burst(e, from, to) {
      const k = max(0.001, overshoot(eager((e - 0.04) / 0.8)));
      scale(identity(to.matrix), k, k, k);
      to.fade = smooth((e - 0.7) / 0.3);
      from.alpha = 1 - smooth((e - 0.7) / 0.3);
    },
    fly(e, from) {
      from.fade = 1 - clamp(e * 4);
      from.alpha = 1 - smooth((e - 0.75) / 0.25);
    },
    blinds(e, from, to) {
      to.fade = smooth((e - 0.7) / 0.3);
    },
    // The next scene stands up from the floor with its own wall, which covers the old one from the bottom up
    // (see `drawWall` in stage.js). The old scene stays where it is.
    rise(e, from, to) {
      // Starts below the screen and lands exactly in place, without going past it.
      const down = (1 - clamp(e)) ** 2;
      translate(identity(to.matrix), 0, -down * view.height * 1.3, -down * 1100);
      rotate(to.matrix, 'x', down * -1.25);
      to.fade = smooth(e / 0.12);
    },
    // The camera goes into the sidebar of the window: the window grows from there and melts away, while the
    // agents of the next scene come out of it (see `roster` in cast.js).
    zoom(e, from, to) {
      const { x, y } = from.agents[2]?.home ?? { x: 0, y: 0 };
      const k = 1 + eager(e) ** 2 * 2.4;
      scale(translate(identity(from.matrix), x * (1 - k), y * (1 - k), 0), k, k, k);
      from.fade = from.alpha = 1 - smooth((e - 0.16) / 0.3);
      to.fade = 1;
    },
    // Only the words of the old scene leave. Its agents stay: the next scene takes them over where they are
    // and flies them to their places (see `review` and `demo` in cast.js), while it comes up quietly behind.
    assemble(e, from, to) {
      const past = exp(eager(e / 0.5) * log(4));
      scale(identity(from.matrix), past, past, past);
      from.fade = from.alpha = 1 - smooth(e / 0.22);
      to.fade = smooth((e - 0.1) / 0.2);
    },
  };

  return { drift, pass: (type, e, from, to) => PASS[type](e, from, to) };
}
