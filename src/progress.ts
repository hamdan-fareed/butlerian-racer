import { ELIMINATION, LEVELS, PLAYER, RACE, SHIPS, TRIAL, UNLOCKS, ZONE_ORDER, type Feature, type LevelName, type Ship, type TrialCourse, type ZoneName } from './config';
import type { Stage } from './game/course';
import { endlessStages, gateStages, makeStages, trialStages, type Race, type Rules } from './game/race';
import { save, setTrial, store, trials, type Mode } from './save';

/** Something that has just opened. */
export interface Moment { title: string; line: string; zone?: ZoneName; ship?: Ship; feature?: Feature }

export const has = (f: Feature) => save.all || UNLOCKS.some((u) => u.feature === f && save.races >= u.after);
export const zoneOpen = (z: ZoneName) => z === 'green' || save.all || UNLOCKS.some((u) => u.zone === z && save.races >= u.after);
export const zones = () => ZONE_ORDER.filter(zoneOpen);
export const shipOpen = (s: Ship) => save.all || save.ships.includes(s.shape);
export const modeOpen = (m: Mode) => m === 'easy' || has(m === 'endless' ? 'modes' : m === 'trial' || m === 'elimination' ? m : 'levels');
/** Time Trial courses whose zones have all opened. */
export const courses = () => TRIAL.courses.filter((c) => c.zones.every(zoneOpen));
export const course = (): TrialCourse => courses().find((c) => c.id === save.course) ?? TRIAL.courses[0];
/** Elimination flies at the level last raced. */
export const level = (): LevelName => (modeOpen(save.level) ? save.level : 'easy');
export const modeName = (m: Mode) => m === 'endless' ? 'Endless' : m === 'trial' ? `Time Trial, ${course().name}` : m === 'elimination' ? `Elimination, ${LEVELS[level()].name}` : `Race, ${LEVELS[m].name}`;

/** Fly another ship from now on. */
export function useShip(s: Ship) {
  Object.assign(PLAYER, { shape: s.shape, hull: s.hull, outline: s.outline, trail: s.trail });
  if (save.ship !== s.shape) { save.ship = s.shape; store(); }
}

/** A race to come. A seed only where the course has to be the same every time. */
export interface Plan { mode: Mode; stages: Stage[]; seed?: number; rules: Rules }
/** Decide where the next race goes. */
export function planRace(random = Math.random): Plan {
  const mode = modeOpen(save.mode) ? save.mode : 'easy', pool = zones(), hops = has('hops');
  if (mode === 'endless') return { mode, stages: endlessStages(pool), rules: { endless: true, hops } };
  if (mode === 'trial') { const c = course(); return { mode, stages: trialStages(c), seed: c.seed, rules: { trial: trials[c.id] ?? null } }; }
  if (mode === 'elimination') {
    const five = pickZones(pool, random), rest = pool.filter((z) => !five.includes(z)), own = has('pick') && save.zones.length === 3;
    // Two more: others if there are any, else back to the first of these.
    while (!own && five.length < ELIMINATION.gates && rest.length) five.push(...rest.splice(Math.floor(random() * rest.length), 1));
    five.sort((a, b) => ZONE_ORDER.indexOf(a) - ZONE_ORDER.indexOf(b));
    for (let i = 0; five.length < ELIMINATION.gates; i++) five.push(five[i]);
    return { mode, stages: gateStages(five, ELIMINATION.gateLength, level()), rules: { level: level(), elimination: true, hops } };
  }
  // The very first race is a short one through the gentler zones, unless the player has already chosen.
  if (save.races === 0 && !save.all && mode === 'easy' && save.zones.length !== 3) return { mode, stages: makeStages(mode, ['green', 'blue', 'pink'], RACE.firstLength), rules: { level: mode, hops } };
  return { mode, stages: makeStages(mode, pickZones(pool, random)), rules: { level: mode, hops } };
}
function pickZones(pool: ZoneName[], random: () => number) {
  let pick: ZoneName[];
  if (has('pick') && save.zones.length === 3) pick = [...save.zones];
  else if (pool.length < 3) pick = [pool[0], pool[1] ?? pool[0], pool[0]]; // not enough yet: one comes twice, laid out differently
  else {
    const left = [...pool], fresh = save.fresh && pool.includes(save.fresh) ? save.fresh : null;
    pick = fresh ? left.splice(left.indexOf(fresh), 1) : [];
    while (pick.length < 3) pick.push(...left.splice(Math.floor(random() * left.length), 1));
    pick.sort((a, b) => ZONE_ORDER.indexOf(a) - ZONE_ORDER.indexOf(b));
  }
  return pick;
}

/** Count a finished race and return what it opened. */
export function finishRace(race: Race, mode: Mode): Moment[] {
  const me = race.player, place = race.place(me), won = !race.endless && !race.trial && place === 1, out: Moment[] = [];
  // An early goodbye in Time Trial is a restart, not a race.
  if (race.trial && race.gates < 3) return out;
  save.races++;
  if (save.fresh && race.stages.some((s) => s.zone === save.fresh && s.from < me.now.s)) save.fresh = null;
  for (const u of UNLOCKS) if (u.after === save.races) {
    if (u.zone) save.fresh = u.zone;
    if (!save.all) out.push({ title: u.title, line: u.line, zone: u.zone, feature: u.feature });
  }
  // For the ships a race only counts when it was flown to the end.
  const whole = !race.endless && !race.trial && (!race.elimination || won);
  const result = { won, crashes: me.crashes, orbs: me.orbs, level: whole ? race.level : null, metres: race.endless ? me.now.s : 0 };
  for (const s of SHIPS) if (!save.ships.includes(s.shape) && s.done?.(result)) {
    save.ships.push(s.shape);
    if (!save.all) out.push({ title: s.name, line: s.line, ship: s });
  }
  if (mode !== 'endless' && mode !== 'trial') {
    const score = me.score(race.length), old = save.bests[mode];
    if (!old || place < old.place || (place === old.place && score > old.score)) save.bests[mode] = { place, score };
  }
  store();
  return out;
}

/** What the very next race will open, in a few words, or nothing. */
export function comingUp() {
  if (save.all) return '';
  const names = UNLOCKS.filter((u) => u.after === save.races + 1).map((u) => u.title.toLowerCase()
    .replace(/^(\w+) zone$/, 'the $1 zone').replace(/^ships$/, 'the other ships').replace(/^levels$/, 'the harder levels').replace(/^hop$/, 'hopping').replace(/^endless$/, 'Endless').replace(/^time trial$/, 'Time Trial').replace(/^elimination$/, 'Elimination').replace(/^your own three$/, 'a choice of zones'));
  return names.length ? `One more race opens ${names.join(' and ')}.` : '';
}

/** After a Time Trial run: what the best was before, and whether this one replaces it. Only a finished run does. */
export function finishTrial(race: Race) {
  const c = course(), before = trials[c.id] ?? null, done = race.gates === race.stages.length;
  if (done) setTrial(c.id, { times: race.trial!.times.map((t) => Math.round(t * 1000) / 1000), path: race.trial!.path, ship: PLAYER.shape });
  return { before, done };
}
