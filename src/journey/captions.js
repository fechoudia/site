import { createDay } from '../shared/chat/day.js';
import { smooth } from './easing.js';
import {
  HOURS,
  HOUR_TURN,
  beat,
  demoIdle,
  demoProgress,
  rosterList,
  rosterScroll,
} from './storyboard.js';

// Plain HTML that follows the 3D: the caption of each hour, the second price and the conversation.
export function createCaptions() {
  const titles = [...document.querySelectorAll('.day h3')];
  const hours = [...document.querySelectorAll('.day li span')];
  const secondPrice = document.querySelector('.later');
  const chat = document.querySelector('.chat');
  const playChat = createDay(chat);
  const list = document.querySelector('.roster-list');
  const listScroll = document.querySelector('.roster-scroll');
  const written = new Map();

  function write(el, value, apply) {
    if (written.get(el) === value) return;
    written.set(el, value);
    apply(el, value);
  }

  function show(el, on, off) {
    const opacity = Math.min(on, 1 - off).toFixed(3);
    const y = ((off - (1 - on)) * -20).toFixed(1);
    write(el, `${opacity} ${y}`, () => {
      el.style.opacity = opacity;
      el.style.transform = `translateY(${y}px)`;
      // Fully hidden, not only see-through: iOS Safari can leave a faint trace of text at opacity 0.
      el.style.visibility = +opacity ? '' : 'hidden';
    });
  }

  return function updateCaptions(s) {
    if (s.name === 'clock') {
      const half = HOUR_TURN * 0.45;
      const dayChange = (delay) => smooth(beat(s, HOURS[3] + HOUR_TURN * delay, half));
      hours.forEach((el, n) => {
        const on = n ? smooth(beat(s, HOURS[n] + HOUR_TURN * 0.55, half)) : 1;
        const off = n < 5 ? smooth(beat(s, HOURS[n + 1], half)) : 0;
        show(el, on, off);
      });
      show(titles[0], 1, dayChange(0));
      show(titles[1], dayChange(0.55), 0);
    } else if (s.name === 'demo') {
      playChat.arrive(s.enter);
      playChat(demoProgress(s), demoIdle(s));
      // On the way out the agents in 3D take the place of the icons in the sidebar.
      write(chat, s.leave > 0.01, (el, on) => el.classList.toggle('handover', on));
    } else if (s.name === 'roster') {
      write(list, smooth(rosterList(s)).toFixed(3), (el, value) => (el.style.opacity = value));
      s.scrolled = Math.round(s.overflow * rosterScroll(s));
      write(listScroll, s.scrolled, (el, px) => (el.style.transform = `translateY(${-px}px)`));
    } else if (s.name === 'price') {
      write(secondPrice, smooth((s.hold01 - 0.4) / 0.2), (el, value) =>
        el.style.setProperty('--shown', value),
      );
    }
  };
}
