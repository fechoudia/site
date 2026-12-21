import { clamp } from '../shared/math.js';

// The storyboard. Lengths are in screen heights of scroll:
// `hold` is how long a scene stays up to be read (never frozen, see `drift` in transitions.js),
// `exit` is how it turns into the next one and `length` how long that takes.
const scene = (name, hold, exit = null, length = 0) => ({ name, hold, exit, length });

export const ACTS = [
  {
    id: 'act-1',
    lead: 0, // how much of the act plays while it is still entering the screen
    scenes: [
      scene('hero', 0.06, 'fly', 0.8),
      scene('family', 0.2, 'burst', 0.75),
      scene('bill', 0.3, 'eye', 0.8),
      scene('invoice', 0.3, 'eye', 0.8),
      scene('terminal', 0.3, 'eye', 0.8),
      scene('summary', 0.3, 'eye', 0.8),
      scene('accountant', 0.3, 'eye', 0.9),
      scene('review', 0.6, 'assemble', 1.1),
      scene('demo', 4.2, 'zoom', 1.3),
      scene('roster', 2.4, 'rise', 0.9),
      scene('clock', 1.5, 'cube', 0.7),
      scene('steps', 0.16, 'cube', 0.7),
      scene('step-1', 0.3, 'cube', 0.7),
      scene('step-2', 0.3, 'cube', 0.7),
      scene('step-3', 0.3, 'tumble', 0.7),
      scene('price', 0.85),
    ],
  },
  { id: 'act-2', lead: 0.75, scenes: [scene(null, 0.15, 'blinds', 0.75), scene('closing', 0.14)] },
];

export const DARK_SCENES = new Set(['review', 'demo', 'roster', 'closing']);
export const JOB_SCENES = new Set(['bill', 'invoice', 'terminal', 'summary', 'accountant']);

// How far into each transition the next scene starts to arrive.
export const ARRIVAL = { eye: 0.35, blinds: 0.3, burst: 0.2, fly: 0.25 };

// When each hour of the clock scene comes in: 18h, 19h, 21h alone; 18h, 18h10, 18h30 with the agents.
export const HOURS = [0, 0.13, 0.28, 0.47, 0.61, 0.74];
export const HOUR_TURN = 0.1;

// How far the day shown in the demo scene has gone.
export const demoProgress = (s) => (s.hold01 - 0.03) / 0.95;

// Nobody is selected in the window until all the agents are in their places.
export const demoIdle = (s) => s.enter < 1 || s.hold01 < 0.012;

// Progress of a moment that starts at `at` and lasts `length`, within the time the scene holds.
export const beat = (s, at, length) => clamp((s.hold01 - at) / length);

// The scene of the list of agents, over the time it holds: first everyone circles the title, then the title
// leaves and each agent flies to its line; on a small screen the list then runs up to show the rest.
export const rosterTitleOut = (s) => beat(s, 0.1, 0.14);
export const rosterSeat = (s, order = 0) => beat(s, 0.16 + order * 0.012, 0.2);
export const rosterList = (s) => beat(s, 0.24, 0.12);
export const rosterScroll = (s) => beat(s, 0.42, 0.46);
