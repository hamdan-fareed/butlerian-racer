import { Vector3 } from 'three';
import { random } from './random';

export interface Frame { pos: Vector3; right: Vector3; up: Vector3; fwd: Vector3; bank: number }
export const newFrame = (): Frame => ({ pos: new Vector3(), right: new Vector3(), up: new Vector3(), fwd: new Vector3(), bank: 0 });

const STEP = 2;

/** The centre line of the ribbon: gentle curves, hills and banking, built as far as needed. */
export class Track {
  /** Running position, one entry every STEP units, in double precision. */
  private px = [0]; private py = [0]; private pz = [0];
  private ph: number[];

  constructor(seed: number) {
    const r = random(seed);
    this.ph = Array.from({ length: 5 }, () => r() * Math.PI * 2);
  }
  // Heading stays within about 40 degrees, so the planets ahead never leave for good.
  private ease(s: number) { const t = Math.min(1, Math.max(0, s / 350)); return t * t * (3 - 2 * t); }
  private yaw(s: number) {
    const p = this.ph;
    return this.ease(s) * (0.4 * Math.sin(s / 215 + p[0]) + 0.24 * Math.sin(s / 98 + p[1]));
  }
  private pitch(s: number) {
    const p = this.ph;
    return this.ease(s) * (0.1 * Math.sin(s / 140 + p[2]) + 0.075 * Math.sin(s / 67 + p[3]));
  }
  private extend(n: number) {
    for (let i = this.px.length; i <= n; i++) {
      const s = (i - 0.5) * STEP, y = this.yaw(s), p = this.pitch(s), c = Math.cos(p);
      this.px.push(this.px[i - 1] + Math.sin(y) * c * STEP);
      this.py.push(this.py[i - 1] + Math.sin(p) * STEP);
      this.pz.push(this.pz[i - 1] - Math.cos(y) * c * STEP);
    }
  }
  /** Position and axes at distance s, measured from `origin` to keep numbers small for the GPU. */
  at(s: number, out: Frame, origin?: Vector3): Frame {
    const c = Math.max(0, s) / STEP, i = Math.floor(c), f = c - i;
    this.extend(i + 1);
    const { px, py, pz } = this, back = Math.min(0, s);
    out.pos.set(px[i] + (px[i + 1] - px[i]) * f, py[i] + (py[i + 1] - py[i]) * f, pz[i] + (pz[i + 1] - pz[i]) * f - back);
    const y = this.yaw(s), p = this.pitch(s), cp = Math.cos(p);
    out.fwd.set(Math.sin(y) * cp, Math.sin(p), -Math.cos(y) * cp);
    out.right.set(Math.cos(y), 0, Math.sin(y));
    out.up.crossVectors(out.right, out.fwd);
    const b = (out.bank = -(this.yaw(s + 6) - this.yaw(s - 6)) / 12 * 95);
    const rx = out.right.x, ry = out.right.y, rz = out.right.z, cb = Math.cos(b), sb = Math.sin(b);
    out.right.multiplyScalar(cb).addScaledVector(out.up, sb);
    out.up.multiplyScalar(cb);
    out.up.x -= rx * sb; out.up.y -= ry * sb; out.up.z -= rz * sb;
    if (origin) out.pos.sub(origin);
    return out;
  }
}
