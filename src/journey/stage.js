import { createAgentFactory } from '../shared/agents/agents.js';
import { BLACK, WHITE, color } from '../shared/engine/color.js';
import { createAdaptiveResolution } from '../shared/engine/adaptive-resolution.js';
import { identity } from '../shared/engine/matrix.js';
import { Node } from '../shared/engine/node.js';
import { CUT_HOLES, INSIDE_HOLES, PLAIN, createRenderer } from '../shared/engine/renderer.js';
import { clamp, damp, mix } from '../shared/math.js';
import { createCaptions } from './captions.js';
import { createCastAnimator, prepareDive } from './cast.js';
import { easeOut, smooth, stagger } from './easing.js';
import { createGlyphs } from './glyphs.js';
import { createLetterAnimator, letterColor, spell } from './letters.js';
import { setUpNavigation } from './navigation.js';
import { ACTS, ARRIVAL, DARK_SCENES, JOB_SCENES } from './storyboard.js';
import { createTransitions } from './transitions.js';

const { abs, max, min, PI } = Math;
const SLATS = 9;
const SLAT_DEPTH = 260;
const WALL = 1.5; // the wall of a rising scene, in screens

// Sides of the letters: the colour of the agent each phrase belongs to.
const SIDES = {
  bill: { rgb: color('#ff9900') },
  invoice: { rgb: color('#ff309b') },
  terminal: { rgb: color('#00cb74') },
  summary: { rgb: color('#1185ff') },
  accountant: { rgb: color('#9159ff') },
  gray: { rgb: color('#bdbdbd') },
};
const SIDE_ORDER = ['bill', 'invoice', 'terminal', 'summary', 'accountant'];
const FACE = { light: { rgb: WHITE }, dark: { rgb: BLACK } };
const HOLE = { light: { rgb: WHITE, hole: true }, dark: { rgb: BLACK, hole: true } };

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

function createScenes() {
  const acts = ACTS.map(({ id, lead, scenes }) => {
    const el = document.getElementById(id);
    const act = {
      el,
      pin: $('.pin', el),
      lead,
      scenes: [],
      length: 0,
      time: 0,
      top: 0,
      screens: 0,
    };
    for (const definition of scenes) {
      const { name, hold, length } = definition;
      act.scenes.push({
        ...definition,
        act,
        at: act.length,
        entry: act.scenes.at(-1)?.exit,
        dark: DARK_SCENES.has(name),
        el: name ? $(`[data-scene="${name}"]`, el) : null,
        matrix: identity(),
        nodes: [],
        letters: [],
        groups: [],
        agents: [],
        dive: null,
        // The list of agents: how much of it does not fit, how far it has run, and where it is cut.
        overflow: 0,
        scrolled: 0,
        top: 0,
        bottom: 0,
        // Progress, from 0 to 1, updated on every frame.
        enter: 1,
        arrive: 1,
        leave: 0,
        hold01: 0,
        dwell: 0,
        calm: 0,
        fade: 1,
        alpha: 1,
        // What the page currently shows, to only touch the HTML when something changes.
        frame: -1,
        live: false,
        opacity: null,
        transform: null,
        clip: '',
      });
      act.length += hold + length;
    }
    act.screens = act.length - lead + 1;
    return act;
  });
  return { acts, scenes: acts.flatMap((act) => act.scenes).filter((s) => s.el) };
}

// The same matrix of the 3D scene, for the HTML: the plain text turns along with it.
function cssMatrix(m) {
  const f = (i, sign = 1) => (abs(m[i]) < 1e-7 ? 0 : m[i] * sign).toFixed(6);
  return (
    `matrix3d(${f(0)},${f(1, -1)},${f(2)},0,${f(4, -1)},${f(5)},${f(6, -1)},0,` +
    `${f(8)},${f(9, -1)},${f(10)},0,${f(12)},${f(13, -1)},${f(14)},1)`
  );
}

export async function start({ agents: agentData, glyphs: glyphData }, showPlainPage) {
  const root = document.documentElement;
  const canvas = $('#stage');
  const narrow = matchMedia('(max-width: 760px)');
  const renderer = createRenderer(canvas, { far: 40000, stencil: true });

  const view = {
    width: 0,
    height: 0,
    distance: 0, // from the camera to the page
    clock: 0,
    born: -1,
    narrow,
    pointer: { x: 0, y: 0, at: -9 },
  };

  const resolution = createAdaptiveResolution(
    min(devicePixelRatio, narrow.matches ? 1.75 : 2),
    (ratio) => renderer.resize(view.width, view.height, ratio),
  );

  const { acts, scenes } = createScenes();
  const glyphs = createGlyphs(renderer, glyphData);
  const createAgent = createAgentFactory(renderer, agentData);
  for (const s of scenes) {
    // Black eyes on black scenes. The accountant's too: night comes in through them.
    const eyes = s.dark || s.name === 'accountant' ? FACE.dark : FACE.light;
    s.eyes = eyes;
    s.agents = [];
    cast(s, createAgent);
  }

  // Puts in the scene every agent this factory knows and the scene does not have yet.
  function cast(s, create) {
    for (const el of $$('[data-agent]', s.el)) {
      if (!create.has(el.dataset.agent) || s.agents.some((agent) => agent.el === el)) continue;
      s.agents.push(
        Object.assign(create(el.dataset.agent, s.eyes), {
          el,
          index: s.agents.length,
          x: 0,
          y: 0,
          size: 1,
          rx: 0,
          ry: 0,
        }),
      );
    }
  }

  // The agents of the demo scene carry on from where the same ones were in the scene before it.
  const ring = scenes.find((s) => s.name === 'review').agents;
  for (const agent of scenes.find((s) => s.name === 'demo').agents)
    agent.ring = ring.findIndex((other) => other.el.dataset.agent === agent.el.dataset.agent);

  const animateLetters = createLetterAnimator(view);
  const animateCast = createCastAnimator(view);
  const updateCaptions = createCaptions();
  const { drift, pass } = createTransitions(view);

  const slatPaint = { rgb: WHITE };
  const slatShape = renderer.geometry(
    new Float32Array([-0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 0]),
    new Uint16Array([0, 2, 1, 2, 3, 1]),
  );
  const slats = Array.from({ length: SLATS }, () => new Node(slatShape, slatPaint));
  const wallPaint = { rgb: WHITE };
  const wall = new Node(slatShape, wallPaint);

  /* ---------- Layout: the HTML leads, the 3D follows ---------- */

  const flow = $('.flow');
  let flowTop = 0;
  let flowBottom = 0;
  let measured = '';
  const pageSize = () =>
    `${document.body.offsetWidth} ${document.body.offsetHeight} ${innerHeight}`;

  function measure() {
    root.classList.add('ready');
    if (!acts.some((act) => act.pin === canvas.parentElement)) acts[0].pin.append(canvas);
    root.style.setProperty('--footer', `${$('footer').offsetHeight}px`);
    for (const act of acts) act.el.style.setProperty('--screens', act.screens);
    view.width = acts[0].pin.clientWidth;
    view.height = acts[0].pin.clientHeight;
    view.distance = renderer.resize(view.width, view.height, resolution.ratio);

    // All writes first, then all reads: the browser computes the layout only once.
    for (const act of acts) act.pin.style.perspective = `${view.distance}px`;
    for (const s of scenes) s.el.style.transform = 'none';
    for (const act of acts) {
      act.top = act.el.getBoundingClientRect().top + scrollY;
      act.frame = act.pin.getBoundingClientRect();
    }
    for (const s of scenes) measureScene(s);
    const box = flow.getBoundingClientRect();
    flowTop = box.top + scrollY;
    flowBottom = box.bottom + scrollY;
    measured = pageSize();
    for (const s of scenes) s.el.style.transform = s.transform ?? '';

    const near = (view.distance - SLAT_DEPTH) / view.distance;
    slats.forEach((slat, i) => {
      slat.scale(view.width * near * 1.04, ((view.height * near) / SLATS) * 1.03, 1);
      slat.position(0, view.height * near * (0.5 - (i + 0.5) / SLATS), SLAT_DEPTH);
    });
  }

  function measureScene(s) {
    const { frame } = s.act;
    const centre = (box) => ({
      x: box.left + box.width / 2 - frame.left - view.width / 2,
      y: frame.top + view.height / 2 - box.top - box.height / 2,
    });

    s.letters = [];
    s.groups = $$('.type-3d', s.el).map((el) => {
      const group = centre(el.getBoundingClientRect());
      const letters = spell(el, {
        glyphs,
        frame,
        face: s.dark ? FACE.light : FACE.dark,
        sideFor: (own, index) => letterColor(s, own, index, SIDES, SIDE_ORDER),
      });
      for (const letter of letters) letter.group = group;
      s.letters.push(...letters);
      return group;
    });
    for (const agent of s.agents) {
      const box = agent.el.getBoundingClientRect();
      Object.assign(agent, centre(box));
      agent.size = (min(box.width, box.height) * 0.43) / max(agent.halfWidth, agent.halfHeight);
      // Where the agent lives inside the window: its icon in the sidebar or, without one, the name at the top.
      const tabs = $$('[data-tab]', s.el);
      const tab = tabs.find((el) => el.dataset.tab === agent.el.dataset.agent);
      // The name is centred in the bar at the top, and may still be empty when this is measured.
      const home = tab?.offsetWidth ? tab : $('.chat-top', s.el);
      if (home) {
        const place = home.getBoundingClientRect();
        agent.order = tab ? tabs.indexOf(tab) : agent.index;
        agent.home = {
          ...centre(place),
          size: (min(place.width, place.height) * 0.4) / max(agent.halfWidth, agent.halfHeight),
        };
      }
    }
    if (s.name === 'roster') measureRoster(s, centre);
    s.nodes = [...s.agents.map((agent) => agent.holder), ...s.letters.map((letter) => letter.node)];
    if (s.exit === 'eye')
      s.dive = prepareDive(view, s.agents[0], s.name === 'accountant' ? HOLE.dark : HOLE.light);
  }

  // The agents of the list start where the same ones are in the window (the others, just below them)
  // and circle the title in two rings before sitting down.
  function measureRoster(s, centre) {
    const day = scenes.find((other) => other.name === 'demo').agents;
    const grown = 1.0225; // how much that scene has grown by its end (see `drift`)
    const last = day.reduce((a, b) => (b.home.y < a.home.y ? b : a)).home;
    const door = { x: last.x * grown, y: (last.y - last.size * 3) * grown, size: 0 };
    const unit = min(view.width, view.height) * (narrow.matches ? 0.065 : 0.062);
    let extras = 0;
    s.agents.forEach((agent, i) => {
      const twin = day.find((other) => other.id === agent.id)?.home;
      agent.main = !!twin;
      agent.order = twin ? day.findIndex((other) => other.id === agent.id) : extras++;
      agent.start = twin ? { x: twin.x * grown, y: twin.y * grown, size: twin.size * grown } : door;
      agent.ring = i % 2;
      agent.angle = ((i - agent.ring) / 20) * PI * 2 + agent.ring * 0.3;
      const varied = [1.25, 0.8, 1.05, 0.7, 1.4, 0.9, 1.15, 0.75, 1, 0.85][(i * 3) % 10];
      agent.ringSize = (unit * varied * (twin ? 1.15 : 1)) / max(agent.halfWidth, agent.halfHeight);
      agent.y -= s.scrolled; // measured with the list already run up
    });
    const list = $('.roster-list', s.el);
    const box = list.getBoundingClientRect();
    s.overflow = max(0, $('.roster-scroll', list).offsetHeight - list.clientHeight);
    s.top = centre(box).y + box.height / 2;
    s.bottom = s.top - box.height;
  }

  /* ---------- Frame ---------- */

  let last = 0;
  let request = 0;
  let frames = 0;
  let lost = false;

  const visibleButtons = new Set();
  for (const button of $$('.flow .cta'))
    new IntersectionObserver(
      ([entry]) =>
        entry.intersectionRatio >= 0.6 ? visibleButtons.add(button) : visibleButtons.delete(button),
      { threshold: [0, 0.6], rootMargin: '-70px 0px 0px' },
    ).observe(button);

  const flags = {};
  function setFlag(name, on) {
    on = !!on;
    if (flags[name] === on) return;
    flags[name] = on;
    root.classList.toggle(name, on);
  }

  function showText(s, opacity, transform, live) {
    if (s.opacity !== opacity) s.el.style.opacity = s.opacity = opacity;
    if (s.transform !== transform) s.el.style.transform = s.transform = transform;
    if (s.live !== live) s.el.classList.toggle('live', (s.live = live));
  }

  function rest(s, enter, arrive) {
    s.enter = enter;
    s.arrive = arrive;
    s.leave = s.hold01 = s.dwell = s.calm = 0;
    s.fade = s.alpha = 1;
    identity(s.matrix);
  }

  function drawBlinds(to, e) {
    slatPaint.rgb = to.dark ? BLACK : WHITE;
    slats.forEach((slat, n) => {
      const k = easeOut(stagger(e / 0.62, n / (SLATS - 1), 1.2));
      slat.rotation(((1 - k) * -PI) / 2, 0, 0);
      slat.visible = k > 0.004;
    });
    renderer.render(slats);
    renderer.clearDepth();
  }

  // A scene that stands up brings its own wall. Returns how much of the screen, from the bottom, it covers.
  function drawWall(to) {
    wallPaint.rgb = to.dark ? BLACK : WHITE;
    wall.scale(view.width * 8, view.height * WALL, 1); // wide: its sides never show
    wall.position(0, 0, -2);
    renderer.render([wall], { parent: to.matrix });
    renderer.clearDepth();
    const m = to.matrix;
    const top = (view.height * WALL) / 2;
    const y = m[5] * top - m[9] * 2 + m[13];
    const z = m[6] * top - m[10] * 2 + m[14];
    return clamp(view.height / 2 + (y * view.distance) / (view.distance - z), 0, view.height);
  }

  // The HTML is above the canvas: what the wall has covered is cut out of it.
  function cover(s, px) {
    // The scene is slightly scaled around its centre (see `drift`), so the cut is too.
    const half = view.height / 2;
    const clip =
      px > 0 ? `inset(0 0 ${(half - (half - px) / s.matrix[0] + 1).toFixed(1)}px 0)` : '';
    if (s.clip !== clip) s.el.style.clipPath = s.clip = clip;
  }

  // The next scene is born where the eye really is, not where it should be.
  function followEye(from, to, e) {
    const [x, y, z] = from.dive.node.world.subarray(12, 15);
    const k = 1 - smooth((e - 0.55) / 0.45);
    const perspective = view.distance / (view.distance - min(z, view.distance * 0.6));
    to.matrix[12] = mix(to.matrix[12], x * perspective, k);
    to.matrix[13] = mix(to.matrix[13], y * perspective, k);
  }

  function drawScene(s, dt, mode, sharesSpace) {
    animateLetters(s, dt);
    animateCast(s, dt);
    updateCaptions(s);
    if (s.name === 'closing') s.fade = smooth((s.arrive - 0.62) / 0.3);
    if (s.alpha >= 0.004) renderer.render(s.nodes, { parent: s.matrix, alpha: s.alpha, mode });
    if (!sharesSpace || s.alpha < 0.35) renderer.clearDepth();

    const huge = s.matrix[0] ** 2 + s.matrix[1] ** 2 > 9;
    const opacity = huge ? 0 : clamp(s.fade);
    const transform = opacity > 0 ? cssMatrix(s.matrix) : 'none';
    showText(s, opacity.toFixed(3), transform, opacity > 0.6 && s.leave < 0.3);
    s.frame = frames;
  }

  function drawAct(act, dt) {
    if (canvas.parentElement !== act.pin) act.pin.append(canvas);
    let i = act.scenes.length - 1;
    while (i && act.time < act.scenes[i].at) i--;
    const from = act.scenes[i];
    const to = act.scenes[i + 1];
    const local = act.time - from.at;
    const e = from.length ? clamp((local - from.hold) / from.length) : 0;
    const passing = e > 0 && to;

    rest(from, 1, 1);
    from.leave = e;
    from.hold01 = clamp(local / (from.hold + (JOB_SCENES.has(from.name) ? from.length * 0.35 : 0)));
    from.dwell = clamp(local / from.hold);
    if (passing) {
      const delay = ARRIVAL[from.exit];
      rest(to, e, delay ? clamp((e - delay) / (1 - delay)) : 1);
      pass(from.exit, e, from, to);
      drift(to);
    }
    drift(from);

    if (act.dark !== from.dark) act.pin.style.background = (act.dark = from.dark) ? '#000' : '#fff';

    renderer.clear();
    let covered = 0;
    const through = passing && from.exit === 'eye';
    const sharesSpace = from.exit === 'cube' || from.exit === 'tumble'; // both faces of the cube
    if (from.el) drawScene(from, dt, through ? CUT_HOLES : PLAIN, sharesSpace);
    if (passing) {
      if (from.exit === 'blinds') drawBlinds(to, e);
      if (from.exit === 'rise') covered = drawWall(to);
      if (through) followEye(from, to, e);
      drawScene(to, dt, through ? INSIDE_HOLES : PLAIN, sharesSpace);
    }
    if (from.el) cover(from, covered);
    if (to?.el) cover(to, 0);
    // Agents that fly over the window of the day, or over the list on their way to its lines,
    // are drawn above the HTML, not under it.
    setFlag(
      'stage-front',
      passing ? from.exit === 'assemble' || from.exit === 'zoom' : from.name === 'roster',
    );
    return { from, to, e, covered };
  }

  function frame(now) {
    request = requestAnimationFrame(frame);
    const elapsed = (now - last) / 1000;
    const dt = min(0.034, elapsed || 0.016);
    const y = scrollY;
    const { height } = view;
    last = now;
    view.clock += dt;

    let current = null;
    for (const act of acts) {
      const target = clamp((y - act.top) / height + act.lead, 0, act.length);
      act.time = abs(target - act.time) > 4 ? target : damp(act.time, target, 9, dt);
      if (abs(target - act.time) < 0.0004) act.time = target;
      if (y > act.top - height && y < act.top + act.screens * height) current = act;
    }

    // The top of the screen (header) and the bottom (fixed button) can be over different colours.
    let night = y >= flowBottom;
    let nightBelow = night;
    let buttonVisible = visibleButtons.size > 0;
    if (current) {
      const { from, to, e, covered } = drawAct(current, dt);
      if (current === acts[1]) {
        // The last act rises from below: its blinds turn the bottom dark long before the top.
        const { hold, length } = current.scenes[0];
        night ||= current.time > hold + length * 0.12 && y > current.top - 40;
        nightBelow ||= current.time > hold + length * 0.5;
      } else {
        night ||= from.dark ? e <= 0.1 || to?.dark : e > 0.74 && to?.dark;
        nightBelow = night;
        // A wall that rises reaches the bottom of the screen long before the top.
        if (e > 0 && to && from.exit === 'rise') {
          night = to.dark === covered > view.height - 40;
          nightBelow = to.dark === covered > 60;
        }
      }
      buttonVisible ||=
        (from.name === 'hero' && e < 0.1) ||
        from.name === 'closing' ||
        (to?.name === 'closing' && e > 0.9);
    }
    for (const s of scenes) if (s.frame !== frames) showText(s, '0', 'none', false);

    const end = acts[1];
    setFlag('dark', night);
    setFlag('dark-below', nightBelow);
    setFlag(
      'in-flow',
      (y > flowTop - height + 2 && y < flowBottom) || y > end.top + (end.screens - 1) * height + 2,
    );
    setFlag('dock-on', !buttonVisible);

    frames++;
    resolution.update(elapsed, dt);
  }

  function run() {
    cancelAnimationFrame(request);
    if (document.hidden || lost) return;
    last = performance.now();
    request = requestAnimationFrame(frame);
  }

  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    cancelAnimationFrame(request);
    showPlainPage();
  });
  document.addEventListener('visibilitychange', run);

  const point = (e) => {
    view.pointer.x = e.clientX - view.width / 2;
    view.pointer.y = view.height / 2 - e.clientY;
    view.pointer.at = view.clock;
  };
  addEventListener('pointermove', point, { passive: true });
  addEventListener('pointerdown', point, { passive: true });

  await document.fonts?.ready;
  const openAnchor = setUpNavigation({ view, acts, scenes });
  measure();
  root.classList.add('webgl');
  view.born = 0;
  openAnchor();

  // The rest of the family arrives later, on its own: the list of agents takes them in.
  async function addAgents(loading) {
    const { buffer, manifest } = await loading;
    if (lost) return;
    const create = createAgentFactory(renderer, buffer, manifest);
    for (const s of scenes) cast(s, create);
    measure();
  }

  let timer;
  new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!lost && pageSize() !== measured) measure();
    }, 150);
  }).observe(document.body);
  run();
  return { addAgents };
}
