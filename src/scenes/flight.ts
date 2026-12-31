import { PerspectiveCamera, Scene, Vector3, type WebGLRenderer } from 'three';
import { CHASE, ENDLESS, FLIGHT, NITRO, PLAYER, RACE, RIVALS, SHIPS, TRIAL, STYLE, ZONES } from '../config';
import { clamp01, quad } from '../gfx/common';
import type { View } from '../gfx/view';
import type { Keyboard } from '../input';
import { ghostAt, makeStages, Race } from '../game/race';
import type { Effect } from '../audio/sound';
import { course, has, type Plan } from '../progress';
import { trials } from '../save';
import { newFrame, Track } from '../game/track';
import { TileButton } from '../ui/button';
import { RaceHud } from '../ui/raceHud';
import { Label, PixelText } from '../ui/text';
import { Canister } from '../world/canister';
import { createRush, Pickups, Streaks } from '../world/effects';
import { Gaps } from '../world/gaps';
import { Gate } from '../world/gate';
import { Obstacles } from '../world/obstacles';
import { createPlanet } from '../world/planet';
import { Ribbon } from '../world/ribbon';
import { ShipView, type Eye, type Flyer } from '../world/shipView';
import { Slabs } from '../world/slabs';
import { createSky, createVignette } from '../world/void';
import type { Pass, Screen } from './screen';

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const glide = (a: number, b: number, rate: number, dt: number) => mix(a, b, 1 - Math.exp(-rate * dt));
const deg = Math.PI / 180;

export interface FlightHooks {
  /** Called just before the world changes zone, while the last frame is still intact. */
  sweep(): void;
  /** The player's race is over and the result has had its moment. */
  done(race: Race): void;
  /** side: -1 left to 1 right. */
  sound(e: Effect, side?: number): void;
}

/** A race, seen from behind the player's ship. */
export class FlightScene implements Screen {
  private back = new Scene(); private world = new Scene(); private flat = new Scene();
  private camera = new PerspectiveCamera(CHASE.fov, 1, 0.4, 3000);
  readonly passes: Pass[];
  readonly button = new TileButton('Resume', 60);
  race!: Race;
  private track!: Track;
  private stage = 0;
  private hops = true;
  private over = false;
  paused = false;

  private sky = createSky();
  // Planets hang in fixed directions and never get closer. Order: front, back, side, far.
  private planets = [
    createPlanet({ colors: ZONES.green.front, focus: [0.3, 0.9], spread: 1.7, rimAngle: 80, order: 2, depth: 1, dissolve: { angle: 160, arc: 50, eat: 0.17, band: 9, seed: 12 } }),
    createPlanet({ colors: ZONES.green.back, focus: [-0.5, 0.5], spread: 1.6, rimAngle: 120, order: 1, depth: 1 }),
    createPlanet({ colors: ZONES.green.side, focus: [-0.4, 0.7], spread: 1.7, rimAngle: 100, order: 3, depth: 1 }),
    createPlanet({ colors: ZONES.green.far, focus: [0.5, 0.5], spread: 1.7, rimAngle: 60, order: 2, depth: 1 }),
  ];
  private ribbon = new Ribbon(ZONES.green.edge, ZONES.green.glow);
  private slabs = new Slabs();
  private obstacles = new Obstacles();
  private gaps = new Gaps();
  private gate = new Gate();
  private pickups = new Pickups();
  private canister = new Canister();
  private repair = new Canister('repair');
  private streaks = new Streaks();
  private ship = new ShipView(PLAYER, true);
  private rivals = RIVALS.map((r) => new ShipView(r));
  private ghost = new ShipView(PLAYER);
  private phantom: Flyer = { view: { s: 0, x: 0, vx: 0, y: 0, vy: 0, speed: FLIGHT.baseSpeed }, crash: -1, safe: 0, hits: 1, pace: 1, burning: false };
  private tock = 0;
  private rivalAt = this.rivals.map((r) => r.at);

  private rush = createRush();
  private vignette = createVignette(0.12);
  private hud = new RaceHud();
  private tips = {
    steer: new Label('A and D, or the arrow keys, to steer', 700, '#ffffff', 25),
    nitro: new Label('Nitro loaded. Hold Shift to burn it', 700, '#ffffff', 25),
    first: new Label('No time limit on the first run. Fly it to the end', 700, '#ffffff', 25),
    ghost: new Label('The pale ship is your best run', 700, '#ffffff', 25),
    hop: new Label('Space hops over anything low', 700, '#ffffff', 25),
  };
  /** When each hint appeared; -1 not yet, SEEN when it was shown in an earlier race. */
  private tipAt = { steer: -1, nitro: -1, hop: -1, first: -1, ghost: -1 };
  private dim = quad('uniform float uA; void main(){ gl_FragColor=vec4(.09,.09,.09,uA); }', { uA: { value: 0 } }, 50);
  private pauseTitle = new PixelText('PAUSED', 55);
  private pauseHint = new Label('', 600, '#ffffff', 56);
  private pauseMore = new Label('S opens settings.', 600, '#ffffff', 56);
  private count = -9; private gone: Race['gone'] = null;

  private at = newFrame(); private eyeF = newFrame(); private aimF = newFrame();
  private eye: Eye = { pos: new Vector3(), dir: new Vector3(), facing: this.camera.quaternion, roll: 0 };
  private camX = 0; private rushK = 0; private kick = 0; private pausedFor = 0;
  private upV = new Vector3(); private v3 = new Vector3();

  constructor(private keys: Keyboard, private hooks: FlightHooks) {
    this.vignette.renderOrder = 8; // under the HUD
    this.back.add(this.sky);
    this.world.add(...this.planets.map((p) => p.mesh), this.ribbon.mesh, this.slabs.mesh, this.gaps.mesh, this.gaps.plume, this.obstacles.group, this.gate.mesh, this.pickups.pads, this.pickups.orbs,
      this.canister.ring, this.canister.sprite.quad, this.repair.ring, this.repair.sprite.quad, ...this.rivals.map((r) => r.group), this.ghost.group, this.ship.group, this.streaks.mesh);
    this.flat.add(this.rush.mesh, this.vignette, this.hud.group, ...Object.values(this.tips).map((t) => t.quad),
      this.dim, this.pauseTitle.group, this.pauseHint.quad, this.pauseMore.quad, this.button.quad, this.button.label.quad);
    this.passes = [{ scene: this.back }, { scene: this.world, camera: this.camera }, { scene: this.flat, over: true }];
    this.ghost.haunt();
    this.enter({ mode: 'normal', stages: makeStages(), seed: 1, rules: {} });
  }

  enter({ stages, rules, seed = Math.floor(Math.random() * 1e6) }: Plan) {
    this.ship.dress(PLAYER); this.hops = rules.hops ?? true; this.tock = 0;
    this.track = new Track(seed);
    const alone = rules.trial !== undefined;
    this.race = new Race(seed, this.keys, stages, alone ? [] : RIVALS, rules.endless || alone ? 0 : RACE.countdown, rules);
    if (rules.trial) { const shape = trials[course().id]?.ship; this.ghost.dress(SHIPS.find((s) => s.shape === shape) ?? SHIPS[0]); }
    this.keys.clear();
    this.paused = this.over = false; this.count = -9;
    this.pauseHint.set(`Esc carries on. R starts over. ${has('modes') ? 'M changes mode. ' : ''}T goes to the title.`);
    this.camX = this.rushK = this.kick = 0;
    for (const k of Object.keys(this.tipAt) as (keyof typeof this.tipAt)[]) if (this.tipAt[k] !== -1) this.tipAt[k] = SEEN;
    this.hud.reset();
    for (const s of [this.ship, this.ghost, ...this.rivals]) s.reset();
    this.dress(0);
  }
  pause(on: boolean) {
    if (on === this.paused || this.race.player.finish >= 0) return;
    this.paused = on; this.pausedFor = 0;
    this.keys.clear();
  }
  /** Put on the colours of a stage. */
  private dress(stage: number) {
    this.stage = stage;
    const z = ZONES[this.race.stages[stage].zone];
    [z.front, z.back, z.side, z.far].forEach((c, i) => this.planets[i].setColors(c));
    this.ribbon.setColors(z.edge, z.glow);
    this.obstacles.dress(this.race.stages[stage].zone);
    this.gaps.setColors(z.edge, z.columns[0]);
    this.slabs.setColors(z.columns);
    this.streaks.setColors(...z.streaks);
    this.rush.setColors(...z.streaks);
  }

  update(r: WebGLRenderer, v: View, t: number, dt: number, calm: boolean) {
    const race = this.race, me = race.player, n = me.view;
    if (!this.paused) race.advance(dt); else this.pausedFor += dt;
    const live = this.paused ? 0 : dt, now = race.stageAt(n.s);
    if (now !== this.stage) {
      // Between two stretches of the same zone the world has nothing to change into.
      if (race.stages[now].zone !== race.stages[this.stage].zone) this.hooks.sweep();
      this.hooks.sound('gate'); this.dress(now);
    }
    if (!this.over && me.finish >= 0 && race.clock > me.finish + (race.endless || (race.trial && me.hits <= 0) ? ENDLESS.outro : RACE.outro)) { this.over = true; this.hooks.done(race); }
    this.react(t);

    // --- camera
    const over = (n.speed / me.pace - FLIGHT.baseSpeed) / (FLIGHT.nitroSpeed - FLIGHT.baseSpeed);
    this.rushK = glide(this.rushK, clamp01(over), over > this.rushK ? 7 : 3, live);
    const k = this.rushK, wide = calm ? 0.25 : 1;
    this.kick = glide(this.kick, 0, 5, live);
    this.camX = glide(this.camX, n.x * CHASE.follow, 9, live);
    const at = this.track.at(n.s, this.at), origin = at.pos.clone();
    at.pos.set(0, 0, 0);
    const cam = this.camera, dist = CHASE.distance - k * 1.6 * wide;
    const eye = this.track.at(n.s - dist, this.eyeF, origin), aim = this.track.at(n.s + CHASE.lookAhead, this.aimF, origin);
    const shake = calm || this.paused ? 0 : (k * 0.035 + this.kick * 0.3) * Math.sin(t * 61);
    // Early on the track starts at zero; at() extends it straight back behind the start line.
    cam.position.copy(eye.pos).addScaledVector(eye.up, CHASE.height + n.y * 0.35 - k * 0.7 * wide).addScaledVector(eye.right, this.camX + shake);
    cam.up.copy(this.upV.copy(at.up).multiplyScalar(0.8).add(this.v3.set(0, 0.2, 0)).normalize());
    this.v3.copy(aim.pos).addScaledVector(aim.up, 1.1 + n.y * 0.2).addScaledVector(aim.right, this.camX * 0.9);
    cam.fov = mix(CHASE.fov, CHASE.nitroFov, k * wide);
    cam.aspect = v.width / v.height;
    cam.updateProjectionMatrix();
    cam.lookAt(this.v3);
    cam.updateMatrixWorld();
    const focal = v.height / 2 / Math.tan((cam.fov * deg) / 2);

    // --- sky
    const e = cam.matrixWorld.elements, fx = -e[8], fy = -e[9], fz = -e[10], camRoll = Math.asin(e[1]);
    const base = v.height / 2 / Math.tan((CHASE.fov * deg) / 2), su = this.sky.material.uniforms;
    v.placeFlat(this.sky, v.width / 2, v.height / 2, v.width, v.height);
    su.uCell.value = Math.round(v.u); su.uRoll.value = camRoll;
    su.uLook.value.set(Math.atan2(fx, -fz) * base, Math.asin(fy) * base);
    const stage = race.stages[now], look = ZONES[stage.zone];
    this.planets.forEach((p, i) => {
      const [az, el, rad] = look.sky[i], a = az * deg, b = el * deg, D = 1000;
      const dir = p.mesh.position.set(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b));
      const ahead = dir.x * fx + dir.y * fy + dir.z * fz;
      p.mesh.visible = ahead > 0.2;
      if (!p.mesh.visible) return;
      // Parallel to the screen, so a planet near the edge stays a circle however wide the view gets.
      dir.multiplyScalar(D / ahead).add(cam.position);
      p.mesh.quaternion.copy(cam.quaternion);
      p.mesh.rotateZ(-camRoll);
      p.hang(v, rad, focal / D);
    });

    // --- world. Pickups and obstacles of the next stage stay hidden until its gate.
    const items = race.course.items.slice(race.course.near(n.s - 20), race.course.near(Math.min(stage.to, n.s + 400)));
    this.ribbon.update(this.track, race.stages, n.s, origin, k);
    this.slabs.update(this.track, race.course, n.s, origin);
    this.obstacles.update(this.track, items, stage, n.s, origin, race.clock);
    this.gaps.update(this.track, items, race, n.s, origin);
    const closing = race.closing, late = race.trial && me.hits <= 0, shut = late ? 1 : closing === null ? 0 : clamp01((TRIAL.warn - closing) / TRIAL.warn);
    this.gate.update(this.track, stage.to, n.s, origin, race.stages[now + 1] ? ZONES[race.stages[now + 1].zone].edge : null, shut);
    this.pickups.update(this.track, items, race, n.s, origin, cam.quaternion);
    this.canister.update(r, this.track, items, race, n.s, origin, cam.quaternion, calm ? 0 : t);
    this.repair.update(r, this.track, me.hits < ENDLESS.hits ? items : [], race, n.s, origin, cam.quaternion, calm ? 0 : t);
    this.streaks.update(this.track, n.s, origin, cam.position, k, calm);

    // --- ships
    const E = this.eye, px = Math.max(1, Math.round(STYLE.flightPixel * v.u));
    E.pos.copy(cam.position); E.dir.set(fx, fy, fz); E.roll = camRoll;
    this.ship.update(r, this.track, me, origin, E, px, null, focal, t, live, calm);
    this.rivals.forEach((ship, i) => {
      const q = race.racers[i + 1], ds = q ? q.view.s - n.s : 0;
      ship.group.visible = !!q && !q.away && ds > -7 && ds < COURSE_FAR;
      if (ship.group.visible) ship.update(r, this.track, q, origin, E, px, (CHASE.distance + 0.9) / base, focal, t, live, calm);
    });

    const best = race.trial?.best, g = best ? ghostAt(best, race.clock) : null, away = g ? g.s - n.s : 0;
    this.ghost.group.visible = !!g && away > -7 && away < COURSE_FAR;
    if (g) {
      Object.assign(this.phantom.view, g);
      if (this.ghost.group.visible) this.ghost.update(r, this.track, this.phantom, origin, E, px, (CHASE.distance + 0.9) / base, focal, t, live, calm);
    }

    // --- flat
    this.rush.place(v, calm ? 0 : k);
    v.placeFlat(this.vignette, v.width / 2, v.height / 2, v.width, v.height);
    this.hud.update(v, race, cam, this.rivalAt, live, this.paused, g ? g.s : null);
    this.overlay(v, t, calm);
    return this.paused ? this.button.place(v, 4, 23.2, this.pausedFor, dt) : null;
  }

  /** Turn what happened to the player into something you can see. */
  private react(t: number) {
    const race = this.race, me = race.player, tip = this.tipAt, s = me.now.s;
    // Three plain clicks and a stronger one
    const c = Math.ceil(race.clock), closing = race.closing, tock = closing === null || closing > TRIAL.warn ? 0 : closing > 0 ? 5 - Math.ceil(closing * 2) : 9;
    if (tock !== this.tock) { if (tock) this.hooks.sound(tock === 9 ? 'open' : 'click'); this.tock = tock; }
    if (race.gone && race.gone !== this.gone) { this.gone = race.gone; if (race.gone.id) this.hooks.sound('open'); }
    if (c !== this.count) {
      if (this.count > -9 && race.clock < 0.5 && c > -3) this.hooks.sound(c > 0 ? 'go' : 'click');
      this.count = c;
    }
    for (const e of me.events) {
      if (e === 'near') {
        const i = race.course.items.slice(race.course.near(s - 14), race.course.near(s)).filter((o) => o.h > 0).sort((a, b) => Math.abs(a.x - me.now.x) - Math.abs(b.x - me.now.x))[0];
        this.hooks.sound(e, i ? Math.sign(i.x - me.now.x) : 0);
      } else this.hooks.sound(e);
      if (e === 'orb') this.hud.gotOrb();
      if (e === 'cell') { this.hud.flash = 1; this.kick = 0.2; }
      if (e === 'repair') { this.kick = 0.2; }
      if (e === 'crash' || e === 'out') this.kick = 1;
      if (e === 'ignite') { this.kick = 0.25; if (tip.nitro >= 0) tip.nitro = Math.min(tip.nitro, t - 3); }
    }
    me.events.length = 0;
    if (tip.steer === -1) tip.steer = t + 0.7;
    const say = !race.trial || t < tip.steer + 4.2 ? null : race.trial.best ? 'ghost' : 'first';
    if (say && tip[say] === -1) tip[say] = t;
    const other = Math.max(tip.first, tip.ghost);
    if (other > 0 && t < other + 4.2) return; // one hint at a time
    if (tip.nitro === -1 && me.nitro >= NITRO.minimum) tip.nitro = Math.max(t, tip.steer + 4.2, tip.hop < 0 ? 0 : tip.hop + 4.2); // one hint at a time
    if (this.hops && tip.hop === -1 && t > tip.steer + 5 && (tip.nitro < 0 || t > tip.nitro + 4.2) && race.course.items.some((i) => (i.kind === 'low' || i.kind === 'gap') && i.s > s + 60 && i.s < s + 170)) tip.hop = t;
  }

  private overlay(v: View, t: number, calm: boolean) {
    const u = v.u;
    for (const key of ['steer', 'nitro', 'hop', 'first', 'ghost'] as const) {
      const a = this.tipAt[key] < 0 ? -1 : t - this.tipAt[key], k = clamp01(a / 0.3) * (1 - clamp01((a - 3.6) / 0.4));
      this.tips[key].place(v, v.width / 2, (8.4 - k * 0.4) * u, 0.95 * u, this.paused || this.race.player.finish >= 0 ? 0 : k, true);
    }
    // Paused: the world stays, dimmed. PAUSED on top, then position and score (raceHud.ts), then the ways out.
    const p = this.paused, T = p ? this.pausedFor : 0;
    this.dim.visible = this.pauseTitle.group.visible = this.pauseHint.quad.visible = this.pauseMore.quad.visible = this.button.quad.visible = this.button.label.quad.visible = p;
    if (!p) return;
    v.placeFlat(this.dim, v.width / 2, v.height / 2, v.width, v.height);
    this.dim.material.uniforms.uA.value = 0.72 * clamp01(T / 0.2);
    const big = Math.max(1, Math.min(Math.round(0.62 * u), Math.floor((v.width - 5.5 * u) / 48))); // 48: width of the word
    this.pauseTitle.place(v, Math.round(4 * u), Math.round(3 * u), big, calm ? 9 : T);
    this.pauseMore.place(v, Math.round(4 * u), 27.6 * u, 0.84 * u * Math.min(1, (v.cols - 5) / 25.5), clamp01((T - 0.25) / 0.3));
    this.pauseHint.place(v, Math.round(4 * u), 21.4 * u, 0.84 * u * Math.min(1, (v.cols - 5) / 25.5), clamp01((T - 0.25) / 0.3));
  }
}
const SEEN = -1e9;
/** Rivals further ahead than this are only marks on the progress line. */
const COURSE_FAR = 260;
