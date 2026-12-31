import { Color, Scene, type WebGLRenderer } from 'three';
import { ENTER, PLAYER, SHIPS } from '../config';
import { clamp01, easeOut } from '../gfx/common';
import type { View } from '../gfx/view';
import { shipOpen, useShip } from '../progress';
import { TileButton } from '../ui/button';
import { Label, PixelNumber } from '../ui/text';
import { createColumns, createMonolith } from '../world/monolith';
import { createPlanet } from '../world/planet';
import { ShipSprite } from '../world/ship';
import { createLines, createVignette, createVoid } from '../world/void';
import type { Link, Pass, Screen } from './screen';

const glide = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));
type Three = [string, string, string];
/** The planet behind a ship is lit in the ship's own colours, turned towards its exhaust. */
const light = (i: number): Three => {
  const s = SHIPS[i], mix = (a: string, b: string, k: number) => `#${new Color(a).lerp(new Color(b), k).getHexString()}`, glow = s.trail ?? '#6FE3EE';
  return [mix(s.hull[4], '#ffffff', 0.25), mix(s.hull[4], glow, 0.5), mix(s.hull[2], glow, 0.35)];
};

/** Your ship, close up, standing on its block. The others wait along the bottom; shapes you have not earned stay dark. */
export class ShipsScene implements Screen {
  private world = new Scene(); private flat = new Scene();
  readonly passes: Pass[];
  readonly button = new TileButton('Race', 20);
  links: Link[] = [];
  private sky = createVoid(); private lines = createLines(); private vignette = createVignette();
  private planet = createPlanet({ colors: light(0), focus: [0.3, 0.8], spread: 1.7, rimAngle: 110, order: 10, depth: 300, dissolve: { angle: 196, arc: 40, eat: 0.15, band: 9, seed: 29 } });
  private block = createMonolith(13, 9, 6, 40, 0.4);
  private columns = createColumns(light(0), 13, 0.35, 60);
  private ship = new ShipSprite(12);
  private small = SHIPS.map((s) => { const q = new ShipSprite(14, { w: 46, h: 38 }); q.dress(s); return q; });
  private name = new PixelNumber(8, 30);
  private line = new Label('', 700, '#ffffff', 32);
  private goal = new Label('', 600, '#ffffff', 32);
  private hint = new Label('Left and right to look around. T goes to the title.', 600, '#ffffff', 32);
  private at = 0; private since = 0; private turn = 0; private lift = SHIPS.map(() => 0);

  constructor(view: View) {
    this.world.add(this.sky, this.planet.mesh, this.lines, this.block.group, this.columns.mesh, this.vignette);
    this.flat.add(this.ship.quad, ...this.small.map((s) => s.quad), this.name.group, this.line.quad, this.goal.quad, this.hint.quad, this.button.quad, this.button.label.quad);
    this.passes = [{ scene: this.world, camera: view.world }, { scene: this.flat }];
  }
  enter() {
    this.small.forEach((q, i) => (q.dark = shipOpen(SHIPS[i]) ? 0 : 1));
    this.pick(Math.max(0, SHIPS.findIndex((s) => s.shape === PLAYER.shape)));
  }
  private pick(i: number) {
    this.at = (i + SHIPS.length) % SHIPS.length; this.since = 0; this.turn = 0;
    const s = SHIPS[this.at], open = shipOpen(s);
    this.ship.dress(s); this.ship.dark = open ? 0 : 1;
    this.planet.setColors(light(this.at)); this.columns.setColors(light(this.at));
    this.line.set(open ? s.line : s.goal);
    this.goal.set(open ? '' : 'Do that and it is yours.');
    if (open) useShip(s);
  }
  key(code: string) {
    if (code === 'ArrowLeft' || code === 'KeyA') this.pick(this.at - 1);
    if (code === 'ArrowRight' || code === 'KeyD') this.pick(this.at + 1);
  }

  update(r: WebGLRenderer, v: View, t: number, dt: number, still: boolean) {
    const u = v.u, W = v.cols, e = (delay: number, len = ENTER.planets) => (still ? 1 : easeOut((t - delay) / len)), T = still ? 9 : t;
    this.since += dt;
    for (const q of [this.sky, this.lines, this.vignette]) v.placeQuad(q, W / 2, 18, v.width, v.height, 400);
    this.sky.material.uniforms.uCell.value = Math.round(u);
    const fit = Math.min(1, Math.max(0.55, (W - 6) / 57)), right = W - 5 - 12 * fit, l = this.lines.material.uniforms;
    l.uV.value.set(Math.round(3 * u), Math.round((right - 9.5) * u), 0, 0);
    l.uH.value.set(Math.round(33.6 * u), Math.round(24 * u), 0, 0);
    l.uDraw.value = e(0.1, 1);
    this.planet.place(v, W - 13 + (1 - e(0)) * 16, 20 + (1 - e(0)) * 10, 20);
    this.block.place(v, right, 23.4 + (1 - e(0.1, 1.1)) * 18, 130);
    this.columns.place(v, right + 6.5, 9, 9, 110); this.columns.grow(e(0.7, 0.9));

    const swap = still ? 1 : easeOut(Math.min(this.since, t - 0.3) / 0.45);
    // A slow turn, in the few steps a hand-drawn sprite would have
    if (!still) this.turn += dt;
    this.ship.pose(r, 0, 2.18 + Math.sin(this.turn * 0.5) * 0.7, Math.sin(this.turn * 0.8) * 0.04);
    this.ship.place(v, right, 13.6 + (1 - fit) * 7 - (1 - swap) * 5, 0.29 * fit);

    const gap = Math.min(6.8, Math.max(4.4, (right - 8) / SHIPS.length)), x = (i: number) => 5.6 + i * gap;
    this.small.forEach((q, i) => {
      this.lift[i] = still ? +(i === this.at) : glide(this.lift[i], i === this.at ? 1 : 0, 12, dt);
      q.pose(r, 0, 2.18, 0);
      q.place(v, x(i), 31.4 - this.lift[i] * 1.5 + (1 - e(0.3 + i * 0.06, 0.9)) * 9, 0.16 * Math.min(1, gap / 6));
    });
    const s = SHIPS[this.at], p = clamp01(Math.min(T - 0.3, still ? 9 : this.since) / 0.22), k = Math.max(1, Math.floor(Math.min(0.62 * u, ((right - (W > 60 ? 11 : 13)) * u) / 48)));
    this.name.place(v, Math.round(4 * u), Math.round((4.4 + (1 - easeOut(p)) * 0.8) * u), k, s.name.toUpperCase(), p);
    this.line.place(v, 4.1 * u, 12.6 * u, 0.95 * u, p);
    this.goal.place(v, 4.1 * u, 14.2 * u, 0.84 * u, p * 0.9);
    this.hint.place(v, 4.1 * u, 24.9 * u, 0.74 * u, clamp01((T - 1.2) / 0.3) * 0.95);
    this.links = SHIPS.map((ship, i) => ({ text: ship.name, act: () => this.pick(i), rect: { left: ((x(i) - gap / 2) * u) / v.dpr, top: (27.6 * u) / v.dpr, width: (gap * u) / v.dpr, height: (7.4 * u) / v.dpr } }));
    const open = shipOpen(s);
    this.button.quad.visible = this.button.label.quad.visible = open;
    return open ? this.button.place(v, 4, 17, still ? 9 : t - 0.6, dt) : null;
  }
}
