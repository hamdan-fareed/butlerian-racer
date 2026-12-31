import { Scene, type WebGLRenderer } from 'three';
import { SHIPS, ZONES, type ZoneName } from '../config';
import { clamp01, easeOut } from '../gfx/common';
import type { View } from '../gfx/view';
import type { Moment } from '../progress';
import { TileButton } from '../ui/button';
import { Label, PixelNumber } from '../ui/text';
import { createColumns, createMonolith } from '../world/monolith';
import { createPlanet } from '../world/planet';
import { ShipSprite } from '../world/ship';
import { createLines, createVignette, createVoid } from '../world/void';
import type { Pass, Screen } from './screen';

/** Seconds each one stays. */
const STAY = 2.9;
const FEATURE: Record<NonNullable<Moment['feature']>, ZoneName> = { ships: 'blue', modes: 'pink', levels: 'acid', hops: 'green', pick: 'void', trial: 'green', elimination: 'crimson' };

/** Something has opened: its name, as large as it goes, across its own planet. Any key moves on. */
export class OpeningScene implements Screen {
  private world = new Scene(); private flat = new Scene();
  readonly passes: Pass[];
  readonly button = new TileButton('Next', 20);
  private sky = createVoid(); private lines = createLines(); private vignette = createVignette();
  private planet = createPlanet({ colors: ZONES.green.front, focus: [0.2, 0.85], spread: 1.7, rimAngle: 80, order: 10, depth: 300, dissolve: { angle: 158, arc: 46, eat: 0.18, band: 9, seed: 61 } });
  private far = createPlanet({ colors: ZONES.green.back, focus: [-0.4, 0.6], spread: 1.6, rimAngle: 130, order: 8, depth: 320 });
  private block = createMonolith(8, 8, 9, 40, 0.4);
  private columns = createColumns(ZONES.green.columns, 19, 0.5, 60);
  private ship = new ShipSprite(12);
  private word = new PixelNumber(16, 30);
  private line = new Label('', 700, '#ffffff', 32);
  private list: Moment[] = []; private at = 0; private since = 0;
  /** All shown. */
  done: () => void = () => {};
  /** One has just come up. */
  shown: () => void = () => {};

  constructor(view: View) {
    this.world.add(this.sky, this.far.mesh, this.planet.mesh, this.lines, this.block.group, this.columns.mesh, this.vignette);
    this.flat.add(this.ship.quad, this.word.group, this.line.quad);
    this.passes = [{ scene: this.world, camera: view.world }, { scene: this.flat }];
  }
  enter(list: Moment[]) { this.list = list; this.show(0); }
  private show(i: number) {
    this.at = i; this.since = 0;
    const m = this.list[i], z = ZONES[m.zone ?? (m.feature ? FEATURE[m.feature] : 'blue')], s = m.ship ?? (m.feature === 'ships' ? SHIPS[1] : null);
    this.planet.setColors(m.zone === 'void' || m.feature === 'pick' ? z.back : z.front); this.far.setColors(z.side); this.columns.setColors(z.columns);
    if (s) { this.ship.dress(s); this.ship.dark = m.ship ? 0 : 1; }
    this.ship.quad.visible = this.block.group.visible = !!s;
    this.line.set(m.line);
    this.shown();
  }
  next() { if (this.at + 1 < this.list.length) this.show(this.at + 1); else { this.since = -1e9; this.done(); } }
  key() { if (this.since > 0.35) this.next(); }

  update(r: WebGLRenderer, v: View, _t: number, dt: number, still: boolean) {
    this.since += dt;
    if (this.since > STAY) this.next();
    const u = v.u, W = v.cols, t = this.since < 0 ? 9 : this.since, e = (delay: number, len = 1.1) => (still ? 1 : easeOut((t - delay) / len));
    for (const q of [this.sky, this.lines, this.vignette]) v.placeQuad(q, W / 2, 18, v.width, v.height, 400);
    this.sky.material.uniforms.uCell.value = Math.round(u);
    const l = this.lines.material.uniforms;
    l.uV.value.set(Math.round(3 * u), Math.round((W - 14) * u), 0, 0); l.uH.value.set(Math.round(21 * u), Math.round(5 * u), 0, 0); l.uDraw.value = e(0, 0.8);
    this.planet.place(v, W * 0.62, 27 + (1 - e(0)) * 26, 23);
    this.far.place(v, 5 - (1 - e(0.1)) * 10, 4, 8);
    this.block.place(v, W - 14, 15.6 + (1 - e(0.1)) * 24, 130);
    this.columns.place(v, W * 0.3, 15, 8, 110); this.columns.grow(e(0.4, 0.8));
    if (this.ship.quad.visible) { this.ship.pose(r, 0, 2.18 + (still ? 0 : Math.sin(t * 0.7) * 0.4), 0); this.ship.place(v, W - 14, 9.6 - (1 - e(0.2)) * 16, 0.2); }
    // As wide as the screen lets it be
    const words = this.list[this.at].title.toUpperCase(), per = this.word.place(v, -9999, 0, 1, words, 0), k = Math.max(1, Math.floor(Math.min(1.05 * u, ((W - 8) * u) / per)));
    const p = clamp01((still ? 9 : t - 0.15) / 0.25);
    this.word.place(v, Math.round(4 * u), Math.round(30.4 * u - 11 * k + (1 - easeOut(p)) * 1.4 * u), k, words, p);
    this.line.place(v, 4.1 * u, 32 * u, 0.95 * u, clamp01((still ? 9 : t - 0.45) / 0.25));
    return { left: 0, top: 0, width: v.width / v.dpr, height: v.height / v.dpr };
  }
}
