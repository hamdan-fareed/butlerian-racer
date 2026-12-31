import {
  BackSide, BufferAttribute, CylinderGeometry, DynamicDrawUsage, FrontSide, Group, IcosahedronGeometry, InstancedBufferAttribute,
  InstancedBufferGeometry, InstancedMesh, Matrix4, OctahedronGeometry, Vector3, type BufferGeometry,
} from 'three';
import { COLUMN, COURSE, MINE, ZONES } from '../config';
import { GLSL, material, rgb } from '../gfx/common';
import { columnHeight, mineX, type Item, type Stage } from '../game/course';
import { newFrame, type Track } from '../game/track';

/** What a surface is made of: where its ramp of five shades starts in RAMPS. */
const P = { rock: 0, pale: 1, crystal: 2, road: 6, ice: 7, lamp: 8, mine: 9, obelisk: 10, edge: 11, column: 20, fallen: 21 } as const;
const RAMPS = [
  ['#111319', '#1B1E26', '#2A2E39', '#404552', '#666D7E'],
  ['#7C8698', '#A5AFBF', '#CDD3DD', '#EDEFF2', '#FFFFFF'],
  // Crystal colours, picked per rock. No blue, which means "collect me", and no red, which is kept for danger.
  ['#D98A00', '#FFB300', '#FCDC00', '#FFF08A', '#FFFFFF'],
  ['#B83A00', '#EA5A00', '#FF8420', '#FFB468', '#FFE9CC'],
  ['#5A2FB8', '#7C4BE0', '#A078FA', '#C9B0FF', '#F1E9FF'],
  ['#8FA3AD', '#BCD0D6', '#E2F0F2', '#FFFFFF', '#FFFFFF'],
  // Track plates: a step darker than rock, because they tilt into the light
  ['#0D0F14', '#14171D', '#1D2028', '#2B2F3A', '#424856'],
  // Ice, column lamps
  ['#1C6E86', '#4FB3C4', '#A2E4E6', '#E2FAF7', '#FFFFFF'],
  ['#A81269', '#DF4987', '#F28BC0', '#FAC6E6', '#FFFFFF'],
  // Mines are the one thing on the track that is red. Obelisks. Broken edges of the acid road.
  ['#4A0612', '#8E1226', '#DB3A44', '#FF7A78', '#FFD9D2'],
  ['#1C0A14', '#351526', '#5C2540', '#8E3F64', '#D07FA2'],
  ['#7E9C00', '#A9CC1E', '#CFF04A', '#EDFF9A', '#FFFFFF'],
];
type Paint = (typeof P)[keyof typeof P];

/** Collects convex, flat-shaded parts. +z faces the player, y is up from the road. */
class Kit {
  private pos: number[] = []; private nor: number[] = []; private soft: number[] = []; private paint: number[] = [];

  /** A closed convex part given as loose triangles. */
  private part(paint: Paint, v: Vector3[]) {
    const mid = v.reduce((m, p) => m.add(p), new Vector3()).divideScalar(v.length);
    const tris: { p: Vector3[]; n: Vector3 }[] = [], corners = new Map<string, Vector3>();
    const key = (p: Vector3) => `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`;
    for (let i = 0; i < v.length; i += 3) {
      const p = [v[i], v[i + 1], v[i + 2]], n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).normalize();
      if (n.dot(p[0].clone().sub(mid)) < 0) { p.reverse(); n.negate(); }
      tris.push({ p, n });
      for (const c of p) corners.set(key(c), (corners.get(key(c)) ?? new Vector3()).add(n));
    }
    for (const { p, n } of tris) for (const c of p) {
      const s = corners.get(key(c))!.clone().normalize();
      this.pos.push(c.x, c.y, c.z); this.nor.push(n.x, n.y, n.z); this.soft.push(s.x, s.y, s.z); this.paint.push(paint);
    }
  }
  mesh(paint: Paint, g: BufferGeometry, move: (p: Vector3) => Vector3) {
    const flat = g.index ? g.toNonIndexed() : g, a = flat.attributes.position, v: Vector3[] = [];
    for (let i = 0; i < a.count; i++) v.push(move(new Vector3().fromBufferAttribute(a, i)));
    this.part(paint, v);
    return this;
  }
  box(paint: Paint, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    const c = (i: number) => new Vector3(i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0), v: Vector3[] = [];
    for (const [a, b, d, e] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) v.push(c(a), c(b), c(d), c(a), c(d), c(e));
    this.part(paint, v);
    return this;
  }
  /** A lumpy boulder with half extents w, h, d. */
  rock(paint: Paint, x: number, y: number, z: number, w: number, h: number, d: number, seed: number) {
    return this.mesh(paint, new IcosahedronGeometry(1, 1), (p) => {
      const n = Math.sin(p.x * 12.9 + p.y * 78.2 + p.z * 37.7 + seed * 5.1) * 43758.5, k = 0.8 + 0.2 * (n - Math.floor(n));
      return p.multiplyScalar(k).multiply(new Vector3(w, h, d)).add(new Vector3(x, y, z));
    });
  }
  /** A crystal growing out along a direction. */
  crystal(x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number, thick: number) {
    const up = new Vector3(dx, dy, dz).normalize(), side = new Vector3(0, 1, 0.3).cross(up).normalize(), out = side.clone().cross(up);
    return this.mesh(P.crystal, new OctahedronGeometry(1, 0), (p) =>
      new Vector3(x, y, z).addScaledVector(side, p.x * thick).addScaledVector(up, p.y * len).addScaledVector(out, p.z * thick));
  }
  /** A broken pillar of rock: six sides, a sheared-off top, leaning by (lx, lz). */
  shard(x: number, z: number, wide: number, narrow: number, h: number, lx: number, lz: number, shear: number, seed: number) {
    return this.mesh(P.rock, new CylinderGeometry(narrow, wide, h, 6, 1), (p) => {
      const top = p.y > 0 ? 1 : 0, a = Math.atan2(p.z, p.x), n = 1 + 0.13 * Math.sin(a * 2 + seed * 3 + top) + 0.09 * Math.sin(a * 3 + seed);
      return new Vector3(x + p.x * n + top * lx, top * h + top * p.x * shear, z + p.z * n + top * lz);
    });
  }
  /** A bar from a to b, w wide and t thick. */
  bar(paint: Paint, a: [number, number, number], b: [number, number, number], w: number, t: number) {
    const A = new Vector3(...a), B = new Vector3(...b), along = B.clone().sub(A).normalize();
    const side = Math.abs(along.x) > 0.3 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0), out = side.clone().cross(along).normalize(), v: Vector3[] = [];
    const c = (i: number) => (i & 4 ? B : A).clone().addScaledVector(side, i & 1 ? w / 2 : -w / 2).addScaledVector(out, i & 2 ? t / 2 : -t / 2);
    for (const [p, q, d, e] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) v.push(c(p), c(q), c(d), c(p), c(d), c(e));
    this.part(paint, v);
    return this;
  }
  /** A five-sided shard standing on the road: thick shaft, off-centre point, leaning by (lx, lz). */
  spike(paint: Paint, x: number, z: number, w: number, h: number, lx: number, lz: number) {
    const ring = (y: number, r: number, t: number) => Array.from({ length: 5 }, (_, i) => {
      const a = (i / 5) * Math.PI * 2 + x * 3 + h;
      return new Vector3(x + lx * t + Math.cos(a) * r, y + (t > 0.5 ? Math.cos(a) * r * 0.35 : 0), z + lz * t + Math.sin(a) * r);
    });
    const a = ring(0, w * 0.82, 0), b = ring(h * 0.62, w * 0.72, 0.62), top = new Vector3(x + lx * 1.05 + w * 0.12, h, z + lz), v: Vector3[] = [];
    for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; v.push(a[i], a[j], b[j], a[i], b[j], b[i], b[i], b[j], top); }
    this.part(paint, v);
    return this;
  }
  build() {
    const g = new InstancedBufferGeometry();
    const set = (name: string, a: number[], n: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(a), n));
    set('position', this.pos, 3); set('normal', this.nor, 3); set('aSoft', this.soft, 3); set('aPaint', this.paint, 1);
    return g;
  }
}

type Shape = (k: Kit) => Kit;

/**
 * Asteroids, three builds per size. Crystals always sit in one uneven vein on one side,
 * and rocks never stack like a body: neither may read as a face or a figure.
 */
const ROCKS: Record<'block' | 'tall', Shape[]> = {
  block: [
    // Boulder with rubble at its foot
    (k) => k.rock(P.rock, 0, 1.15, 0, 1.45, 1.5, 1.5, 1).rock(P.rock, -0.8, 0.45, 0.8, 0.6, 0.55, 0.6, 4).rock(P.rock, 0.85, 0.35, 0.9, 0.5, 0.45, 0.5, 7)
      .crystal(0.62, 2.15, 0.35, 0.45, 1, 0.25, 0.8, 0.23).crystal(0.92, 1.9, 0.4, 1, 0.9, 0.3, 0.62, 0.19).crystal(0.4, 2.25, 0.5, 0, 1, 0.5, 0.5, 0.16).crystal(1.08, 1.6, 0.45, 1, 0.35, 0.3, 0.46, 0.15),
    // Split in two, crystals filling the crack
    (k) => k.shard(-0.62, 0, 0.78, 0.5, 2.5, -0.12, -0.1, -0.35, 2).shard(0.66, 0.1, 0.7, 0.45, 1.75, 0.15, 0, 0.4, 5).rock(P.rock, 0.1, 0.35, 0.75, 0.75, 0.45, 0.6, 3)
      .crystal(0.08, 1.0, 0.5, -0.1, 1, 0.35, 0.95, 0.2).crystal(0.3, 0.75, 0.75, 0.35, 0.9, 0.6, 0.65, 0.17).crystal(-0.12, 0.7, 0.85, -0.4, 0.7, 0.8, 0.5, 0.15),
    // Broken stump with crystals bursting from the top
    (k) => k.shard(0, 0, 1.35, 1.05, 1.5, 0.05, 0, 0.28, 8).rock(P.rock, 0.75, 0.45, 0.85, 0.6, 0.55, 0.55, 6)
      .crystal(-0.15, 1.75, 0.1, -0.15, 1, 0.1, 0.85, 0.24).crystal(0.4, 1.7, 0.2, 0.5, 1, 0.2, 0.65, 0.2).crystal(-0.65, 1.45, 0.2, -0.7, 1, 0.3, 0.55, 0.17).crystal(0.1, 1.5, 0.65, 0.1, 0.8, 0.8, 0.5, 0.16),
  ],
  tall: [
    // One leaning spire with a vein up its side
    (k) => k.rock(P.rock, 0, 1.0, 0, 1.5, 1.6, 1.5, 2).rock(P.rock, 0.12, 2.3, 0, 1.25, 2.1, 1.25, 5).rock(P.rock, 0.3, 3.7, -0.1, 0.8, 1.75, 0.85, 8).rock(P.rock, -0.8, 1.7, 0.3, 0.55, 1.2, 0.6, 11)
      .crystal(0.75, 1.3, 1.1, 0.5, 0.9, 0.7, 0.75, 0.2).crystal(0.5, 1.0, 1.35, 0.1, 0.6, 1, 0.5, 0.16).crystal(1.0, 1.9, 0.75, 0.9, 0.9, 0.4, 0.6, 0.17).crystal(0.95, 0.9, 1.1, 1, 0.3, 0.6, 0.45, 0.14),
    // A sheaf of shards, tallest at one side
    (k) => k.shard(-0.5, -0.2, 0.8, 0.38, 5.2, -0.1, -0.1, -0.7, 3).shard(0.45, 0, 0.75, 0.36, 3.7, 0.2, 0, 0.7, 6).shard(0.1, 0.65, 0.65, 0.34, 2.1, 0, 0.1, -0.5, 9)
      .crystal(0.75, 0.7, 0.85, 0.5, 1, 0.5, 0.75, 0.2).crystal(1.0, 0.5, 0.6, 1, 0.8, 0.3, 0.5, 0.16).crystal(0.55, 0.4, 1.1, 0.2, 0.6, 1, 0.48, 0.15),
    // Slab cracked across the middle, crystals holding it together
    (k) => k.shard(0, 0, 1.25, 1.0, 2.3, 0.1, 0, 0.35, 4).mesh(P.rock, new CylinderGeometry(0.45, 0.95, 2.5, 6, 1), (p) => new Vector3(0.05 + p.x * (1 + 0.1 * Math.sin(p.z * 5)) + p.y * 0.1, 3.95 + p.y + p.x * (p.y > 0 ? -0.6 : 0.35), p.z))
      .crystal(-0.1, 2.5, 0.3, -0.1, 1, 0.15, 0.75, 0.32).crystal(0.55, 2.6, 0.45, 0.7, 0.8, 0.5, 0.62, 0.2).crystal(-0.6, 2.25, 0.45, -0.8, 0.5, 0.6, 0.55, 0.18).crystal(0.15, 2.35, 0.85, 0.1, 0.3, 1, 0.5, 0.17),
  ],
};

/**
 * The low barricade: track plates pushed up from below and snapped, crystals bursting through the break.
 * plates: x, width, height, lean. spikes: x, length, thickness, lean.
 */
const heave = (plates: [number, number, number, number][], spikes: [number, number, number, number][]): Shape => (k) => {
  for (const [x, w, h, lean] of plates) {
    k.bar(P.road, [x, 0, 1.3], [x + lean, h, 0.3], w, 0.16).bar(P.pale, [x + lean * 0.86, h * 0.86, 0.44], [x + lean, h + 0.03, 0.27], w + 0.02, 0.18);
    k.bar(P.road, [x, 0, -1.2], [x - lean, h * 0.85, -0.35], w, 0.16);
  }
  for (const [x, len, thick, lean] of spikes) k.crystal(x, 0.95 - len * 0.72, 0, lean, 1, 0.12, len, thick);
  // Two small ones pushing out between the plates, towards the player
  return k.crystal(plates[0][0] + plates[0][1] / 2, 0.3, 0.85, -0.2, 0.8, 0.8, 0.36, 0.13).crystal(plates[2][0] - plates[2][1] / 2, 0.26, 0.95, 0.25, 0.8, 0.8, 0.32, 0.12);
};
const LOWS: Shape[] = [
  heave([[-0.88, 0.7, 0.62, 0.05], [0, 0.84, 0.46, -0.08], [0.88, 0.7, 0.55, 0.1]],
    [[-1.0, 0.42, 0.15, -0.35], [-0.62, 0.55, 0.19, -0.1], [-0.2, 0.62, 0.21, 0.12], [0.2, 0.5, 0.18, -0.15], [0.6, 0.6, 0.2, 0.2], [1.0, 0.4, 0.15, 0.45]]),
  heave([[-0.8, 0.86, 0.42, -0.08], [0.06, 0.66, 0.66, 0.06], [0.88, 0.74, 0.5, 0.08]],
    [[-0.95, 0.56, 0.2, -0.3], [-0.5, 0.62, 0.21, 0.1], [-0.05, 0.42, 0.16, -0.2], [0.42, 0.52, 0.18, 0.25], [0.88, 0.6, 0.21, 0.15]]),
  heave([[-0.9, 0.68, 0.5, 0.08], [-0.1, 0.72, 0.6, -0.06], [0.78, 0.84, 0.4, 0.06]],
    [[-1.02, 0.46, 0.16, -0.4], [-0.6, 0.5, 0.18, 0.05], [-0.12, 0.44, 0.16, -0.12], [0.32, 0.6, 0.21, 0.1], [0.72, 0.64, 0.22, -0.05], [1.05, 0.42, 0.15, 0.4]]),
];

/** Stage 2. Ice: clear shards pushed up through the road. */
const ice = (spikes: [number, number, number, number, number, number][]): Shape => (k) => {
  for (const [x, z, w, h, lx, lz] of spikes) k.spike(P.ice, x, z, w, h, lx, lz);
  return k;
};
const ICE: Record<'block' | 'tall' | 'low', Shape[]> = {
  block: [
    ice([[-0.1, -0.2, 0.75, 2.9, -0.15, -0.1], [0.7, 0, 0.6, 2.0, 0.45, 0.05], [-0.8, 0.1, 0.55, 1.7, -0.4, 0.1], [0.25, 0.7, 0.5, 1.2, 0.1, 0.35], [-0.45, 0.8, 0.36, 0.8, -0.2, 0.3]]),
    ice([[0.45, -0.2, 0.75, 2.7, 0.3, 0], [-0.4, 0, 0.7, 2.2, -0.35, 0], [-0.95, 0.4, 0.4, 1.1, -0.3, 0.2], [0.9, 0.6, 0.45, 1.2, 0.35, 0.3], [0.1, 0.8, 0.42, 0.9, 0, 0.35]]),
    ice([[-0.6, -0.1, 0.7, 2.8, -0.35, 0], [0.2, 0, 0.6, 1.9, 0.1, 0], [0.85, 0.1, 0.55, 2.3, 0.4, 0], [-0.2, 0.75, 0.45, 1.1, -0.1, 0.3]]),
  ],
  tall: [
    ice([[-0.1, -0.2, 0.95, 5.6, 0.35, -0.2], [0.7, 0.1, 0.6, 3.1, 0.5, 0], [-0.8, 0.1, 0.55, 2.4, -0.45, 0], [0.2, 0.8, 0.45, 1.4, 0.1, 0.3]]),
    ice([[0.3, -0.2, 0.9, 5.2, -0.4, 0], [-0.6, 0.1, 0.7, 3.8, -0.45, 0], [0.95, 0.3, 0.45, 1.8, 0.35, 0.1], [-0.1, 0.8, 0.45, 1.2, 0, 0.3]]),
  ],
  low: [
    ice([[-1.0, 0, 0.36, 0.7, -0.25, 0.1], [-0.55, 0.05, 0.42, 1.0, -0.1, 0], [-0.05, -0.05, 0.42, 0.8, 0.1, 0], [0.45, 0.05, 0.42, 1.05, 0.12, 0], [0.98, 0, 0.36, 0.75, 0.28, 0.1], [0.2, 0.5, 0.26, 0.42, 0.1, 0.2]]),
    ice([[-0.95, 0, 0.4, 0.95, -0.22, 0], [-0.4, 0, 0.42, 0.75, 0, 0.1], [0.1, 0, 0.42, 1.05, 0.08, 0], [0.6, 0.05, 0.4, 0.8, 0.15, 0], [1.02, 0, 0.34, 0.6, 0.3, 0], [-0.7, 0.5, 0.26, 0.4, -0.1, 0.2]]),
  ],
};

/** Pixel columns, like bars of a chart. The whole model sinks into the road and comes back. */
const bars = (tops: number[]): Shape => (k) => {
  const w = 2.4 / tops.length;
  tops.forEach((top, i) => {
    const x = -1.2 + i * w, h = COLUMN.height - top;
    k.box(P.column, x, x + w, 0, h, -0.9, 0.9).box(P.lamp, x + 0.03, x + w - 0.03, h, h + 0.14, -0.87, 0.87);
  });
  return k;
};
const COLUMNS = [bars([0.5, 0.14, 0.9, 0.32]), bars([0.9, 0.5, 0.14, 0.7]), bars([0.14, 0.7, 0.32, 1.1])];
/**
 * Stage 3's low barrier: a column that has toppled and snapped. It lies flat and is violet at one end,
 * so it is never mistaken for a column on its way up.
 */
const fallen = (snap: number, tip: number): Shape => (k) => {
  // Two long lengths with one stepped break; each lies on its side, bars of uneven length showing at the break.
  const bars: [number, number, number][] = [[0, 0.34, 0.1], [0.34, 0.66, -0.08], [0.66, 0.94, 0.04]];
  for (const [y0, y1, step] of bars) {
    k.box(P.fallen, -1.5, snap + step - 0.07, y0, y1, -0.5, 0.5);
    k.box(P.fallen, snap + step + 0.07, 1.5, Math.max(0, y0 + tip), y1 + tip, -0.42, 0.58);
  }
  // Lit edge along the top: low enough to hop
  k.box(P.lamp, -1.5, snap - 0.05, 0.94, 1.02, -0.52, 0.52).box(P.lamp, snap + 0.13, 1.5, 0.94 + tip, 1.02 + tip, -0.44, 0.6);
  return k.box(P.lamp, snap - 0.1, snap + 0.1, 0, 0.2, 0.7, 0.9).box(P.fallen, snap + 0.25, snap + 0.4, 0, 0.15, 0.85, 1);
};
const FALLEN: Shape[] = [fallen(-0.35, -0.1), fallen(0.45, -0.08), fallen(0.05, -0.12)];
/** The lit slot a column comes out of. It stays put, so you always see where one will rise. */
const socket: Shape = (k) => {
  for (const s of [-1, 1]) k.box(P.lamp, -1.32, 1.32, 0, 0.07, s * 1.02 - 0.08, s * 1.02 + 0.08).box(P.lamp, s * 1.28 - 0.06, s * 1.28 + 0.06, 0, 0.07, -1, 1);
  return k;
};

/** Acid zone: slabs of the road itself, snapped off and standing on end, the break still bright. */
const slabs = (plates: [x: number, z: number, w: number, h: number, lx: number, lz: number, turn: number][], rubble: [number, number, number][]): Shape => (k) => {
  for (const [x, z, w, h, lx, lz, jag] of plates) {
    k.bar(P.road, [x, -0.1, z], [x + lx, h, z + lz], w, 0.42);
    // The break: three teeth of uneven height along the top
    for (let i = 0; i < 3; i++) {
      const dx = (i - 1) * w * 0.33, t = 0.22 + ((jag * (i + 2) * 7) % 5) * 0.11;
      k.box(P.edge, x + lx + dx - w * 0.165, x + lx + dx + w * 0.165, h - 0.12, h + t, z + lz - 0.2, z + lz + 0.2);
    }
    k.bar(P.edge, [x + w * 0.5, 0, z + 0.05], [x + lx + w * 0.5, h, z + lz + 0.05], 0.09, 0.3);
  }
  for (const [x, z, r] of rubble) k.box(P.road, x - r, x + r, 0, r * 1.1, z - r, z + r).box(P.edge, x - r, x + r, r * 1.1, r * 1.1 + 0.08, z - r, z + r);
  return k;
};
const SLABS: Record<'block' | 'tall', Shape[]> = {
  block: [
    slabs([[-0.5, 0, 1.5, 2.3, -0.25, -0.3, 1], [0.75, 0.35, 0.95, 1.6, 0.3, -0.1, 2]], [[0.1, 0.95, 0.26]]),
    slabs([[0.45, -0.1, 1.6, 2.4, 0.25, -0.2, 3], [-0.85, 0.3, 0.8, 1.3, -0.25, 0.1, 1]], [[-0.3, 0.95, 0.22], [0.9, 0.8, 0.18]]),
  ],
  tall: [
    slabs([[-0.1, -0.2, 1.7, 5, 0.35, -0.3, 2], [0.9, 0.4, 0.75, 2.4, 0.25, 0, 1], [-0.95, 0.35, 0.6, 1.7, -0.3, 0, 3]], [[0.15, 0.95, 0.24]]),
    slabs([[0.35, -0.2, 1.3, 4.7, -0.3, -0.2, 1], [-0.65, 0.1, 1.05, 3.3, -0.35, 0, 2]], [[-0.1, 0.95, 0.26], [0.85, 0.7, 0.2]]),
  ],
};
/** Crimson zone: a square pillar with its top sheared away and a lit seam where it cracked. */
const obelisk = (h: number, wide: number, shear: number, lean: number, crack: number): Shape => (k) => {
  const part = (y0: number, y1: number, cut0: number, cut1: number, shift: number) => k.mesh(P.obelisk, new CylinderGeometry(0.74, 0.74, 1, 4, 1), (p) => {
    const top = p.y > 0, t = (top ? y1 : y0) / h, r = 1.6 - 0.4 * t, c = Math.SQRT1_2, x = (p.x * c + p.z * c) * r * wide, z = (p.z * c - p.x * c) * r;
    return new Vector3(x + lean * t + shift, (top ? y1 : y0) + x * (top ? cut1 : cut0), z);
  });
  part(0, crack, 0, 0.25, 0); part(crack + 0.16, h, 0.25, shear, 0.09);
  return k.box(P.lamp, -0.55 * wide, 0.55 * wide, crack - 0.14, crack + 0.34, -0.62, 0.62).rock(P.obelisk, 0.95 * wide, 0.25, 0.8, 0.42, 0.36, 0.4, 3).rock(P.obelisk, -0.9 * wide, 0.2, 0.9, 0.32, 0.28, 0.3, 6);
};
const OBELISKS: Record<'block' | 'tall', Shape[]> = {
  block: [obelisk(2.4, 1.25, 0.45, 0.1, 0.8), obelisk(2.2, 1.3, -0.4, -0.1, 1.1)],
  tall: [obelisk(5.4, 1.1, 0.8, 0.2, 1.9), obelisk(5, 1.15, -0.7, -0.15, 2.7)],
};
/** Mines: characters cut out of iron. Each row of a 7 x 7 glyph becomes a few bars. */
const mine = (rows: string[]): Shape => (k) => {
  const C = 0.4;
  rows.forEach((row, j) => {
    for (const run of row.matchAll(/#+/g)) {
      const x = (run.index - 3.5) * C, y = (6 - j) * C + 0.25;
      k.box(P.mine, x, x + run[0].length * C, y, y + C, -0.26, 0.26);
    }
  });
  return k;
};
const MINES = [mine(['.#...#.', '#######', '.#...#.', '.#...#.', '.#...#.', '#######', '.#...#.']), mine(['#..#..#', '.#.#.#.', '..###..', '#######', '..###..', '.#.#.#.', '#..#..#']), mine(['##...##', '###.###', '.#####.', '..###..', '.#####.', '###.###', '##...##'])];
/** The groove a mine runs in, across both of its lanes. */
const rail: Shape = (k) => {
  for (let x = -MINE.reach - 1.2; x < MINE.reach + 1.1; x += 0.6) k.box(P.mine, x, x + 0.34, 0, 0.05, -0.12, 0.12);
  for (const s of [-1, 1]) k.box(P.mine, s * (MINE.reach + 1.3) - 0.07, s * (MINE.reach + 1.3) + 0.07, 0, 0.06, -0.6, 0.6);
  return k;
};

const OUTLINE = '#0B0D14';
const MAX = 60;

const VERTEX = (outline: boolean) => /* glsl */ `
attribute vec3 aSoft; attribute float aPaint; attribute vec2 aLook;
varying vec3 vO,vN; flat varying float vPaint; flat varying vec2 vL;
void main(){
  vO=position; vN=normal; vPaint=aPaint; vL=aLook;
  vec3 p=position;
  ${outline ? 'vec4 c=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.); p+=aSoft*clamp(c.w*.0032,.03,.14);' : ''}
  gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
}`;
// Things far off arrive tile by tile.
const ARRIVE = 'if(vL.y<hash(floor((vO.xy+vO.z)/.6)+vL.x)) discard;';

/** Solid models painted in flat pixel shades, with a dark outline like the ships. */
const BODY = material({
  side: FrontSide, vertexShader: VERTEX(false),
  fragmentShader: GLSL + /* glsl */ `
varying vec3 vO,vN; flat varying float vPaint; flat varying vec2 vL; uniform vec3 uRamp[${RAMPS.length * 5}],uLampA,uLampB,uLampC;
void main(){
  ${ARRIVE}
  vec3 n=normalize(vN); int paint=int(vPaint+.5);
  vec2 q=abs(n.y)>.6?vO.xz:abs(n.x)>abs(n.z)?vO.zy:vO.xy;      // flat position on this face
  const float C=.085; vec2 g=floor(q/C); float chk=mod(g.x+g.y,2.), far=smoothstep(.35,1.,fwidth(q.x+q.y)/C);
  if(paint==21){
    // Toppled column: violet to pale pink along its length.
    const float S=.2; vec2 c=floor(vec2(vO.x+4.,abs(n.y)>.5?vO.z+4.:vO.y)/S); float k=mod(c.x+c.y,2.), away=smoothstep(.3,.9,fwidth(q.x+q.y)/S);
    float t=clamp((vO.x+1.3)/2.6+(hash(c+vL.x)-.5)*.16,0.,1.);
    vec3 col=ramp3(vec3(.36,.20,.80),vec3(.72,.40,.88),vec3(.957,.655,.867),t);
    gl_FragColor=vec4(col*(1.-.1*k*(1.-away))*(abs(n.x)>.5?.62:1.),1.); return;
  }
  if(paint==20){
    // Rising column: chunky pixels from deep magenta to pale pink, counted from the top.
    const float S=.2; vec2 c=floor(vec2(q.x+4.,vO.y)/S); float k=mod(c.x+c.y,2.), away=smoothstep(.3,.9,fwidth(q.x+q.y)/S);
    float t=clamp((c.y+.5)*S/3.2+(hash(c+vL.x)-.5)*.12,0.,1.);
    vec3 col=ramp3(uLampA,uLampB,uLampC,t);
    gl_FragColor=vec4(col*(1.-.1*k*(1.-away))*(abs(n.x)>.5?.62:1.),1.); return;
  }
  float l=.95+2.6*max(dot(n,normalize(vec3(-.4,.85,.42))),0.)+clamp(vO.y*.12,0.,.5);
  if(paint==0||paint==6) l+=(vnoise(q*2.4+vL.x)-.5)*1.1;       // worn, uneven surface
  if(paint==2) l=1.9+1.5*n.y+n.x*.7+.5*sin(uTime*3.+vL.x);
  if(paint==9) l=1.1+n.z*.9+n.y*1.5+.55*sin(uTime*5.+vL.x);                          // hot, and pulsing
  if(paint==7) l=1.1+n.y*1.3-n.x*1.1+vO.y*.28+step(.72,vnoise(vec2(q.x*1.2,q.y*4.)+vL.x))*.8;  // facets catch light, streaks of frost
  l=clamp(l,0.,4.);
  float s=floor(l), f=fract(l); s+=f>.62?1.:f>.4?mix(chk,.5,far):0.;
  float a=min(floor(s),4.), b=min(ceil(s),4.);
  int slot=paint==2?2+int(mod(floor(vL.x/3.),4.)):paint;        // each rock gets its own crystal colour
  gl_FragColor=vec4(mix(uRamp[slot*5+int(a)],uRamp[slot*5+int(b)],fract(s)),1.);
}`,
  uniforms: { uRamp: { value: RAMPS.flat().map(rgb) }, uLampA: { value: rgb('#000') }, uLampB: { value: rgb('#000') }, uLampC: { value: rgb('#000') } },
});
const LINE = material({
  side: BackSide, vertexShader: VERTEX(true),
  fragmentShader: GLSL + `varying vec3 vO,vN; flat varying float vPaint; flat varying vec2 vL; uniform vec3 uLine; void main(){ ${ARRIVE} gl_FragColor=vec4(uLine,1.); }`,
  uniforms: { uLine: { value: rgb(OUTLINE) } },
});
for (const m of [BODY, LINE]) m.depthTest = m.depthWrite = true;

/** One shape, drawn many times. */
class Model {
  readonly solid; readonly edge;
  private look = new InstancedBufferAttribute(new Float32Array(MAX * 2), 2).setUsage(DynamicDrawUsage);
  constructor(shape: Shape) {
    const geo = shape(new Kit()).build();
    geo.setAttribute('aLook', this.look);
    this.solid = new InstancedMesh(geo, BODY, MAX); this.edge = new InstancedMesh(geo, LINE, MAX);
    this.edge.instanceMatrix = this.solid.instanceMatrix.setUsage(DynamicDrawUsage);
    for (const m of [this.solid, this.edge]) { m.frustumCulled = false; m.renderOrder = 12; m.count = 0; }
  }
  add(m: Matrix4, seed: number, seen: number) {
    const i = this.solid.count;
    if (i >= MAX) return;
    this.solid.setMatrixAt(i, m);
    this.look.setXY(i, seed, seen);
    this.solid.count = i + 1;
  }
  done() { this.edge.count = this.solid.count; this.solid.instanceMatrix.needsUpdate = this.look.needsUpdate = true; }
}

const model = (s: Shape) => new Model(s);

/** Everything solid on the track. */
export class Obstacles {
  readonly group = new Group();
  private models = {
    green: { block: ROCKS.block.map(model), tall: ROCKS.tall.map(model) },
    blue: { block: ICE.block.map(model), tall: ICE.tall.map(model), low: ICE.low.map(model) },
    acid: { block: SLABS.block.map(model), tall: SLABS.tall.map(model) }, crimson: { block: OBELISKS.block.map(model), tall: OBELISKS.tall.map(model) },
    mine: MINES.map(model), rail: [new Model(rail)],
    fallen: FALLEN.map(model),
    low: LOWS.map(model), column: COLUMNS.map(model), socket: [new Model(socket)],
  };
  private all = [this.models.green, this.models.blue, this.models.acid, this.models.crimson].flatMap((m) => [...m.block, ...m.tall]).concat(this.models.mine, this.models.rail, this.models.blue.low, this.models.fallen, this.models.low, this.models.column, this.models.socket);
  private f = newFrame(); private m = new Matrix4(); private turn = new Matrix4(); private back = new Vector3();

  constructor() { for (const m of this.all) this.group.add(m.solid, m.edge); }

  /** Lit parts take the colours of the zone. */
  dress(zone: Stage['zone']) {
    const u = BODY.uniforms, [a, b, c] = ZONES[zone].lamps;
    u.uLampA.value.set(a); u.uLampB.value.set(b); u.uLampC.value.set(c);
    [a, b, b, c, '#FFFFFF'].forEach((h, i) => u.uRamp.value[P.lamp * 5 + i].set(h));
  }

  /** Only the current stage is drawn: the next one appears when its gate is crossed. */
  update(track: Track, items: Item[], stage: Stage, s: number, origin: Vector3, clock: number) {
    const V = COURSE.view, M = this.models, pick = (set: Model[], o: Item) => set[o.seed % set.length];
    for (const m of this.all) m.solid.count = 0;
    for (const o of items) {
      if (o.h === 0 || o.kind === 'gap' || o.s < s - 12 || o.s < stage.from) continue;
      if (o.s > s + V * 0.9 || o.s > stage.to) break;
      const f = track.at(o.s, this.f, origin), look = o.seed % 97, seen = (V * 0.88 - (o.s - s)) / 45;
      this.m.makeBasis(f.right, f.up, this.back.copy(f.fwd).negate()).setPosition(f.pos.addScaledVector(f.right, o.x));
      if (o.kind === 'column') {
        M.socket[0].add(this.m, look, seen);
        const h = columnHeight(o, clock);
        if (h < 0.05) continue;
        this.m.setPosition(f.pos.addScaledVector(f.up, h - COLUMN.height));
        M.column[o.seed % 3].add(this.m, look, seen);
      } else if (o.kind === 'mine') {
        M.rail[0].add(this.m, look, seen);
        const at = mineX(o, clock) - o.x;
        this.m.setPosition(f.pos.addScaledVector(f.right, at).addScaledVector(f.up, 0.12 * Math.sin(clock * 2.3 + o.seed)));
        // It rocks, but never turns so far that it looks thinner than it is.
        this.m.multiply(this.turn.makeRotationY(Math.sin(clock * 1.7 + o.seed) * 0.45));
        pick(M.mine, o).add(this.m, look, seen);
      } else if (o.kind === 'low') pick(stage.zone === 'pink' ? M.fallen : stage.zone === 'blue' ? M.blue.low : M.low, o).add(this.m, look, seen);
      else {
        const set = stage.zone === 'blue' ? M.blue : stage.zone === 'acid' ? M.acid : stage.zone === 'crimson' ? M.crimson : M.green;
        // Turn each rock a little, so even two of the same build look different.
        if (set === M.green) this.m.multiply(this.turn.makeRotationY(((o.seed % 11) / 10 - 0.5) * 0.9));
        pick(set[o.kind as 'block' | 'tall'], o).add(this.m, look, seen);
      }
    }
    for (const m of this.all) m.done();
  }
}
