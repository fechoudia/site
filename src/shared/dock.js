// The fixed button only shows up when no other button is in view.
export function setUpDock() {
  const root = document.documentElement;
  const visible = new Set();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, intersectionRatio } of entries)
        if (intersectionRatio >= 0.6) visible.add(target);
        else visible.delete(target);
      root.classList.toggle('dock-on', !visible.size);
    },
    { threshold: [0, 0.6] },
  );
  for (const button of document.querySelectorAll('main .cta')) observer.observe(button);
}
