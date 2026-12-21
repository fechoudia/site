// One event for any analytics tool added later:
//   addEventListener('fechoudia:click', (e) => e.detail) // { action, place }
// The calendar lives on its own page (/agendar): nothing from Cal.com loads before the click.
const toast = document.querySelector('.toast');
let timer;

function warn(message) {
  toast.textContent = message;
  toast.classList.add('on');
  clearTimeout(timer);
  timer = setTimeout(() => {
    toast.classList.remove('on');
    toast.textContent = '';
  }, 3200);
}

document.addEventListener('click', (e) => {
  const link = e.target.closest('[data-action]');
  if (!link) return;
  const { action, place } = link.dataset;
  dispatchEvent(new CustomEvent('fechoudia:click', { detail: { action, place } }));
  // A link that is still a [placeholder] from src/site.config.js goes nowhere.
  const url = link.getAttribute('href');
  if (url.startsWith('[')) {
    e.preventDefault();
    warn(`Falta colocar ${url} em src/site.config.js`);
  }
});
