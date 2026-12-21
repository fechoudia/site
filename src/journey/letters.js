import { Node } from '../shared/engine/node.js';
import { clamp, damp, mix } from '../shared/math.js';
import { bounce, easeOut, overshoot, smooth, stagger } from './easing.js';
import { HOURS, HOUR_TURN, JOB_SCENES, beat, rosterTitleOut } from './storyboard.js';

const { sin, cos, abs, exp, hypot, PI, max } = Math;
const TURN = PI * 2;

// Turns each letter of the HTML into a solid, exactly where the browser drew it.
export function spell(el, { glyphs, frame, face, sideFor }) {
  const letters = [];
  const range = document.createRange();
  const size = parseFloat(getComputedStyle(el).fontSize);
  const weight = el.classList.contains('thin') ? 200 : 800;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let text; (text = walker.nextNode());)
    for (let i = 0; i < text.length; i++) {
      const letter = text.data[i];
      if (!letter.trim()) continue;
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      const box = range.getBoundingClientRect();
      const { geometry, centre } = glyphs.solid(letter, weight);
      const own = text.parentElement.closest('[data-color]')?.dataset.color;
      letters.push({
        node: new Node(geometry, face, sideFor(own, letters.length)),
        size,
        x: box.left + centre * size - frame.left - frame.width / 2,
        y: frame.top + frame.height / 2 - ((box.top + box.bottom) / 2 + glyphs.drop * size),
        a: Math.random() * 2 - 1,
        b: Math.random() * 2 - 1,
        index: letters.length,
        u: 0,
        lift: 0,
      });
    }
  for (const letter of letters)
    letter.u = letters.length > 1 ? letter.index / (letters.length - 1) : 0;
  return letters;
}

export function createLetterAnimator(view) {
  const { pointer } = view;
  const alarm = () => clamp(sin(view.clock * 2.1) * 4 - 2.2);

  // Every scene moves its letters in its own way. `l` is the letter, `k` its progress, `p` its pose.
  const ENTER = {
    family(l, k, p) {
      const j = easeOut(k);
      p.x *= j;
      p.y *= j;
      p.z = -5200 * (1 - j);
      p.ry = (1 - j) * PI * 1.5;
      p.s = clamp(k * 6);
    },
    bill(l, k, p) {
      p.y += (1 - bounce(k)) * view.height * 0.9;
      p.rz = (1 - k) * l.a;
    },
    invoice(l, k, p) {
      p.ry = (1 - easeOut(k)) * -PI;
      p.s = easeOut(k * 2);
      p.z = (1 - easeOut(k)) * 500;
    },
    terminal(l, k, p) {
      p.rx = (1 - easeOut(k)) * -TURN * 1.5;
      p.s = clamp(k * 5);
    },
    summary(l, k, p) {
      p.s = max(0, overshoot(k));
      p.y -= (1 - overshoot(k)) * l.size;
    },
    accountant(l, k, p) {
      const j = easeOut(k);
      p.x *= 1 + (1 - j) * 1.1;
      p.s = clamp(k * 5);
      p.ry = (1 - j) * (p.x > 0 ? -1.4 : 1.4);
    },
    review(l, k, p) {
      const j = easeOut(k);
      const a = (1 - j) * (2 + l.a);
      const { x, y } = p;
      const f = 1 + (1 - j) * 1.6;
      p.x = (x * cos(a) - y * sin(a)) * f;
      p.y = (x * sin(a) + y * cos(a)) * f;
      p.z = -2400 * (1 - j);
      p.ry = (1 - j) * PI * 2;
      p.s = clamp(k * 5);
    },
    clock(l, k, p, s) {
      if (l.group === s.groups[0]) rollDown(l, easeOut(k), p, k);
    },
    closing(l, k, p) {
      const j = easeOut(k);
      p.z = (1 - j) * view.distance * 0.97;
      p.x = mix(l.x * 0.3 + l.a * 260, l.x, j);
      p.y = mix(l.y * 0.3 + l.b * 200, l.y, j);
      p.rx = (1 - j) * l.a * 3;
      p.ry = (1 - j) * l.b * 4;
      p.s = k > 0 ? 1 : 0;
    },
  };

  const LEAVE = {
    hero(l, k, p) {
      const j = k * (0.25 + 0.75 * k);
      p.z += j * view.distance * 1.35;
      p.x += l.x * j * 0.25 + l.a * j * 240;
      p.y += l.y * j * 0.25 + l.b * j * 200;
      p.rx += l.a * k * 2.6;
      p.ry += l.b * k * 3.4;
    },
    family(l, k, p) {
      const j = k * (0.25 + 0.75 * k);
      const d = hypot(l.x, l.y) || 1;
      p.x += (l.x / d) * j * view.width * 1.1;
      p.y += (l.y / d) * j * view.height * 1.2;
      p.z += j * 500;
      p.rz = l.a * j * 5;
      p.ry = l.b * j * 5;
    },
  };

  const HOLD = {
    bill(l, s, p) {
      const k = alarm() * (1 - s.calm);
      p.rz += sin(view.clock * 44 + l.index) * 0.07 * k;
      p.y += abs(sin(view.clock * 22 + l.index)) * l.size * 0.05 * k;
    },
    invoice(l, s, p) {
      p.ry += smooth(stagger(clamp(s.hold01 * 1.5 - 0.25), l.u)) * TURN;
    },
    terminal(l, s, p) {
      p.rx += smooth(stagger(clamp(s.hold01 * 1.5 - 0.25), l.u, 1.4)) * TURN;
    },
    summary(l, s, p) {
      p.y += abs(sin(clamp(s.hold01 * 7 - l.u * 1.2, 0, 7) * PI)) * l.size * 0.16;
    },
    accountant(l, s, p) {
      const q = max(0, sin(s.hold01 * PI * 3)) ** 3;
      p.x *= 1 - q * 0.13;
      p.ry += (l.x > 0 ? -1 : 1) * q * 0.9;
    },
  };

  function rollDown(l, j, p, appear) {
    p.y -= (1 - j) * l.size * 1.4;
    p.rx = (1 - j) * -PI * 0.8;
    p.s = clamp(appear * 5);
  }

  function clockScene(l, s, p) {
    const [first, second] = s.groups;
    if (l.group === second) {
      // The sentence is only completed when the day changes.
      const j = easeOut(stagger(beat(s, HOURS[5], 0.16), l.u));
      rollDown(l, j, p, j);
    } else if (l.group === first) {
      // Alone, it sits in the middle; then it makes room.
      p.x -= first.x * (1 - smooth(beat(s, HOURS[5] - 0.05, 0.12)));
    } else {
      // The clock: each hour rolls into the place of the previous one. With the agents, it goes back.
      const n = s.groups.indexOf(l.group) - 2;
      const opening = s.enter < 1 ? clamp((s.arrive - 0.3) / 0.7) : 1;
      const coming = n ? beat(s, HOURS[n], HOUR_TURN) : opening;
      const a = 1 - easeOut(stagger(coming, l.u, 0.5));
      const b = n < 5 ? smooth(stagger(beat(s, HOURS[n + 1], HOUR_TURN), l.u, 0.5)) : 0;
      const t = (a * (n === 3 ? 1 : -1) + b * (n === 2 ? -1 : 1)) * PI * 0.5;
      const radius = l.size * 0.52;
      p.y += sin(t) * radius;
      p.z += (cos(t) - 1) * radius;
      p.rx = -t;
      p.s = clamp((1 - max(a, b)) * 2.6);
    }
  }

  // The title of the list of agents comes from far away into the middle of the rings, and later flies past.
  function rosterScene(l, s, p) {
    const k = s.enter < 1 ? easeOut(stagger(clamp((s.enter - 0.3) / 0.55), l.u)) : 1;
    const out = smooth(stagger(rosterTitleOut(s), l.u, 0.5));
    p.z = (k - 1) * 2200 + out * view.distance * 1.1;
    p.x += l.x * out * 0.35 + l.a * out * 200;
    p.y += l.y * out * 0.35 + l.b * out * 160;
    p.ry = (1 - k) * PI + l.b * out * 3;
    p.s = clamp(k * 5) * (out < 1 ? 1 : 0);
  }

  function priceScene(l, s, p) {
    const [first, second] = s.groups;
    if (l.group !== second) {
      p.ry += sin(clamp((s.hold01 - 0.02) / 0.4) * PI) * 0.5;
      return;
    }
    // One price splits in two.
    const k = smooth((s.hold01 - 0.06) / 0.5);
    const a = (1 - k) * TURN;
    const dx = l.x - second.x;
    p.x = mix(first.x, second.x, k) + dx * cos(a);
    p.y = l.y + (first.y - second.y) * (1 - k);
    p.z = -dx * sin(a) + sin(k * PI) * 420 - (1 - k) * 60;
    p.ry = a;
    p.s = smooth(k / 0.12);
  }

  const p = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, depth: 1 };

  return function animateLetters(s, dt) {
    const recent = view.clock - pointer.at < 3;
    const hand = smooth((s.enter - 0.6) / 0.4) * (1 - smooth(s.leave * 2.5));
    const grow = s.name === 'hero' ? easeOut((view.clock - view.born) / 0.9) : 1;
    const enter = s.enter < 1 && ENTER[s.name];
    const leave = s.leave > 0 && LEAVE[s.name];
    const hold = HOLD[s.name];
    const isStep = s.name.startsWith('step-');

    for (const l of s.letters) {
      p.x = l.x;
      p.y = l.y;
      p.z = p.rx = p.ry = p.rz = 0;
      p.s = p.depth = 1;

      if (hold) hold(l, s, p);
      if (enter) enter(l, stagger(s.arrive, s.name === 'closing' ? (l.a + 1) / 2 : l.u), p, s);
      if (leave) leave(l, stagger(s.leave, (l.b + 1) / 2, 0.5), p);
      if (s.name === 'clock') clockScene(l, s, p);
      else if (s.name === 'price') priceScene(l, s, p);
      else if (s.name === 'roster') rosterScene(l, s, p);
      else if (isStep) {
        p.ry = mix(0.4, -0.5, smooth((s.enter * 0.6 + s.hold01 + s.leave * 0.6) / 2.2));
        p.depth = 1.7;
      }

      // Letters rise off the page under the pointer; after scrolling, the effect fades away slowly.
      const dx = pointer.x - l.x;
      const dy = pointer.y - l.y;
      const near = recent ? exp(-(dx * dx + dy * dy) / (l.size * l.size * 1.1)) * hand : 0;
      l.lift = damp(l.lift, near, 6, dt);
      if (l.lift > 0.001) {
        p.z += l.lift * l.size * 0.5;
        p.ry += clamp(dx / l.size, -1, 1) * l.lift * 0.8;
        p.rx -= clamp(dy / l.size, -1, 1) * l.lift * 0.5;
      }

      const { node } = l;
      const size = l.size * p.s;
      node.visible = p.s > 0.001 && p.z < view.distance - 40;
      node.position(p.x, p.y, p.z);
      node.rotation(p.rx, p.ry, p.rz);
      node.scale(size, size, max(0.001, size * grow * p.depth));
    }
  };
}

export const letterColor = (s, own, index, sides, order) => {
  if (sides[own]) return sides[own];
  if (JOB_SCENES.has(s.name)) return sides[s.name];
  return sides[s.agents.length === 1 ? s.agents[0].id : order[index % order.length]];
};
