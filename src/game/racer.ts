import { CRASH, ENDLESS, FLIGHT as F, NITRO, SCORE, TAKEN } from '../config';
import type { Controls } from '../input';
import { columnHeight, halfLength, halfWidth, solidX, type Course, type Item } from './course';

export interface ShipState { s: number; x: number; vx: number; y: number; vy: number; speed: number }
export type RacerEvent = 'orb' | 'cell' | 'crash' | 'pad' | 'hop' | 'ignite' | 'back' | 'repair' | 'out' | 'near';

const MARGIN = 0.9;
const toward = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));

/** One ship and the rules it flies by. The player and the rivals all use exactly this. */
export class Racer {
  now: ShipState;
  private before: ShipState;
  /** What to draw: blended between the last two steps. */
  view: ShipState;
  nitro = NITRO.start;
  burning = false;
  /** Speed and steering against FLIGHT. */
  pace = 1;
  pad = 0;
  /** Seconds since the last crash, or -1 when flying. */
  crash = -1;
  safe = 0;
  crashes = 0;
  orbs = 0;
  /** Hits left before the run is over. Races have no limit. */
  hits = Infinity;
  /** Not on the course at the moment (rivals in Endless come and go). */
  away = false;
  /** Elimination: final position once it is settled, and the gate that settled it. 0: still in. */
  place = 0; outAt = 0;
  /** Race time at the finish line, or -1. */
  finish = -1;
  events: RacerEvent[] = [];
  private returnX = 0;
  readonly bit: number;

  constructor(private id: number, private course: Course, public controls: Controls, s = 0, x = 0) {
    this.bit = 1 << id;
    this.now = { s, x, vx: 0, y: 0, vy: 0, speed: F.startSpeed };
    this.before = { ...this.now }; this.view = { ...this.now };
  }
  /** Set down somewhere else, as if it had always been there. */
  put(s: number, x: number) {
    Object.assign(this.now, { s, x, vx: 0, y: 0, vy: 0, speed: F.baseSpeed * this.pace });
    Object.assign(this.before, this.now); Object.assign(this.view, this.now);
    this.crash = -1; this.safe = 1; this.nitro = 0; this.burning = false; this.pad = 0; this.events.length = 0;
  }
  /** Distance flown plus everything picked up on the way. */
  score(length = Infinity) { return Math.floor(Math.min(length, this.view.s) * SCORE.perMetre) + this.orbs * SCORE.orb; }

  blend(f: number) {
    const a = this.before, b = this.now, v = this.view;
    for (const k of Object.keys(v) as (keyof ShipState)[]) v[k] = a[k] + (b[k] - a[k]) * f;
  }

  step(dt: number, clock: number) {
    Object.assign(this.before, this.now);
    const n = this.now, c = this.controls;
    const hop = c.takeHop();
    if (this.crash >= 0) return this.rebuild(dt);
    this.safe = Math.max(0, this.safe - dt);
    this.pad = Math.max(0, this.pad - dt / NITRO.padSeconds);

    // Nitro: hold to burn, needs a little in the tank to light.
    const was = this.burning;
    this.burning = c.nitro && (was ? this.nitro > 0 : this.nitro >= NITRO.minimum);
    if (this.burning) this.nitro = Math.max(0, this.nitro - NITRO.burn * dt);
    if (this.burning && !was) this.events.push('ignite');

    const base = F.baseSpeed * this.pace;
    const target = Math.max(this.burning ? F.nitroSpeed * this.pace : base, base + NITRO.padBoost * this.pace * Math.min(1, this.pad * 2));
    n.speed = toward(n.speed, target, target > base ? F.ignite : F.accelerate, dt);
    n.s += n.speed * dt;

    n.vx = toward(n.vx, c.moveX * F.steerSpeed * this.pace, F.steerGrip * this.pace, dt);
    n.x += n.vx * dt;
    this.keep();

    if (hop && n.y === 0) { n.vy = F.hopSpeed; this.events.push('hop'); }
    if (n.vy !== 0 || n.y > 0) {
      n.vy -= F.gravity * dt; n.y += n.vy * dt;
      if (n.y <= 0) { n.y = 0; n.vy = 0; }
    }
    this.touch(clock);
  }

  /** Stay on the track. */
  keep() {
    const n = this.now, side = halfWidth(this.course.stages, n.s) - MARGIN;
    if (Math.abs(n.x) > side) { n.x = Math.sign(n.x) * side; n.vx = 0; }
  }

  private touch(clock: number) {
    const n = this.now, half = F.shipHalf + F.blockHalf, items = this.course.items;
    for (let k = this.course.near(n.s - 4); k < items.length; k++) {
      const i = items[k], ds = i.s - n.s;
      if (ds > 22) break;
      if (i.used & this.bit || ds > 4) continue;
      const gap = Math.abs(i.x - n.x);
      if (i.kind === 'orb') {
        if (Math.abs(ds) < 1.8 && gap < 1.7 && Math.abs(n.y - i.y) < 1.5) { this.take(i, clock); this.orbs++; this.events.push('orb'); }
      } else if (i.kind === 'cell') {
        if (Math.abs(ds) < 2.2 && gap < 2 && n.y < 2.6) { this.take(i, clock); this.nitro = Math.min(1, this.nitro + NITRO.cell); this.events.push('cell'); }
      } else if (i.kind === 'repair') {
        if (this.hits < ENDLESS.hits && Math.abs(ds) < 2.2 && gap < 2 && n.y < 2.6) { i.used |= this.bit; this.hits++; this.events.push('repair'); }
      } else if (i.kind === 'pad') {
        if (Math.abs(ds) < 2.5 && gap < 1.9 && n.y < 0.5) { i.used |= this.bit; this.pad = 1; this.events.push('pad'); }
      } else {
        const h = i.kind === 'column' ? columnHeight(i, clock) : i.h;
        const long = halfLength(i), beside = Math.abs(solidX(i, clock) - n.x);
        if (ds < -long - 0.2) {
          i.used |= this.bit; // safely past
          if (beside < half + 0.75 && n.y < h) this.events.push('near');
        } else if (ds < long && beside < half && n.y < h - 0.25 && this.safe <= 0) return this.hit();
      }
    }
  }

  private take(i: Item, clock: number) {
    i.used |= this.bit;
    // A second rival close behind does not restart the blink, or a pack would keep it hidden
    if (this.id && clock - i.taken > TAKEN.pull + TAKEN.gone + TAKEN.back) { i.taken = clock; i.by = this.id; }
  }
  /** Out of the race, whatever hits were left. */
  destroy() {
    if (this.hits <= 0) return;
    this.hits = 0; this.crash = 0; this.burning = false; this.pad = 0; this.safe = 0;
    this.events.push('out');
  }
  private hit() {
    this.crash = 0; this.crashes++; this.burning = false; this.pad = 0;
    this.hits--;
    this.events.push(this.hits > 0 ? 'crash' : 'out');
    this.returnX = this.clearLane();
  }
  /** Nearest lane with nothing in it for a good stretch ahead. */
  private clearLane() {
    const n = this.now, items = this.course.items;
    const side = halfWidth(this.course.stages, n.s) - MARGIN;
    let best = 0, score = -Infinity;
    for (let l = -2; l <= 2; l++) {
      const x = l * F.laneWidth;
      if (Math.abs(x) > side + 0.1) continue;
      let free = 140;
      for (let k = this.course.near(n.s - 4); k < items.length && items[k].s < n.s + 160; k++)
        if (items[k].h > 0 && items[k].s > n.s - 4 && Math.abs(items[k].x - x) < (items[k].kind === 'mine' ? 2 : 1)) free = Math.min(free, items[k].s - n.s);
      const v = Math.min(free, 110) - Math.abs(x - n.x) * 3;
      if (v > score) { score = v; best = x; }
    }
    return best;
  }
  private rebuild(dt: number) {
    const n = this.now;
    this.crash += dt;
    if (this.hits <= 0) { // out: the pieces drift on and stop
      n.speed = toward(n.speed, 0, 3, dt); n.s += n.speed * dt; n.vx = 0;
      return;
    }
    n.speed = toward(n.speed, 13, 7, dt);
    n.s += n.speed * dt;
    n.vx = 0; n.vy = 0; n.y = toward(n.y, 0, 8, dt);
    if (this.crash > CRASH.seconds * 0.35) n.x = toward(n.x, this.returnX, 9, dt);
    if (this.crash >= CRASH.seconds) { this.crash = -1; this.safe = CRASH.safe; n.y = 0; n.speed = CRASH.returnSpeed * this.pace; this.events.push('back'); }
  }
}
