// Development page to browse every character in library/: open /tools/gallery/ on the dev server.
import { Group, OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const models = import.meta.glob('/library/models/*.glb', {
  query: '?url',
  import: 'default',
  eager: true,
});
const icons = import.meta.glob('/library/icons/*.svg', {
  query: '?url',
  import: 'default',
  eager: true,
});

const renderer = new WebGLRenderer({
  canvas: document.querySelector('canvas'),
  alpha: true,
  antialias: true,
});
const camera = new OrthographicCamera(-1.25, 1.25, 1.25, -1.25, 0.1, 20);
camera.position.z = 8;

const loader = new GLTFLoader();
const pointer = { x: innerWidth / 2, y: innerHeight / 2 };
const clamp = (v) => Math.max(-1, Math.min(1, v));

const cells = await Promise.all(
  Object.entries(models).map(async ([path, url]) => {
    const id = path.match(/([^/]+)\.glb/)[1];
    const el = document.createElement('div');
    el.className = 'cell';
    el.innerHTML = `<img src="${icons[`/library/icons/${id}.svg`]}" alt=""><div class="view"></div><span>${id}</span>`;
    const scene = new Scene();
    const group = new Group().add((await loader.loadAsync(url)).scene);
    scene.add(group);
    return { el, view: el.children[1], scene, group, rx: 0, ry: 0, spin: 0, tilt: 0 };
  }),
);
document.querySelector('main').append(...cells.map((cell) => cell.el));

let dragged = null;
addEventListener('pointermove', (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  if (!dragged) return;
  dragged.spin += e.movementX * 0.012;
  dragged.tilt += e.movementY * 0.012;
});
addEventListener('pointerdown', (e) => {
  dragged = cells.find((cell) => cell.view === e.target);
});
addEventListener('pointerup', () => {
  dragged = null;
});

function frame() {
  const width = innerWidth;
  const height = innerHeight;
  const pixelRatio = Math.min(2, devicePixelRatio);
  const canvas = renderer.domElement;
  if (canvas.width !== width * pixelRatio || canvas.height !== height * pixelRatio) {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
  }
  renderer.setScissorTest(false);
  renderer.clear();
  renderer.setScissorTest(true);
  for (const cell of cells) {
    const box = cell.view.getBoundingClientRect();
    if (box.bottom < 0 || box.top > height) continue;
    if (cell !== dragged) {
      cell.spin *= 0.95;
      cell.tilt *= 0.95;
    }
    const lookX = clamp((pointer.x - box.left - box.width / 2) / 500);
    const lookY = clamp((pointer.y - box.top - box.height / 2) / 500);
    cell.ry += (lookX * 0.8 - cell.ry) * 0.1;
    cell.rx += (lookY * 0.6 - cell.rx) * 0.1;
    cell.group.rotation.set(cell.rx + cell.tilt, cell.ry + cell.spin, 0);
    renderer.setViewport(box.left, height - box.bottom, box.width, box.height);
    renderer.setScissor(box.left, height - box.bottom, box.width, box.height);
    renderer.render(cell.scene, camera);
  }
  requestAnimationFrame(frame);
}
frame();
