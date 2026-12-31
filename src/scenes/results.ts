import { Scene, type WebGLRenderer } from 'three';
import { ENTER, PLAYER, ZONES } from '../config';
import { clamp01, easeOut, quad, rgb, type Quad } from '../gfx/common';
import type { View } from '../gfx/view';
import type { Race } from '../game/race';
import { comingUp, finishTrial, has, modeName } from '../progress';
import { addRun, save, type Mode } from '../save';
import { TileButton } from '../ui/button';
import { clockText as clock, ordinal, racerColor, racerName } from '../ui/raceHud';
import { Label, PixelNumber } from '../ui/text';
import { createPlanet } from '../world/planet';
import { createLines, createVignette, createVoid } from '../world/void';
import type { Pass, Screen } from './screen';

const COUNT = 0.9;

/** Where you came, how long it took, who else was there. */
export class ResultsScene implements Screen {
  private world = new Scene(); private flat = new Scene();
  readonly passes: Pass[];
  readonly button = new TileButton('Race again', 20);
  private sky = createVoid(); private lines = createLines(); private vignette = createVignette();
  private planet = createPlanet({ colors: ZONES.pink.front, focus: [-0.35, 0.85], spread: 1.6, rimAngle: 60, order: 20, depth: 200, dissolve: { angle: 22, arc: 46, eat: 0.16, band: 9, seed: 23 } });
  private small = createPlanet({ colors: ZONES.pink.back, focus: [0.5, 0.6], spread: 1.6, rimAngle: 40, order: 10, depth: 300 });
  private place = new PixelNumber(7, 30);
  /** Something other than a position or a distance. */
  private words = '';
  private kind = new Label('', 700, '#ffffff', 32);
  private metres = 0;
  private note = new Label('', 700, '#ffffff', 32);
  private hint = new Label('', 600, '#ffffff', 32);
  private coming = new Label('', 600, '#ffffff', 32);
  private stats = ['score', 'time', 'orbs', 'crashes'].map((name) => ({ n: new PixelNumber(7, 30), l: new Label(name, 600, '#ffffff', 31) }));
  private rows = Array.from({ length: 6 }, () => ({
    chip: quad('uniform vec3 uC; void main(){ gl_FragColor=vec4(uC,1.); }', { uC: { value: rgb('#fff') } }, 30) as Quad,
    n: new PixelNumber(2, 30), no: 0, name: new Label('', 700, '#ffffff', 31), t: new Label('', 600, '#ffffff', 31), mine: false, used: true,
  }));
  private values: number[] = [0, 0, 0, 0];
  private rank = 1;

  constructor(view: View) {
    this.world.add(this.sky, this.small.mesh, this.planet.mesh, this.lines, this.vignette);
    this.flat.add(this.place.group, this.kind.quad, this.note.quad, this.hint.quad, this.coming.quad, ...this.stats.flatMap((s) => [s.n.group, s.l.quad]),
      ...this.rows.flatMap((r) => [r.chip, r.n.group, r.name.quad, r.t.quad]), this.button.quad, this.button.label.quad);
    this.passes = [{ scene: this.world, camera: view.world }, { scene: this.flat }];
  }

  enter(race: Race, mode: Mode) {
    const again = race.endless || race.trial ? 'flies' : 'races';
    this.hint.set(`Enter ${again} again. ${has('modes') ? 'M changes mode. ' : ''}T goes to the title.`);
    this.coming.set(comingUp());
    this.button.label.set(race.endless || race.trial ? 'Fly again' : 'Race again');
    this.kind.set(modeName(mode)); this.words = '';
    this.stats[0].l.set(race.trial ? 'gates' : 'score');
    this.rows.forEach((r, i) => (r.no = i + 1));
    this.stats[3].l.set(race.endless ? 'passed' : 'crashes');
    if (race.endless) return this.enterEndless(race);
    if (race.trial) return this.enterTrial(race);
    this.metres = 0;
    race.settle();
    const me = race.player, order = race.order, zone = ZONES[race.stages[race.stages.length - 1].zone];
    this.rank = race.place(me);
    this.planet.setColors(zone.front); this.small.setColors(zone.back);
    this.values = [me.score(race.length), me.finish, me.orbs, me.crashes];
    const other = racerName(race.racers.indexOf(order[this.rank === 1 ? 1 : 0])), gap = Math.abs(order[this.rank === 1 ? 1 : 0].finish - me.finish);
    this.note.set(this.rank === 1 ? `${other} was ${gap.toFixed(1)} s behind.` : `${other} got there ${gap.toFixed(1)} s sooner.`);
    if (race.elimination) this.note.set(this.rank === 1 ? 'Nobody else is left.' : `Last at gate ${me.outAt} of ${race.stages.length}.`);
    order.forEach((r, i) => {
      const id = race.racers.indexOf(r), row = this.rows[i];
      row.chip.material.uniforms.uC.value = racerColor(id);
      row.name.set(racerName(id)); row.t.set(!race.elimination ? clock(r.finish) : r.place === 1 ? 'the last one flying' : `out at gate ${r.outAt}`); row.mine = r === me; row.used = true;
    });
  }

  private enterTrial(race: Race) {
    const me = race.player, times = race.trial!.times, z = ZONES[race.stages[Math.min(race.gates, race.stages.length - 1)].zone], { before, done } = finishTrial(race);
    this.metres = 0;
    this.planet.setColors(z.front); this.small.setColors(z.back);
    this.words = done ? clock(me.finish) : `GATE ${race.gates + 1}`;
    this.values = [race.gates, me.finish, me.orbs, me.crashes];
    const last = race.stages.length;
    this.note.set(!done ? `It shut before you got there. ${clock(before!.times[last - 1])} still stands.` : before ? `${(before.times[last - 1] - me.finish).toFixed(1)} s faster than before.` : 'That is the time to beat.');
    // The last six gates, against the best run from before
    const from = Math.max(0, times.length - this.rows.length);
    this.rows.forEach((row, i) => {
      const g = from + i, t = times[g];
      row.used = t !== undefined;
      if (!row.used) return;
      const d = before ? t - before.times[g] : 0;
      row.no = g + 1; row.mine = g === last - 1 || !!before && d < 0;
      row.chip.material.uniforms.uC.value = rgb(row.mine ? PLAYER.hull[3] : '#73829B');
      row.name.set(clock(t)); row.t.set(before ? `${Math.abs(d).toFixed(1)} s ${d <= 0 ? 'ahead' : 'behind'}` : '');
    });
  }

  private enterEndless(race: Race) {
    const me = race.player, z = ZONES[race.stages[race.stageAt(me.now.s)].zone], run = { metres: Math.floor(me.now.s), score: race.score }, before = save.runs[0]?.metres ?? 0;
    const at = addRun(run);
    this.metres = run.metres;
    this.planet.setColors(z.front); this.small.setColors(z.back);
    this.values = [run.score, race.clock, me.orbs, race.overtakes];
    this.note.set(!before ? 'metres.' : run.metres > before ? `metres. ${run.metres - before} further than ever.` : `metres. Your best is ${before}.`);
    this.rows.forEach((row, i) => {
      const r = save.runs[i];
      row.used = !!r;
      if (!r) return;
      row.mine = i === at;
      row.chip.material.uniforms.uC.value = rgb(i === at ? PLAYER.hull[3] : '#73829B');
      row.name.set(`${r.metres} m`); row.t.set(`${r.score} points`);
    });
  }

  update(_r: WebGLRenderer, v: View, t: number, dt: number, still: boolean) {
    const u = v.u, W = v.cols, e = (delay: number, len = ENTER.planets) => (still ? 1 : easeOut((t - delay) / len)), T = still ? 9 : t;
    for (const q of [this.sky, this.lines, this.vignette]) v.placeQuad(q, W / 2, 18, v.width, v.height, 400);
    this.sky.material.uniforms.uCell.value = Math.round(u);
    const l = this.lines.material.uniforms, right = W - 25;
    l.uV.value.set(Math.round((right - 2) * u), Math.round((W - 3) * u), 0, 0);
    l.uH.value.set(Math.round(3 * u), Math.round(16.5 * u), 0, 0);
    l.uDraw.value = e(0.1, 1);
    this.planet.place(v, 7 - (1 - e(0)) * 16, 25 + (1 - e(0)) * 8, 21);
    this.small.place(v, W + 3 + (1 - e(0.15)) * 9, 40, 14);

    // Position, sitting on the planet
    const far = this.metres, size = this.words ? 0.7 : far > 9999 ? 0.62 : far > 999 ? 0.78 : 1.05, k = Math.max(1, Math.round(size * u)), a = clamp01((T - 0.35) / 0.3);
    this.place.place(v, Math.round(4 * u), Math.round((11 + (1.05 - size) * 10 + (1 - easeOut(a)) * 1.2) * u), k, far ? Math.round(far * (still ? 1 : easeOut((t - 0.35) / COUNT))) : this.words || ordinal(this.rank), a);
    this.kind.place(v, 4.1 * u, (9.6 + (1.05 - size) * 10) * u, 0.95 * u, clamp01((T - 0.6) / 0.3));
    this.note.place(v, 4.1 * u, 24.2 * u, 0.95 * u, clamp01((T - 0.8) / 0.3));

    // Numbers count up: score large, the rest in a row beneath
    this.stats.forEach((s, i) => {
      const at = 0.5 + i * 0.12, p = still ? 1 : easeOut((t - at) / COUNT), seen = clamp01((T - at) / 0.2), val = this.values[i];
      const kk = Math.max(1, Math.round((i ? 0.19 : 0.5) * u)), x = right + (i ? [0, 0, 9.6, 16][i] : 0), y = i ? 11.2 : 4.4;
      s.n.place(v, Math.round(x * u), Math.round(y * u), kk, i === 1 ? clock(val * p) : Math.round(val * p), seen);
      s.l.place(v, x * u, (i ? 14.1 : 10) * u, 0.74 * u, seen * 0.9);
    });

    // Everyone, in the order they arrived
    this.rows.forEach((r, i) => {
      const seen = r.used ? clamp01((T - 0.9 - i * 0.07) / 0.25) : 0, y = 18.6 + i * 2.15, x = right + (1 - easeOut(seen)) * 1.5, dimmed = r.mine ? 1 : 0.72;
      const c = Math.round(0.7 * u);
      r.chip.visible = seen > 0.2;
      v.placeFlat(r.chip, (x + 2.6) * u, y * u, c, c);
      const kk = Math.max(1, Math.round(0.13 * u));
      r.n.place(v, Math.round(x * u), Math.round(y * u - 5 * kk), kk, r.no, seen * dimmed);
      r.name.place(v, (x + 3.7) * u, y * u, (r.mine ? 1.05 : 0.9) * u, seen * dimmed);
      r.t.place(v, (x + 13) * u, y * u, (r.mine ? 1.05 : 0.9) * u, seen * dimmed);
    });
    this.hint.place(v, 4.1 * u, 32.6 * u, 0.74 * u, clamp01((T - 1.4) / 0.3) * 0.95);
    this.coming.place(v, 4.1 * u, 34 * u, 0.74 * u, clamp01((T - 1.6) / 0.3) * 0.95);
    return this.button.place(v, 4, 27, still ? 9 : t - 0.6, dt);
  }
}
