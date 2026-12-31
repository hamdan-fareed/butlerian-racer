import { COURSE, ENDLESS, FLIGHT, LEVELS, RACE, RIVALS, TRIAL, type LevelName, type Rival, type TrialCourse, type ZoneName } from '../config';
import type { Controls } from '../input';
import { Course, OPEN_ROAD, type Stage } from './course';
import { atLevel, Driver } from './driver';
import { Racer } from './racer';

const STEP = 1 / 120;
const IDLE: Controls = { moveX: 0, nitro: false, takeHop: () => false };

/** Lay the zones end to end. */
export function makeStages(level: LevelName = 'normal', zones: ZoneName[] = RACE.stages, length = RACE.stageLength): Stage[] {
  const l = LEVELS[level];
  return zones.map((zone, i) => ({ zone, from: i * length, to: (i + 1) * length, rest: l.rest[Math.min(i, 2)], pace: l.pace }));
}
/** How fast Endless is at a distance. */
export const endlessPace = (s: number) => ENDLESS.pace + ENDLESS.gain * (1 - Math.exp(-Math.max(0, s) / ENDLESS.build));
/** Zone after zone, each a little tighter. Nobody will reach the last one. */
export function endlessStages(zones: ZoneName[] = RACE.stages, count = 80): Stage[] {
  const out: Stage[] = [];
  for (let i = 0, from = 0; i < count; i++) {
    const pace = endlessPace(from + 1200), to = i === count - 1 ? Infinity : Math.round(from + ENDLESS.zoneSeconds * FLIGHT.baseSpeed * pace);
    out.push({ zone: zones[i % zones.length], from, to, rest: Math.max(0, ENDLESS.rest - ENDLESS.tighter * i), pace });
    from = to;
  }
  return out;
}
/** Elimination and Time Trial: many gates, some with the same zone on both sides. */
export const gateStages = (zones: ZoneName[], length: number, level: LevelName = 'normal'): Stage[] => makeStages(level, zones, length);
export const trialStages = (c: TrialCourse) => gateStages(c.zones, TRIAL.gateLength);

/** A finished Time Trial run: the time at every gate, and where the ship was, for the ghost (s and x in tenths, y in tenths). */
export interface TrialRun { times: number[]; path: number[] }
/** Time Trial while it is being flown. */
export class Trial {
  readonly times: number[] = []; readonly path: number[] = [];
  constructor(private gates: number, readonly best: TrialRun | null) {}
  /** Race time at which a gate shuts, or never on a first run. */
  shuts(gate: number) { return this.best && gate < this.gates ? this.best.times[gate] + TRIAL.grace * (1 - gate / (this.gates - 1)) : Infinity; }
  record(t: number, s: number, x: number, y: number) {
    while (this.path.length / 3 <= t * TRIAL.samples) this.path.push(Math.round(s * 10), Math.round(x * 10), Math.round(y * 10));
  }
}
/** Where the ghost is at a moment, or null once it is home. */
export function ghostAt(run: TrialRun, t: number) {
  const f = Math.max(0, t) * TRIAL.samples, i = Math.floor(f), k = f - i, p = run.path;
  if ((i + 1) * 3 + 2 >= p.length) return null;
  const at = (c: number) => (p[i * 3 + c] + (p[i * 3 + 3 + c] - p[i * 3 + c]) * k) / 10;
  return { s: at(0), x: at(1), y: at(2), vx: ((p[i * 3 + 4] - p[i * 3 + 1]) / 10) * TRIAL.samples, speed: ((p[i * 3 + 3] - p[i * 3]) / 10) * TRIAL.samples };
}

/** What kind of race it is. Endless has no level: it sets its own. */
export interface Rules { level?: LevelName; endless?: boolean;
  /** Low obstacles, which can be hopped. Off for the first few races. */
  hops?: boolean;
  /** The last ship at every gate is out. */
  elimination?: boolean;
  /** Time Trial: the best run so far, or null on the first one. */
  trial?: TrialRun | null }

/** Everyone on one course. Always advances in fixed steps, so every display plays the same. */
export class Race {
  readonly course: Course;
  readonly racers: Racer[];
  readonly length: number;
  /** Race time. Negative during the countdown. */
  clock: number;
  private drivers: Driver[] = [];
  private left = 0;
  private finished = 0;
  readonly level: LevelName;
  readonly endless: boolean; readonly elimination: boolean;
  readonly trial: Trial | null;
  /** Gates passed (Time Trial) or settled (Elimination). */
  gates = 0;
  /** Elimination: who went last, for the display. */
  gone: { id: number; at: number } | null = null;
  /** How much rivals ease off when they are ahead. */
  readonly band: number;
  /** Endless: rivals passed, and the last one, for the display. */
  overtakes = 0;
  passed: { id: number; at: number } | null = null;
  private packAt = ENDLESS.firstPack; private packs = 0; private ahead = new Set<Racer>();

  constructor(readonly seed: number, controls: Controls, readonly stages = OPEN_ROAD, readonly rivals: Rival[] = [], countdown = 0, { level = 'normal', endless = false, hops = true, elimination = false, trial }: Rules = {}) {
    const l = LEVELS[level];
    this.level = level; this.elimination = elimination; this.trial = trial === undefined ? null : new Trial(stages.length, trial);
    this.endless = endless; this.band = endless ? 0 : l.band;
    this.clock = -countdown;
    this.course = new Course(seed, stages, endless, hops);
    this.length = stages[stages.length - 1].to;
    this.racers = [new Racer(0, this.course, controls)];
    rivals.forEach((t, i) => {
      const r = new Racer(i + 1, this.course, IDLE, ...RACE.grid[i % RACE.grid.length]);
      this.racers.push(r);
      r.pace = l.pace;
      this.drive(r, endless ? { ...t, greed: 0 } : atLevel(t, l), i + 1);
      if (endless) this.leave(r);
    });
    this.player.pace = endless ? endlessPace(0) : l.pace;
    if (endless) { this.player.hits = ENDLESS.hits; this.player.now.speed = FLIGHT.baseSpeed * 0.7; }
    if (this.trial) this.player.now.speed = FLIGHT.baseSpeed * 0.7;
    this.reach();
  }
  get player() { return this.racers[0]; }
  /** Which stage a distance belongs to. */
  stageAt(s: number) { let i = 0; while (i + 1 < this.stages.length && s >= this.stages[i].to) i++; return i; }
  /** Points so far: distance, orbs, and in Endless the rivals passed. */
  get score() { return this.player.score(this.length) + this.overtakes * ENDLESS.overtake; }
  /** Ships from first to last. */
  get order() {
    if (this.elimination) return [...this.racers].sort((a, b) => a.place - b.place || b.now.s - a.now.s);
    return [...this.racers].sort((a, b) => (a.finish >= 0 || b.finish >= 0 ? (a.finish < 0 ? 1e9 : a.finish) - (b.finish < 0 ? 1e9 : b.finish) : b.now.s - a.now.s));
  }
  place(r: Racer) { return this.order.indexOf(r) + 1; }

  /** Time Trial: seconds until the next gate shuts, or null when none will. */
  get closing() {
    const left = this.trial ? this.trial.shuts(this.gates) - this.clock : Infinity;
    return left < Infinity && this.player.finish < 0 ? left : null;
  }
  /** Ships still racing. */
  get alive() { return this.racers.filter((r) => r.place < 2).length; }

  private drive(r: Racer, t: Rival, id: number) {
    const d = new Driver(this, r, t, id, this.seed);
    r.controls = d;
    this.drivers.push(d);
  }
  private reach() {
    let lo = Infinity, hi = 0;
    for (const r of this.racers) if (!r.away) { lo = Math.min(lo, r.now.s); hi = Math.max(hi, r.now.s); }
    // A race course is kept whole; an endless one forgets what is behind.
    this.course.extend(this.length < Infinity ? -1e9 : lo - 60, hi + COURSE.view + 60);
  }

  advance(dt: number) {
    for (const r of this.racers.slice(1)) r.events.length = 0;
    this.left += dt;
    while (this.left >= STEP) { this.left -= STEP; this.step(STEP); }
    for (const r of this.racers) if (!r.away) r.blend(this.left / STEP);
    this.reach();
  }
  private step(dt: number) {
    this.clock += dt;
    if (this.clock < 0) { this.player.controls.takeHop(); return; }
    if (this.endless) this.traffic();
    for (const d of this.drivers) if (!d.me.away && d.me.hits > 0) d.update(dt);
    for (const r of this.racers) {
      if (r.away) continue;
      r.step(dt, this.clock);
      if (this.trial && r === this.player) this.time(r);
      if (r === this.player && r.hits <= 0 && r.finish < 0) r.finish = this.clock;
      if (r.finish < 0 && r.now.s >= this.length) {
        r.finish = this.clock - (r.now.s - this.length) / r.now.speed;
        this.finished++;
        // Hands off: the ship flies itself out while the result sinks in.
        if (r === this.player) this.drive(r, RIVALS[1], 0);
      }
    }
    if (this.elimination) this.knockOut();
    this.shove(dt);
  }
  private leave(r: Racer) { r.away = true; r.now.s = r.view.s = -1e6; this.ahead.delete(r); }
  /** Endless: the pace builds, and packs of slower rivals turn up to be passed. */
  private traffic() {
    const me = this.player, s = me.now.s, pace = endlessPace(s);
    me.pace = pace;
    if (me.hits <= 0) return;
    this.racers.forEach((r, i) => {
      if (r === me || r.away) return;
      r.pace = pace * ENDLESS.packPace;
      if (this.ahead.has(r) && r.now.s < s - 1) { this.ahead.delete(r); this.overtakes++; this.passed = { id: i, at: this.clock }; }
      if (r.now.s < s - 40) this.leave(r);
    });
    if (this.clock < this.packAt) return;
    this.packAt = this.clock + ENDLESS.packEvery;
    const free = this.racers.slice(1).filter((r) => r.away);
    for (let i = 0; i < ENDLESS.packSize && free.length; i++) {
      const r = free.splice((this.seed + this.packs++ * 3) % free.length, 1)[0];
      r.away = false; r.pace = pace * ENDLESS.packPace;
      this.course.extend(-Infinity, s + ENDLESS.packAhead + 200);
      r.put(s + ENDLESS.packAhead + i * 16, [-3, 3, 0][i % 3]);
      this.ahead.add(r);
    }
  }
  /** Time Trial: note the time at each gate; a gate that shut first ends the run. */
  private time(me: Racer) {
    const t = this.trial!;
    if (me.finish >= 0 || me.hits <= 0) return;
    const gate = this.gates, at = this.stages[gate].to, n = me.now;
    t.record(this.clock, n.s, n.x, n.y);
    if (n.s >= at) {
      const when = this.clock - (n.s - at) / n.speed;
      if (when >= t.shuts(gate)) return me.destroy();
      t.times.push(when); this.gates++;
    } else if (this.clock > t.shuts(gate) + TRIAL.patience) me.destroy();
  }
  /** Elimination: once everyone but one is through the gate, that one is out. */
  private knockOut() {
    for (const r of this.racers) if (r.place > 1 && !r.away && r !== this.player && r.crash > 1.2) r.away = true;
    const left = this.racers.filter((r) => !r.place);
    if (left.length < 2) return;
    const at = this.stages[this.gates].to, late = left.sort((a, b) => a.now.s - b.now.s)[0];
    if (left[1].now.s < at) return;
    late.place = left.length; late.outAt = ++this.gates;
    this.gone = { id: this.racers.indexOf(late), at: this.clock };
    late.destroy();
    if (late === this.player) late.finish = this.clock;
    if (left.length === 2) {
      const first = left[1];
      first.place = 1; first.outAt = this.gates;
      if (first.finish < 0) first.finish = this.clock;
      this.finished = this.racers.length;
    }
  }
  /** Overlapping ships ease apart. */
  private shove(dt: number) {
    const all = this.racers;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j], p = a.now, q = b.now, dx = p.x - q.x;
      if (a.away || b.away || Math.abs(p.s - q.s) > 2.8 || Math.abs(dx) >= RACE.shipWidth || Math.abs(p.y - q.y) > 1 || a.crash >= 0 || b.crash >= 0) continue;
      const push = (dx < 0 ? -1 : 1) * (RACE.shipWidth - Math.abs(dx)) * RACE.shove * dt;
      p.x += push; q.x -= push;
    }
    for (const r of all) if (!r.away) r.keep();
  }
  /** Fly the stragglers home at once, so the results are complete. */
  settle() { for (let i = 0; i < 120 * (this.elimination ? 300 : 90) && this.finished < this.racers.length; i++) { this.step(STEP); this.reach(); } }
}
