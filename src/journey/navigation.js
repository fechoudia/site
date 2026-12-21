import { clamp, mix } from '../shared/math.js';
import { easeOut } from './easing.js';

const CLOSING = 300; // the veil takes this long to close (see `.veil` in the styles)

// Menu links, keyboard focus and page anchors, translated into positions of the scroll-driven stage.
export function setUpNavigation({ view, acts, scenes }) {
  const root = document.documentElement;
  const jump = (top) => scrollTo({ top, behavior: 'instant' });

  // Where to stop so that a scene is fully readable.
  function positionOf(s) {
    if (s.name === 'hero') return s.act.top + (s.at - s.act.lead) * view.height;
    const inside = s.hold * (s.name === 'price' ? 0.65 : 0.5);
    return s.act.top + (s.at + inside - s.act.lead) * view.height + 2;
  }

  // Short trips scroll all the way. Long ones fade to a plain veil where they are and fade back on the destination,
  // already in place: running through the scenes in between would flash strong colours (unsafe for people with
  // epilepsy) and show them in pieces.
  const veil = document.body.appendChild(document.createElement('div'));
  veil.className = 'veil';
  veil.setAttribute('aria-hidden', 'true');

  let trip = 0;
  const cancel = () => {
    trip++;
    veil.classList.remove('closed');
  };

  const glide = (id, from, to, duration, ease) =>
    new Promise((resolve) => {
      const start = performance.now();
      (function step(now) {
        if (id !== trip) return resolve(false);
        const k = clamp((now - start) / duration);
        jump(mix(from, to, ease(k)));
        if (k < 1) requestAnimationFrame(step);
        else resolve(true);
      })(start);
    });

  async function travel(to) {
    cancel();
    const id = trip;
    const from = scrollY;
    const end = clamp(to, 0, root.scrollHeight - innerHeight);
    const way = Math.sign(end - from);
    const screens = Math.abs(end - from) / view.height;
    if (screens < 0.01) return;
    if (screens <= 3) {
      const ease = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);
      await glide(id, from, end, 700 + screens * 350, ease);
      return;
    }
    veil.style.background = root.classList.contains('dark') ? '#000' : '#fff';
    veil.classList.add('closed');
    if (!(await glide(id, from, from + way * view.height * 0.04, CLOSING, easeOut))) return;
    const near = end - way * view.height * 0.04;
    jump(near);
    for (const act of acts)
      act.time = clamp((near - act.top) / view.height + act.lead, 0, act.length);
    // Two frames, so the destination is drawn before it is shown.
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    if (id !== trip) return;
    veil.classList.remove('closed');
    await glide(id, near, end, 900, easeOut);
  }

  const sceneOf = (el) => scenes.find((s) => s.el === el);

  document.addEventListener('click', (e) => {
    const id = e.target.closest('header a[href^="#"]')?.hash.slice(1);
    const el = id && document.getElementById(id);
    if (!el || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    history.replaceState(null, '', `#${id}`);
    const s = sceneOf(el);
    travel(s ? positionOf(s) : el.getBoundingClientRect().top + scrollY);
  });

  // The visitor's own movement always wins.
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown'])
    addEventListener(type, cancel, { passive: true, capture: true });

  document.addEventListener('focusin', (e) => {
    const s = sceneOf(e.target.closest?.('.scene'));
    if (s && !s.live && e.target.matches(':focus-visible')) jump(positionOf(s));
  });

  return function openAnchor() {
    const s = location.hash && sceneOf(document.getElementById(location.hash.slice(1)));
    if (s) jump(positionOf(s));
  };
}
