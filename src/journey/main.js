import '../shared/tracking.js';
import { fetchAgents, fetchMoreAgents } from '../shared/agents/data.js';
import { setUpDock } from '../shared/dock.js';
import { afterFirstPaint, reducedMotion } from '../shared/motion.js';
import { fetchGlyphs } from './data.js';

const root = document.documentElement;

// Without 3D the page is still complete, only as plain flowing text.
function showPlainPage() {
  root.classList.remove('motion', 'webgl', 'ready', 'dark', 'dark-below', 'in-flow');
  for (const el of document.querySelectorAll('.scene, .day h3, .day span'))
    el.removeAttribute('style');
  document.querySelector('.chat').classList.remove('live');
  document.documentElement.classList.remove('stage-front');
  setUpDock();
}

async function load() {
  try {
    const [{ start }, agents, glyphs] = await Promise.all([
      import('./stage.js'),
      fetchAgents(),
      fetchGlyphs(),
    ]);
    const stage = await start({ agents, glyphs }, showPlainPage);
    // The rest of the family is only seen far down the page: it waits for a quiet moment.
    const later = window.requestIdleCallback ?? ((run) => setTimeout(run, 1200));
    later(() =>
      stage.addAgents(fetchMoreAgents()).catch((error) => console.warn('more agents', error)),
    );
  } catch (error) {
    console.warn('3D unavailable', error);
    showPlainPage();
  }
}

if (root.classList.contains('motion')) {
  afterFirstPaint(load);
  reducedMotion.addEventListener('change', () => location.reload());
} else setUpDock();
