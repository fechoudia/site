// A tiny WebGL2 renderer for flat-coloured shapes: no lights, textures or shadows.
// One world unit equals one CSS pixel on the plane z = 0.
const VERTEX = `#version 300 es
uniform mat4 transform;
in vec3 position;
void main() { gl_Position = transform * vec4(position, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec4 color;
out vec4 pixel;
void main() { pixel = color; }`;

const HALF_FOV = (13 * Math.PI) / 180;

// How a scene takes part in the dive through an eye. The eye is a hole that marks the stencil.
export const PLAIN = 0;
export const CUT_HOLES = 1; // draw the scene and mark the pixels covered by its holes
export const INSIDE_HOLES = 2; // draw only where the pixels were marked

const fartherFirst = (a, b) => b.depth - a.depth || a.id - b.id;

export function createRenderer(canvas, { near = 10, far, stencil = false }) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    depth: true,
    stencil,
    powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('WebGL2 is not available');

  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'position');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(`Shader failed: ${gl.getProgramInfoLog(program)}`);
  gl.useProgram(program);
  const transform = gl.getUniformLocation(program, 'transform');
  const tint = gl.getUniformLocation(program, 'color');

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  const view = { distance: 1, px: 1, py: 1, pz: -1, pw: 0 };
  const matrix = new Float32Array(16);
  const queue = [];

  // `parts` splits the triangles between materials: the number of indices in each part.
  function geometry(positions, indices, parts = [indices.length]) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    return { vao, parts, count: indices.length };
  }

  // Returns the camera distance that makes z = 0 match the page.
  function resize(width, height, pixelRatio) {
    const w = Math.floor(width * pixelRatio);
    const h = Math.floor(height * pixelRatio);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    gl.viewport(0, 0, Math.round(width * pixelRatio), Math.round(height * pixelRatio));
    view.distance = height / 2 / Math.tan(HALF_FOV);
    view.py = 1 / Math.tan(HALF_FOV);
    view.px = (view.py * height) / width;
    view.pz = -(far + near) / (far - near);
    view.pw = (-2 * far * near) / (far - near);
    return view.distance;
  }

  function collect(node) {
    if (!node.visible) return;
    if (node.geometry && node.materials[0]) {
      node.depth = -node.world[14];
      queue.push(node);
    }
    for (const child of node.children) collect(child);
  }

  function place(node) {
    const { world } = node;
    for (let c = 0; c < 16; c += 4) {
      const z = world[c + 2] - (c === 12 ? view.distance : 0);
      matrix[c] = view.px * world[c];
      matrix[c + 1] = view.py * world[c + 1];
      matrix[c + 2] = view.pz * z + (c === 12 ? view.pw : 0);
      matrix[c + 3] = -z;
    }
    gl.uniformMatrix4fv(transform, false, matrix);
    gl.bindVertexArray(node.geometry.vao);
  }

  function setStencil(mode, hole) {
    if (mode === INSIDE_HOLES) {
      gl.stencilFunc(gl.EQUAL, 1, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    } else {
      gl.stencilFunc(gl.ALWAYS, 1, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, hole ? gl.REPLACE : gl.KEEP);
    }
  }

  function render(nodes, { parent = null, alpha = 1, mode = PLAIN } = {}) {
    queue.length = 0;
    for (const node of nodes) {
      if (!node.visible) continue;
      node.update(parent);
      collect(node);
    }
    queue.sort(fartherFirst);

    // A see-through scene fades as one image: first only its depth, then only its visible surface.
    if (alpha < 0.996) {
      gl.colorMask(false, false, false, false);
      for (const node of queue) {
        place(node);
        gl.drawElements(gl.TRIANGLES, node.geometry.count, gl.UNSIGNED_SHORT, 0);
      }
      gl.colorMask(true, true, true, true);
    }

    if (mode !== PLAIN) gl.enable(gl.STENCIL_TEST);
    for (const node of queue) {
      place(node);
      let start = 0;
      const { parts } = node.geometry;
      for (let i = 0; i < parts.length; i++) {
        const { rgb, hole } = node.materials[i];
        if (mode !== PLAIN) setStencil(mode, hole);
        gl.uniform4f(tint, rgb[0], rgb[1], rgb[2], alpha);
        gl.drawElements(gl.TRIANGLES, parts[i], gl.UNSIGNED_SHORT, start * 2);
        start += parts[i];
      }
    }
    if (mode !== PLAIN) gl.disable(gl.STENCIL_TEST);
  }

  return {
    geometry,
    resize,
    render,
    clear: () => gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT),
    clearDepth: () => gl.clear(gl.DEPTH_BUFFER_BIT),
  };
}
