import { createAgentFactory } from '../shared/agents/agents.js';
import { WHITE } from '../shared/engine/color.js';
import { createRenderer } from '../shared/engine/renderer.js';
import { clamp, damp } from '../shared/math.js';

const { sin, cos, abs, min, max } = Math;

// Where each agent stands on a wide screen: which side of the calendar, how far from it and how far down it
// (in pixels and as a share of its height), and how tall. On a narrow screen they line up beside the name.
const CARD = 380; // half the width of the calendar itself, which Cal.com centres in its frame
const AROUND = {
  terminal: [-1, 96, 0.2, 112],
  invoice: [-1, 150, 0.7, 184],
  bill: [1, 70, -0.22, 150],
  summary: [1, 104, 0.2, 104],
  accountant: [1, 168, 0.68, 212],
};
const ROW = {
  bill: [0.5, 38, 40],
  invoice: [0.62, 40, 50],
  terminal: [0.74, 36, 38],
  summary: [0.85, 40, 46],
  accountant: [0.95, 37, 34],
};

// The five agents, in 3D, spread around the calendar.
// They look at the pointer; while it is inside the calendar (another site, which tells nothing
// about the pointer) they look at the calendar.
export function start(canvas, agentData) {
  const renderer = createRenderer(canvas, { far: 9000 });
  const createAgent = createAgentFactory(renderer, agentData);
  const agents = [...document.querySelectorAll('.crew [data-agent]')].map((el, index) =>
    Object.assign(createAgent(el.dataset.agent, { rgb: WHITE }), {
      el,
      index,
      rx: 0,
      ry: 0,
      lean: 0,
    }),
  );
  const nodes = agents.map((agent) => agent.holder);
  const calendar = document.getElementById('calendar');
  const pointer = { x: 0, y: 0, at: -9, inCalendar: false };
  let width = 0;
  let height = 0;
  let centre = { x: 0, y: 0 };
  let clock = 0;
  let last = 0;
  let request = 0;

  // Positions in the page, from the centre of the screen, with the page at the top.
  const place = (box) => ({
    x: box.left + box.width / 2 - width / 2,
    y: height / 2 - (box.top + scrollY + box.height / 2),
  });

  function measure() {
    width = innerWidth;
    height = innerHeight;
    renderer.resize(width, height, min(devicePixelRatio, 2));
    const box = calendar.getBoundingClientRect();
    centre = place(box);
    const top = height / 2 - (box.top + scrollY);
    // The room beside the calendar decides how big they can be; without enough of it they go to the row.
    const room = (width / 2 - CARD) / 340;
    for (const agent of agents) {
      const id = agent.el.dataset.agent;
      if (room >= 0.6) {
        const k = min(1, room);
        const [side, away, down, tall] = AROUND[id];
        agent.tall = tall * k;
        agent.x = centre.x + side * (CARD + away * k);
        agent.y = top - down * box.height;
      } else {
        const [x, y, tall] = ROW[id];
        agent.tall = tall;
        agent.x = (x - 0.5) * width;
        agent.y = height / 2 - y;
      }
      agent.size = (agent.tall * 0.5) / max(agent.halfWidth, agent.halfHeight);
    }
  }

  function frame(now) {
    request = requestAnimationFrame(frame);
    const dt = min(0.034, (now - last) / 1000 || 0.016);
    last = now;
    clock += dt;
    const scroll = scrollY;
    const watching = pointer.inCalendar;
    const recent = watching || clock - pointer.at < 4;
    // Inside the calendar the eyes wander a little over it, as if following the choice.
    const targetX = watching ? centre.x + cos(clock * 0.9) * 90 : pointer.x;
    const targetY = watching ? centre.y + scroll + sin(clock * 1.3) * 70 : pointer.y;

    for (const agent of agents) {
      const y = agent.y + scroll;
      const lookX = recent
        ? clamp((targetX - agent.x) / 420, -1, 1)
        : sin(clock * 0.7 + agent.index * 2) * 0.6;
      const lookY = recent
        ? clamp((targetY - y) / 420, -1, 1)
        : sin(clock * 0.45 + agent.index) * 0.35;
      agent.ry = damp(agent.ry, lookX * 0.5, 7, dt);
      agent.rx = damp(agent.rx, -lookY * 0.32, 7, dt);
      agent.lean = damp(agent.lean, recent ? lookX : 0, 4, dt);

      const hop = abs(sin(clock * 1.9 + agent.index * 1.3)) * agent.tall * 0.05;
      agent.holder.position(agent.x + agent.lean * agent.tall * 0.06, y + hop, agent.index * 20);
      agent.holder.scale(agent.size);
      agent.holder.rotation(agent.rx, agent.ry, -agent.lean * 0.1);
      agent.animate(clock, dt, { surprise: 0, working: false, job: 0 });
    }
    renderer.clear();
    renderer.render(nodes);
  }

  function run() {
    cancelAnimationFrame(request);
    if (document.hidden) return;
    last = performance.now();
    request = requestAnimationFrame(frame);
  }

  const point = (e) => {
    pointer.x = e.clientX - width / 2;
    pointer.y = height / 2 - e.clientY;
    pointer.at = clock;
  };
  addEventListener('pointermove', point, { passive: true });
  addEventListener('pointerdown', point, { passive: true });
  calendar.addEventListener('pointerenter', () => (pointer.inCalendar = true));
  calendar.addEventListener('pointerleave', () => (pointer.inCalendar = false));
  new ResizeObserver(measure).observe(document.body);
  document.addEventListener('visibilitychange', run);
  canvas.addEventListener('webglcontextlost', () => {
    cancelAnimationFrame(request);
    document.documentElement.classList.remove('webgl');
  });

  measure();
  document.documentElement.classList.add('webgl');
  run();
}
