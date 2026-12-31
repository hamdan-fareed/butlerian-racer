import { PLAYER, RIVALS, SHIPS, TRIAL, UNLOCKS, ZONE_ORDER, type ZoneName } from '../src/config';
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

// A brand-new player has every mode, level and zone, and only the ships to earn
const MODES = ['easy', 'normal', 'hard', 'insane', 'endless', 'trial', 'elimination'] as const;
check(save.races === 0 && !save.all, 'this must start as a new player');
for (const m of MODES) { check(modeOpen(m), `${m} is closed at first`); save.mode = m; check(planRace().mode === m, `choosing ${m} does nothing`); }
for (const f of ['ships', 'modes', 'levels', 'hops', 'pick', 'trial', 'elimination'] as const) check(has(f), `${f} is missing at first`);
check(zones().length === 6 && courses().length === TRIAL.courses.length && !comingUp() && UNLOCKS.every((u) => u.after === 0), 'something is held back');
check(SHIPS.filter(shipOpen).length === 1, 'ships are to be earned');
save.mode = 'easy';
check(planRace().stages[2].to === 3600 && planRace().stages.map((s) => s.zone).join() === 'green,blue,pink' && !!planRace().rules.hops, 'the first race is short, through three zones');
save.zones = ['acid', 'crimson', 'void']; check(planRace().stages.map((s) => s.zone).join() === 'acid,crimson,void', 'zones chosen before the first race are ignored'); save.zones = [];
const seen: ZoneName[] = [];
for (let n = 1; n <= 40; n++) {
  const names = planRace().stages.map((s) => s.zone);
  check(new Set(names).size === 3, `race ${n} repeats a zone`);
  check(names.every((z, i) => !i || ZONE_ORDER.indexOf(z) > ZONE_ORDER.indexOf(names[i - 1])), `race ${n} is out of order`);
  names.forEach((z) => seen.includes(z) || seen.push(z));
  check(!over(5).length, `race ${n} announces something`);
}
check(seen.length === 6, 'some zone never comes up');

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
restore({ mode: 'normal', runs: [{ metres: 500, score: 9 }] }); check(save.races === 5 && zones().length === 6, 'an older save loses its zones');
restore({ mode: 'x', races: -2, ship: 'annulus', ships: ['nope'], volume: 'loud', zones: ['mars'], bests: { easy: 4 }, quality: 'ultra' });
check(save.races === 0 && save.ship !== 'annulus' && save.volume === 70 && !save.zones.length && save.quality === 'high', 'a broken save gets through');
restore(null); restore({ all: true }); check(zones().length === 6 && SHIPS.every(shipOpen) && has('pick') && !comingUp(), 'Unlock everything misses something');

if (bad) throw new Error(`${bad} problem(s)`);
console.log(`progress: checks passed.`);
