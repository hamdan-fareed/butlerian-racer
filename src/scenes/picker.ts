import { Color, Scene, type WebGLRenderer } from 'three';
import { ENTER, ZONE_ORDER, ZONES } from '../config';
import { clamp01, easeOut } from '../gfx/common';
import type { View } from '../gfx/view';
import { save, store } from '../save';
import { TileButton } from '../ui/button';
import { Label, PixelNumber } from '../ui/text';
import { createPlanet } from '../world/planet';
import { createLines, createVignette, createVoid } from '../world/void';
import type { Link, Pass, Screen } from './screen';

const glide = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));
const NAMES = ZONE_ORDER.map((z) => z[0].toUpperCase() + z.slice(1));
/** x as a share of the width, then height and radius in U. */
const SPOTS: [number, number, number][] = [[0.43, 29, 5.6], [0.565, 18.5, 4.6], [0.7, 29.5, 6.2], [0.715, 9.5, 5], [0.86, 18.8, 5.8], [0.965, 5, 6.4]];
const look = (i: number, on: boolean): [string, string, string] => {
  const z = ZONES[ZONE_ORDER[i]], c = ZONE_ORDER[i] === 'void' ? (['#FFF6C4', '#FCDC00', '#3A3420'] as const) : z.front;
  return c.map((h) => (on ? h : `#${new Color(h).lerp(new Color('#1d1d20'), 0.82).getHexString()}`)) as [string, string, string];
};

/** Six planets; light up three. */
export class PickerScene implements Screen {
  private world = new Scene(); private flat = new Scene();
  readonly passes: Pass[];
  readonly button = new TileButton('Race', 20);
  links: Link[] = [];
  private sky = createVoid(); private lines = createLines(); private vignette = createVignette();
  private planets = ZONE_ORDER.map((_, i) => createPlanet({ colors: look(i, false), focus: [-0.3 + (i % 3) * 0.3, 0.8 - (i % 2) * 1.1], spread: 1.6, rimAngle: 60 + i * 47, order: 10 + i, depth: 300 - i * 5, dissolve: { angle: 200 + i * 31, arc: 34, eat: 0.15, band: 6, seed: 50 + i } }));
  private count = new PixelNumber(6, 30);
  private about = new Label('', 700, '#ffffff', 32);
  private more = new Label('', 600, '#ffffff', 32);
  private hint = new Label('Left and right to move, Space to pick. Esc goes back.', 600, '#ffffff', 32);
  private names = NAMES.map((n) => new Label(n, 700, '#ffffff', 33));
  private at = 0; private size = ZONE_ORDER.map(() => 0);

  constructor(view: View) {
    this.world.add(this.sky, ...this.planets.map((p) => p.mesh), this.lines, this.vignette);
    this.flat.add(this.count.group, this.about.quad, this.more.quad, this.hint.quad, ...this.names.map((n) => n.quad), this.button.quad, this.button.label.quad);
    this.passes = [{ scene: this.world, camera: view.world }, { scene: this.flat }];
  }
  enter() { this.at = 0; this.refresh(); }
  private toggle(i: number) {
    this.at = i;
    const z = ZONE_ORDER[i];
    if (save.zones.includes(z)) save.zones = save.zones.filter((o) => o !== z);
    else save.zones = ZONE_ORDER.filter((o) => o === z || save.zones.slice(-2).includes(o)); // a fourth pushes out the first
    store(); this.refresh();
  }
  private refresh() {
    this.planets.forEach((p, i) => p.setColors(look(i, save.zones.includes(ZONE_ORDER[i]))));
    const names = save.zones.map((z) => NAMES[ZONE_ORDER.indexOf(z)]);
    this.about.set(names.length === 3 ? `${names.join(', ')}.` : names.length ? `${names.join(', ')}. ${3 - names.length} to go.` : 'Pick three zones.');
    this.more.set(names.length === 3 ? 'Every race goes there until you change it.' : 'Until then every race draws its own.');
  }
  key(code: string) {
    if (code === 'ArrowLeft' || code === 'KeyA') this.at = (this.at + 5) % 6;
    if (code === 'ArrowRight' || code === 'KeyD') this.at = (this.at + 1) % 6;
    if (code === 'Space') this.toggle(this.at);
  }

  update(_r: WebGLRenderer, v: View, t: number, dt: number, still: boolean) {
    const u = v.u, W = v.cols, e = (delay: number, len = ENTER.planets) => (still ? 1 : easeOut((t - delay) / len)), T = still ? 9 : t;
    for (const q of [this.sky, this.lines, this.vignette]) v.placeQuad(q, W / 2, 18, v.width, v.height, 400);
    this.sky.material.uniforms.uCell.value = Math.round(u);
    const l = this.lines.material.uniforms;
    l.uV.value.set(Math.round(3 * u), Math.round(SPOTS[2][0] * W * u), 0, 0); l.uH.value.set(Math.round(18.6 * u), Math.round(29 * u), 0, 0); l.uDraw.value = e(0.1, 1);
    const fit = Math.min(1, W / 62);
    this.links = [];
    SPOTS.forEach(([sx, y, rad], i) => {
      const on = save.zones.includes(ZONE_ORDER[i]), want = on ? 1 : 0.74;
      this.size[i] = still || !this.size[i] ? want : glide(this.size[i], want, 9, dt);
      const k = e(0.05 + i * 0.07, 1.2), r = rad * fit * this.size[i], x = sx * W;
      this.planets[i].place(v, x + (1 - k) * 12, y + (1 - k) * 10, r);
      this.names[i].place(v, x * u, (y + (y > 24 && W > 52 ? -rad * fit - 1.1 : rad * fit + 1.1)) * u, (i === this.at ? 1.05 : 0.84) * u, clamp01((T - 0.7 - i * 0.06) / 0.3) * (i === this.at ? 1 : on ? 0.9 : 0.6), true);
      this.links.push({ text: NAMES[i], act: () => this.toggle(i), rect: { left: ((x - r) * u) / v.dpr, top: ((y - r) * u) / v.dpr, width: (2 * r * u) / v.dpr, height: (2 * r * u) / v.dpr } });
    });
    const p = clamp01((T - 0.3) / 0.25);
    this.count.place(v, Math.round(4 * u), Math.round(4.4 * u), Math.max(1, Math.round(0.78 * u * fit)), `${save.zones.length}/3`, p);
    this.about.place(v, 4.1 * u, 14.4 * u, 0.95 * u, p); this.more.place(v, 4.1 * u, 16 * u, 0.84 * u, p * 0.9);
    this.hint.place(v, 4.1 * u, 24.6 * u, 0.74 * u, clamp01((T - 1.1) / 0.3) * 0.95);
    return this.button.place(v, 4, 19.6, still ? 9 : t - 0.6, dt);
  }
}
