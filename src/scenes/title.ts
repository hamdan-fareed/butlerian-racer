import { Scene, type WebGLRenderer } from 'three';
import { ENTER, PLAYER, ZONES } from '../config';
import { clamp01, easeOut } from '../gfx/common';
import type { View } from '../gfx/view';
import { TileButton } from '../ui/button';
import { Label, PixelText } from '../ui/text';
import { createColumns, createMonolith } from '../world/monolith';
import { createOrb, createPlanet } from '../world/planet';
import { ShipSprite } from '../world/ship';
import { has, modeName, modeOpen } from '../progress';
import { save } from '../save';
import type { Link, Pass, Screen } from './screen';
import { createLines, createVignette, createVoid } from '../world/void';

/** The title poster. Positions are in U: x from the left (or W minus something), y from the top. */
export class TitleScene implements Screen {
  private world = new Scene();
  private flat = new Scene();
  readonly passes: Pass[];
  readonly button = new TileButton('Play', 20);
  private sky = createVoid();
  private lines = createLines();
  private vignette = createVignette();
  private back = createPlanet({
    colors: ZONES.green.back, focus: [-0.75, 0.15], spread: 1.5, rimAngle: 150, order: 10, depth: 300,
  });
  private front = createPlanet({
    colors: ZONES.green.front, focus: [0.42, 0.86], spread: 1.5, rimAngle: 75, order: 20, depth: 200,
    dissolve: { angle: 153, arc: 44, eat: 0.17, band: 8, seed: 41 },
  });
  private orb = createOrb(35, 150);
  private tall = createMonolith(9, 9, 3, 50, 0.55);
  private low = createMonolith(7.5, 7.5, 8, 48);
  private columns = createColumns(ZONES.green.columns, 5, 0.6, 60);
  private ship = new ShipSprite(10);
  private top = new PixelText('BUTLERIAN', 30);
  private bottom = new PixelText('RACER', 31);
  private line = new Label('Three stages. Five rivals. No brakes.', 600, '#ffffff', 32);

  private mode = new Label('', 600, '#ffffff', 32);
  private more = [new Label('C changes ship.', 600, '#ffffff', 32), new Label('S opens settings.', 600, '#ffffff', 32)];
  links: Link[] = [];

  /** change: open the choice of modes. */
  constructor(view: View, private change: () => void, private ships: () => void, private settings: () => void) {
    this.world.add(this.sky, this.back.mesh, this.front.mesh, this.lines, this.orb.mesh, this.low.group, this.tall.group, this.columns.mesh, this.vignette);
    this.flat.add(this.ship.quad, this.top.group, this.bottom.group, this.line.quad, this.mode.quad, ...this.more.map((m) => m.quad), this.button.quad, this.button.label.quad);
    this.passes = [{ scene: this.world, camera: view.world }, { scene: this.flat }];
  }

  enter() { this.ship.dress(PLAYER); }

  setZone(name: keyof typeof ZONES) {
    const z = ZONES[name];
    this.back.setColors(z.back); this.front.setColors(z.front); this.columns.setColors(z.columns);
  }

  /** t = seconds since this screen started to appear. Returns the button's CSS rectangle. */
  update(r: WebGLRenderer, v: View, t: number, dt: number, still: boolean) {
    // On narrower screens (16:10 MacBooks) the right-hand group slides outwards to leave the title room.
    const u = v.u, screen = v.cols, W = screen + Math.min(3, Math.max(0, (63 - screen) * 0.5));
    const e = (delay: number, len = ENTER.planets) => (still ? 1 : easeOut((t - delay) / len));

    for (const q of [this.sky, this.lines, this.vignette]) v.placeQuad(q, screen / 2, 18, v.width, v.height, 400);
    this.sky.material.uniforms.uCell.value = Math.round(u);
    const l = this.lines.material.uniforms;
    l.uV.value.set(Math.round(3 * u), Math.round((screen - 5) * u), 0, 0);
    l.uH.value.set(Math.round(5 * u), Math.round(30 * u), 0, 0);
    l.uDraw.value = e(0.1, 1);

    this.back.place(v, W - 7 + (1 - e(0)) * 14, 9 - (1 - e(0)) * 6, 15);
    this.front.place(v, W - 14 + (1 - e(0.12)) * 6, 40 + (1 - e(0.12)) * 16, 27);
    this.orb.place(v, 20 - (1 - e(0.3)) * 9, 30, 2.3);

    const rise = (1 - e(0.15, 1.1)) * 18;
    this.tall.place(v, W - 17.5, 21.5 + rise, 120);
    this.low.place(v, W - 5.5, 28 + rise * 0.6, 125);
    this.columns.place(v, W - 14.5, 17, 13, 110);
    this.columns.grow(e(0.7, 0.9));

    this.ship.draw(r, t, still);
    const hop = still ? 0 : Math.round(Math.sin(t * 1.4) * 1.4) * 0.2;
    this.ship.place(v, W - 17.6, 16.6 + hop - (1 - e(0.35, 1)) * 26);

    // RACER at 5 and BUTLERIAN at 3 pixels come out the same width.
    const m = Math.max(1, Math.floor((Math.min(27, screen * 0.43) * u) / 189 + 0.25)), x = Math.round(4 * u), T = still ? 9 : t - 0.35;
    const y1 = Math.round(7 * u), y2 = y1 + 30 * m + Math.round(1.1 * u);
    this.top.place(v, x, y1, 3 * m, T);
    this.bottom.place(v, x, y2, 5 * m, T - 0.2);
    const under = y2 + 50 * m;
    const s = clamp01((T - 0.75) / 0.4);
    this.line.place(v, x, under + (1.9 + (1 - easeOut(s)) * 0.6) * u, 0.84 * u, s);
    const my = under / u + 8.4;
    const mode = modeOpen(save.mode) ? save.mode : 'easy', choice = has('modes'), a = clamp01((T - 1.3) / 0.4) * 0.95;
    this.mode.set(`${mode === 'trial' || mode === 'elimination' ? modeName(mode).split(',')[0] : modeName(mode)}. Press M to change.`)
      .place(v, x, my * u, 0.84 * u, choice ? a : 0);
    // One more small line, once there is something to choose. The first launch has only Play.
    const y = choice ? my + 1.5 : my, spot = (text: string, act: () => void, left: number, top: number, width: number) => ({ text, act, rect: { left: left / v.dpr, top: ((top - 0.75) * u) / v.dpr, width: width / v.dpr, height: (1.5 * u) / v.dpr } });
    this.links = choice ? [spot('Change mode', this.change, 3.6 * u, my, 15 * u)] : [];
    let at = x;
    this.more.forEach((m, i) => {
      const on = has('ships');
      m.place(v, at, y * u, 0.84 * u, on ? a : 0);
      if (on) this.links.push(spot(m.words, i ? this.settings : this.ships, at, y, m.wide));
      at += m.wide + 0.45 * u;
    });
    return this.button.place(v, 4, under / u + 3.7, still ? 9 : t - 1, dt);
  }
}
