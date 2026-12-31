import { DataTexture, LinearFilter, RedFormat, RepeatWrapping } from 'three';

/** Texels per side, and the CSS pixels one tile covers. Must match paper() in common.ts. */
const SIZE = 512;

const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 974711);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
/** Value noise with nx by ny cells that wraps at the tile edge. */
function noise(u: number, v: number, nx: number, ny: number, s: number) {
  const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y);
  const f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g);
  const h = (p: number, q: number) => hash(p % nx, q % ny, s);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}

/** Paper grain, computed once: fine speckle plus short soft fibres. */
function build() {
  const data = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const u = x / SIZE, v = y / SIZE;
    const speck = hash(Math.floor(u * 358), Math.floor(v * 358), 1);
    const fibre = noise(u, v, 41, 128, 3) * 0.5 + noise(u, v, 128, 36, 4) * 0.5;
    const g = speck * 0.42 + noise(u, v, 141, 141, 2) * 0.33 + fibre * 0.45 - 0.6;
    data[y * SIZE + x] = Math.round(((g + 0.6) / 1.2) * 255);
  }
  const t = new DataTexture(data, SIZE, SIZE, RedFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
export const paperTexture = build();
