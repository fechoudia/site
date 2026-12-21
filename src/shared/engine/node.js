import { compose, identity, multiply } from './matrix.js';

let nextId = 0;

// One movable piece of the 3D scene. `materials` holds one material per part of the geometry.
export class Node {
  id = nextId++;
  visible = true;
  children = [];
  base = null; // fixed transform applied before position, rotation and scale
  world = identity();
  x = 0;
  y = 0;
  z = 0;
  rx = 0;
  ry = 0;
  rz = 0;
  sx = 1;
  sy = 1;
  sz = 1;

  constructor(geometry = null, ...materials) {
    this.geometry = geometry;
    this.materials = materials;
  }

  add(child) {
    this.children.push(child);
    return this;
  }

  position(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  rotation(x, y, z) {
    this.rx = x;
    this.ry = y;
    this.rz = z;
  }

  scale(x, y = x, z = x) {
    this.sx = x;
    this.sy = y;
    this.sz = z;
  }

  update(parent) {
    compose(this.world, this);
    if (this.base) multiply(this.world, this.base, this.world);
    if (parent) multiply(this.world, parent, this.world);
    for (const child of this.children) if (child.visible) child.update(this.world);
  }
}
