import { FLIGHT as F, RACE, type Level, type Rival } from '../config';
import type { Controls } from '../input';
import { columnHeight, halfLength, halfWidth, mineX } from './course';
import type { Race } from './race';
import type { Racer } from './racer';
import { random } from './random';
import { LANES } from './sections';

export type Traits = Pick<Rival, 'greed' | 'lapse' | 'ahead' | 'burnAt' | 'nerve' | 'room'>;
/** A rival's traits at a level. */
export function atLevel(t: Rival, l: Level): Rival {
  return { ...t, greed: l.greed < 0 ? t.greed * (1 + l.greed) : t.greed + (0.95 - t.greed) * l.greed, lapse: t.lapse * l.focus, ahead: t.ahead + l.ahead };
}
const WALL = 1000, THINK = 1 / 15;
const clamp = (x: number) => Math.min(1, Math.max(-1, x));

/** Flies a ship through the same controls a player has: left, right, nitro and hop. */
export class Driver implements Controls {
  moveX = 0; nitro = false;
  private hop = false; private target = 0; private wait = 0; private lapse = 0; private want = false;
  private rnd; private cost: Float32Array[];

  constructor(private race: Race, readonly me: Racer, private t: Traits, private id: number, seed: number) {
    this.rnd = random(seed * 31 + id * 977);
    this.cost = Array.from({ length: t.ahead }, () => new Float32Array(LANES));
    this.target = me.now.x;
  }
  takeHop() { const h = this.hop; this.hop = false; return h; }

  /** -1 far behind the player, 1 far ahead. */
  private get lead() {
    const p = this.race.player;
    const d = clamp((this.me.now.s - p.now.s) / RACE.bandReach) * this.race.band;
    return p === this.me ? 0 : d < 0 ? d * RACE.chase : d;
  }

  update(dt: number) {
    const n = this.me.now;
    this.lapse -= dt;
    // A lapse of attention: hands still, eyes elsewhere. It only hurts if something is coming.
    if (this.lapse <= 0 && this.rnd() < (dt / this.t.lapse) * Math.max(0.3, 1 + 0.9 * this.lead)) this.lapse = 0.45 + this.rnd() * 0.5;
    this.wait -= dt;
    if (this.lapse > 0) { this.moveX = 0; return; }
    if (this.wait <= 0) { this.wait = THINK; this.plan(); }
    this.moveX = clamp((this.target - n.x - n.vx * 0.05) / 0.55);
  }

  /** Look a few steps ahead, lane by lane, and head for the cheapest way through. */
  private plan() {
    const { me, t, cost, race } = this, n = me.now, bit = 1 << this.id, items = race.course.items;
    const pace = Math.max(n.speed, (this.want ? F.nitroSpeed : F.baseSpeed) * me.pace), step = Math.max(8, pace * 0.15), K = t.ahead;
    for (const row of cost) row.fill(0);
    const mark = (at: number, reach: number, lane: number, c: number) => {
      const a = Math.max(0, Math.floor((at - reach - n.s) / step)), b = Math.min(K - 1, Math.floor((at + reach - n.s) / step));
      for (let k = a; k <= b; k++) cost[k][lane] += c;
    };
    // Where the track is narrow, or about to be, the outer lanes are not there
    for (let k = 0; k < K; k++) {
      const side = halfWidth(race.course.stages, n.s + k * step) - 0.8;
      for (let l = 0; l < LANES; l++) if (Math.abs(l - 2) * F.laneWidth > side) cost[k][l] += WALL;
    }
    this.hop = false;
    for (let k = race.course.near(n.s - 4); k < items.length; k++) {
      const i = items[k], ds = i.s - n.s;
      if (ds > K * step + 24) break;
      if (ds < -4 || i.used & bit) continue;
      const lane = Math.max(0, Math.min(LANES - 1, Math.round(i.x / F.laneWidth) + 2));
      if (i.kind === 'mine') {
        const at = race.clock + ds / pace;
        for (let l = 0; l < LANES; l++) {
          const x = (l - 2) * F.laneWidth;
          if (Math.abs(x - i.x) > 2) continue;
          // Careful ships keep out of both lanes; bold ones take the one it has just left.
          const clear = t.nerve && [-0.15, 0, 0.15].every((d) => Math.abs(mineX(i, at + d) - x) > F.shipHalf + F.blockHalf + 0.25);
          mark(i.s, 4.5, l, clear ? 1.5 : WALL);
        }
      } else if (i.h > 0) {
        let c = WALL;
        if (i.kind === 'low' || i.kind === 'gap') {
          c = i.kind === 'gap' ? 9 : 5;
          if (Math.abs(i.x - n.x) < F.shipHalf + F.blockHalf + 0.1 && ds > 3 && ds < n.speed * 0.28) this.hop = true;
        } else if (i.kind === 'column' && t.nerve) {
          // Will it be down when I get there, with a little to spare either side?
          const at = race.clock + ds / pace;
          if ([-0.12, 0, 0.12].every((d) => columnHeight(i, at + d) < 0.1)) c = 1.5;
        }
        mark(i.s, halfLength(i) + 2.1, lane, c);
      } else if (i.kind === 'cell') {
        // Decide once per cell whether to bother.
        const pick = Math.abs(Math.sin(i.s * 12.9898 + this.id * 78.233) * 43758.5453) % 1;
        if (pick < t.greed * (1 - 0.8 * this.lead)) mark(i.s, 1, lane, -30);
      } else mark(i.s, 1, lane, i.kind === 'pad' ? -6 : -0.25);
    }
    for (const o of race.racers) {
      const ds = o.now.s - n.s;
      if (o !== me && !o.away && ds > -3 && ds < 22) mark(o.now.s, 3, Math.max(0, Math.min(LANES - 1, Math.round(o.now.x / F.laneWidth) + 2)), t.room);
    }
    // Backwards from the furthest step: cheapest total from each lane.
    let best = new Float32Array(LANES), go = new Int8Array(LANES);
    for (let k = K - 1; k >= 0; k--) {
      const b = new Float32Array(LANES), g = new Int8Array(LANES);
      for (let l = 0; l < LANES; l++) {
        b[l] = Infinity;
        for (const m of [0, -1, 1]) {
          const to = l + m;
          if (to < 0 || to >= LANES) continue;
          // While changing lanes the ship is briefly in both.
          const c = best[to] + cost[k][l] + (m ? 0.7 + Math.max(0, cost[k][to]) : 0);
          if (c < b[l]) { b[l] = c; g[l] = m; }
        }
      }
      best = b; go = g;
    }
    const here = n.x / F.laneWidth + 2;
    let from = 0, low = Infinity;
    for (let l = 0; l < LANES; l++) {
      const off = Math.abs(l - here);
      if (off <= 1 && best[l] + off * 0.8 < low) { low = best[l] + off * 0.8; from = l; }
    }
    this.target = (from + go[from] - 2) * F.laneWidth;
    // Nitro: light it once there is enough, keep it lit while there is a way through at that speed.
    this.want = this.want ? me.nitro > 0 : me.nitro >= t.burnAt;
    this.nitro = this.want && low < WALL * 0.5;
  }
}
