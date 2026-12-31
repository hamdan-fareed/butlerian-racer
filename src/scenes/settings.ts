import { Scene, type WebGLRenderer } from 'three';
import { ENTER, PLAYER, SHIPS } from '../config';
import { clamp01, easeOut, quad, rgb } from '../gfx/common';
import type { View } from '../gfx/view';
import type { Nasheeds } from '../audio/nasheeds';
import { shipOpen, useShip } from '../progress';
import { QUALITIES } from '../quality';
import { save, store } from '../save';
import { TileButton } from '../ui/button';
import { Label, PixelNumber } from '../ui/text';
import { createPlanet } from '../world/planet';
import { createLines, createVignette, createVoid } from '../world/void';
import type { Link, Pass, Screen } from './screen';

const STEPS = 10;
interface Row { name: string; value(): string; change(by: number): void; shown?(): boolean }
const step = (v: number, by: number) => Math.min(100, Math.max(0, Math.round(v / STEPS + by) * STEPS));

/** The volume is a row of ten towers across the bottom of the screen. The rest is a short list. */
export class SettingsScene implements Screen {
  private world = new Scene(); private flat = new Scene();
  readonly passes: Pass[];
  readonly button = new TileButton('Done', 20);
  links: Link[] = [];
  private sky = createVoid(); private lines = createLines(); private vignette = createVignette();
  private planet = createPlanet({ colors: ['#F2FF8A', '#6CBCF8', '#546BD9'], focus: [-0.5, -0.6], spread: 1.6, rimAngle: 230, order: 10, depth: 300, dissolve: { angle: 205, arc: 44, eat: 0.16, band: 8, seed: 31 } });
  private towers = quad(/* glsl */ `
uniform float uCell,uOn,uMute,uRise; uniform vec3 uA,uB;
void main(){
  vec2 p=vec2(vPx.x+uSize.x*.5,vPx.y+uSize.y*.5), n=floor(uSize/uCell+.5), g=floor(p/uCell), f=fract(p/uCell); f.y=1.-f.y;
  float wide=n.x/${STEPS}., k=floor(g.x/wide), in_=g.x-floor(k*wide+.5);
  if(in_>wide-1.6) discard;                                                   // a gap between towers
  float full=n.y-4., top=floor(full*(.16+.84*pow((k+1.)/${STEPS}.,1.35))*clamp(uRise*1.6-k*.06,0.,1.)), e=g.y-top;
  bool lit=k<uOn-.5&&uMute<.5;
  float h=hash(g+k*7.), beat=hash(g+floor(uTime*3.+h*7.)*1.3), jag=hash(vec2(g.x,k+3.));
  vec3 c=lit?mix(uB,uA,clamp(g.y/full+.1*k/10.,0.,1.)):vec3(.155);
  float a=0.;
  if(e<-1.5) a=1.; else if(e<0.) a=jag>.35?1.:.0;
  else if(lit&&h<.55*exp(-e*.6)) { a=glyph(beat>.5?0:1,f)*.9; c=mix(c,vec3(1.),.2); }
  c*=1.-.06*mod(g.x+g.y,2.); if(in_<.5) c*=1.18; c+=paper(p/uDpr)*.07;
  gl_FragColor=vec4(c,a);
}`, { uCell: { value: 14 }, uOn: { value: 7 }, uMute: { value: 0 }, uRise: { value: 1 }, uA: { value: rgb('#8FF8BA') }, uB: { value: rgb('#2B5FC4') } }, 60);
  private number = new PixelNumber(3, 30);
  private volume = new Label('Volume', 700, '#ffffff', 32);
  private hint = new Label('Arrow keys move and change. Esc goes back.', 600, '#ffffff', 32);
  private rows: Row[];
  private names: { l: Label; v: Label }[];
  private at = 0;

  constructor(view: View, private nasheeds: Nasheeds, private system: () => boolean) {
    const flip = (get: () => boolean, set: (on: boolean) => void) => ({ value: () => (get() ? 'On' : 'Off'), change: () => set(!get()) });
    this.rows = [
      { name: 'Volume', value: () => String(save.volume), change: (by) => { save.volume = step(save.volume, by); save.mute = false; } },
      { name: 'Mute', ...flip(() => save.mute, (on) => (save.mute = on)) },
      { name: 'Graphics', value: () => save.quality[0].toUpperCase() + save.quality.slice(1), change: (by) => { save.quality = QUALITIES[(QUALITIES.indexOf(save.quality) + by + 3) % 3]; } },
      { name: 'Reduced motion', ...flip(() => save.calm ?? this.system(), (on) => (save.calm = on)) },
      { name: 'Unlock everything', ...flip(() => save.all, (on) => { save.all = on; if (!shipOpen(SHIPS.find((s) => s.shape === PLAYER.shape)!)) useShip(SHIPS[0]); }) },
      { name: 'Nasheeds', ...flip(() => save.nasheeds, (on) => (save.nasheeds = on)), shown: () => this.nasheeds.tracks.length > 0 },
      { name: 'Nasheed volume', value: () => String(save.nasheedVolume), change: (by) => { save.nasheedVolume = step(save.nasheedVolume, by); }, shown: () => this.nasheeds.tracks.length > 0 && save.nasheeds },
    ];
    this.names = this.rows.map((r) => ({ l: new Label(r.name, 700, '#ffffff', 32), v: new Label('', 700, '#ffffff', 32) }));
    this.world.add(this.sky, this.planet.mesh, this.lines, this.towers, this.vignette);
    this.flat.add(this.number.group, this.volume.quad, this.hint.quad, ...this.names.slice(1).flatMap((n) => [n.l.quad, n.v.quad]), this.button.quad, this.button.label.quad);
    this.passes = [{ scene: this.world, camera: view.world }, { scene: this.flat }];
  }
  /** What runs after every change. */
  changed: () => void = () => {};
  enter() { this.at = 0; }
  private get shown() { return this.rows.map((_, i) => i).filter((i) => this.rows[i].shown?.() ?? true); }
  private change(i: number, by: number) { this.at = i; this.rows[i].change(by); store(); this.changed(); }
  key(code: string) {
    const list = this.shown, k = list.indexOf(this.at);
    if (code === 'ArrowUp' || code === 'KeyW') this.at = list[Math.max(0, k - 1)];
    if (code === 'ArrowDown') this.at = list[Math.min(list.length - 1, k + 1)];
    if (code === 'ArrowLeft' || code === 'KeyA') this.change(this.at, -1);
    if (code === 'ArrowRight' || code === 'KeyD') this.change(this.at, 1);
  }

  update(_r: WebGLRenderer, v: View, t: number, dt: number, still: boolean) {
    const u = v.u, W = v.cols, e = (delay: number, len = ENTER.planets) => (still ? 1 : easeOut((t - delay) / len)), T = still ? 9 : t;
    for (const q of [this.sky, this.lines, this.vignette]) v.placeQuad(q, W / 2, 18, v.width, v.height, 400);
    this.sky.material.uniforms.uCell.value = Math.round(u);
    const l = this.lines.material.uniforms, right = Math.max(25, W - 27);
    l.uV.value.set(Math.round((right - 2) * u), Math.round(3 * u), 0, 0);
    l.uH.value.set(Math.round(4 * u), Math.round(20 * u), 0, 0);
    l.uDraw.value = e(0.1, 1);
    this.planet.place(v, W - 1 + Math.max(0, 56 - W) * 0.5 + (1 - e(0)) * 14, -1 - Math.max(0, 56 - W) * 0.3 - (1 - e(0)) * 8, 13);

    const c = v.cell(0.42), w = Math.round((W * u) / c / STEPS) * STEPS, tall = Math.round((15 * u) / c), q = this.towers.material.uniforms;
    q.uCell.value = c; q.uOn.value = save.volume / STEPS; q.uMute.value = +save.mute; q.uRise.value = e(0.15, 1.3);
    v.placeQuad(this.towers, W / 2, 36 - (tall * c) / u / 2, w * c, tall * c, 110);

    const seen = clamp01((T - 0.3) / 0.25), hot = this.at === 0;
    this.number.place(v, Math.round(4 * u), Math.round(6 * u), Math.max(1, Math.round(0.78 * u)), save.mute ? 'OFF' : save.volume, seen * (hot ? 1 : 0.62));
    this.volume.place(v, 4.1 * u, 4.4 * u, 0.95 * u, seen * (hot ? 1 : 0.7));
    this.links = [];
    const spot = (text: string, x: number, y: number, wide: number, high: number, act: () => void) => this.links.push({ text, act, rect: { left: (x * u) / v.dpr, top: (y * u) / v.dpr, width: (wide * u) / v.dpr, height: (high * u) / v.dpr } });
    for (let i = 1; i <= STEPS; i++) spot(`Volume ${i * STEPS}`, ((i - 1) * W) / STEPS, 25 - i * 0.4, W / STEPS, 11 + i * 0.4, () => { this.at = 0; save.volume = i * STEPS; save.mute = false; store(); this.changed(); });
    let y = 7.4;
    this.rows.forEach((r, i) => {
      if (!i) return;
      const n = this.names[i], on = this.shown.includes(i), a = clamp01((T - 0.45 - i * 0.07) / 0.25) * (i === this.at ? 1 : 0.7);
      n.l.quad.visible = n.v.quad.visible = on;
      if (!on) return;
      n.l.place(v, right * u, y * u, (i === this.at ? 1.05 : 0.95) * u, a);
      n.v.set(r.value()).place(v, (right + 13.5) * u, y * u, (i === this.at ? 1.05 : 0.95) * u, a);
      spot(`${r.name}: ${r.value()}`, right - 0.5, y - 1, 20, 2, () => this.change(i, 1));
      y += 2.1;
    });
    this.hint.place(v, 4.1 * u, 15.5 * u, 0.74 * u, clamp01((T - 1.1) / 0.3) * 0.95);
    return this.button.place(v, 4, 16.8, still ? 9 : t - 0.6, dt);
  }
}
