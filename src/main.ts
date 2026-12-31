import '@fontsource/jersey-10/latin-400.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-800.css';
import { ColorManagement, LinearSRGBColorSpace, WebGLRenderer, WebGLRenderTarget } from 'three';
import { SHIPS, TRANSITION } from './config';
import { Nasheeds } from './audio/nasheeds';
import { Sound, type Effect } from './audio/sound';
import { shared } from './gfx/common';
import { TransitionPass } from './gfx/transition';
import { View } from './gfx/view';
import { Keyboard } from './input';
import { finishRace, has, planRace, shipOpen, useShip, type Moment } from './progress';
import { Governor, pixelRatio } from './quality';
import { save, setLevel } from './save';
import type { Rect, Screen } from './scenes/screen';

// Shaders write the palette's sRGB values directly.
ColorManagement.enabled = false;

async function start() {
  await Promise.all([
    document.fonts.load('32px "Jersey 10"'), document.fonts.load('600 32px Nunito'), document.fonts.load('800 32px Nunito'),
  ]);
  const [{ TitleScene }, { FlightScene }, { ResultsScene }, { ChooseScene }, { ShipsScene }, { SettingsScene }, { PickerScene }, { OpeningScene }] = await Promise.all([import('./scenes/title'), import('./scenes/flight'), import('./scenes/results'), import('./scenes/choose'), import('./scenes/ships'), import('./scenes/settings'), import('./scenes/picker'), import('./scenes/opening')]);

  const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
  const hit = document.querySelector<HTMLButtonElement>('#play')!;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.autoClear = false;

  const view = new View(), pass = new TransitionPass(), keys = new Keyboard();
  // Browsers only allow sound after a key or a click.
  let sound: Sound | null = null, audio: AudioContext | null = null, front = true;
  const nasheeds = new Nasheeds();
  const loudness = () => sound?.volume(save.mute ? 0 : save.volume / 100);
  const play = (e: Effect, side = 0) => { if (audio?.state === 'running') sound?.play(e, side); };
  function wake() {
    if (!audio) try {
      audio = new AudioContext({ latencyHint: 'interactive' });
      sound = new Sound(audio); sound.fit(save.ship); sound.loud = (s) => nasheeds.quiet(s);
      loudness();
    } catch { return; /* no sound here: carry on without */ }
    if (audio.state !== 'running' && front) audio.resume().catch(() => {});
  }
  for (const e of ['pointerdown', 'keydown'] as const) addEventListener(e, wake, true);
  const away = (gone: boolean) => { front = !gone; if (audio) (gone ? audio.suspend() : audio.resume()).catch(() => {}); };

  const reduced = matchMedia('(prefers-reduced-motion: reduce)'), calm = () => save.calm ?? reduced.matches;
  const mine = SHIPS.find((s) => s.shape === save.ship)!;
  if (shipOpen(mine)) useShip(mine);
  const title = new TitleScene(view, () => go(choose), () => go(ships), () => go(settings)), ships = new ShipsScene(view), picker = new PickerScene(view), opening = new OpeningScene(view);
  const settings = new SettingsScene(view, nasheeds, () => reduced.matches), choose = new ChooseScene(view), results = new ResultsScene(view);
  let mode = save.mode;
  /** Write down a finished race. Returns what it opened. */
  function conclude(): Moment[] {
    const moments = finishRace(flight.race, mode);
    results.enter(flight.race, mode);
    return moments;
  }
  const announce = (m: Moment[], then: Screen) => { if (m.length) { opening.enter(m); opening.done = () => go(then, true); go(opening, true); } else go(then, true); };
  opening.shown = () => play('open');
  const flight = new FlightScene(keys, { sweep, sound: play, done: () => announce(conclude(), results) });
  const governor = new Governor();
  let chosen = save.quality;
  settings.changed = () => { loudness(); if (chosen !== save.quality) { chosen = save.quality; governor.reset(); } resize(); };
  /** Settings lead back to wherever they were opened, a paused race included. */
  let back: Screen = title;
  // Only used while the tile transition runs. Otherwise frames go straight to the screen, which is far cheaper.
  const frame = new WebGLRenderTarget(1, 1, { depthBuffer: true });
  const old = new WebGLRenderTarget(1, 1, { depthBuffer: true });

  function resize() {
    const dpr = pixelRatio(save.quality) * governor.scale;
    view.resize(innerWidth, innerHeight, dpr);
    renderer.setPixelRatio(1);
    renderer.setSize(view.width, view.height, false);
    frame.setSize(view.width, view.height);
    old.setSize(view.width, view.height);
    shared.uDpr.value = dpr;
  }

  title.enter();
  let screen: Screen = title;
  /** True while only the world is being swept and the race display stays put. */
  let within = false;
  let clock = 0, entered = 0, wipe = 1, last = performance.now();

  /** Invisible buttons over whatever else can be clicked. */
  const spots: HTMLButtonElement[] = [];
  const lay = (b: HTMLElement, r: Rect) => Object.assign(b.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });

  function draw(dt: number) {
    clock += dt;
    if (wipe < 1) wipe = Math.min(1, wipe + dt / TRANSITION.seconds);
    shared.uTime.value = clock;
    const rect = screen.update(renderer, view, clock - entered, dt, calm());
    sound?.follow(flight.race, screen === flight && !flight.paused);
    nasheeds.update(dt, !!audio && front);
    hit.hidden = !rect;
    if (rect) lay(hit, rect);
    if (hit.textContent !== screen.button.label.words) hit.textContent = screen.button.label.words;
    const links = screen.links ?? [];
    links.forEach((l, i) => {
      if (!spots[i]) {
        spots[i] = document.createElement('button');
        spots[i].className = 'spot';
        spots[i].addEventListener('click', () => { play('tick'); screen.links?.[i]?.act(); spots[i].blur(); });
        document.body.append(spots[i]);
      }
      if (spots[i].textContent !== l.text) spots[i].textContent = l.text;
      lay(spots[i], l.rect);
    });
    spots.forEach((s, i) => (s.hidden = i >= links.length));
    if (wipe >= 1) return paint(null);
    paint(frame, within ? false : undefined);
    pass.render(renderer, view, frame.texture, old.texture, wipe, calm());
    if (within) paint(null, true, false);
  }
  /** Draw the layers of the current screen: all of them, or only those with this `over`. */
  function paint(to: WebGLRenderTarget | null, over?: boolean, clear = true) {
    renderer.setRenderTarget(to);
    if (clear) renderer.clear();
    for (const p of screen.passes) if (over === undefined || !!p.over === over) renderer.render(p.scene, p.camera ?? view.flat);
    renderer.setRenderTarget(null);
  }

  /** Sweep the tiles over the world only, for a change of zone mid-race. */
  function sweep() {
    if (wipe < 1) return;
    paint(old, false);
    within = true; wipe = 0;
  }
  /** Sweep the tiles over the current screen and uncover another one. */
  function go(to: Screen, now = false) {
    if (wipe < 1 && !now) return;
    paint(old); // keep a picture of the screen we are leaving
    within = false;
    screen.button.hovered = false;
    governor.pause();
    const resume = to === flight && screen === settings;
    if (to === settings) { back = screen; settings.enter(); }
    screen = to;
    if (to === flight && !resume) { const p = planRace(); mode = p.mode; setLevel(mode); flight.enter(p); sound?.fit(save.ship); }
    if (to === title) title.enter();
    if (to === choose) choose.enter();
    if (to === ships) ships.enter();
    if (to === picker) picker.enter();
    keys.active = to === flight;
    entered = clock; wipe = 0;
  }
  function press() {
    play('tick');
    if (screen === opening) return opening.key();
    if (screen === settings) return go(back);
    if (screen !== flight) go(flight);
    else { flight.pause(false); hit.blur(); }
  }
  hit.addEventListener('click', press);
  keys.onKey = (code) => {
    // Enter works even when the button is not focused.
    if (code === 'Enter' && document.activeElement !== hit && !hit.hidden) press();
    if (screen === opening) { if (code !== 'Enter') opening.key(); return; }
    if (screen !== flight) {
      if (screen === settings) { settings.key(code); play('tick'); if (code === 'Escape' || code === 'KeyS') go(back); return; }
      screen.key?.(code);
      if (screen !== title && /^Arrow|^Key[ADZ]$|^Space$/.test(code)) play('tick');
      if (code === 'KeyS') return go(settings);
      if (code === 'KeyC' && screen !== ships && has('ships')) return go(ships);
      if (code === 'KeyZ' && screen === choose && has('pick')) return go(picker);
      if (code === 'Escape' && screen === picker) return go(choose);
      if (code === 'KeyM' && screen !== choose && has('modes')) go(choose);
      if (screen !== title && (code === 'KeyT' || code === 'Escape')) go(title);
      return;
    }
    // Alone against the clock, one key starts over at any moment.
    if (code === 'KeyR' && flight.race.trial && flight.race.player.finish < 0) return go(flight, true);
    // A finished run restarts at once, without waiting for the results.
    if ((code === 'Enter' || (code === 'KeyR' && flight.race.trial)) && (flight.race.endless || flight.race.trial) && flight.race.player.finish >= 0) { if (wipe >= 1) announce(conclude(), flight); return; }
    if (code === 'Escape') flight.pause(!flight.paused);
    if (code === 'KeyT' && flight.paused) go(title);
    if (code === 'KeyR' && flight.paused) go(flight);
    if (code === 'KeyM' && flight.paused && has('modes')) go(choose);
    if (code === 'KeyS' && flight.paused) go(settings);
  };
  addEventListener('blur', () => { away(true); if (screen === flight) flight.pause(true); });
  addEventListener('focus', () => away(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden) away(true); if (document.hidden && screen === flight) flight.pause(true); });
  for (const [on, off] of [['pointerenter', 'pointerleave'], ['focus', 'blur']] as const) {
    hit.addEventListener(on, () => { if (on !== 'focus' || hit.matches(':focus-visible')) screen.button.hovered = true; });
    hit.addEventListener(off, () => (screen.button.hovered = false));
  }

  let manual = false;
  function loop(now: number) {
    const ms = now - last, dt = Math.min(0.1, ms / 1000);
    last = now;
    if (!front || document.hidden || manual) governor.pause();
    else if (governor.frame(ms)) resize();
    if (!manual) draw(dt);
    requestAnimationFrame(loop);
  }
  // Resizing wipes the canvas, so redraw in the same moment to avoid a flash.
  addEventListener('resize', () => { governor.pause(); resize(); draw(0); });
  resize();
  requestAnimationFrame(loop);

  // Prepare every screen's shaders while the title is up, so none of them starts with a stutter.
  (async () => {
    for (const s of [flight, choose, results, ships, opening, settings, picker] as Screen[])
      for (const p of s.passes) {
        await renderer.compileAsync(p.scene, p.camera ?? view.flat);
        // Drawn once out of sight, a layer has its textures and shapes on the graphics chip too.
        await new Promise(requestAnimationFrame);
        if (wipe < 1 || screen === s) continue;
        renderer.setRenderTarget(frame); renderer.render(p.scene, p.camera ?? view.flat); renderer.setRenderTarget(null);
      }
  })().catch(() => { /* they get prepared on first use instead */ });

  // Development only: step time by hand so screenshots are repeatable.
  if (import.meta.env.DEV)
    Object.assign(window, {
      dev: {
        step: (s: number, each?: () => void) => { manual = true; for (let i = 0; i < Math.round(s * 60); i++) { each?.(); draw(1 / 60); } },
        run: () => (manual = false), go, title, choose, flight, results, ships, settings, picker, opening, save, finishRace, Sound, play, keys, screen: () => screen, renderer, view, governor,
      },
    });
}

start().catch((e) => {
  console.error(e);
  const p = document.createElement('p');
  p.id = 'error';
  p.textContent = 'This game needs WebGL2. Try the latest Safari, Chrome or Edge.';
  document.body.append(p);
});
