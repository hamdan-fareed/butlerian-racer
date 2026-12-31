import type { Shape } from '../config';
import { FLIGHT } from '../config';
import type { Race } from '../game/race';
import type { RacerEvent } from '../game/racer';

/** Each ship's engine: pitch of the hum, second voice against the first, brightness, loudness. */
const ENGINES: Record<Shape, { level: number; pitch: number; second: number; wave: OscillatorType; cut: number }> = {
  meridian: { level: 0.12, pitch: 52, second: 1.012, wave: 'sawtooth', cut: 420 },
  lance: { level: 0.115, pitch: 66, second: 1.006, wave: 'sawtooth', cut: 560 },
  anvil: { level: 0.066, pitch: 41, second: 1.021, wave: 'square', cut: 300 },
  gnomon: { level: 0.1, pitch: 46, second: 1.034, wave: 'triangle', cut: 700 },
  trestle: { level: 0.115, pitch: 57, second: 1.045, wave: 'sawtooth', cut: 380 },
  annulus: { level: 0.066, pitch: 72, second: 1.017, wave: 'square', cut: 340 },
};
export type Effect = RacerEvent | 'click' | 'go' | 'tick' | 'gate' | 'open' | 'pass';
/** How loud each sound is, set by measuring them against the engine hum. */
const MIX: Record<Effect, number> = { orb: 5.5, cell: 4, repair: 2.7, ignite: 1.5, pad: 5, hop: 5, near: 1.7, pass: 2.6, gate: 4.5, crash: 1.3, out: 1.3, back: 1, open: 1.3, click: 3.4, go: 1.7, tick: 8 };
/** Most one-shot sounds at once, and how close together the same one may come. */
const MOST = 14, APART: Partial<Record<Effect, number>> = { orb: 0.04, near: 0.12, tick: 0.03, pass: 0.08, crash: 0.3 };

interface Shot { f: [number, number]; q?: number; type?: BiquadFilterType; wave?: OscillatorType; gain: number; attack?: number; length: number; after?: number; pan?: number }

/** Every sound in the game, made on the spot from noise and plain waves. Machines, air and static; never a tune. */
export class Sound {
  readonly out: GainNode;
  private noise: AudioBuffer;
  private engine; private wind; private roar; private low;
  private rivals: { osc: OscillatorNode; gain: GainNode; pan: StereoPannerNode; side: number }[] = [];
  private active = 0; private mix = 1;
  private heard = new Map<Effect, number>();
  private shape: Shape = 'meridian';
  /** Called when something loud happens, so that nasheeds can step back. */
  loud: (seconds: number) => void = () => {};

  /** Works on a live context, or on an offline one when it is being tested. */
  constructor(private ctx: BaseAudioContext) {
    const c = ctx, squash = c.createDynamicsCompressor();
    squash.threshold.value = -14; squash.ratio.value = 5; squash.attack.value = 0.004; squash.release.value = 0.16;
    this.out = c.createGain(); this.out.gain.value = 0;
    squash.connect(this.out).connect(c.destination);
    this.bus = squash;
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const hum = c.createGain(), filter = c.createBiquadFilter();
    hum.gain.value = 0; filter.type = 'lowpass'; filter.Q.value = 1.2;
    const a = c.createOscillator(), b = c.createOscillator();
    a.connect(filter); b.connect(filter); filter.connect(hum).connect(squash); a.start(); b.start();
    this.engine = { a, b, filter, gain: hum };
    this.wind = this.air('bandpass', 700, 0.6);
    this.roar = this.air('bandpass', 420, 0.5);
    this.low = this.air('lowpass', 130, 0.7);
    this.fit(this.shape);
  }
  private bus: AudioNode;
  /** Air that never stops, only gets louder and quieter. */
  private air(type: BiquadFilterType, f: number, q: number) {
    const src = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
    src.buffer = this.noise; src.loop = true; filter.type = type; filter.frequency.value = f; filter.Q.value = q; gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.bus); src.start(0, Math.random());
    return { filter, gain };
  }
  volume(k: number) { this.out.gain.setTargetAtTime(k * k * 0.9, this.ctx.currentTime, 0.02); }
  /** Put another ship's engine in. */
  fit(shape: Shape) { this.shape = shape; this.engine.a.type = this.engine.b.type = ENGINES[shape].wave; }

  private shot({ f, q = 1, type = 'bandpass', wave, gain, attack = 0.004, length, after = 0, pan = 0 }: Shot) {
    const c = this.ctx, t = c.currentTime + after, g = c.createGain(), p = c.createStereoPanner();
    let src: OscillatorNode | AudioBufferSourceNode;
    if (wave) {
      const o = (src = c.createOscillator());
      o.type = wave; o.frequency.setValueAtTime(f[0], t); o.frequency.exponentialRampToValueAtTime(f[1], t + length);
      o.connect(g); o.start(t);
    } else {
      const n = (src = c.createBufferSource()), b = c.createBiquadFilter();
      n.buffer = this.noise; n.loop = true; b.type = type; b.Q.value = q;
      b.frequency.setValueAtTime(f[0], t); b.frequency.exponentialRampToValueAtTime(f[1], t + length);
      n.connect(b).connect(g); n.start(t, Math.random() * 1.5);
    }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain * this.mix, t + attack); g.gain.exponentialRampToValueAtTime(gain * this.mix * 0.006, t + length); g.gain.linearRampToValueAtTime(0, t + length + 0.012);
    p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p).connect(this.bus);
    src.stop(t + length + 0.03);
    this.active++;
    src.onended = () => { this.active--; p.disconnect(); };
  }
  /** Loose bits falling: a handful of tiny clicks at uneven moments. */
  private scatter(count: number, seconds: number, f: [number, number], gain: number, after = 0, wide = 0.8) {
    for (let i = 0; i < count; i++) {
      const at = Math.random() ** 1.6, pitch = f[0] * (f[1] / f[0]) ** Math.random();
      this.shot({ f: [pitch, pitch * 0.7], q: 5, gain: gain * (1 - at * 0.8), attack: 0.001, length: 0.015 + Math.random() * 0.03, after: after + at * seconds, pan: (Math.random() * 2 - 1) * wide });
    }
  }

  /** side: -1 left to 1 right, where that means something. */
  play(e: Effect, side = 0) {
    const now = this.ctx.currentTime, big = e === 'crash' || e === 'out' || e === 'ignite' || e === 'go';
    if (now - (this.heard.get(e) ?? -9) < (APART[e] ?? 0) || (this.active >= MOST && !big)) return;
    this.heard.set(e, now); this.mix = MIX[e];
    const j = 0.94 + Math.random() * 0.12; // never twice at the same pitch, so a row of orbs is not a melody
    if (big) this.loud(e === 'ignite' ? 1.2 : 0.9);
    switch (e) {
      case 'orb': this.shot({ wave: 'square', f: [980 * j, 1250 * j], gain: 0.05, attack: 0.002, length: 0.055 }); break;
      case 'cell':
        this.shot({ wave: 'square', f: [180 * j, 620 * j], gain: 0.09, length: 0.16 });
        this.shot({ f: [900, 4200], q: 2, gain: 0.32, length: 0.24 }); break;
      case 'repair':
        this.scatter(9, 0.22, [900, 2600], 0.4, 0, 0.3);
        this.shot({ wave: 'triangle', f: [150, 300], gain: 0.2, length: 0.26 }); break;
      case 'ignite':
        this.shot({ wave: 'sine', f: [150, 42], gain: 0.7, attack: 0.003, length: 0.38 });
        this.shot({ f: [2600, 300], q: 0.6, gain: 0.8, attack: 0.006, length: 0.5 }); break;
      case 'pad':
        this.shot({ f: [260, 3400], q: 1.6, gain: 0.55, attack: 0.05, length: 0.5 });
        this.shot({ wave: 'sawtooth', f: [70, 260], gain: 0.13, attack: 0.03, length: 0.42 }); break;
      case 'hop': this.shot({ f: [900 * j, 260], q: 0.8, gain: 0.26, attack: 0.012, length: 0.2 }); break;
      case 'near': this.shot({ type: 'highpass', f: [2200 * j, 5200], q: 0.7, gain: 0.2, attack: 0.025, length: 0.15, pan: side * 0.8 }); break;
      case 'pass': this.shot({ f: [1500 * j, 340], q: 0.9, gain: 0.55, attack: 0.09, length: 0.48, pan: side }); break;
      case 'gate': this.scatter(26, 0.62, [500, 3000], 0.55); this.shot({ f: [500, 1400], q: 0.8, gain: 0.16, attack: 0.1, length: 0.55 }); break;
      case 'crash': case 'out':
        this.shot({ wave: 'sine', f: [120, 34], gain: 0.9, attack: 0.002, length: 0.42 });
        this.shot({ type: 'lowpass', f: [3800, 240], q: 0.8, gain: 0.95, attack: 0.002, length: 0.4 });
        this.shot({ wave: 'square', f: [92 * j, 47], gain: 0.2, attack: 0.002, length: 0.17 });
        this.scatter(e === 'out' ? 34 : 24, e === 'out' ? 1.4 : 0.95, [700, 5200], 0.5, 0.08); break;
      case 'open': this.scatter(20, 0.5, [300, 1800], 0.45); this.shot({ wave: 'sine', f: [90, 48], gain: 0.5, attack: 0.01, length: 0.5, after: 0.12 }); break;
      case 'click': this.shot({ f: [1500, 900], q: 3, gain: 0.8, attack: 0.001, length: 0.05 }); this.shot({ wave: 'sine', f: [210, 120], gain: 0.3, attack: 0.001, length: 0.07 }); break;
      case 'go': this.shot({ f: [1500, 500], q: 1.4, gain: 1, attack: 0.001, length: 0.2 }); this.shot({ wave: 'sine', f: [210, 60], gain: 0.75, attack: 0.001, length: 0.28 }); break;
      case 'tick': this.shot({ f: [2300 * j, 1600], q: 4, gain: 0.32, attack: 0.001, length: 0.03 }); break;
    }
  }

  /** Follow the race. live: false when paused or on another screen. */
  follow(race: Race | null, live: boolean) {
    const t = this.ctx.currentTime, to = (p: AudioParam, v: number, k = 0.06) => p.setTargetAtTime(v, t, k);
    const me = race?.player;
    if (!race || !me || !live) {
      for (const g of [this.engine.gain, this.wind.gain, this.roar.gain, this.low.gain, ...this.rivals.map((r) => r.gain)]) to(g.gain, 0, 0.04);
      return;
    }
    const E = ENGINES[this.shape], speed = me.view.speed / FLIGHT.baseSpeed, whole = me.crash < 0 && me.hits > 0 ? 1 : 0.12, wait = race.clock < 0 ? 0.55 : 1;
    const pitch = E.pitch * (race.clock < 0 ? 0.62 : 0.4 + 0.6 * speed) * (1 + me.view.y * 0.02);
    to(this.engine.a.frequency, pitch); to(this.engine.b.frequency, pitch * E.second * 2);
    to(this.engine.filter.frequency, E.cut * (0.5 + speed * 0.7));
    to(this.engine.gain.gain, E.level * whole * wait);
    to(this.wind.filter.frequency, 350 + 450 * speed); to(this.wind.gain.gain, race.clock < 0 ? 0 : 0.05 * speed * speed * whole);
    const burn = me.burning && me.crash < 0 ? 1 : 0;
    to(this.roar.gain.gain, burn * 0.8, burn ? 0.05 : 0.14); to(this.roar.filter.frequency, 380 + 260 * speed);
    to(this.low.gain.gain, burn * 1.4, burn ? 0.05 : 0.18);
    this.others(race, to);
  }
  /** Rivals: the nearest three can be heard, from the side they are on, with a rush of air as they go by. */
  private others(race: Race, to: (p: AudioParam, v: number, k?: number) => void) {
    const me = race.player, c = this.ctx;
    const near = race.racers.slice(1).map((r, i) => ({ r, i, ds: r.view.s - me.view.s }));
    while (this.rivals.length < near.length) {
      const osc = c.createOscillator(), f = c.createBiquadFilter(), gain = c.createGain(), pan = c.createStereoPanner();
      osc.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 260 + this.rivals.length * 55; f.Q.value = 1.1; gain.gain.value = 0;
      osc.connect(f).connect(gain).connect(pan).connect(this.bus); osc.start();
      this.rivals.push({ osc, gain, pan, side: 0 });
    }
    const first = [...near].sort((a, b) => Math.abs(a.ds) - Math.abs(b.ds)).slice(0, 3);
    for (const n of near) {
      const v = this.rivals[n.i], far = Math.abs(n.ds), on = !n.r.away && n.r.crash < 0 && far < 45 && first.includes(n), side = Math.max(-1, Math.min(1, (n.r.view.x - me.view.x) / 5));
      to(v.gain.gain, on ? 0.3 / (1 + (far / 7) ** 2) : 0, 0.08);
      to(v.pan.pan, side, 0.05);
      // Drops in pitch as it goes from coming to going.
      const closing = (me.view.speed - n.r.view.speed) * Math.sign(n.ds);
      to(v.osc.frequency, (84 + n.i * 9) * (0.4 + (0.6 * n.r.view.speed) / FLIGHT.baseSpeed) * (1 + Math.max(-0.2, Math.min(0.2, closing / 160))));
      const now = n.r.away || far > 12 || race.clock < 0.5 ? 0 : Math.sign(n.ds);
      if (now && v.side && now !== v.side && Math.abs(me.view.speed - n.r.view.speed) > 3) this.play('pass', side);
      v.side = now;
    }
  }
}
