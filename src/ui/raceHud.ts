import { Color, Group, Vector3, type PerspectiveCamera } from 'three';
import { COLORS, ENDLESS, TRIAL, PLAYER, RIVALS } from '../config';
import { clamp01, quad, rgb } from '../gfx/common';
import type { View } from '../gfx/view';
import type { Race } from '../game/race';
import { createNitroBar, createOrbIcon } from '../world/effects';
import { Label, PixelNumber } from './text';

export const clockText = (t: number) => { const d = Math.round(t * 10); return `${Math.floor(d / 600)}:${String(Math.floor((d % 600) / 10)).padStart(2, '0')}.${d % 10}`; };
export const ordinal = (n: number) => `${n}${['ST', 'ND', 'RD'][n - 1] ?? 'TH'}`;
const glide = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));
const SHIPS = 1 + RIVALS.length;

/** Slim line up the right edge: the whole course, its gates, and every ship on it. */
function createProgress() {
  return quad(/* glsl */ `
uniform float uCell,uAt[${SHIPS}],uGates; uniform vec3 uCol[${SHIPS}];
void main(){
  vec2 p=(vPx+uSize*.5)/uCell, n=uSize/uCell; float len=n.y-3., mid=floor(n.x*.5);
  vec2 g=floor(p);
  float a=0.; vec3 c=vec3(1.);
  float y=(g.y-1.)/len;
  if(g.x==mid&&y>=0.&&y<=1.){
    bool done=y<uAt[0]; a=done?.95:mod(g.y,2.)<.5?.4:0.;
  }
  // Gates cross the line; the last one is the finish.
  for(float k=1.;k<=uGates;k++) if(abs(g.y-1.-floor(k/uGates*len+.5))<.5&&abs(g.x-mid)<2.5) { a=.95; c=vec3(1.); }
  // Ships as single tiles, the player last and larger.
  for(int i=${SHIPS - 1};i>=0;i--){
    if(uAt[i]<-.5) continue;                        // not in this race
    vec2 d=p-vec2(mid+.5,1.5+clamp(uAt[i],0.,1.)*len); float r=i==0?1.5:1.;
    d=abs(d);
    if(max(d.x,d.y)<r+.4){ a=1.; c=vec3(.09); }
    if(max(d.x,d.y)<r) c=uCol[i];
    if(i==0&&max(d.x,d.y)<r&&max(d.x,d.y)>r-.5) c=vec3(1.);
  }
  gl_FragColor=vec4(c,a);
}`, {
    uCell: { value: 8 }, uAt: { value: new Array(SHIPS).fill(0) }, uGates: { value: 3 },
    uCol: { value: [new Color(PLAYER.hull[3]), ...RIVALS.map((r) => new Color(r.hull[3]))] },
  }, 51);
}

/** Position, stage, orbs, score, nitro and progress. Everything stays near the edges. */
export class RaceHud {
  readonly group = new Group();
  private place_ = new PixelNumber(6, 51);
  private of = new Label(`of ${SHIPS}`, 700, '#ffffff', 51);
  private orbIcon = createOrbIcon();
  private orbs = new PixelNumber(4, 51);
  private score = new PixelNumber(6, 51);
  private scoreLabel = new Label('score', 600, '#ffffff', 51);
  private stage = new Label('Stage 1 of 3', 700, '#ffffff', 51);
  private progress = createProgress();
  /** Endless: one tile per hit left. A lost one crumbles, the last one turns red. */
  private hits = quad(`
uniform float uCell,uLeft; uniform vec3 uOk,uRed;
void main(){
  vec2 p=vec2(vPx.x+uSize.x*.5,uSize.y*.5-vPx.y)/uCell, g=floor(p), f=fract(p);
  float k=floor(g.x/5.), i=mod(g.x,5.);                       // three blocks of 4x4 cells
  if(i>3.) discard;
  if(k<uLeft){ gl_FragColor=vec4((uLeft<1.5?uRed:uOk)*(1.-.08*mod(g.x+g.y,2.)),1.); return; }
  float h=hash(g+floor(uTime*3.+hash(g)*5.));
  gl_FragColor=vec4(vec3(1.),h<.5?glyph(h<.2?1:2,f)*.6:0.);
}`, { uCell: { value: 8 }, uLeft: { value: 3 }, uOk: { value: rgb(COLORS.mint) }, uRed: { value: rgb(COLORS.danger) } }, 51);
  private hitsLabel = new Label('Hits left', 700, '#ffffff', 51);
  private passed = new Label('', 700, '#ffffff', 51);
  private bar = createNitroBar();
  private barLabel = new Label('Nitro', 700, '#ffffff', 21);
  /** Elimination: you are last. */
  private last_ = new Label('', 700, '#ffffff', 51);
  private big = new PixelNumber(4, 26);
  private names = RIVALS.map((r) => new Label(r.name, 700, r.hull[4], 19));
  private pop = 0; private bump = 0; private last = 0;
  flash = 0;
  private p = new Vector3();

  constructor() {
    this.group.add(this.place_.group, this.of.quad, this.orbIcon, this.orbs.group, this.score.group, this.scoreLabel.quad, this.stage.quad,
      this.progress, this.hits, this.hitsLabel.quad, this.passed.quad, this.last_.quad, this.bar.mesh, this.barLabel.quad, this.big.group, ...this.names.map((n) => n.quad));
  }
  reset() { this.progress.material.uniforms.uCol.value[0].set(PLAYER.hull[3]); this.pop = this.bump = this.flash = this.last = 0; }
  gotOrb() { this.pop = 1; }

  /** at: where each rival was drawn, in world space. */
  private news(race: Race): [string, number] {
    const me = race.player, trial = race.trial;
    if (race.gone) return [race.gone.id ? `${racerName(race.gone.id)} is out.` : '', race.clock - race.gone.at];
    if (trial?.best && race.gates) {
      const t = trial.times[race.gates - 1], d = trial.best.times[race.gates - 1] - t;
      return [`Gate ${race.gates}, ${Math.abs(d).toFixed(1)} s ${d >= 0 ? 'ahead' : 'behind'}.`, me.finish < 0 ? race.clock - t : 9];
    }
    return race.passed ? [`Passed ${racerName(race.passed.id)}, +${ENDLESS.overtake}`, race.clock - race.passed.at] : ['', 9];
  }
  /** ghost: how far along the best run is, or null. */
  update(v: View, race: Race, camera: PerspectiveCamera, at: Vector3[], dt: number, paused: boolean, ghost: number | null = null) {
    // Paused, the block at the top left moves down to make room for the word PAUSED
    const u = v.u, x = Math.round((paused ? 4 : 3) * u), down = Math.round(paused ? 8.6 * u : 0), me = race.player, endless = race.endless, trial = race.trial, closing = race.closing;
    this.pop = glide(this.pop, 0, 9, dt); this.flash = glide(this.flash, 0, 7, dt); this.bump = glide(this.bump, 0, 6, dt);
    const place = race.place(me);
    if (this.last && place !== this.last && !endless && !trial) this.bump = 1;
    this.last = place;

    // Position, a little larger for a moment whenever it changes
    const k = Math.max(1, Math.round((0.4 + this.bump * 0.07) * u)), top = Math.round(2.4 * u) + down;
    const w = this.place_.place(v, x, top, k, trial ? (closing === null ? clockText(me.finish >= 0 ? me.finish : Math.max(0, race.clock)) : Math.max(0, closing).toFixed(1)) : endless ? me.view.s : place);
    const risk = race.elimination && race.clock > 3 && me.finish < 0 && place === race.alive;
    this.place_.hot = risk || (closing !== null && closing < TRIAL.warn);
    this.of.set(trial ? (closing === null ? '' : `s until gate ${race.gates + 1} shuts`) : endless ? 'm' : `of ${race.elimination ? Math.max(place, race.alive) : SHIPS}`).place(v, x + w + 0.35 * u, top + 10 * k - 0.45 * u, 1.05 * u, 0.95);
    const sm = Math.max(1, Math.round(0.13 * u)), low = Math.round(8.2 * u) + down, mid = low + 5 * sm, d = Math.round((1.35 + this.pop * 0.5) * u);
    v.placeFlat(this.orbIcon, x + 0.7 * u, mid, d, d);
    const w1 = this.orbs.place(v, Math.round(x + 1.8 * u), low, sm, me.orbs);
    const x2 = Math.round(x + w1 + 3.1 * u), w2 = this.score.place(v, x2, low, sm, trial ? clockText(Math.max(0, me.finish >= 0 ? me.finish : race.clock)) : race.score);
    this.score.group.visible = this.scoreLabel.quad.visible = !trial || closing !== null;
    this.scoreLabel.set(trial ? 'time' : 'score');
    this.scoreLabel.place(v, x2 + w2 + 0.2 * u, mid + 0.12 * u, 0.74 * u, 0.9);

    const [words, news] = this.news(race);
    this.passed.quad.visible = !!words && !paused && news < 1.6;
    if (this.passed.quad.visible) this.passed.set(words).place(v, x, 11.4 * u, 0.84 * u, clamp01(news / 0.12) * clamp01((1.6 - news) / 0.3));

    this.last_.quad.visible = risk && !paused && !this.passed.quad.visible;
    if (this.last_.quad.visible) this.last_.set(`You are last. ${Math.max(0, Math.ceil((race.stages[race.gates].to - me.view.s) / 50) * 50)} m to the gate.`).place(v, x, 11.4 * u, 0.95 * u, 1);

    // Right edge
    const c = Math.max(3, Math.round(0.24 * u)), pr = this.progress.material.uniforms, right = v.width - 3 * u;
    pr.uCell.value = c; pr.uGates.value = race.stages.length;
    for (let i = 0; i < SHIPS; i++) { const r = race.racers[i]; pr.uAt.value[i] = !r || (r.place > 1 && i) ? -1 : r.view.s / race.length; }
    if (ghost !== null) pr.uAt.value[1] = ghost / race.length;
    pr.uCol.value[1].set(trial ? '#CFE2FF' : RIVALS[0].hull[3]);
    v.placeFlat(this.progress, right, v.height * 0.5, 8 * c, Math.round((22 * u) / c / 2) * 2 * c);
    const room = !paused || v.cols > 44; // in a narrow window PAUSED needs the whole width
    this.progress.visible = room && !endless;
    this.hits.visible = this.hitsLabel.quad.visible = room && endless;
    this.stage.quad.visible = room;
    if (endless) {
      const h = Math.max(3, Math.round(0.3 * u));
      this.hits.material.uniforms.uCell.value = h; this.hits.material.uniforms.uLeft.value = me.hits;
      v.placeFlat(this.hits, v.width - 4.9 * u, 6 * u, 14 * h, 4 * h);
      this.hitsLabel.place(v, v.width - 4.9 * u, 7.6 * u, 0.74 * u, 0.9, true);
    }
    const stage = race.stageAt(me.view.s) + 1;
    this.stage.set(endless ? `Zone ${stage}` : `${trial || race.elimination ? 'Gate' : 'Stage'} ${stage} of ${race.stages.length}`).place(v, v.width - 4.9 * u, 3.4 * u, 0.84 * u, 0.95, true);

    this.bar.place(v, Math.round(3 * u), Math.round(32 * u), me.nitro, me.burning, this.flash);
    this.barLabel.place(v, Math.round(3 * u), 33 * u, 0.74 * u, 0.95);

    // Countdown, and the final position at the line
    const t = race.clock, text = t < 0 ? (t > -3 ? String(Math.ceil(-t)) : '') : t < 0.8 ? 'GO' : me.finish >= 0 && trial ? (me.hits <= 0 ? 'SHUT' : trial.best ? 'BEST' : 'DONE') : me.finish >= 0 && !endless ? ordinal(place) : '';
    this.big.group.visible = !!text && !paused;
    if (text) {
      const f = me.finish >= 0 ? clamp01((t - me.finish) / 0.18) : t < 0 ? clamp01((1 - (-t % 1 || 1)) / 0.12) : 1;
      const kb = Math.max(1, Math.round((me.finish >= 0 ? 0.95 : 0.55) * u * (1.25 - 0.25 * f)));
      const wide = this.big.place(v, -9999, 0, kb, text);
      this.big.place(v, Math.round((v.width - wide) / 2), Math.round((me.finish >= 0 ? 9 : 9.6) * u), kb, text, f);
    }

    // Names over rivals close enough to matter
    this.names.forEach((n, i) => {
      const r = race.racers[i + 1];
      n.quad.visible = false;
      if (!r || r.away) return;
      const ds = r.view.s - me.view.s, p = this.p.copy(at[i]).addScaledVector(camera.up, 1.5).project(camera);
      const seen = paused || r.crash >= 0 || p.z > 1 ? 0 : clamp01((ds - 3) / 4) * clamp01((95 - ds) / 20);
      n.quad.visible = seen > 0.01;
      if (seen > 0.01) n.place(v, ((p.x + 1) / 2) * v.width, ((1 - p.y) / 2) * v.height, 0.72 * u, seen, true);
    });
  }
}
/** Colour of an entry: 0 is the player. */
export const racerColor = (i: number) => rgb(i ? RIVALS[i - 1].hull[3] : PLAYER.hull[3]);
export const racerName = (i: number) => (i ? RIVALS[i - 1].name : PLAYER.name);
