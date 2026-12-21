import { damp } from '../math.js';

const LATE = 0.024; // seconds: a frame that missed a 60 Hz screen refresh
const STEP = 0.35;

// Struggling device: lowers the resolution instead of dropping frames.
// If a lower resolution does not make frames arrive sooner, the pace is being capped by something else
// (a 30 Hz screen, battery saver), so full resolution comes back and stays.
export function createAdaptiveResolution(initial, apply) {
  let ratio = initial;
  let steady = 0; // frames since the last change
  let strain = 0; // how often frames arrive late, from 0 to 1
  let pace = 0; // typical time between frames, in seconds
  let paceBefore = Infinity;
  let settled = false;

  function set(value) {
    ratio = value;
    strain = steady = 0;
    apply(ratio);
  }

  return {
    get ratio() {
      return ratio;
    },
    update(elapsed, dt) {
      if (settled || elapsed <= 0 || elapsed > 0.2) return;
      pace = pace ? damp(pace, elapsed, 1.5, dt) : elapsed;
      if (steady++ < 40) return;
      strain = damp(strain, elapsed > LATE ? 1 : 0, 1.5, dt);
      if (strain < 0.7) return;
      if (pace > paceBefore * 0.9) {
        settled = true;
        set(initial);
      } else if (ratio > 1) {
        paceBefore = pace;
        set(Math.max(1, ratio - STEP));
      } else settled = true;
    },
  };
}
