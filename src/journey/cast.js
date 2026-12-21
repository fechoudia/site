import { Node } from '../shared/engine/node.js';
import { clamp, damp, mix } from '../shared/math.js';
import { bounce, overshoot, smooth, stagger } from './easing.js';
import { dayMoment, landing, takeoff } from '../shared/chat/day.js';
import { HOURS, JOB_SCENES, beat, demoProgress, rosterScroll, rosterSeat } from './storyboard.js';

const { sin, cos, abs, hypot, PI, max, min } = Math;
const TURN = PI * 2;

// Prepares the eye the camera goes through: how much it must grow to cover the screen
// and how much it must turn to lie along it.
export function prepareDive(view, agent, paint) {
  const { dive } = agent;
  const { width, height } = view;
  const node = agent.eyes[dive.eye];
  node.materials = [paint];
  if (!node.children.length) {
    const fine = new Node(agent.fineEye, paint);
    fine.visible = false;
    node.add(fine);
  }

  const across = dive.across * agent.size;
  const along = dive.along * agent.size;
  const long = max(width, height) / 2;
  const short = min(width, height) / 2;
  const reach = max(0, along - across);
  let grow = 1;
  while (hypot(max(0, long - reach * grow), short) > across * grow * 0.93) grow *= 1.03;

  let turn = (width > height ? PI / 2 : 0) - dive.tilt;
  turn = Math.atan2(sin(turn), cos(turn));
  if (abs(turn) > PI / 2) turn -= Math.sign(turn) * PI;

  return {
    node,
    fine: node.children[0],
    paint: node.materials,
    grow,
    turn,
    x: agent.x + dive.x * agent.size,
    y: agent.y + dive.y * agent.size,
  };
}

const HIDDEN = [];

export function createCastAnimator(view) {
  const { pointer } = view;
  const pose = { x: 0, y: 0, z: 0, size: 1, spin: 0, roll: 0 };

  // The ring the agents make around the sentence of the review scene.
  function orbit(p, index, hold01, arrive) {
    const narrow = view.narrow.matches;
    const angle = -hold01 * 3.6 - arrive * 2.2 + view.clock * 0.12 + (index / 5) * TURN;
    const radius = smooth(arrive);
    p.size = min(view.width, view.height) * (narrow ? 0.105 : 0.12);
    p.x = cos(angle) * view.width * (narrow ? 0.36 : 0.41) * radius;
    p.y = -sin(angle) * view.height * 0.335 * radius;
    p.z = sin(angle) * 300 * radius;
  }

  const PLACES = {
    hero(s, agent, u, p) {
      const k = (view.clock - view.born - 0.1 - agent.index * 0.09) / 0.7;
      const j = stagger(s.leave, 1 - u, 0.5) ** 2;
      p.size *= max(0.001, overshoot(k));
      p.x += agent.x * j * 0.35;
      p.y += sin(view.clock * 1.5 + agent.index * 1.9) * agent.size * 0.07 + agent.y * j * 0.5;
      p.z = -40 + j * view.distance * 1.3;
      p.spin = (1 - clamp(k)) * 3 + j * 4;
      p.roll = j * 2 * (agent.index % 2 ? 1 : -1);
    },
    // Around the sentence: behind it at the top, in front of it at the bottom.
    review(s, agent, u, p) {
      orbit(p, agent.index, s.hold01, s.arrive);
      if (s.leave > 0 && s.exit === 'assemble') p.size = 0; // the next scene has taken them over
    },
    closing(s, agent, u, p) {
      const k = clamp((s.arrive - 0.4 - agent.index * 0.06) / 0.34);
      p.y += (1 - bounce(k)) * view.height * 1.2;
      p.y += max(0, sin(view.clock * 1.3 - agent.index * 0.9)) ** 8 * agent.size * 0.3;
      p.spin = (1 - k) * 5;
    },
    // They drop in at the moment the clock goes back.
    clock(s, agent, u, p) {
      const k = beat(s, HOURS[3] - 0.07 + agent.index * 0.04, 0.15);
      if (!k) p.size = 0; // waiting above the screen, out of every camera move
      p.y += (1 - bounce(k)) * view.height * 1.2;
      p.y += abs(sin(view.clock * 2.2 + agent.index)) * agent.size * 0.12;
      p.spin = (1 - k) * 4;
    },
    // On the way in the five come up big around the screen and fly, one by one, to their places in the window.
    // After that they wait behind it, and the agent of each hour looks over the top.
    demo(s, agent, u, p) {
      const count = s.agents.length;
      if (s.enter < 1) {
        const { home, order } = agent;
        const k = smooth((s.enter - takeoff(order)) / (landing(order) - takeoff(order)));
        const arc = sin(k * PI);
        // The ring keeps turning at the pace it had (see the lengths of both scenes in the storyboard).
        orbit(p, agent.ring, 1 + (s.enter * 1.1) / 0.6, 1);
        // Both scenes breathe a little with the scroll (see `drift`): this one starts where the other ended.
        const match = 1.046 - 0.046 * s.enter;
        p.x = mix(p.x * match, home.x, k);
        p.y = mix(p.y * match, home.y, k) + arc * view.height * 0.1;
        p.z = mix(p.z * match, 0, k) + arc * 320;
        p.size = k < 1 ? mix(p.size * match, home.size, k * k) : 0;
        p.spin = k * TURN;
        p.roll = arc * 0.6 * (order % 2 ? 1 : -1);
        return;
      }
      const { index, part } = dayMoment(demoProgress(s), count);
      const since = index + part - agent.index;
      const up = since < 0 || since >= 1 ? 0 : clamp((since - 0.03) / 0.16);
      const down = clamp((since - 0.88) / 0.12); // the last one too: nobody is left in front of the next scene
      p.y -= (1 - overshoot(up) * (1 - down)) * agent.size * 2.4;
      if (up <= 0 || down >= 1) p.size = 0; // behind the window: not drawn at all
      p.y += abs(sin(view.clock * 2.2)) * agent.size * 0.08;
      p.roll = sin(view.clock * 1.6) * 0.07;
      if (s.leave > 0) p.size = 0; // the next scene takes over
    },
    // Out of the sidebar of the window and into two crossed rings around the title; then each to its line.
    roster(s, agent, u, p) {
      const { start, main, order, ring } = agent;
      const seatY = p.y + s.overflow * rosterScroll(s);
      const way = ring ? -1 : 1;
      const a = agent.angle + way * (view.clock * 0.22 + (s.enter + s.hold01 * 3) * 2);
      const narrow = view.narrow.matches;
      const rx = min(view.width * (ring ? 0.36 : 0.45), ring ? 520 : 680);
      const ry = view.height * (narrow ? (ring ? 0.15 : 0.21) : ring ? 0.2 : 0.3);
      const tilt = way * (narrow ? 0.9 : 0.32);
      const ex = cos(a) * rx;
      const ey = sin(a) * ry;
      const depth = sin(a);

      // Coming out: the five of the window leave their icons, the others shoot out one after the other.
      const k = main
        ? smooth((s.enter - 0.03 - order * 0.025) / 0.5)
        : clamp((s.enter - 0.12 - order * 0.04) / 0.28);
      const e = smooth(k);
      const arc = sin(k * PI);
      const size = agent.ringSize * (1 + depth * 0.25);
      p.x = mix(start.x, ex * cos(tilt) - ey * sin(tilt), e);
      p.y =
        mix(start.y, -(ex * sin(tilt) + ey * cos(tilt)), e) + (main ? 0 : arc * view.height * 0.08);
      p.z = depth * 260 * e + arc * 200;
      p.size = main ? mix(start.size, size, e) : k > 0 ? size * overshoot(k) : 0;
      p.spin = (1 - e) * TURN * (order % 2 ? 1 : -1);

      // Sitting down, and then going up with the list. Past its edges the list is cut, and so are they.
      const go = smooth(rosterSeat(s, agent.index % 7));
      const inside = smooth((s.top - seatY) / 24 + 1) * smooth((seatY - s.bottom) / 24 + 1);
      p.x = mix(p.x, agent.x, go);
      p.y = mix(p.y, seatY, go) + sin(go * PI) * 30;
      p.z = p.z * (1 - go) + sin(go * PI) * 160;
      p.size = mix(p.size, agent.size * inside, go);
      p.spin += sin(go * PI) * (agent.index % 2 ? 1.2 : -1.2);
      p.y += abs(sin(view.clock * 2.2 + agent.index)) * agent.size * 0.06 * go;
    },
    standing(s, agent, u, p) {
      p.y += abs(sin(view.clock * 2.2 + agent.index)) * agent.size * 0.12 - agent.size * 0.05;
    },
  };

  // Before the dive the agent stands still, so the camera can hit the eye.
  function settle(body, calm) {
    const f = 1 - calm;
    body.rotation(body.rx * f, (((body.ry + PI) % TURN) - PI) * f, body.rz * f);
    body.position(body.x * f, body.y * f, body.z * f);
    body.scale(mix(1, body.sx, f), mix(1, body.sy, f), mix(1, body.sz, f));
  }

  return function animateCast(s, dt) {
    const recent = view.clock - pointer.at < 4;
    const working = JOB_SCENES.has(s.name);
    const place = PLACES[s.name] ?? (working ? null : PLACES.standing);
    const free = 1 - s.calm;

    for (const agent of s.agents) {
      const p = pose;
      p.x = agent.x;
      p.y = agent.y;
      p.size = agent.size;
      p.z = p.spin = p.roll = 0;
      place?.(s, agent, agent.index / max(1, s.agents.length - 1), p);

      const lookX = recent
        ? clamp((pointer.x - p.x) / (view.width * 0.3), -1, 1)
        : sin(view.clock * 0.7 + agent.index * 2) * 0.6;
      const lookY = recent
        ? clamp((pointer.y - p.y) / (view.height * 0.3), -1, 1)
        : sin(view.clock * 0.45 + agent.index) * 0.35;
      agent.ry = damp(agent.ry, lookX * 0.7, 7, dt);
      agent.rx = damp(agent.rx, -lookY * 0.4, 7, dt);

      const { holder } = agent;
      holder.visible = p.z < view.distance - p.size;
      holder.position(p.x, p.y, p.z);
      holder.scale(max(0.001, p.size));
      holder.rotation(agent.rx * free, agent.ry * free + p.spin, p.roll);
      agent.animate(view.clock, dt, { surprise: 0, working, job: s.hold01 });

      if (s.dive) {
        const close = s.calm > 0.5;
        s.dive.fine.visible = close;
        s.dive.node.materials = close ? HIDDEN : s.dive.paint;
      }
      if (s.calm > 0) settle(agent.body, s.calm);
    }
  };
}
