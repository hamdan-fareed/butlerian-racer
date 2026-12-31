import { TRIAL, type LevelName, type Shape, type ZoneName } from './config';
import type { TrialRun } from './game/race';

export type Mode = LevelName | 'endless' | 'trial' | 'elimination';
export type Quality = 'high' | 'medium' | 'low';
export interface Run { metres: number; score: number }
export interface Best { place: number; score: number }
interface Saved {
  mode: Mode; runs: Run[];
  /** The level last raced. Elimination uses it too. */
  level: LevelName;
  /** Time Trial course. */
  course: string;
  /** Races finished, Endless runs included. They open everything else. */
  races: number;
  ship: Shape; ships: Shape[];
  bests: Partial<Record<LevelName | 'elimination', Best>>;
  /** Zones picked by hand. A race uses them when there are three. */
  zones: ZoneName[];
  /** A zone that has just opened: the next race goes there. */
  fresh: ZoneName | null;
  /** "Unlock everything" is on. */
  all: boolean;
  volume: number; mute: boolean; quality: Quality;
  /** Reduced motion. null: whatever the computer is set to. */
  calm: boolean | null;
  nasheeds: boolean; nasheedVolume: number;
}

const KEY = 'butlerian-racer:v1', KEEP = 6;
const MODES: Mode[] = ['easy', 'normal', 'hard', 'insane', 'endless', 'trial', 'elimination'];
const LEVEL_NAMES: LevelName[] = ['easy', 'normal', 'hard', 'insane'];
const SHAPES: Shape[] = ['meridian', 'lance', 'anvil', 'gnomon', 'trestle', 'annulus'];
const ZONE_NAMES: ZoneName[] = ['green', 'blue', 'pink', 'acid', 'crimson', 'void'];

/** What is remembered between visits. If the browser refuses to store it, the game still plays. */
export const save: Saved = {
  mode: 'easy', level: 'easy', course: 'quarry', runs: [], races: 0, ship: 'meridian', ships: ['meridian'], bests: {}, zones: [], fresh: null, all: false,
  volume: 70, mute: false, quality: 'high', calm: null, nasheeds: false, nasheedVolume: 50,
};

const among = <T>(list: T[], v: unknown): v is T => list.includes(v as T);

/** Take over whatever is sound in something stored earlier; ignore the rest. */
export function restore(s: any) {
  if (!s || typeof s !== 'object') return;
  const level = (v: unknown, old: number) => (typeof v === 'number' && v >= 0 && v <= 100 ? Math.round(v) : old);
  if (among(MODES, s.mode)) save.mode = s.mode;
  if (among(LEVEL_NAMES, s.level)) save.level = s.level; else if (among(LEVEL_NAMES, s.mode)) save.level = s.mode;
  if (TRIAL.courses.some((c) => c.id === s.course)) save.course = s.course;
  if (Array.isArray(s.runs)) save.runs = s.runs.filter((r: Run) => Number.isFinite(r?.metres) && Number.isFinite(r?.score)).slice(0, KEEP);
  // Saved before races were counted: whoever played then already had three zones and every mode.
  save.races = Number.isInteger(s.races) && s.races >= 0 ? s.races : among(MODES, s.mode) ? 5 : 0;
  if (Array.isArray(s.ships)) save.ships = SHAPES.filter((n) => n === 'meridian' || s.ships.includes(n));
  save.all = s.all === true;
  if (among(SHAPES, s.ship) && (save.all || save.ships.includes(s.ship))) save.ship = s.ship;
  else if (!save.all && !save.ships.includes(save.ship)) save.ship = 'meridian';
  for (const l of MODES) if (l !== 'endless' && l !== 'trial' && Number.isInteger(s.bests?.[l]?.place) && Number.isFinite(s.bests[l].score)) save.bests[l] = { place: s.bests[l].place, score: s.bests[l].score };
  if (Array.isArray(s.zones)) save.zones = ZONE_NAMES.filter((z) => s.zones.includes(z)).slice(0, 3);
  if (among(ZONE_NAMES, s.fresh)) save.fresh = s.fresh;
  save.volume = level(s.volume, save.volume); save.mute = s.mute === true;
  if (among<Quality>(['high', 'medium', 'low'], s.quality)) save.quality = s.quality;
  if (typeof s.calm === 'boolean') save.calm = s.calm;
  save.nasheeds = s.nasheeds === true; save.nasheedVolume = level(s.nasheedVolume, save.nasheedVolume);
}
try { restore(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { /* blocked or damaged: start fresh */ }

export function store() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* not allowed */ } }

export function setMode(mode: Mode) { save.mode = mode; store(); }
/** Remember the level of a race that is starting; only looking at one does not count. */
export function setLevel(mode: Mode) { if (among(LEVEL_NAMES, mode)) { save.level = mode; store(); } }
/** Add an Endless run. Returns its place among the best, or -1. */
export function addRun(run: Run) {
  save.runs = [...save.runs, run].sort((a, b) => b.metres - a.metres).slice(0, KEEP);
  store();
  return save.runs.indexOf(run);
}

/** Best Time Trial runs, by course. Kept apart from the rest because the ghost takes some room. */
export interface BestRun extends TrialRun { ship: Shape }
export const trials: Record<string, BestRun> = {};
const TRIALS = `${KEY}:trials`;
export function restoreTrials(t: any) {
  if (t?.version !== TRIAL.version) return; // the courses have changed since
  const numbers = (l: unknown): l is number[] => Array.isArray(l) && l.every((n) => Number.isFinite(n));
  for (const c of TRIAL.courses) {
    const r = t.runs?.[c.id];
    if (r && numbers(r.times) && r.times.length === c.zones.length && r.times.every((n: number, i: number) => n > (r.times[i - 1] ?? 0)) && numbers(r.path) && r.path.length % 3 === 0)
      trials[c.id] = { times: r.times, path: r.path, ship: among(SHAPES, r.ship) ? r.ship : 'meridian' };
  }
}
try { restoreTrials(JSON.parse(localStorage.getItem(TRIALS) ?? 'null')); } catch { /* start fresh */ }
function storeTrials() { try { localStorage.setItem(TRIALS, JSON.stringify({ version: TRIAL.version, runs: trials })); } catch { /* not allowed */ } }
export function setTrial(id: string, run: BestRun | null) { if (run) trials[id] = run; else delete trials[id]; storeTrials(); }
