export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const mix = (a, b, k) => a + (b - a) * k;

// Moves `from` towards `to` at the same pace on any screen refresh rate.
export const damp = (from, to, speed, dt) => from + (to - from) * (1 - Math.exp(-speed * dt));
