import '../shared/tracking.js';
import { fetchAgents } from '../shared/agents/data.js';
import { afterFirstPaint, canAnimate } from '../shared/motion.js';

// "Voltar" returns to the exact place the visitor came from, when that was this site.
document.querySelector('.back').addEventListener('click', (e) => {
  if (!document.referrer.startsWith(location.origin) || history.length < 2) return;
  e.preventDefault();
  history.back();
});

// The Cal.com calendar, inside the page. Only this page loads anything from Cal.com.
const EMBED = 'https://app.cal.com';
const box = document.getElementById('calendar');
const status = box.querySelector('.status');
const link = box.dataset.link;

// Cal.com's own loader (https://cal.com/help/embedding/embed-instructions): it queues calls until embed.js arrives.
function loadCal() {
  const queue = (api, call) => api.q.push(call);
  window.Cal ||= function (...call) {
    const cal = window.Cal;
    if (!cal.loaded) {
      cal.ns = {};
      cal.q ||= [];
      const script = document.head.appendChild(document.createElement('script'));
      script.src = `${EMBED}/embed/embed.js`;
      script.onerror = () => fail();
      cal.loaded = true;
    }
    queue(cal, call);
  };
  return window.Cal;
}

// If the calendar cannot be shown here, the visitor can still open it on Cal.com.
function fail() {
  const open = Object.assign(document.createElement('a'), {
    className: 'cta',
    href: link,
    textContent: 'Marcar conversa grátis',
  });
  status.replaceChildren(open);
  status.hidden = false;
}

if (link.startsWith('[')) {
  status.textContent = `Falta colocar ${link} em src/site.config.js`;
} else {
  const Cal = loadCal();
  Cal('init', { origin: EMBED });
  Cal('inline', {
    elementOrSelector: '#calendar',
    calLink: new URL(link).pathname.replace(/^\/|\/$/g, ''),
    config: { layout: 'month_view', theme: 'light' },
  });
  Cal('ui', {
    theme: 'light',
    layout: 'month_view',
    hideEventTypeDetails: true,
    cssVarsPerTheme: { light: { 'cal-brand': '#000000' } },
  });
  Cal('on', { action: 'linkReady', callback: () => (status.hidden = true) });
  Cal('on', { action: 'linkFailed', callback: fail });
  Cal('on', {
    action: 'bookingSuccessful',
    callback: () =>
      dispatchEvent(
        new CustomEvent('fechoudia:click', { detail: { action: 'booked', place: 'schedule' } }),
      ),
  });
}

// The agents in 3D, around the calendar. Without them the still row beside the title stays.
if (canAnimate)
  afterFirstPaint(async () => {
    try {
      const [{ start }, agents] = await Promise.all([import('./stage.js'), fetchAgents()]);
      start(document.getElementById('stage'), agents);
    } catch (error) {
      console.warn('3D unavailable', error);
    }
  });
