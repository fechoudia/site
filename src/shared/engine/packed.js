// Reader for the packed geometry files written by tools/: a stream of zigzag varints.
export const STEP = 1 / 16384; // size of one unit, relative to the model

export function createReader(buffer) {
  const bytes = new Uint8Array(buffer);
  let at = 0;

  function next() {
    let value = 0;
    let scale = 1;
    let byte;
    do {
      byte = bytes[at++];
      value += (byte & 127) * scale;
      scale *= 128;
    } while (byte > 127);
    return value % 2 ? -(value + 1) / 2 : value / 2;
  }

  // Each value is stored as the difference from the one `stride` places before it.
  function deltas(count, stride = 1) {
    const out = new Int32Array(count);
    for (let i = 0; i < count; i++) out[i] = next() + (i < stride ? 0 : out[i - stride]);
    return out;
  }

  return { next, deltas, done: () => at >= bytes.length };
}
