import { clamp } from '../math.js';

// When, on the way into the scene (0 to 1), the agent number `order` reaches its place in the window.
export const takeoff = (order) => 0.06 + order * 0.13;
export const landing = (order) => takeoff(order) + 0.4;

// Which stretch of the day is on and how far into it, as `progress` goes from 0 to 1.
export function dayMoment(progress, count) {
  const at = clamp(progress, 0, 0.9999) * count;
  const index = Math.floor(at);
  return { index, part: at - index };
}

// Plays the day in the window: each hour brings its agent, who says and sends one thing at a time.
export function createDay(el) {
  const tabs = [...el.querySelectorAll('[data-tab]')];
  const who = el.querySelector('.chat-who');
  const box = el.querySelector('.chat-input span');
  const ticks = [...el.querySelectorAll('.ticks i')];
  const shifts = [...el.querySelectorAll('.shift')].map((shift) => ({
    shift,
    agent: shift.dataset.shift,
    name: shift.querySelector('h3').textContent,
    items: [...shift.querySelectorAll('.chat-feed > li')],
    answer: shift.querySelector('.ask'),
    state: '',
  }));
  const last = shifts.length - 1;
  let on = -1;
  let filled = '';
  el.classList.add('live');

  function open(index) {
    on = index;
    const { agent, name, shift } = shifts[index];
    const tab = tabs.find((img) => img.dataset.tab === agent);
    shifts.forEach((s, i) => s.shift.classList.toggle('on', i === index));
    tabs.forEach((img) => img.classList.toggle('on', img === tab));
    who.replaceChildren(Object.assign(new Image(), { src: tab.src, alt: '' }), name);
    box.textContent = `Mensagem para ${name}`;
    el.style.setProperty('--side', shift.style.getPropertyValue('--side'));
  }

  // On the way in, each icon of the sidebar only shows when its agent lands on it.
  let arrived = 1;
  function arrive(k) {
    if (k === arrived) return;
    arrived = k;
    tabs.forEach((tab, i) => tab.classList.toggle('away', k < landing(i)));
  }

  update.arrive = arrive;
  return update;
  // `idle` is the moment before the day starts: nobody is selected yet.
  function update(progress, idle = false) {
    const { index, part } = dayMoment(progress, shifts.length);
    if (index !== on) open(index);
    el.classList.toggle('idle', idle);

    const s = shifts[index];
    const leaving = index < last && part > 0.92;
    const shown = leaving ? 0 : s.items.filter((_, i) => part > 0.12 + i * 0.2).length;
    const pressed = part > 0.76 && part < 0.9;
    const state = `${shown}${part > 0.015 && !leaving}${pressed}`;
    if (state !== s.state) {
      s.state = state;
      s.shift.classList.toggle('in', part > 0.015 && !leaving);
      s.items.forEach((item, i) => item.classList.toggle('off', i >= shown));
      const newest = s.items[shown - 1];
      const feed = newest?.parentElement;
      const over = newest ? newest.offsetTop + newest.offsetHeight - feed.clientHeight : 0;
      feed?.style.setProperty('--shift', Math.max(0, over));
      s.answer?.classList.toggle('pressed', pressed);
    }

    const fill = `${index} ${part.toFixed(2)}`;
    if (fill !== filled) {
      filled = fill;
      ticks.forEach((tick, i) =>
        tick.style.setProperty('--p', i < index ? 1 : i === index ? part.toFixed(2) : 0),
      );
    }
  }
}
