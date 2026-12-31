import { Scene, type WebGLRenderer } from 'three';
import { ELIMINATION, ENDLESS, ENTER, LEVELS, PLAYER, TRIAL, ZONES } from '../config';
import { clamp01, easeOut } from '../gfx/common';
import type { View } from '../gfx/view';
import { course, courses, has, level, modeOpen } from '../progress';
import { save, setMode, setTrial, store, trials, type Mode } from '../save';
import { TileButton } from '../ui/button';
import { clockText, ordinal } from '../ui/raceHud';
import { Label, PixelNumber } from '../ui/text';
import { createColumns, createMonolith } from '../world/monolith';
import { createPlanet } from '../world/planet';
import { ShipSprite } from '../world/ship';
import { createLines, createVignette, createVoid } from '../world/void';
import type { Link, Pass, Screen } from './screen';

type Three = [string, string, string];
const STOPS: { mode: Mode; name: string; about: string; planet: Three; columns: Three }[] = [
  { mode: 'trial', name: 'Time Trial', about: TRIAL.about, planet: ZONES.acid.front, columns: ZONES.acid.columns },
  { mode: 'easy', ...LEVELS.easy, planet: ZONES.green.front, columns: ZONES.green.columns },
  { mode: 'normal', ...LEVELS.normal, planet: ZONES.blue.front, columns: ZONES.blue.columns },
  { mode: 'hard', ...LEVELS.hard, planet: ZONES.pink.front, columns: ZONES.pink.columns },
  { mode: 'insane', ...LEVELS.insane, planet: ['#FCDC00', '#DF4987', '#7A1260'], columns: ['#F4A7DD', '#FCDC00', '#A81269'] },
  { mode: 'endless', name: 'Endless', about: ENDLESS.about, planet: ['#C9D2FF', '#546BD9', '#3C2C9C'], columns: ZONES.blue.columns },
  { mode: 'elimination', name: 'Elimination', about: ELIMINATION.about, planet: ZONES.crimson.front, columns: ZONES.crimson.columns },
];
/** Height of each step's top, U from the top of the screen. Endless has none; Elimination stands by itself on the right. */
const TOPS = [30.6, 28.8, 25.2, 21, 15.5, NaN, 26.4], AIR = 5;
const glide = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));

/** Pick a race or Endless: the ship stands on the step you chose. Endless has no step to stand on. */
export class ChooseScene implements Screen {
  private world = new Scene(); private flat = new Scene();
  readonly passes: Pass[];
  readonly button = new TileButton('Race', 20);
  links: (Link & { mode: Mode })[] = [];
  private sky = createVoid(); private lines = createLines(); private vignette = createVignette();
  private planet = createPlanet({ colors: STOPS[0].planet, focus: [-0.2, -0.75], spread: 1.6, rimAngle: 235, order: 10, depth: 300, dissolve: { angle: 212, arc: 42, eat: 0.16, band: 8, seed: 17 } });
  private steps = TOPS.map((_, i) => createMonolith(i === 6 ? 4.4 : 5.6, i === 6 ? 4.4 : 5.6, i * 5 - 1, 40 + i, 0));
  private columns = createColumns(STOPS[0].columns, 9, 0.5, 60);
  private ship = new ShipSprite(10, { w: 66, h: 54 });
  private title = new PixelNumber(11, 30);
  private about = new Label('', 700, '#ffffff', 32);
  private more = new Label('', 600, '#ffffff', 32);
  private sure = false;
  private best = new Label('', 600, '#ffffff', 32);
  private hint = new Label('Left and right to choose. T goes to the title.', 600, '#ffffff', 32);
  private names = STOPS.map((s) => new Label(s.name, 700, s.mode === 'endless' ? '#171717' : '#ffffff', 33));
  private at = 0; private since = 0; private x = NaN; private y = 0; private grow = 0;

  constructor(view: View) {
    this.world.add(this.sky, this.planet.mesh, this.lines, ...this.steps.map((s) => s.group), this.columns.mesh, this.vignette);
    this.flat.add(this.ship.quad, this.title.group, this.about.quad, this.best.quad, this.more.quad, this.hint.quad, ...this.names.map((n) => n.quad), this.button.quad, this.button.label.quad);
    this.passes = [{ scene: this.world, camera: view.world }, { scene: this.flat }];
  }
  enter() {
    this.x = NaN; this.ship.dress(PLAYER);
    this.pick(modeOpen(save.mode) ? STOPS.findIndex((s) => s.mode === save.mode) : 1);
  }
  /** Skips whatever has not opened yet. */
  private move(by: number) { for (let i = this.at + by; STOPS[i]; i += by) if (modeOpen(STOPS[i].mode)) return this.pick(i); }
  private pick(i: number) {
    this.at = Math.min(STOPS.length - 1, Math.max(0, i)); this.since = 0; this.grow = 0;
    const s = STOPS[this.at];
    if (save.mode !== s.mode) setMode(s.mode);
    this.planet.setColors(s.planet); this.columns.setColors(s.columns);
    this.about.set(s.about);
    this.sure = false;
    const trial = s.mode === 'trial', best = s.mode === 'endless' || s.mode === 'trial' ? undefined : save.bests[s.mode];
    this.hint.set(`${trial && courses().length > 1 ? 'Up and down for the course. ' : ''}Left and right to choose. T goes to the title.${has('pick') && !trial ? ' Z picks the zones.' : ''}`);
    this.more.set('');
    if (trial) return this.show(s.mode);
    this.best.set(s.mode === 'endless' && save.runs.length ? `Your best is ${save.runs[0].metres} m.` : best ? `Your best: ${ordinal(best.place).toLowerCase()}, ${best.score} points.` : '');
    if (s.mode === 'elimination') this.more.set(`At the level you last raced: ${LEVELS[level()].name}.`);
    this.show(s.mode);
  }
  private show(mode: Mode) {
    this.button.label.set(mode === 'endless' || mode === 'trial' ? 'Fly' : 'Race');
    if (mode !== 'trial') return;
    const c = course(), run = trials[c.id];
    this.best.set(`${c.name}, ${c.zones.length} gates. ${run ? `Your best is ${clockText(run.times[c.zones.length - 1])}.` : 'Not flown yet.'}`);
    this.more.set(!run ? '' : this.sure ? 'Press X again and that time is gone.' : 'X forgets that time.');
  }
  private turn(by: number) {
    const list = courses();
    save.course = list[(list.indexOf(course()) + by + list.length) % list.length].id;
    this.sure = false; store(); this.show('trial');
  }
  /** Asks once before a best time goes. */
  private forget() {
    if (STOPS[this.at].mode !== 'trial' || !trials[course().id]) return;
    if (this.sure) setTrial(course().id, null);
    this.sure = !this.sure; this.show('trial');
  }
  key(code: string) {
    if (STOPS[this.at].mode === 'trial' && (code === 'ArrowUp' || code === 'ArrowDown')) this.turn(code === 'ArrowUp' ? -1 : 1);
    if (code === 'KeyX') this.forget();
    if (code === 'ArrowLeft' || code === 'KeyA') this.move(-1);
    if (code === 'ArrowRight' || code === 'KeyD') this.move(1);
  }

  update(r: WebGLRenderer, v: View, t: number, dt: number, still: boolean) {
    const u = v.u, W = v.cols, e = (delay: number, len = ENTER.planets) => (still ? 1 : easeOut((t - delay) / len)), T = still ? 9 : t;
    this.since += dt;
    for (const q of [this.sky, this.lines, this.vignette]) v.placeQuad(q, W / 2, 18, v.width, v.height, 400);
    this.sky.material.uniforms.uCell.value = Math.round(u);
    const l = this.lines.material.uniforms, first = 21, last = W - 16.5, x = (i: number) => (i === 0 ? Math.min(9, first - 6.6) : i < AIR ? first + ((last - first) * (i - 1)) / 3 : i === AIR ? W - 7.6 : W - 6);
    l.uV.value.set(Math.round(3 * u), Math.round(x(4) * u), 0, 0);
    l.uH.value.set(Math.round(14 * u), Math.round(32 * u), 0, 0);
    l.uDraw.value = e(0.1, 1);
    this.planet.place(v, W - 3 + (1 - e(0)) * 14, 3 - (1 - e(0)) * 8, 19);
    this.steps.forEach((s, i) => (s.group.visible = i !== AIR && modeOpen(STOPS[i].mode)));
    this.steps.forEach((s, i) => i !== AIR && s.place(v, x(i), TOPS[i] + (1 - e(0.1 + i * 0.08, 1.1)) * 22, 150 - Math.min(i, 5) * 4));

    // The ship hops to the chosen step, or out over the drop for Endless.
    const on = this.at, tx = x(on), ty = on !== AIR ? TOPS[on] - 2.9 : 9 + (still ? 0 : Math.sin(t * 1.4) * 0.5);
    if (Number.isNaN(this.x)) { this.x = tx; this.y = ty; }
    this.x = still ? tx : glide(this.x, tx, 11, dt); this.y = still ? ty : glide(this.y, ty, 11, dt);
    const arc = Math.min(1, Math.abs(this.x - tx) / 8) * 2.4;
    this.ship.draw(r, t, still);
    this.ship.place(v, this.x, this.y - arc - (1 - e(0.35, 1)) * 24);

    this.grow = still ? 1 : glide(this.grow, 1, 5, dt);
    this.columns.mesh.visible = on !== AIR;
    if (on !== AIR) { this.columns.place(v, x(on), 6.4, Math.max(5, (36 - TOPS[on]) * 0.85), 120); this.columns.grow(this.grow * e(0.6, 0.6)); }
    // Names stand at the foot of each step's top edge.
    this.names.forEach((n, i) => {
      const a = clamp01((T - 0.6 - i * 0.06) / 0.3) * (i === on || i === AIR ? 1 : 0.62) * +modeOpen(STOPS[i].mode);
      n.place(v, x(i) * u, (i !== AIR ? TOPS[i] + 3.6 : 15.2) * u, 0.84 * u, a, true);
    });

    const s = STOPS[on], p = clamp01(Math.min(T - 0.3, still ? 9 : this.since) / 0.22), k = Math.max(1, Math.round(0.4 * u));
    this.more.place(v, 4.1 * u, 15 * u, 0.84 * u, p * 0.9);
    this.title.place(v, Math.round(4 * u), Math.round((5 + (1 - easeOut(p)) * 0.8) * u), k, s.name.toUpperCase(), p);
    this.about.place(v, 4.1 * u, 10.9 * u, 0.95 * u, p);
    this.best.place(v, 4.1 * u, 12.5 * u, 0.84 * u, p * 0.9);
    this.hint.place(v, 4.1 * u, 20.6 * u, 0.74 * u, clamp01((T - 1.2) / 0.3) * 0.95);
    // Every step can be clicked; clicking the chosen one again changes nothing.
    this.links = ([] as (Link & { mode: Mode })[]).concat(STOPS.map((stop, i) => ({ mode: stop.mode, text: stop.name, act: () => (i === this.at && stop.mode === 'trial' ? this.turn(1) : this.pick(i)),
      rect: { left: ((x(i) - 3.4) * u) / v.dpr, top: ((i !== AIR ? TOPS[i] - 4 : 3) * u) / v.dpr, width: (6.8 * u) / v.dpr, height: ((i !== AIR ? 40 - TOPS[i] : 13) * u) / v.dpr } }))).filter((k) => modeOpen(k.mode));
    if (this.more.words && s.mode === 'trial') this.links.push({ mode: 'trial', text: this.more.words, act: () => this.forget(), rect: { left: (4 * u) / v.dpr, top: (14.3 * u) / v.dpr, width: (this.more.wide + 0.4 * u) / v.dpr, height: (1.5 * u) / v.dpr } });
    return this.button.place(v, 4, 16.2, still ? 9 : t - 0.6, dt);
  }
}
