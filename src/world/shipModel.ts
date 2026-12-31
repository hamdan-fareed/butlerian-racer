import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

/** Paint slots. Each has its own five-shade ramp in ship.ts. */
export const PAINT = { hull: 0, frame: 1, trim: 2, burn: 3, glass: 4, glow: 5 } as const;
type Paint = (typeof PAINT)[keyof typeof PAINT];

/** One slice through a part: centre x/y, half-width, half-height, corner cut. Nose points to -z. */
interface Slice { z: number; x: number; y: number; w: number; h: number; c?: number }

type Edge = [x: number, y: number, front: number, back: number, half: number];

class Builder {
  private pos: number[] = []; private nor: number[] = []; private info: number[] = []; private part = 0;

  private tri(a: Vector3, b: Vector3, c: Vector3, paint: Paint) {
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.lengthSq() < 1e-10) return;
    n.normalize();
    for (const v of [a, b, c]) { this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z); this.info.push(paint, this.part); }
  }
  /** Skin a run of slices into a closed, flat-faced hull part. */
  loft(paint: Paint, slices: Slice[], end: Paint = paint) {
    this.part++;
    const rings = slices.map(({ z, x, y, w, h, c = 0.3 }) => {
      const k = Math.min(w, h) * c;
      return [[w, -h + k], [w, h - k], [w - k, h], [-w + k, h], [-w, h - k], [-w, -h + k], [-w + k, -h], [w - k, -h]]
        .map(([dx, dy]) => new Vector3(x + dx, y + dy, z));
    });
    for (let i = 0; i + 1 < rings.length; i++)
      for (let j = 0; j < 8; j++) {
        const a = rings[i][j], b = rings[i][(j + 1) % 8], c = rings[i + 1][j], d = rings[i + 1][(j + 1) % 8];
        this.tri(a, b, d, paint); this.tri(a, d, c, paint);
      }
    const first = rings[0], last = rings[rings.length - 1];
    for (let j = 1; j < 7; j++) { this.tri(first[0], first[j + 1], first[j], paint); this.tri(last[0], last[j], last[j + 1], end); }
    return this;
  }
  /**
   * A flat panel such as a wing or fin, from its root edge to its tip edge.
   * Each edge is [x, y, front z, back z, half thickness]; `flat` panels are thick in y, others in x.
   */
  panel(paint: Paint, root: Edge, tip: Edge, flat = true) {
    this.part++;
    const ring = ([x, y, z0, z1, t]: Edge) => {
      const at = (z: number, k: number) => new Vector3(flat ? x : x + k, flat ? y + k : y, z);
      return [at(z0, t * 0.3), at(z1, t), at(z1, -t), at(z0, -t * 0.3)];
    };
    const a = ring(root), b = ring(tip);
    const mid = [...a, ...b].reduce((m, v) => m.add(v), new Vector3()).divideScalar(8);
    const face = (p: Vector3, q: Vector3, u: Vector3, v: Vector3) => {
      // Panels are convex, so every face should look away from the middle.
      const out = q.clone().sub(p).cross(u.clone().sub(p)).dot(p.clone().sub(mid)) > 0;
      if (out) { this.tri(p, q, u, paint); this.tri(p, u, v, paint); }
      else { this.tri(p, u, q, paint); this.tri(p, v, u, paint); }
    };
    for (let i = 0; i < 4; i++) face(a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]);
    face(a[0], a[1], a[2], a[3]); face(b[0], b[1], b[2], b[3]);
    return this;
  }
  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('info', new BufferAttribute(new Float32Array(this.info), 2));
    return g;
  }
}

/**
 * MERIDIAN. A single-seat racer: one long tapered fuselage, a dark glass canopy,
 * box intakes, swept wings with clipped tips, two canted tail fins, two engines.
 */
export function buildMeridian() {
  const b = new Builder();
  // Fuselage: thin nose, full shoulders, tapering slightly to the tail
  b.loft(PAINT.trim, [
    { z: -5.0, x: 0, y: -0.14, w: 0.1, h: 0.06, c: 0.5 },
    { z: -4.1, x: 0, y: -0.08, w: 0.34, h: 0.19, c: 0.6 },
  ]);
  b.loft(PAINT.hull, [
    { z: -4.1, x: 0, y: -0.08, w: 0.34, h: 0.19, c: 0.6 },
    { z: -2.6, x: 0, y: 0, w: 0.62, h: 0.36, c: 0.65 },
    { z: -0.8, x: 0, y: 0.08, w: 0.8, h: 0.5, c: 0.65 },
    { z: 1.4, x: 0, y: 0.12, w: 0.86, h: 0.56, c: 0.6 },
    { z: 3.0, x: 0, y: 0.1, w: 0.7, h: 0.42, c: 0.5 },
  ], PAINT.frame);
  // Canopy: opaque dark glass, faired into a spine
  b.loft(PAINT.glass, [
    { z: -2.75, x: 0, y: 0.3, w: 0.14, h: 0.05, c: 0.6 },
    { z: -1.8, x: 0, y: 0.5, w: 0.36, h: 0.3, c: 0.9 },
    { z: -0.7, x: 0, y: 0.6, w: 0.4, h: 0.34, c: 0.9 },
  ]);
  b.loft(PAINT.hull, [
    { z: -0.7, x: 0, y: 0.6, w: 0.42, h: 0.36, c: 0.8 },
    { z: 0.8, x: 0, y: 0.62, w: 0.34, h: 0.28, c: 0.8 },
    { z: 2.7, x: 0, y: 0.5, w: 0.16, h: 0.1, c: 0.8 },
  ]);
  for (const s of [-1, 1]) {
    // Intake box running back into an engine
    b.loft(PAINT.frame, [
      { z: -0.95, x: s * 1.08, y: 0.02, w: 0.36, h: 0.34, c: 0.2 },
      { z: -0.6, x: s * 1.08, y: 0.02, w: 0.42, h: 0.4, c: 0.2 },
    ]);
    b.loft(PAINT.hull, [
      { z: -0.6, x: s * 1.08, y: 0.02, w: 0.44, h: 0.42, c: 0.3 },
      { z: 1.2, x: s * 1.06, y: 0.06, w: 0.52, h: 0.5, c: 0.45 },
      { z: 2.8, x: s * 0.98, y: 0.08, w: 0.54, h: 0.5, c: 0.55 },
    ]);
    b.loft(PAINT.frame, [
      { z: 2.8, x: s * 0.98, y: 0.08, w: 0.5, h: 0.46, c: 0.6 },
      { z: 3.6, x: s * 0.98, y: 0.08, w: 0.42, h: 0.4, c: 0.6 },
    ]);
    b.loft(PAINT.burn, [
      { z: 3.58, x: s * 0.98, y: 0.08, w: 0.32, h: 0.3, c: 0.6 },
      { z: 4.5, x: s * 0.98, y: 0.08, w: 0.1, h: 0.1, c: 0.6 },
    ]);
    // Wing: root strake, main panel, pale clipped tip, dark flap
    b.panel(PAINT.hull, [s * 0.7, 0.0, -2.5, -0.5, 0.07], [s * 1.45, -0.03, -0.5, -0.3, 0.07]);
    b.panel(PAINT.hull, [s * 1.4, 0.0, -0.5, 2.3, 0.12], [s * 3.7, -0.22, 1.35, 2.5, 0.07]);
    b.panel(PAINT.trim, [s * 3.7, -0.22, 1.35, 2.5, 0.08], [s * 4.25, -0.27, 1.75, 2.6, 0.05]);
    b.panel(PAINT.frame, [s * 1.6, -0.02, 2.3, 2.7, 0.08], [s * 3.6, -0.21, 2.5, 2.8, 0.05]);
    // Canted tail fin with a pale cap
    b.panel(PAINT.frame, [s * 1.1, 0.5, 1.3, 3.1, 0.09], [s * 1.6, 1.6, 2.6, 3.6, 0.06], false);
    b.panel(PAINT.trim, [s * 1.6, 1.6, 2.6, 3.6, 0.07], [s * 1.72, 1.86, 2.95, 3.7, 0.05], false);
  }
  return b.build();
}

/** LANCE. One long needle around a single big engine, small clipped wings set far back, one tall fin. */
export function buildLance() {
  const b = new Builder();
  b.loft(PAINT.trim, [{ z: -5.4, x: 0, y: -0.1, w: 0.08, h: 0.06, c: 0.5 }, { z: -4.5, x: 0, y: -0.06, w: 0.26, h: 0.2, c: 0.6 }]);
  b.loft(PAINT.hull, [
    { z: -4.5, x: 0, y: -0.06, w: 0.26, h: 0.2, c: 0.6 }, { z: -2.0, x: 0, y: 0, w: 0.56, h: 0.46, c: 0.7 },
    { z: 0.6, x: 0, y: 0.05, w: 0.78, h: 0.66, c: 0.7 }, { z: 2.8, x: 0, y: 0.08, w: 0.84, h: 0.76, c: 0.7 },
  ], PAINT.frame);
  b.loft(PAINT.frame, [{ z: 2.8, x: 0, y: 0.08, w: 0.78, h: 0.72, c: 0.7 }, { z: 3.7, x: 0, y: 0.08, w: 0.64, h: 0.6, c: 0.7 }]);
  b.loft(PAINT.burn, [{ z: 3.68, x: 0, y: 0.08, w: 0.5, h: 0.48, c: 0.7 }, { z: 4.8, x: 0, y: 0.08, w: 0.14, h: 0.14, c: 0.7 }]);
  b.loft(PAINT.glass, [{ z: -1.9, x: 0, y: 0.36, w: 0.14, h: 0.05, c: 0.6 }, { z: -1.0, x: 0, y: 0.56, w: 0.34, h: 0.28, c: 0.9 }, { z: 0.1, x: 0, y: 0.6, w: 0.34, h: 0.26, c: 0.9 }]);
  b.panel(PAINT.hull, [0, 0.6, 0.6, 3.2, 0.12], [0, 2.1, 2.5, 3.6, 0.06], false);
  b.panel(PAINT.trim, [0, 2.1, 2.5, 3.6, 0.08], [0, 2.45, 2.9, 3.7, 0.05], false);
  for (const s of [-1, 1]) {
    // Slim tank slung under each wing root
    b.loft(PAINT.frame, [{ z: -0.4, x: s * 1.15, y: -0.3, w: 0.08, h: 0.08, c: 0.6 }, { z: 0.3, x: s * 1.15, y: -0.3, w: 0.26, h: 0.24, c: 0.6 }, { z: 2.6, x: s * 1.15, y: -0.28, w: 0.24, h: 0.22, c: 0.6 }]);
    b.panel(PAINT.hull, [s * 0.7, 0, 0.7, 3.0, 0.12], [s * 2.7, -0.42, 2.0, 3.2, 0.07]);
    b.panel(PAINT.trim, [s * 2.7, -0.42, 2.0, 3.2, 0.09], [s * 3.05, -0.5, 2.3, 3.25, 0.06]);
  }
  return b.build();
}

/** ANVIL. All flat plates and square corners: a slab hull, a boxed deck, plates on its tips, three square engines. */
export function buildAnvil() {
  const b = new Builder(), c = 0.12;
  b.loft(PAINT.trim, [{ z: -4.3, x: 0, y: -0.14, w: 0.9, h: 0.05, c }, { z: -3.7, x: 0, y: -0.12, w: 1.05, h: 0.13, c }]);
  b.loft(PAINT.hull, [{ z: -3.7, x: 0, y: -0.12, w: 1.05, h: 0.13, c }, { z: -1.2, x: 0, y: -0.08, w: 1.5, h: 0.24, c }, { z: 2.6, x: 0, y: -0.06, w: 1.7, h: 0.28, c }], PAINT.frame);
  // Boxed deck down the middle, glass set flush in its front slope
  b.loft(PAINT.glass, [{ z: -2.1, x: 0, y: 0.16, w: 0.42, h: 0.05, c }, { z: -1.1, x: 0, y: 0.38, w: 0.46, h: 0.26, c }]);
  b.loft(PAINT.frame, [{ z: -1.1, x: 0, y: 0.38, w: 0.52, h: 0.28, c }, { z: 2.8, x: 0, y: 0.4, w: 0.52, h: 0.28, c }]);
  b.panel(PAINT.trim, [0, 0.66, 0.6, 2.7, 0.07], [0, 1.15, 1.8, 2.9, 0.06], false);
  for (const x of [-1.12, 0, 1.12]) {
    b.loft(PAINT.frame, [{ z: 2.5, x, y: -0.06, w: 0.48, h: 0.34, c }, { z: 3.3, x, y: -0.06, w: 0.42, h: 0.3, c }]);
    b.loft(PAINT.burn, [{ z: 3.28, x, y: -0.06, w: 0.32, h: 0.2, c }, { z: 4.0, x, y: -0.06, w: 0.14, h: 0.1, c }]);
  }
  for (const s of [-1, 1]) {
    // Two bars reach out to each tip plate, with a gap between them
    b.panel(PAINT.hull, [s * 1.4, -0.08, -1.0, 0.3, 0.12], [s * 3.4, -0.08, 0.3, 1.2, 0.1]);
    b.panel(PAINT.frame, [s * 1.6, -0.08, 1.5, 2.3, 0.1], [s * 3.4, -0.08, 1.9, 2.6, 0.09]);
    b.panel(PAINT.hull, [s * 3.45, -0.6, -0.1, 2.9, 0.12], [s * 3.45, 0.85, 0.9, 3.1, 0.1], false);
    b.panel(PAINT.trim, [s * 3.45, 0.85, 0.9, 3.1, 0.13], [s * 3.45, 1.1, 1.1, 3.12, 0.11], false);
  }
  return b.build();
}

/** GNOMON. A flying wing: one flat triangle, no tail, a single slot of an engine across the back. */
export function buildGnomon() {
  const b = new Builder(), c = 0.2;
  b.loft(PAINT.trim, [{ z: -4.4, x: 0, y: -0.06, w: 0.1, h: 0.05, c }, { z: -3.5, x: 0, y: -0.03, w: 0.42, h: 0.14, c }]);
  b.loft(PAINT.hull, [{ z: -3.5, x: 0, y: -0.03, w: 0.42, h: 0.14, c }, { z: -0.4, x: 0, y: 0.06, w: 1.0, h: 0.42, c }, { z: 2.7, x: 0, y: 0.06, w: 1.35, h: 0.4, c }], PAINT.frame);
  // Glass is one long strip let into the spine
  b.loft(PAINT.glass, [{ z: -2.3, x: 0, y: 0.18, w: 0.12, h: 0.04, c: 0.5 }, { z: -1.2, x: 0, y: 0.42, w: 0.3, h: 0.16, c: 0.5 }, { z: 0.5, x: 0, y: 0.5, w: 0.26, h: 0.12, c: 0.5 }]);
  b.loft(PAINT.frame, [{ z: 2.6, x: 0, y: 0.06, w: 1.3, h: 0.34, c }, { z: 3.2, x: 0, y: 0.06, w: 1.22, h: 0.26, c }]);
  b.loft(PAINT.burn, [{ z: 3.18, x: 0, y: 0.06, w: 1.08, h: 0.15, c }, { z: 3.9, x: 0, y: 0.06, w: 0.8, h: 0.06, c }]);
  for (const s of [-1, 1]) {
    b.panel(PAINT.hull, [s * 0.35, 0, -3.3, 2.7, 0.2], [s * 3.9, -0.1, 1.9, 2.9, 0.08]);
    // Dark trailing flaps, pale squared tips
    b.panel(PAINT.frame, [s * 1.45, 0, 2.65, 3.1, 0.12], [s * 3.8, -0.1, 2.85, 3.15, 0.06]);
    b.panel(PAINT.trim, [s * 3.9, -0.1, 1.9, 3.15, 0.1], [s * 4.35, -0.12, 2.35, 3.15, 0.07]);
    // Short plates standing on the wing, square to it
    b.panel(PAINT.frame, [s * 2.2, 0.05, 1.2, 2.8, 0.09], [s * 2.2, 0.75, 2.0, 2.95, 0.07], false);
  }
  return b.build();
}

/** TRESTLE. Two long hulls side by side, open air between them, a cabin slung on the bridge and a high rear bar. */
export function buildTrestle() {
  const b = new Builder();
  for (const s of [-1, 1]) {
    const x = s * 1.95;
    b.loft(PAINT.trim, [{ z: -4.7, x, y: -0.1, w: 0.1, h: 0.08, c: 0.4 }, { z: -3.8, x, y: -0.06, w: 0.34, h: 0.3, c: 0.4 }]);
    b.loft(PAINT.hull, [{ z: -3.8, x, y: -0.06, w: 0.34, h: 0.3, c: 0.4 }, { z: -1.0, x, y: 0, w: 0.56, h: 0.52, c: 0.4 }, { z: 2.6, x, y: 0.02, w: 0.58, h: 0.54, c: 0.4 }], PAINT.frame);
    b.loft(PAINT.frame, [{ z: 2.6, x, y: 0.02, w: 0.54, h: 0.5, c: 0.5 }, { z: 3.5, x, y: 0.02, w: 0.44, h: 0.42, c: 0.5 }]);
    b.loft(PAINT.burn, [{ z: 3.48, x, y: 0.02, w: 0.34, h: 0.32, c: 0.5 }, { z: 4.5, x, y: 0.02, w: 0.1, h: 0.1, c: 0.5 }]);
    b.panel(PAINT.hull, [s * 2.4, 0, 0.4, 2.4, 0.1], [s * 3.7, -0.1, 1.5, 2.5, 0.06]);
    b.panel(PAINT.frame, [x, 0.45, 1.5, 3.1, 0.1], [x, 1.55, 2.4, 3.4, 0.08], false);
  }
  // Two beams, the cabin between them, the bar across the fins
  b.panel(PAINT.frame, [-1.6, 0, -1.5, -0.7, 0.14], [1.6, 0, -1.5, -0.7, 0.14]);
  b.panel(PAINT.frame, [-1.6, 0, 1.4, 2.2, 0.14], [1.6, 0, 1.4, 2.2, 0.14]);
  b.loft(PAINT.hull, [{ z: -2.0, x: 0, y: 0.02, w: 0.3, h: 0.2, c: 0.4 }, { z: -1.2, x: 0, y: 0.08, w: 0.56, h: 0.42, c: 0.4 }, { z: 2.2, x: 0, y: 0.08, w: 0.5, h: 0.36, c: 0.4 }], PAINT.frame);
  b.loft(PAINT.glass, [{ z: -1.7, x: 0, y: 0.3, w: 0.3, h: 0.08, c: 0.3 }, { z: -0.6, x: 0, y: 0.5, w: 0.38, h: 0.2, c: 0.3 }, { z: 0.3, x: 0, y: 0.48, w: 0.36, h: 0.16, c: 0.3 }]);
  b.panel(PAINT.trim, [-2.1, 1.58, 2.5, 3.4, 0.09], [2.1, 1.58, 2.5, 3.4, 0.09]);
  return b.build();
}

/** SILAH. Flat, folded plates and diamond wings, two wide tails laid well over. */
export function buildSilah() {
  const b = new Builder(), c = 0.95;
  b.loft(PAINT.trim, [{ z: -5.2, x: 0, y: -0.06, w: 0.06, h: 0.04, c }, { z: -4.3, x: 0, y: -0.03, w: 0.36, h: 0.16, c }]);
  b.loft(PAINT.hull, [{ z: -4.3, x: 0, y: -0.03, w: 0.36, h: 0.16, c }, { z: -1.6, x: 0, y: 0.05, w: 0.95, h: 0.42, c }, { z: 1.2, x: 0, y: 0.1, w: 1.5, h: 0.5, c }, { z: 3.0, x: 0, y: 0.06, w: 1.3, h: 0.3, c }], PAINT.frame);
  b.loft(PAINT.glass, [{ z: -3.0, x: 0, y: 0.2, w: 0.1, h: 0.04, c: 0.7 }, { z: -1.9, x: 0, y: 0.44, w: 0.34, h: 0.24, c: 1 }, { z: -0.5, x: 0, y: 0.54, w: 0.26, h: 0.14, c: 1 }]);
  for (const s of [-1, 1]) {
    b.loft(PAINT.hull, [{ z: -0.4, x: s * 0.8, y: 0.3, w: 0.26, h: 0.16, c: 0.5 }, { z: 1.4, x: s * 0.8, y: 0.38, w: 0.4, h: 0.3, c: 0.5 }, { z: 2.9, x: s * 0.8, y: 0.28, w: 0.42, h: 0.22, c: 0.3 }], PAINT.frame);
    b.loft(PAINT.frame, [{ z: 2.9, x: s * 0.8, y: 0.2, w: 0.46, h: 0.22, c: 0.2 }, { z: 3.4, x: s * 0.8, y: 0.2, w: 0.42, h: 0.17, c: 0.2 }]);
    b.loft(PAINT.burn, [{ z: 3.38, x: s * 0.8, y: 0.2, w: 0.34, h: 0.12, c: 0.2 }, { z: 4.3, x: s * 0.8, y: 0.2, w: 0.14, h: 0.05, c: 0.2 }]);
    b.panel(PAINT.hull, [s * 0.9, 0.04, -2.0, 3.0, 0.14], [s * 3.8, -0.1, 0.5, 1.2, 0.06]);
    b.panel(PAINT.trim, [s * 3.8, -0.1, 0.5, 1.2, 0.08], [s * 4.3, -0.12, 0.85, 1.1, 0.05]);
    b.panel(PAINT.frame, [s * 1.2, 0.2, 1.7, 3.5, 0.1], [s * 2.6, 1.35, 2.9, 3.7, 0.06], false);
    b.panel(PAINT.trim, [s * 2.6, 1.35, 2.9, 3.7, 0.07], [s * 2.85, 1.55, 3.15, 3.75, 0.05], false);
  }
  return b.build();
}

/** Repair: a thick plus made of hull plate. Turned about y, it never reads as anything but a plus. */
export function buildPatch() {
  const b = new Builder(), bar = (paint: Paint, w: number, h: number, z: number) => b.loft(paint, [{ z: -z, x: 0, y: 0, w, h, c: 0.12 }, { z, x: 0, y: 0, w, h, c: 0.12 }]);
  bar(PAINT.trim, 1.7, 0.6, 0.42); bar(PAINT.trim, 0.6, 1.7, 0.42);
  bar(PAINT.hull, 1.25, 0.28, 0.52); bar(PAINT.hull, 0.28, 1.25, 0.52);
  return b.build();
}

export const HULLS = { meridian: buildMeridian, lance: buildLance, anvil: buildAnvil, gnomon: buildGnomon, trestle: buildTrestle, annulus: buildSilah };

/** Nitro canister: a glowing core caged between two steel caps, with a valve on top. Top is -z. */
export function buildCanister() {
  const b = new Builder(), c = 0.58;
  b.loft(PAINT.glow, [{ z: -1.25, x: 0, y: 0, w: 0.74, h: 0.74, c }, { z: 1.25, x: 0, y: 0, w: 0.74, h: 0.74, c }]);
  // Cage
  for (const [x, y] of [[0.86, 0], [-0.86, 0], [0, 0.86], [0, -0.86]])
    b.loft(PAINT.frame, [{ z: -1.3, x, y, w: 0.13, h: 0.13, c: 0.1 }, { z: 1.3, x, y, w: 0.13, h: 0.13, c: 0.1 }]);
  for (const s of [-1, 1]) {
    // Painted collar, then a steel cap that narrows
    b.loft(PAINT.hull, [{ z: Math.min(s * 1.2, s * 1.62), x: 0, y: 0, w: 1.06, h: 1.06, c }, { z: Math.max(s * 1.2, s * 1.62), x: 0, y: 0, w: 1.06, h: 1.06, c }]);
    const cap = [{ z: s * 1.62, x: 0, y: 0, w: 0.98, h: 0.98, c }, { z: s * 1.95, x: 0, y: 0, w: 0.94, h: 0.94, c }, { z: s * 2.2, x: 0, y: 0, w: 0.62, h: 0.62, c }];
    b.loft(PAINT.trim, s > 0 ? cap : cap.reverse());
  }
  // Valve and handle
  b.loft(PAINT.frame, [{ z: -2.65, x: 0, y: 0, w: 0.24, h: 0.24, c: 0.3 }, { z: -2.2, x: 0, y: 0, w: 0.28, h: 0.28, c: 0.3 }]);
  b.loft(PAINT.hull, [{ z: -2.92, x: 0, y: 0, w: 0.66, h: 0.2, c: 0.1 }, { z: -2.65, x: 0, y: 0, w: 0.66, h: 0.2, c: 0.1 }]);
  return b.build();
}
