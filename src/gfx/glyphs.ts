import { DataTexture, NearestFilter, RedFormat } from 'three';

/** Hand-drawn 7x7 glyphs. The order is the index the shaders use. */
const SRC: Record<string, string> = {
  '#': '......./..#.#../.#####./..#.#../.#####./..#.#../.......',
  '*': '......./.#.#.#./..###../.#####./..###../.#.#.#./.......',
  '+': '......./...#.../...#.../.#####./...#.../...#.../.......',
  ':': '......./......./...#.../......./...#.../......./.......',
  '.': '......./......./......./...#.../......./......./.......',
  '<': '......./....#../...#.../..#..../...#.../....#../.......',
  '>': '......./..#..../...#.../....#../...#.../..#..../.......',
  X: '......./.#...#./..#.#../...#.../..#.#../.#...#./.......',
  Z: '......./.#####./....#../...#.../..#..../.#####./.......',
  '/': '......./.....#./....#../...#.../..#..../.#...../.......',
};
const COUNT = Object.keys(SRC).length;

function build() {
  const data = new Uint8Array(7 * 7 * COUNT);
  Object.values(SRC).forEach((g, i) =>
    g.split('/').length === 7
      ? g.split('/').forEach((row, y) => [...row].forEach((c, x) => (data[(i * 7 + y) * 7 + x] = c === '#' ? 255 : 0)))
      : undefined,
  );
  const t = new DataTexture(data, 7, 7 * COUNT, RedFormat);
  t.unpackAlignment = 1;
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}
export const glyphTexture = build();
