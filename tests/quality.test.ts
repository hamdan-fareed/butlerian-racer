import { Governor } from '../src/quality';

let bad = 0;
const check = (ok: boolean, what: string) => { if (!ok) { bad++; console.log('FAIL', what); } };
/** Run it against a pretend computer: how long a frame takes at a given sharpness. */
const run = (ms: (scale: number, i: number) => number, frames = 3000) => {
  const g = new Governor(); let changes = 0;
  for (let i = 0; i < frames; i++) if (g.frame(ms(g.scale, i))) changes++;
  return { scale: g.scale, changes };
};
const vsync = (work: number, hz = 60) => Math.ceil((work * hz) / 1000) * (1000 / hz);
const fast = run(() => 16.7), quick = run(() => 8.3);
check(fast.scale === 1 && !fast.changes && !quick.changes, 'a fast computer must stay sharp');
check(run((_, i) => (i % 200 ? 16.7 : 400)).scale === 1, 'single hiccups must not blur the picture');
const slow = run((s) => vsync(24 * s * s));
check(slow.scale < 1 && vsync(24 * slow.scale ** 2) < 17, `a slow computer should reach 60, is at ${slow.scale}`);
const old = run((s) => 60 * s * s + 4);
check(old.scale === 0.55 && old.changes === 3, `a very slow one should go all the way, is at ${old.scale}`);
for (const hz of [30, 50]) { const r = run(() => 1000 / hz); check(r.scale === 1 && r.changes === 3, `a display capped at ${hz} should end up sharp, is at ${r.scale} after ${r.changes}`); }
const g = new Governor(); for (let i = 0; i < 3000; i++) g.frame(60 * g.scale ** 2 + 4); g.reset();
check(g.scale === 1, 'a new choice starts sharp');
console.log(`quality: ${bad ? `${bad} problem(s)` : 'checks passed.'}`);
if (bad) throw new Error('tests failed');
