import { clamp } from '../shared/math.js';

export const smooth = (k) => {
  k = clamp(k);
  return k * k * (3 - 2 * k);
};

// Already moving at the start, so scrolling gets an immediate response.
export const eager = (k) => (clamp(k) + smooth(k)) / 2;

export const easeOut = (k) => 1 - (1 - clamp(k)) ** 3;

export const overshoot = (k) => {
  k = clamp(k) - 1;
  return 1 + 2.4 * k ** 3 + 1.4 * k * k;
};

export const bounce = (k) => {
  k = clamp(k);
  const n = 7.5625;
  const d = 2.75;
  if (k < 1 / d) return n * k * k;
  if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75;
  if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375;
  return n * (k -= 2.625 / d) * k + 0.984375;
};

// One letter after the other: `u` is the place in the line, from 0 to 1.
export const stagger = (k, u, spread = 0.7) => clamp(k * (1 + spread) - u * spread);
