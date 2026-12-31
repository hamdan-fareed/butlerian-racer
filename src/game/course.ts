import { COLUMN, COURSE, ENDLESS, FLIGHT, GAP, MINE, NITRO, RACE, ZONES, type ZoneName } from '../config';
import { random } from './random';
import { SECTIONS, LANES, reachable, solid } from './sections';

export type ItemKind = 'block' | 'tall' | 'low' | 'column' | 'gap' | 'mine' | 'orb' | 'pad' | 'cell' | 'repair';
/** h: height of a solid block, 0 for pickups. y: how far a pickup floats above the road. */
export interface Item { kind: ItemKind; s: number; x: number; h: number; y: number; seed: number;
  /** One bit per ship that has taken or passed it. Pickups are per ship, so rivals never take yours. */
  used: number;
  /** Race time a rival last took it, and which one. Only for show. */
  taken: number; by: number;
  /** Crumbling track: race time at which it started to go, or -1. Only for show; it always counts as a hole. */
  open: number }
/** Slabs standing beside the track. */
export interface Prop { s: number; x: number; base: number; w: number; h: number; d: number; seed: number; post: boolean }

const HEIGHT: Record<ItemKind, number> = { block: 2.5, tall: 5.2, low: 1.05, column: COLUMN.height, gap: 0.6, mine: MINE.height, orb: 0, pad: 0, cell: 0, repair: 0 };
const KINDS: Record<string, ItemKind> = { '#': 'block', T: 'tall', L: 'low', A: 'low', P: 'column', G: 'gap', C: 'gap', M: 'mine', o: 'orb', '>': 'pad' };

/** A stretch of course in one zone. rest: open road between its sections. pace: how fast it is flown. */
export interface Stage { zone: ZoneName; from: number; to: number; rest: number; pace: number }
export const OPEN_ROAD: Stage[] = [{ zone: 'green', from: 0, to: Infinity, rest: 20, pace: 1 }];

const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** How far a column stands out of the road at a moment. Neighbours take turns. */
export function columnHeight(i: Item, t: number) {
  const c = COLUMN, p = (((t / c.period + (i.seed % 2) * 0.5) % 1) + 1) % 1;
  const k = p < c.up ? ease(p / c.move) : 1 - ease((p - c.up) / c.move);
  return Math.round(k * 12) / 12 * c.height;
}
/** Where a mine is at a moment. Its item stands in the middle between its two lanes. */
export const mineX = (i: Item, t: number) => i.x + MINE.reach * Math.sin((t / MINE.period + (i.seed % 4) / 4) * Math.PI * 2);
/** Where something solid is at a moment, and half the length of road it takes up. */
export const solidX = (i: Item, t: number) => (i.kind === 'mine' ? mineX(i, t) : i.x);
export const halfLength = (i: Item) => (i.kind === 'gap' ? GAP.half : 2.4);
const halfOf = (z: ZoneName) => ZONES[z].half ?? FLIGHT.halfWidth;
/** Half the width of the track at a distance. It changes over the open road behind a gate. */
export function halfWidth(stages: Stage[], s: number) {
  let i = 0;
  while (i + 1 < stages.length && s >= stages[i].to) i++;
  const now = halfOf(stages[i].zone);
  if (!i) return now;
  const was = halfOf(stages[i - 1].zone);
  return was === now ? now : was + (now - was) * ease((s - stages[i].from - 10) / 80);
}
const ORBS_PER_ROW = 3;

/** Joins hand-made sections in a seeded order, as far ahead as needed. */
export class Course {
  items: Item[] = [];
  props: Prop[] = [];
  private rnd; private prnd; private crnd;
  private nextCell = NITRO.firstCell;
  private nextRepair = ENDLESS.firstRepair;
  private end = COURSE.runUp;
  private propEnd = 30;
  private recent: number[] = [];
  private count = 0;

  private stage = 0;

  constructor(seed: number, readonly stages = OPEN_ROAD, private repairs = false, private hops = true) {
    this.rnd = random(seed);
    this.prnd = random(seed + 99);
    this.crnd = random(seed + 4242);
  }
  /** Make sure everything up to `to` exists, and forget what lies before `from`. */
  extend(from: number, to: number) {
    while (this.end < to) this.addSection();
    while (this.propEnd < to) this.addProps();
    if (this.items.length && this.items[0].s < from) this.items = this.items.filter((i) => i.s >= from);
    if (this.props.length && this.props[0].s < from - 20) this.props = this.props.filter((p) => p.s >= from - 20);
  }
  /** Index of the first item near distance s. Items are in order to within one row. */
  near(s: number) {
    let a = 0, b = this.items.length;
    while (a < b) { const m = (a + b) >> 1; if (this.items[m].s < s - COURSE.rowGap * 1.5) a = m + 1; else b = m; }
    return a;
  }
  private addSection() {
    const stage = this.stages[this.stage], sections = SECTIONS[stage.zone];
    let k: number;
    // The opening is always the friendly wide gate; after that, avoid recent repeats.
    if (this.count === 0) k = 0;
    else do k = Math.floor(this.rnd() * sections.length); while (this.recent.includes(k));
    if (this.end + sections[k].length * COURSE.rowGap > stage.to - RACE.beforeGate) {
      // No room before the gate: leave the road open and carry on behind it.
      const next = this.stages[++this.stage];
      this.end = next ? next.from + RACE.afterGate : Infinity;
      this.recent = [];
      return;
    }
    this.count++;
    this.recent = [k, ...this.recent].slice(0, 4);
    const flip = this.rnd() < 0.5;
    const rows = sections[k].map((r) => (flip ? [...r].reverse().join('') : r).replace(/[LA]/g, (c) => (this.hops ? c : '#')));
    const x = (lane: number) => (lane - 2) * FLIGHT.laneWidth, start = this.items.length;
    const add = (kind: ItemKind, s: number, at: number, y = 0, seed = Math.floor(this.rnd() * 1000)) =>
      this.items.push({ kind, s, x: at, y, h: HEIGHT[kind], seed, used: 0, taken: -9, by: 0, open: -1 });
    rows.forEach((row, r) => {
      const s = this.end + r * COURSE.rowGap;
      for (let lane = 0; lane < LANES; lane++) {
        const kind = KINDS[row[lane]];
        if (!kind) continue;
        if (kind === 'mine') { add(kind, s, x(lane + 0.5)); lane++; continue; } // a pair of letters is one mine
        if (kind === 'column') add(kind, s, x(lane), 0, r * LANES + lane); // the seed sets the beat
        else if (kind !== 'orb') add(kind, s, x(lane));
        else {
          // Lean towards the next row's orbs when they are one lane over.
          const next = rows[r + 1] ?? '', to = next[lane] === 'o' ? lane : [lane - 1, lane + 1].find((l) => next[l] === 'o') ?? lane;
          for (let i = 0; i < ORBS_PER_ROW; i++) add('orb', s + (i / ORBS_PER_ROW) * COURSE.rowGap, x(lane + ((to - lane) * i) / ORBS_PER_ROW));
        }
        // An arc that matches the path of a hop at cruising speed.
        if (row[lane] === 'A' || row[lane] === 'C') {
          const top = FLIGHT.hopSpeed ** 2 / (2 * FLIGHT.gravity), reach = (FLIGHT.hopSpeed / FLIGHT.gravity) * FLIGHT.baseSpeed;
          for (const d of [-12, -6, 0, 6, 12]) add('orb', s + d, x(lane), top * (1 - (d / reach) ** 2));
        }
      }
    });
    if (this.end + rows.length * COURSE.rowGap > this.nextCell) this.addCell(rows, x, stage);
    else if (this.repairs && this.end + rows.length * COURSE.rowGap > this.nextRepair) this.addCell(rows, x, stage, true);
    this.end += rows.length * COURSE.rowGap + stage.rest;
    this.items.push(...this.items.splice(start).sort((p, q) => p.s - q.s));
  }
  /** Put one nitro cell on open road that can be reached from any lane and flown away from. */
  private addCell(rows: string[], x: (lane: number) => number, stage: Stage, repair = false) {
    const due = repair ? this.nextRepair : this.nextCell;
    const spots: [number, number][] = [];
    for (let r = 1; r + 1 < rows.length; r++) {
      if (this.end + r * COURSE.rowGap < due) continue;
      for (let l = 0; l < LANES; l++) {
        if (![r - 1, r, r + 1].every((q) => rows[q][l] === '.')) continue;
        const fair = [0, 1, 2, 3, 4].every((from) => r < 4 || reachable(rows.slice(0, r + 1), [from]).includes(l));
        // Away from the middle, so it is worth a detour.
        if (fair && l !== 2 && !solid(rows[r][l]) && reachable(rows.slice(r + 1), [l]).length) spots.push([r, l]);
      }
    }
    if (!spots.length) return; // the next section gets it
    const [r, l] = spots[Math.floor(this.crnd() * spots.length)], s = this.end + r * COURSE.rowGap;
    this.items.push({ kind: repair ? 'repair' : 'cell', s, x: x(l), y: 0, h: 0, seed: 0, used: 0, taken: -9, by: 0, open: -1 });
    const gap = ([a, b]: [number, number]) => a + this.crnd() * (b - a);
    if (repair) { this.nextRepair = s + gap(ENDLESS.repairGap); return; }
    const last = stage.to < Infinity && this.stage === this.stages.length - 1;
    // Further apart at a higher pace, so they come round equally often.
    this.nextCell = s + gap(NITRO.cellGap) * stage.pace * (last ? NITRO.lastStageGap : 1);
  }
  private addProps() {
    const r = this.prnd, side = r() < 0.5 ? -1 : 1;
    // Short posts in a steady rhythm: the eye reads speed from them.
    for (const k of [-1, 1]) this.props.push({ s: this.propEnd, x: k * 11.4, base: -1.2, w: 0.6, h: 3.4, d: 0.6, seed: 1, post: true });
    if (r() < 0.62) {
      const w = 4 + r() * 7, h = 26 + r() * 22;
      this.props.push({ s: this.propEnd + 12 + r() * 14, x: side * (19 + w / 2 + r() * 20), base: -h + r() * r() * 24 - 3, w, h, d: 4 + r() * 8, seed: Math.floor(r() * 1000), post: false });
    }
    this.propEnd += 40;
  }
}
