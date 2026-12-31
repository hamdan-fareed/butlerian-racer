import { PLAYER, RIVALS, SHIPS, UNLOCKS, ZONE_ORDER, type ZoneName } from '../src/config';
import { ghostAt, Race } from '../src/game/race';
import { comingUp, courses, finishRace, finishTrial, has, modeName, modeOpen, planRace, shipOpen, useShip, zones } from '../src/progress';
import { restore, restoreTrials, save, setTrial, trials } from '../src/save';

let bad = 0;
const check = (ok: boolean, what: string) => { if (!ok) { bad++; console.log('FAIL', what); } };
const idle = { moveX: 0, nitro: false, takeHop: () => false };
/** A race that is over: the player came in at a place, with these crashes and orbs. */
function over(place: number, crashes = 3, orbs = 40, endless = 0) {
  const p = planRace(), race = new Race(1, idle, p.stages, RIVALS, 0, p.rules);
  race.racers.forEach((r, i) => { r.finish = i === 0 ? 100 : i < place ? 90 + i : 110 + i; });
  Object.assign(race.player, { crashes, orbs });
  if (endless) race.player.now.s = endless; else race.player.now.s = race.player.view.s = race.length;
  check(race.place(race.player) === place || race.endless, `set up as ${race.place(race.player)}, not ${place}`);
  return finishRace(race, p.mode);
}

// From the first launch to everything open
const opened: string[] = [], seen: ZoneName[] = [];
check(zones().join() === 'green' && !has('ships') && !has('modes') && comingUp().includes('ships'), 'a new player sees too much');
save.mode = 'insane';
check(planRace().mode === 'easy', 'the first race must be easy'); save.mode = 'easy';
check(planRace().stages[2].to === 3600 && !planRace().rules.hops, 'the first race is short, without hops');
for (let n = 1; n <= 15; n++) {
  const p = planRace(), names = p.stages.map((s) => s.zone), fresh = save.fresh;
  check(names.length === 3 && names.every((z) => zones().includes(z)), `race ${n} goes somewhere closed`);
  check(!fresh || names.includes(fresh), `race ${n} skips the zone that just opened`);
  check(zones().length < 3 || new Set(names).size === 3, `race ${n} repeats a zone`);
  check(names.every((z, i) => !i || zones().length < 3 || ZONE_ORDER.indexOf(z) > ZONE_ORDER.indexOf(names[i - 1])), `race ${n} is out of order`);
  names.forEach((z) => seen.includes(z) || seen.push(z));
  const told = comingUp(), got = over(5), due = UNLOCKS.filter((u) => u.after === n);
  check(got.length === due.length && !!told === due.length > 0, `after race ${n}: ${got.map((m) => m.title)}`);
  got.forEach((m) => opened.push(`${n} ${m.title}`));
}
check(opened.length === UNLOCKS.length && zones().length === 6, 'something never opened');
for (const l of ['normal', 'hard', 'insane', 'endless', 'trial', 'elimination'] as const) check(modeOpen(l), `${l} is still closed`);

// Ships, by what was done
const ship = (n: string) => SHIPS.find((s) => s.shape === n)!;
check(save.ships.join() === 'meridian', 'a ship for nothing');
check(over(1).some((m) => m.ship?.shape === 'lance') && shipOpen(ship('lance')), 'winning opens Lance');
check(over(4, 0).some((m) => m.ship?.shape === 'anvil'), 'no crash opens Anvil');
check(over(6, 9, 120).some((m) => m.ship?.shape === 'gnomon'), '120 orbs open Jara');
save.mode = 'endless';
check(!over(1, 0, 500, 7999).length && !shipOpen(ship('trestle')), 'too short a run');
check(over(1, 3, 0, 8000).some((m) => m.ship?.shape === 'trestle'), '8000 m open Trestle');
save.mode = 'hard';
check(over(1).some((m) => m.ship?.shape === 'annulus') && !over(1).length, 'winning on Hard opens Silah, once');
check(save.bests.hard?.place === 1 && save.bests.easy?.place === 1, 'best results are kept');
useShip(ship('anvil')); check(PLAYER.shape === 'anvil' && save.ship === 'anvil' && PLAYER.name === 'You', 'changing ship');

// Three zones of your own
save.zones = ['blue', 'crimson', 'void']; check(planRace().stages.map((s) => s.zone).join() === 'blue,crimson,void', 'own zones are ignored');

// Elimination: five gates at the level last raced, in zones that are open
save.mode = 'elimination'; save.level = 'hard';
for (const own of [[], ['blue', 'crimson', 'void']] as ZoneName[][]) for (let i = 0; i < 20; i++) {
  save.zones = own;
  const p = planRace(), z = p.stages.map((s) => s.zone);
  check(z.length === 5 && p.rules.level === 'hard' && !!p.rules.elimination && z.every((q, k) => q !== z[k - 1] && (!own.length || own.includes(q))), `elimination goes ${z}`);
}
{
  const p = planRace(), race = new Race(1, idle, p.stages, RIVALS, 0, p.rules);
  race.racers.forEach((r, i) => { r.place = 6 - i; r.finish = 10; }); // knocked out at the first gate, without a crash
  save.ships = ['meridian']; const n = save.races;
  check(!finishRace(race, 'elimination').length && save.races === n + 1 && save.bests.elimination?.place === 6, 'an early exit must not open Anvil');
}
// Time Trial
save.mode = 'trial'; save.zones = [];
check(courses().length === 4 && planRace().seed === 101 && planRace().rules.trial === null && modeName('trial') === 'Time Trial, Quarry', 'planning a first time trial');
{
  const p = planRace(), race = new Race(p.seed!, idle, p.stages, [], 0, p.rules), n = save.races;
  check(!finishRace(race, 'trial').length && save.races === n && !finishTrial(race).done && !trials.quarry, 'a run that is given up counts for nothing');
  const times = p.stages.map((_, i) => 10 * (i + 1));
  race.trial!.times.push(...times); race.trial!.path.push(0, 0, 0, 100, 10, 0, 200, 20, 0); race.gates = times.length;
  finishRace(race, 'trial');
  check(finishTrial(race).done && save.races === n + 1 && planRace().rules.trial?.times[7] === 80, 'a finished run becomes the best');
  check(ghostAt(planRace().rules.trial!, 1 / 24)?.s === 5, 'the ghost is somewhere else');
  setTrial('quarry', null); check(planRace().rules.trial === null, 'resetting a best time');
  restoreTrials({ version: 1, runs: { quarry: { times: [3, 2, 1], path: [0] }, steps: { times: Array.from({ length: 9 }, (_, i) => i + 1), path: [1, 2, 3], ship: 'x' } } });
  check(!trials.quarry && trials.steps?.ship === 'meridian', 'damaged best runs get through');
}

// Old and broken saves
save.mode = 'easy';
save.zones = [];
restore({ mode: 'normal', runs: [{ metres: 500, score: 9 }] }); check(save.races === 5 && zones().length === 3, 'an older save loses its zones');
restore({ mode: 'x', races: -2, ship: 'annulus', ships: ['nope'], volume: 'loud', zones: ['mars'], bests: { easy: 4 }, quality: 'ultra' });
check(save.races === 0 && save.ship !== 'annulus' && save.volume === 70 && !save.zones.length && save.quality === 'high', 'a broken save gets through');
restore(null); restore({ all: true }); check(zones().length === 6 && SHIPS.every(shipOpen) && has('pick') && !comingUp(), 'Unlock everything misses something');

if (bad) throw new Error(`${bad} problem(s)`);
console.log(`progress: checks passed. ${opened.join(', ')}`);
