import { ELIMINATION, ENDLESS, FLIGHT, MINE, LEVELS, NITRO, RACE, RIVALS, TRIAL, ZONE_ORDER, type LevelName, type ZoneName } from '../src/config';
import { Course, halfLength, halfWidth } from '../src/game/course';
import { Driver } from '../src/game/driver';
import { endlessStages, gateStages, ghostAt, makeStages, Race, trialStages, type TrialRun } from '../src/game/race';
import { reachable, SECTIONS } from '../src/game/sections';

// `npm test` runs the parts side by side: rules, one pilot per zone, one set of races per kind of player.
const part = process.argv[2], on = (name: string) => !part || part === name;
let bad = 0;
const check = (ok: boolean, what: string) => { if (!ok) { bad++; console.log('FAIL', what); } };

// 1. Every section can be passed from every lane, and hands over cleanly to any other.
for (const [zone, sections] of Object.entries(SECTIONS)) sections.forEach((s, k) => {
  const i = `${zone} ${k}`;
  check(s.every((r) => /^[.#TLAPGCMo>-]{5}$/.test(r) && r.replace(/MM/g, '').indexOf('M') < 0), `section ${i} has a malformed row`);
  for (let lane = 0; lane < 5; lane++) check(reachable(s, [lane]).length > 0, `section ${i} from lane ${lane}`);
});

// 2. A pilot using the real physics never has to crash. It works backwards from what is
//    ahead, within the ship's true steering limits, so finding a way proves one exists.
const G = 0.25, HALF = 26, N = HALF * 2 + 1, DS = 2, AHEAD = 45;
function plan(race: Race, speed: number): number | null {
  const n = race.player.now, reach = Math.max(1, Math.floor(((DS / speed) * FLIGHT.steerSpeed * race.player.pace) / G));
  const shut = Array.from({ length: AHEAD }, () => new Uint8Array(N));
  for (const i of race.course.items) {
    if (!i.h || i.s < n.s - 3 || i.s > n.s + AHEAD * DS + 6) continue;
    const long = halfLength(i) + 1, wide = i.kind === 'mine' ? MINE.reach : 0; // a mine takes all the room it drifts over
    for (let k = Math.max(0, Math.floor((i.s - n.s - long - 1.6) / DS)); k < AHEAD && k * DS <= i.s - n.s + long; k++)
      for (let q = 0; q < N; q++) {
        const spare = Math.abs((q - HALF) * G - i.x) - wide - FLIGHT.shipHalf - FLIGHT.blockHalf;
        // 2 = would crash, 1 = uncomfortably close
        if (spare < 0.4) shut[k][q] = Math.max(shut[k][q], spare < 0.03 ? 2 : 1);
      }
  }
  for (let k = 0; k < AHEAD; k++) {
    const side = halfWidth(race.stages, n.s + k * DS) - 0.9;
    for (let q = 0; q < N; q++) if (Math.abs((q - HALF) * G) > side + 0.01 && k > 0) shut[k][q] = 2;
  }
  let cost = new Float64Array(N);
  let move = new Int8Array(N);
  for (let k = AHEAD - 1; k >= 0; k--) {
    const c2 = new Float64Array(N).fill(Infinity); move = new Int8Array(N);
    for (let q = 0; q < N; q++) {
      if (shut[k][q] === 2 && k > 0) continue;
      // Turning late costs a little more than turning early, or it would always wait too long.
      for (const m of [0, -1, 1]) {
        const t = q + m * reach;
        if (t < 0 || t >= N) continue;
        const c = cost[t] + shut[k][q] * 4 + (m ? 1 + k * 0.03 : 0) + Math.abs(t - HALF) * 0.0005;
        if (c < c2[q] - 1e-9) { c2[q] = c; move[q] = m; }
      }
    }
    cost = c2;
  }
  const q = Math.max(0, Math.min(N - 1, Math.round((n.x + n.vx / (FLIGHT.steerGrip * race.player.pace)) / G) + HALF));
  return cost[q] === Infinity ? null : move[q];
}
function fly(zone: ZoneName, seed: number, seconds: number, nitro: boolean, fps: number, pace: number) {
  const c = { moveX: 0, nitro: false, takeHop: () => false };
  const race = new Race(seed, c, [{ zone, from: 0, to: Infinity, rest: 0, pace }]), sim = race.player;
  sim.nitro = 1; sim.pace = pace;
  for (let i = 0; i < seconds * fps; i++) {
    if (i % 2 === 0 || pace > 1) {
      const fast = nitro ? plan(race, FLIGHT.nitroSpeed * pace) : null;
      const m = fast ?? plan(race, Math.max(sim.now.speed, FLIGHT.baseSpeed * pace));
      c.nitro = fast !== null; // lift off when there is no way through at full speed
      c.moveX = m ?? 0;
    }
    if (nitro) sim.nitro = Math.max(sim.nitro, 0.5); // endless nitro here: the hardest case
    race.advance(1 / fps);
  }
  return sim;
}
for (const [name, pace] of [['', 1], ['-insane', 1.25], ['-endless', ENDLESS.pace + ENDLESS.gain]] as const) for (const zone of ZONE_ORDER) {
  if (!on(zone + name)) continue;
  let crashes = 0, distance = 0;
  for (let seed = 1; seed <= 20; seed++) for (const nitro of [false, true]) {
    const s = fly(zone, seed, 45 / pace, nitro, 60, pace);
    crashes += s.crashes; distance += s.now.s;
    if (s.crashes) console.log(`  ${zone} seed ${seed} nitro ${nitro}: ${s.crashes} crash(es)`);
  }
  console.log(`${zone} zone pilot at pace ${pace}: 40 runs, ${Math.round(distance)} units, ${crashes} crashes`);
  check(crashes === 0, `the pilot crashed in the ${zone} zone`);
}

if (on('rules')) {
// 3. 30, 60 and 120 frames a second must give the same flight for the same input.
const at = (fps: number) => {
  let t = 0;
  const c = { get moveX() { return Math.floor(t * 2) % 3 - 1; }, get nitro() { return t > 2 && t < 4; }, takeHop: () => false };
  const race = new Race(7, c);
  for (let i = 0; i < 6 * fps; i++) { t = Math.floor((i / fps) * 30) / 30; race.advance(1 / fps); }
  return race.player.now;
};
const [a, b, d] = [at(30), at(60), at(120)];
console.log(`6 s flight at 30/60/120 fps: ${[a, b, d].map((q) => q.s.toFixed(1)).join(' / ')}`);
check(Math.abs(a.s - d.s) < 1.5 && Math.abs(b.s - d.s) < 1.5, 'frame rate changes the flight');

// 4. Nitro stays rare, and every cell stands on open road.
let cells = 0, orbs = 0, length = 0, closest = Infinity;
for (let seed = 1; seed <= 60; seed++) {
  const course = new Course(seed);
  course.extend(0, 12000);
  const at = course.items.filter((i) => i.kind === 'cell');
  check(at.length > 0 && at[0].s < 800, `seed ${seed}: first nitro cell comes too late`);
  at.forEach((c, i) => {
    if (i) closest = Math.min(closest, c.s - at[i - 1].s);
    check(!course.items.some((b) => b.h > 0 && Math.abs(b.x - c.x) < 2 && Math.abs(b.s - c.s) < 14), `seed ${seed}: cell inside a block`);
  });
  check(course.items.every((i, k, a) => !k || a[k - 1].s <= i.s + 16), `seed ${seed}: items out of order`);
  cells += at.length; orbs += course.items.filter((i) => i.kind === 'orb').length; length += 12000;
}
const share = ((NITRO.cell / NITRO.burn) * cells) / (length / FLIGHT.baseSpeed);
console.log(`per minute of flying: ${((cells / length) * FLIGHT.baseSpeed * 60).toFixed(1)} nitro cells, ${Math.round((orbs / length) * FLIGHT.baseSpeed * 60)} orbs; nitro at most ${Math.round(share * 100)}% of the time; cells at least ${Math.round(closest)} apart`);
check(share > 0.21 && share < 0.25, 'nitro should be available about 23% of the time');
check(closest >= NITRO.cellGap[0], 'nitro cells too close together');

}

// 5. Whole races, with a stand-in of each kind of player. Rivals use the same physics as the player,
//    so the results only depend on driving.
const kinds = {
  // First evening with the game: slow to react, often crashes, rarely uses nitro
  newcomer: { greed: 0.12, lapse: 1.6, ahead: 5, burnAt: 0.6, nerve: false, room: 0 },
  beginner: { greed: 0.35, lapse: 4.5, ahead: 7, burnAt: 0.5, nerve: false, room: 1 },
  decent: { greed: 0.65, lapse: 11, ahead: 10, burnAt: 0.3, nerve: false, room: 1 },
  strong: { greed: 0.95, lapse: 60, ahead: 14, burnAt: 0.15, nerve: false, room: 1 },
};
for (const [kind, traits] of Object.entries(kinds)) {
  if (!on(kind)) continue;
  const N = 40, places = [0, 0, 0, 0, 0, 0];
  let time = 0, slow = 0, crashes = 0, spread = 0, changes = 0;
  const wins: Record<string, number> = {}, hits = RIVALS.map(() => 0);
  for (let seed = 1; seed <= N; seed++) {
    const race = new Race(seed, { moveX: 0, nitro: false, takeHop: () => false }, makeStages(), RIVALS);
    const me = race.player, d = new Driver(race, me, traits, 0, seed + 500);
    me.controls = d;
    let last = 0;
    while (me.finish < 0 && race.clock < 240) {
      d.update(1 / 120); race.advance(1 / 120);
      const p = race.place(me);
      if (last && p !== last) changes++;
      last = p;
    }
    const place = race.place(me);
    places[place - 1]++; time += me.finish; crashes += me.crashes;
    race.settle();
    const end = race.order;
    check(end.every((r) => r.finish > 0), `race ${seed}: someone never finished`);
    slow = Math.max(slow, end[5].finish); spread += end[5].finish - end[0].finish;
    const w = race.racers.indexOf(end[0]), name = w ? RIVALS[w - 1].name : 'player';
    wins[name] = (wins[name] ?? 0) + 1;
    race.racers.slice(1).forEach((r, k) => (hits[k] += r.crashes / N));
  }
  const mean = places.reduce((a, n, i) => a + n * (i + 1), 0) / N;
  console.log(`${kind}: places 1st..6th ${places.join(' ')} (mean ${mean.toFixed(1)}), ${(time / N).toFixed(0)} s, ${(crashes / N).toFixed(1)} crashes, first to last ${(spread / N).toFixed(1)} s, ${(changes / N).toFixed(0)} place changes`);
  console.log(`   wins ${JSON.stringify(wins)}, rival crashes ${hits.map((h, k) => `${RIVALS[k].name} ${h.toFixed(1)}`).join(', ')}`);
  const t = time / N;
  if (kind === 'decent') { check(mean < 2.5, 'a decent player should be at the front'); check(t > 105 && t < 155, 'race length is off'); }
  if (kind === 'strong') check(places[0] + places[1] > N * 0.6, 'a strong player should usually be in front');
  if (kind === 'beginner') check(mean < 3.4, 'a beginner should land around the middle or better');
  if (kind === 'newcomer') check(mean < 5 && places[5] < N * 0.4, 'a newcomer should usually beat somebody');
}
// Any three zones make a fair race, whichever they are.
if (['mix1', 'mix2', 'mix3', 'mix4'].some(on)) {
  const mixes: ZoneName[][] = [['acid', 'crimson', 'void'], ['green', 'acid', 'crimson'], ['blue', 'pink', 'void'], ['void', 'green', 'acid']];
  for (const [m, zones] of mixes.entries()) if (on(`mix${m + 1}`)) for (const [level, kind] of [['easy', 'beginner'], ['normal', 'beginner'], ['hard', 'decent'], ['insane', 'strong']] as const) {
    const N = 12, places: number[] = [];
    let crashes = 0, hits = 0, time = 0;
    for (let seed = 1; seed <= N; seed++) {
      const race = new Race(seed, { moveX: 0, nitro: false, takeHop: () => false }, makeStages(level, zones), RIVALS, 0, { level }), me = race.player;
      const d = new Driver(race, me, kinds[kind], 0, seed + 500);
      me.controls = d;
      while (me.finish < 0 && race.clock < 300) {
        d.update(1 / 120); race.advance(1 / 120);
        check(Math.abs(me.now.x) <= halfWidth(race.stages, me.now.s) - 0.89, 'a ship left the track');
      }
      places.push(race.place(me)); crashes += me.crashes / N; time += me.finish / N;
      race.settle();
      check(race.racers.every((r) => r.finish > 0), `${zones} ${seed}: someone never finished`);
      hits += race.racers.slice(1).reduce((a, r) => a + r.crashes, 0) / N / RIVALS.length;
    }
    const mean = places.reduce((a, b) => a + b, 0) / N;
    console.log(`${zones.join(' ')}, ${level}, ${kind}: mean place ${mean.toFixed(1)}, ${time.toFixed(0)} s, ${crashes.toFixed(1)} crashes, rivals ${hits.toFixed(1)}`);
    check(crashes < 9 && hits < 14, `${zones} on ${level} is a pile-up`);
  }
}
// Time Trial: the same course every time, a way through all of it, and gates that keep to the best run.
if (on('trial')) for (const c of TRIAL.courses) {
  const still = { moveX: 0, nitro: false, takeHop: () => false };
  const run = (best: TrialRun | null, kind: keyof typeof kinds, seed: number, stall = 0) => {
    const race = new Race(c.seed, { ...still }, trialStages(c), [], 0, { trial: best }), me = race.player, d = new Driver(race, me, kinds[kind], 0, seed);
    me.controls = d;
    while (me.finish < 0 && race.clock < 400) { if (race.clock > stall) d.update(1 / 120); else d.moveX = 0; race.advance(1 / 120); }
    return race;
  };
  const layout = () => { const k = new Course(c.seed, trialStages(c)); k.extend(-1e9, 1e6); return JSON.stringify(k.items); };
  check(layout() === layout(), `${c.id} changes between runs`);
  check(c.zones.length >= 8 && c.zones.length <= 10, `${c.id} has ${c.zones.length} gates`);
  // A careful pilot gets round without a scratch
  const ctl = { ...still }, pilot = new Race(c.seed, ctl, trialStages(c), [], 0, { trial: null }), p = pilot.player;
  for (let i = 0; p.finish < 0 && i < 60 * 300; i++) { if (i % 2 === 0) ctl.moveX = plan(pilot, Math.max(p.now.speed, FLIGHT.baseSpeed)) ?? 0; pilot.advance(1 / 60); }
  check(p.crashes === 0 && pilot.gates === c.zones.length, `${c.id}: the pilot crashed ${p.crashes} times`);

  const first = run(null, 'newcomer', 1), best = { times: [...first.trial!.times], path: [...first.trial!.path] };
  check(first.gates === c.zones.length && first.player.hits > 0, `${c.id}: a first run must always reach the end`);
  check(best.times.every((t, i) => !i || t > best.times[i - 1]) && Math.abs(best.times[c.zones.length - 1] - first.player.finish) < 0.02, `${c.id}: gate times are off`);
  best.times.forEach((t, i) => { const g = ghostAt(best, t); check(i === c.zones.length - 1 || (!!g && Math.abs(g.s - (i + 1) * TRIAL.gateLength) < 1.5), `${c.id}: the ghost is not at gate ${i + 1} on time`); });
  // The very same run again is not an improvement: it gets to the last gate and no further
  const same = run(best, 'newcomer', 1);
  check(same.gates === c.zones.length - 1 && same.player.hits <= 0, `${c.id}: a tie should not count`);
  const tr = same.trial!;
  check(Math.abs(tr.shuts(0) - best.times[0] - TRIAL.grace) < 1e-9 && Math.abs(tr.shuts(c.zones.length - 1) - best.times[c.zones.length - 1]) < 1e-9, `${c.id}: wrong grace`);
  let better = 0, shut = 0;
  for (let seed = 2; seed < 10; seed++) {
    const r = run(best, 'strong', seed);
    if (r.gates === c.zones.length) { better++; check(r.player.finish < best.times[c.zones.length - 1], `${c.id}: finished without a new best`); }
    const high = { times: r.gates === c.zones.length ? r.trial!.times : best.times, path: best.path }, w = run(high, 'newcomer', seed);
    if (w.player.hits <= 0) { shut++; check(w.player.finish <= w.trial!.shuts(w.gates) + TRIAL.patience + 3 * 1.2, `${c.id}: flew on long after the gate shut`); }
  }
  check(better >= 6, `${c.id}: a strong player beat a newcomer only ${better} of 8 times`);
  check(shut >= 6, `${c.id}: a weak run survived a strong best`);
  console.log(`${c.name}: first run ${first.player.finish.toFixed(1)} s, pilot ${p.finish.toFixed(1)} s, strong beats it ${better}/8, weak shut out ${shut}/8, ghost ${best.path.length} numbers`);
}
// Elimination: one ship out at each gate, the last one, until one is left.
if (on('elimination')) for (const [level, kind] of [['easy', 'newcomer'], ['easy', 'beginner'], ['normal', 'beginner'], ['hard', 'decent'], ['insane', 'strong']] as const) {
  const N = 40, places = [0, 0, 0, 0, 0, 0], zones: ZoneName[] = ['green', 'blue', 'pink', 'acid', 'crimson'];
  let length = 0;
  for (let seed = 1; seed <= N; seed++) {
    const race = new Race(seed, { moveX: 0, nitro: false, takeHop: () => false }, gateStages(zones, ELIMINATION.gateLength, level), RIVALS, 0, { level, elimination: true }), me = race.player;
    const d = new Driver(race, me, kinds[kind], 0, seed + 500);
    me.controls = d;
    let gates = 0;
    while (me.finish < 0 && race.clock < 300) {
      const before = race.racers.filter((r) => !r.place);
      d.update(1 / 120); race.advance(1 / 120);
      if (race.gates > gates) {
        gates = race.gates;
        const out = before.filter((r) => r.place > 1);
        check(out.length === 1 && before.every((r) => r === out[0] || r.now.s >= out[0].now.s), `seed ${seed}: the wrong ship went at gate ${gates}`);
        check(race.alive === 6 - gates, `seed ${seed}: ${race.alive} left after gate ${gates}`);
      }
    }
    race.settle();
    check(race.racers.map((r) => r.place).sort().join('') === '123456', `seed ${seed}: places ${race.racers.map((r) => r.place)}`);
    check(race.order.every((r, i) => r.place === i + 1), `seed ${seed}: the order is wrong`);
    places[me.place - 1]++; length = Math.max(length, me.finish);
  }
  const mean = places.reduce((a, n, i) => a + n * (i + 1), 0) / N;
  console.log(`elimination, ${level}, ${kind}: places 1st..6th ${places.join(' ')} (mean ${mean.toFixed(1)}), longest ${length.toFixed(0)} s`);
  check(mean < 5 && length < 200, `elimination on ${level} is off`);
}
// 6. The other levels, and Endless, do what they promise.
const goals: Record<string, [LevelName, keyof typeof kinds, (places: number[], mean: number) => boolean, string]> = {
  easy: ['easy', 'newcomer', (p) => p[0] + p[1] + p[2] >= 56, 'on Easy a newcomer should normally be in the top 3'],
  hard: ['hard', 'decent', (_, m) => m > 1.4 && m < 3.6, 'on Hard a decent player should have to fight'],
  insane: ['insane', 'decent', (_, m) => m > 3.8, 'Insane should beat good players most of the time'],
};
for (const [name, [level, kind, ok, what]] of Object.entries(goals)) {
  if (!on(name)) continue;
  const places = [0, 0, 0, 0, 0, 0], N = 96; // fewer races than this and luck decides the result
  for (let seed = 1; seed <= N; seed++) {
    const race = new Race(seed, { moveX: 0, nitro: false, takeHop: () => false }, makeStages(level), RIVALS, 0, { level }), me = race.player;
    const d = new Driver(race, me, kinds[kind], 0, seed + 500);
    me.controls = d;
    while (me.finish < 0 && race.clock < 240) { d.update(1 / 120); race.advance(1 / 120); }
    check(race.racers.every((r) => r.pace === LEVELS[level].pace), 'someone has a different top speed');
    places[race.place(me) - 1]++;
  }
  const mean = places.reduce((a, n, i) => a + n * (i + 1), 0) / N;
  console.log(`${name}, ${kind}: places 1st..6th ${places.join(' ')} (mean ${mean.toFixed(1)})`);
  check(ok(places, mean), what);
}
if (on('endless')) for (const kind of ['newcomer', 'decent'] as const) {
  const runs: number[] = [], N = 16;
  let passed = 0;
  for (let seed = 1; seed <= N; seed++) {
    const race = new Race(seed, { moveX: 0, nitro: false, takeHop: () => false }, endlessStages(), RIVALS, 0, { endless: true }), me = race.player;
    const d = new Driver(race, me, kinds[kind], 0, seed + 500);
    me.controls = d;
    let hits = 0;
    while (me.finish < 0 && race.clock < 900) {
      d.update(1 / 120); race.advance(1 / 120);
      for (const e of me.events) hits += e === 'crash' || e === 'out' ? 1 : e === 'repair' ? -1 : 0;
      me.events.length = 0;
    }
    check(hits === ENDLESS.hits, `endless ${seed}: ended after ${hits} hits`);
    runs.push(race.clock); passed += race.overtakes / N;
  }
  runs.sort((a, b) => a - b);
  console.log(`endless, ${kind}: median run ${runs[N / 2].toFixed(0)} s, ${passed.toFixed(1)} rivals passed`);
  if (kind === 'newcomer') check(runs[N / 2] > 35, 'first Endless runs end too soon');
  check(passed > 2, 'nobody to overtake in Endless');
}

if (on('rules')) {
// The first races have nothing that asks for a hop.
{
  const c = new Course(5, makeStages('easy', ['green', 'blue', 'green']), false, false);
  c.extend(-1e9, 1e6);
  check(!c.items.some((i) => i.kind === 'low' || i.kind === 'gap'), 'hop obstacles before they are unlocked');
}
// A rival taking a pickup only makes it blink: the player can still collect it.
{
  const race = new Race(3, { moveX: 0, nitro: false, takeHop: () => false }, makeStages('normal'), RIVALS, 0, { level: 'normal' });
  race.course.extend(-1e9, 3000);
  const [me, rival] = race.racers, still = { moveX: 0, nitro: false, takeHop: () => false };
  me.controls = rival.controls = still;
  for (const kind of ['orb', 'cell'] as const) {
    const i = race.course.items.find((q) => q.kind === kind && q.y < 0.5)!;
    const fly = (r: typeof me) => { r.put(i.s - 1, i.x); r.now.y = i.y; for (let k = 0; k < 4; k++) r.step(1 / 120, 50); };
    fly(rival);
    check(i.taken === 50 && i.by === 1, `a rival took a ${kind} and nothing shows it`);
    check(!(i.used & 1), `a rival used up the player's ${kind}`);
    fly(me);
    check(!!(i.used & 1), `the player could not collect a ${kind} a rival had just taken`);
  }
}
// Same seed, same race.
const twice = [0, 1].map(() => { const r = new Race(3, { moveX: 0, nitro: false, takeHop: () => false }, makeStages(), RIVALS); for (let i = 0; i < 1200; i++) r.advance(1 / 60); return r.racers.map((q) => q.now.s.toFixed(3)).join(); });
check(twice[0] === twice[1], 'races are not repeatable');
// Open road around every gate.
for (let seed = 1; seed <= 40; seed++) {
  const c = new Course(seed, makeStages());
  c.extend(-1e9, 1e6);
  for (const st of makeStages()) check(!c.items.some((i) => i.s > st.to - RACE.beforeGate + 1 && i.s < st.to + RACE.afterGate - 13), `seed ${seed}: something stands in a gate`);
}
}

if (bad) { console.log(`${bad} problem(s)`); throw new Error('tests failed'); }
console.log(`${part ?? 'all'}: checks passed.`);
