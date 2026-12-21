// Motion is only for those who want it and whose device can take it.
// index.html repeats this check inline, because there it must run before the first paint.
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const { connection = {}, deviceMemory } = navigator;
export const canAnimate =
  !reducedMotion.matches &&
  !connection.saveData &&
  !/2g|3g/.test(connection.effectiveType) &&
  !(deviceMemory < 2);

// The text paints first; the 3D only starts to load afterwards.
export const afterFirstPaint = (callback) => requestAnimationFrame(() => setTimeout(callback, 0));
