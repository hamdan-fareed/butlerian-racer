/**
 * Every number worth tuning lives here.
 * Sizes marked "U" are grid units: the screen is always 36 U tall.
 */
export const COLORS = {
  void: '#171717',
  monolith: '#232323',
  green: '#03C74B', mint: '#8FF8BA', teal: '#31A98A',
  blue: '#44AFE2', sky: '#6CBCF8', cyan: '#5BD7EA',
  violet: '#5455CD', indigo: '#546BD9',
  yellow: '#FCDC00', acid: '#BEE035',
  pink: '#DF4987', magenta: '#A81269', blush: '#F4A7DD',
  danger: '#DB3A44', crimson: '#2F000B',
  lime: '#B0F960',
  tileBlue: '#1120EE', tileWhite: '#F3F1EA',
} as const;

type Three = [string, string, string];
/** The look of one zone. Each planet gradient runs from its lit focus outwards. */
export interface ZoneLook {
  front: Three; back: Three; side: Three; far: Three;
  /** Pixel columns on monoliths. */
  columns: Three;
  /** Track edge, and its brighter tiles. */
  edge: string; glow: string;
  /** Characters rushing past. */
  streaks: [string, string];
  /** Where the four planets hang (front, back, side, far): degrees right, degrees up, radius. */
  sky: [number, number, number][];
  /** Rising columns and other lit parts, dark to light. */
  lamps: Three;
  /** Half the width of the track here, when it is not FLIGHT.halfWidth. */
  half?: number;
}
export type ZoneName = 'green' | 'blue' | 'pink' | 'acid' | 'crimson' | 'void';
/** From gentle to hard. A race flies its zones in this order. */
export const ZONE_ORDER: ZoneName[] = ['green', 'blue', 'pink', 'acid', 'crimson', 'void'];

export const ZONES: Record<ZoneName, ZoneLook> = {
  green: {
    front: ['#F5E400', '#00D43C', '#12AE86'], back: ['#5BD7EA', '#44AFE2', '#2B5FC4'],
    side: ['#F5E400', '#BEE035', '#31A98A'], far: ['#5BD7EA', '#44AFE2', '#12AE86'],
    columns: ['#6CBCF8', '#FCDC00', '#31A98A'],
    edge: '#00D43C', glow: '#8FF8BA', streaks: ['#8FF8BA', '#6CBCF8'],
    sky: [[24, 1, 520], [-46, 26, 300], [-62, -7, 330], [86, 20, 300]],
    lamps: ['#A81269', '#DF4987', '#F4A7DD'],
  },
  blue: {
    front: ['#6FE3EE', '#2F93EA', '#4A55D0'], back: ['#8FF8BA', '#31A98A', '#1E6F8C'],
    side: ['#6FE3EE', '#44AFE2', '#2B4FC4'], far: ['#8FF8BA', '#44AFE2', '#4A55D0'],
    columns: ['#5BD7EA', '#8FF8BA', '#546BD9'],
    edge: '#2F93EA', glow: '#A6ECFF', streaks: ['#6CBCF8', '#8FF8BA'],
    sky: [[46, 16, 400], [-30, 30, 190], [-52, -14, 560], [100, 10, 300]],
    lamps: ['#A81269', '#DF4987', '#F4A7DD'],
  },
  pink: {
    front: ['#F8B4E2', '#DF4987', '#A81269'], back: ['#A9B2FF', '#546BD9', '#3C2C9C'],
    side: ['#F4A7DD', '#B45AD0', '#5455CD'], far: ['#F4A7DD', '#DF4987', '#5455CD'],
    columns: ['#DF4987', '#F4A7DD', '#5455CD'],
    edge: '#DF4987', glow: '#F4A7DD', streaks: ['#F4A7DD', '#8F9BFF'],
    sky: [[34, 24, 340], [-38, 6, 470], [66, -16, 420], [-96, 22, 300]],
    lamps: ['#A81269', '#DF4987', '#F4A7DD'],
  },
  acid: {
    front: ['#F2FF8A', '#BEE035', '#31A98A'], back: ['#5BD7EA', '#31A98A', '#0E4F4A'],
    side: ['#BEE035', '#31A98A', '#0F5A56'], far: ['#F2FF8A', '#BEE035', '#31A98A'],
    columns: ['#31A98A', '#BEE035', '#0F6E66'],
    edge: '#A9CC1E', glow: '#EDFF9A', streaks: ['#E4FF7A', '#4FD0B4'],
    sky: [[-32, 20, 360], [40, -10, 560], [10, 40, 150], [-92, 8, 320]],
    lamps: ['#5E7C00', '#BEE035', '#F2FF8A'],
  },
  crimson: {
    front: ['#FF9A7A', '#C2204A', '#3A0614'], back: ['#F4A7DD', '#A81269', '#2F000B'],
    side: ['#DF4987', '#7A0F3C', '#22040C'], far: ['#F4A7DD', '#A81269', '#2F000B'],
    columns: ['#A81269', '#F4A7DD', '#5A0A2A'],
    edge: '#A81269', glow: '#F08AB8', streaks: ['#F4A7DD', '#C2204A'],
    sky: [[10, 34, 430], [-58, 4, 380], [64, 0, 300], [-110, 20, 300]],
    lamps: ['#5A0A2A', '#A81269', '#F4A7DD'],
  },
  // Almost nothing: black planets, one small yellow one.
  void: {
    front: ['#34343A', '#212125', '#19191B'], back: ['#FFF2A0', '#FCDC00', '#C98A00'],
    side: ['#2B2B31', '#1E1E21', '#18181A'], far: ['#34343A', '#212125', '#19191B'],
    columns: ['#4A4A52', '#FCDC00', '#2C2C32'],
    edge: '#FCDC00', glow: '#FFF6C4', streaks: ['#FFFFFF', '#FCDC00'],
    sky: [[-30, 12, 520], [26, 24, 95], [62, -8, 460], [110, 10, 300]],
    lamps: ['#8A5A00', '#FCDC00', '#FFF6C4'],
    half: 4.5,
  },
};

export const VIEW = {
  gridRows: 36,
  maxPixelRatio: 2,
  fov: 30,
};

export const STYLE = {
  /** Dissolve / button tile size, U. */
  cell: 0.5,
  /** One pixel of a ship sprite, U. */
  shipPixel: 0.2,
  /** The same while flying, where the ship is smaller on screen. */
  flightPixel: 0.14,
  /** Ship sprites redraw at this rate so they move like pixel art, not like a 3D model. */
  shipFps: 12,
  grain: 0.065,
};

export const TRANSITION = {
  seconds: 0.6,
  /** Tile size, U. */
  tile: 2,
};

/** Entrance timing in seconds, counted from when a screen starts to appear. */
export const ENTER = {
  planets: 1.5,
  letterStagger: 0.035,
  letter: 0.45,
  button: 0.8,
};

/** How flying feels. Distances are track units (a lane is 3 wide), speeds are units per second. */
export const FLIGHT = {
  laneWidth: 3,
  halfWidth: 7.5,
  startSpeed: 24,
  baseSpeed: 64,
  nitroSpeed: 106,
  /** How quickly speed closes on its target, per second. */
  accelerate: 1.5,
  ignite: 4.2,
  /** Sideways top speed, and how sharply steering bites (higher = snappier). */
  steerSpeed: 25,
  steerGrip: 13,
  /** Roll into a turn, degrees. */
  roll: 40,
  hopSpeed: 13.5,
  gravity: 40,
  /** Forgiving hit box: half the width that counts. The ship looks wider than this. */
  shipHalf: 0.7,
  blockHalf: 1.25,
};

/** A rival takes a pickup: it is pulled into the ship, stays gone, then grows back. Seconds. It is always there for the player. */
export const TAKEN = { pull: 0.1, gone: 0.03, back: 0.08 };

export const NITRO = {
  start: 0,
  /** Share of a full tank burned per second: a full tank lasts 4 seconds. */
  burn: 0.25,
  /** Needed to light it. */
  minimum: 0.1,
  /** What one nitro cell adds. Cells are the only source of nitro. */
  cell: 0.6,
  /** Distance before the first cell, then between cells (shortest, longest). */
  firstCell: 380,
  cellGap: [500, 730] as [number, number],
  /** The last stage has them a little closer together, so the finish is a fight. */
  lastStageGap: 0.8,
  padBoost: 38,
  padSeconds: 0.9,
};

/** Score = distance + orbs. */
export const SCORE = {
  perMetre: 5,
  orb: 10,
};

export const CRASH = {
  /** Burst and rebuild, seconds. */
  seconds: 1.15,
  /** Untouchable time after coming back. */
  safe: 1.6,
  /** Speed on coming back. */
  returnSpeed: 50,
};

export const CHASE = {
  distance: 9.5,
  height: 4.1,
  lookAhead: 17,
  fov: 60,
  nitroFov: 84,
  /** How much of the ship's sideways move the camera follows. */
  follow: 0.78,
};

export const COURSE = {
  /** Distance between rows of a section. */
  rowGap: 16,
  runUp: 150,
  /** How far ahead things are visible. */
  view: 330,
};

/**
 * The four levels. Everyone in a race flies at the same pace; what changes is how fast that is,
 * how well the rivals fly and how much open road there is between obstacles.
 */
export interface Level {
  name: string;
  /** One line for the choice screen. */
  about: string;
  /** Speed of every ship, against FLIGHT. Steering keeps up, so gaps stay as passable as before. */
  pace: number;
  /** Open road between sections, for stage 1, 2 and 3. */
  rest: [number, number, number];
  /** 0: rivals as described in RIVALS. 1: they want every nitro cell. Below 0: they leave more of them. */
  greed: number;
  /** Multiplies the time between their lapses of attention. */
  focus: number;
  /** Steps further ahead that they plan. */
  ahead: number;
  /** How much rivals ease off when ahead of you. 0 means nobody waits. */
  band: number;
}
export type LevelName = 'easy' | 'normal' | 'hard' | 'insane';
export const LEVELS: Record<LevelName, Level> = {
  easy: { name: 'Easy', about: 'More road, slower rivals. They wait if you fall behind.', pace: 0.92, rest: [52, 40, 32], greed: -0.7, focus: 0.62, ahead: -2, band: 1.8 },
  normal: { name: 'Normal', about: 'The race as you know it.', pace: 1, rest: [20, 20, 20], greed: 0, focus: 1, ahead: 0, band: 1.3 },
  hard: { name: 'Hard', about: 'Faster and tighter. Nobody waits for you.', pace: 1.12, rest: [16, 10, 4], greed: 0.45, focus: 3, ahead: 2, band: 0 },
  insane: { name: 'Insane', about: 'No gaps to rest in. The rivals barely miss.', pace: 1.25, rest: [6, 0, 0], greed: 0.85, focus: 12, ahead: 4, band: 0 },
};

/** Endless: fly until the third hit. */
export const ENDLESS = {
  about: 'As far as you can. The third hit ends it.',
  hits: 3,
  /** Seconds in each zone. */
  zoneSeconds: 45,
  /** Pace at the start, the most it ever adds, and the distance over which it builds up. */
  pace: 0.95, gain: 0.75, build: 17000,
  /** Open road between sections: at the start, and how much less in each new zone. */
  rest: 44, tighter: 9,
  /** Distance to the first repair, then between them (shortest, longest). It only shows when you need one. */
  firstRepair: 2600, repairGap: [3400, 5200] as [number, number],
  /** Rivals come in packs: seconds to the first, then between them; ships per pack; how fast against you. */
  firstPack: 14, packEvery: 24, packSize: 3, packPace: 0.7,
  /** How far ahead a pack appears, and points for passing one of them. */
  packAhead: 290, overtake: 100,
  /** Seconds between the last hit and the results. */
  outro: 1.3,
};

/** A race: one course, three stages, five rivals. Every ship flies by the same rules. */
export const RACE = {
  stages: ['green', 'blue', 'pink'] as ZoneName[],
  stageLength: 3000,
  /** The very first race is short: about a minute. */
  firstLength: 1200,
  /** Open road before a gate and after it, so the tile sweep never hides an obstacle. */
  beforeGate: 60,
  afterGate: 150,
  /** Seconds from the start of the screen to "go". */
  countdown: 3.4,
  /** Seconds between crossing the line and the results. */
  outro: 2.2,
  /** Where everyone lines up: distance ahead of the player, side position. The player is at 0, 0. */
  grid: [[9, -4.2], [9, 4.2], [18, 0], [27, -4.2], [27, 4.2]] as [number, number][],
  /** Ships that overlap ease apart at this rate. Contact never causes a crash by itself. */
  shove: 3, shipWidth: 2.2,
  /**
   * Rivals far ahead of the player get a little careless, those far behind a little sharper.
   * It changes their judgement only, never their speed. How strongly is up to the level (LEVELS.band).
   */
  /** Distance at which that effect is at its strongest. */
  bandReach: 150,
  /** How much of it applies to rivals behind the player: low, so a lead is yours to lose. */
  chase: 0.3,
};

/** Elimination: five gates for six ships. Whoever is last at a gate is out. */
export const ELIMINATION = { about: 'Six ships, five gates. The last one at each gate is out.', gates: 5, gateLength: 1800 };

/** Time Trial: fixed courses, nobody else on them, and gates that shut behind your own best run. */
export interface TrialCourse { id: string; name: string; seed: number; /** The zone before each gate. */ zones: ZoneName[] }
const legs = (...l: [ZoneName, number][]) => l.flatMap(([z, n]) => Array<ZoneName>(n).fill(z));
export const TRIAL = {
  about: 'Beat your best run, or a gate shuts on you.',
  /** Distance between gates. */
  gateLength: 900,
  /** Seconds a gate stays open after your best time there: at the first gate, shrinking to nothing at the last. */
  grace: 1.5,
  /** Seconds before it shuts at which a gate starts to crumble. */
  warn: 2,
  /** A gate this long shut ends the run even if you are not there yet. */
  patience: 2.5,
  /** Positions of the best run kept per second, for the ghost. */
  samples: 12,
  /** Raise this when the courses change (SECTIONS, COURSE, FLIGHT): old best times no longer count then. */
  version: 1,
  courses: [
    { id: 'quarry', name: 'Quarry', seed: 101, zones: legs(['green', 4], ['blue', 4]) },
    { id: 'steps', name: 'Steps', seed: 202, zones: legs(['blue', 3], ['pink', 3], ['green', 3]) },
    { id: 'fallout', name: 'Fallout', seed: 303, zones: legs(['pink', 3], ['acid', 4], ['blue', 2]) },
    { id: 'dark', name: 'Long Dark', seed: 404, zones: legs(['crimson', 4], ['acid', 2], ['void', 4]) },
  ] as TrialCourse[],
};

/** Track that crumbles away. half: half its length that counts as a hole. trigger: distance at which a ship sets it off. fall: seconds. */
export const GAP = { half: 4, trigger: 125, fall: 0.7 };
/** Mines drift from one lane to the next and back. reach: how far to each side of the middle. */
export const MINE = { reach: 1.5, period: 2.8, height: 3 };

/** Columns that rise and fall on a beat. */
export const COLUMN = { height: 3.4, period: 2.1, up: 0.56, move: 0.13 };

/**
 * greed: share of nitro cells they go for. lapse: average seconds between lapses of attention.
 * ahead: how far they plan, in steps. burnAt: nitro level at which they light it.
 * nerve: flies over columns while they are down. room: how much they avoid other ships.
 */
export type Shape = 'meridian' | 'lance' | 'anvil' | 'gnomon' | 'trestle' | 'annulus';
export interface RivalLook { hull: string[]; outline: string; shape: Shape; trail?: string }
export interface Rival extends RivalLook { name: string; greed: number; lapse: number; ahead: number; burnAt: number; nerve: boolean; room: number }
export const RIVALS: Rival[] = [
  // Aggressive
  { name: 'Ferro', shape: 'anvil', hull: ['#7A2C00', '#B04300', '#E4620A', '#FF8A2E', '#FFC48A'], outline: '#2B0F00', greed: 0.19, lapse: 2.4, ahead: 9, burnAt: 0.3, nerve: true, room: 0.5 },
  // Clean
  { name: 'Sapho', shape: 'lance', hull: ['#2E1A78', '#45299F', '#6542CC', '#8A6BEC', '#C0ADFF'], outline: '#150A3D', greed: 0.16, lapse: 5.4, ahead: 14, burnAt: 0.55, nerve: false, room: 5 },
  // Nitro-heavy
  { name: 'Choam', shape: 'meridian', hull: ['#20280F', '#364319', '#536528', '#7C9440', '#BCD07F'], outline: '#0C1005', greed: 0.29, lapse: 2.2, ahead: 11, burnAt: 0.12, nerve: false, room: 2 },
  // Erratic
  { name: 'Brink', shape: 'lance', hull: ['#7A5A00', '#B08600', '#E0B400', '#FCDC00', '#FFF2A0'], outline: '#2B2000', greed: 0.12, lapse: 1.0, ahead: 7, burnAt: 0.4, nerve: true, room: 1 },
  // Steady, nothing special
  { name: 'Tarn', shape: 'anvil', hull: ['#0A4A42', '#11695D', '#1B9180', '#3CC4AC', '#A5F0E0'], outline: '#04211D', greed: 0.04, lapse: 1.5, ahead: 10, burnAt: 0.5, nerve: false, room: 3 },
];

/** The player's ships. They all fly the same; only shape, colour and trail differ. */
export interface Ship extends RivalLook {
  name: string;
  /** One dry line about it. */
  line: string;
  /** What opens it, and when that has happened. The first one is there from the start. */
  goal: string;
  done?(r: { won: boolean; crashes: number; orbs: number; level: LevelName | null; metres: number }): boolean;
}
export const SHIPS: Ship[] = [
  { shape: 'meridian', name: 'Meridian', line: 'Two engines, swept wings. The one you know.', goal: '',
    hull: ['#0A1A5C', '#122C8E', '#1A44BE', '#2A62E2', '#6C9DFA'], outline: '#07103A' },
  { shape: 'lance', name: 'Lance', line: 'One engine with a needle on the front.', goal: 'Win a race.', trail: '#57D98A',
    done: (r) => r.won, hull: ['#06371F', '#0B5230', '#127545', '#23A162', '#7FE3AC'], outline: '#031A0F' },
  { shape: 'anvil', name: 'Anvil', line: 'Flat plates, square corners, three exhausts.', goal: 'Finish a race without a crash.', trail: '#FFD08A',
    done: (r) => r.level !== null && r.crashes === 0, hull: ['#1B222E', '#2C3646', '#42506A', '#64779A', '#A6B8D6'], outline: '#0A0E16' },
  { shape: 'gnomon', name: 'Jara', line: 'All wing. The engine is a slot in the back.', goal: 'Pick up 120 orbs in one race.', trail: '#FFB25C',
    done: (r) => r.level !== null && r.orbs >= 120, hull: ['#4A2E12', '#744A1E', '#A26C2E', '#CF9548', '#F2CF92'], outline: '#1E1206' },
  { shape: 'trestle', name: 'Trestle', line: 'Two hulls and a bridge between them.', goal: 'Fly 8000 m in one Endless run.', trail: '#5BD7EA',
    done: (r) => r.metres >= 8000, hull: ['#0A4A66', '#0F6C90', '#1B94BE', '#4BC3E6', '#B4F0FF'], outline: '#042231' },
  { shape: 'annulus', name: 'Silah', line: 'Flat, folded plates. Two tails, laid well over.', goal: 'Win on Hard or Insane.', trail: '#7F8DFF',
    done: (r) => r.won && (r.level === 'hard' || r.level === 'insane'), hull: ['#5F6B80', '#8995AA', '#B4BECE', '#DCE3EC', '#FFFFFF'], outline: '#1B2230' },
];
/** The ship in use. It changes when another one is picked. */
export const PLAYER: RivalLook & { name: string } = { ...SHIPS[0], name: 'You' };

/** What opens after how many races, won or lost. 0: there from the first launch, as everything is now. Ships are earned (SHIPS). */
export type Feature = 'ships' | 'modes' | 'levels' | 'hops' | 'pick' | 'trial' | 'elimination';
export const UNLOCKS: { after: number; zone?: ZoneName; feature?: Feature; title: string; line: string }[] = [
  { after: 0, feature: 'ships', title: 'Ships', line: 'Six to find. C opens them.' },
  { after: 0, feature: 'modes', title: 'Endless', line: 'No finish line. M changes mode.' },
  { after: 0, zone: 'blue', title: 'Blue zone', line: 'Ice, and doors in it.' },
  { after: 0, feature: 'levels', title: 'Levels', line: 'Normal, Hard and Insane. M changes mode.' },
  { after: 0, feature: 'hops', title: 'Hop', line: 'Space clears anything low.' },
  { after: 0, zone: 'pink', title: 'Pink zone', line: 'Columns that come up out of the road.' },
  { after: 0, feature: 'trial', title: 'Time Trial', line: 'You against your best run. M changes mode.' },
  { after: 0, zone: 'acid', title: 'Acid zone', line: 'The road falls away. Striped parts go first.' },
  { after: 0, feature: 'elimination', title: 'Elimination', line: 'Last at a gate is out. M changes mode.' },
  { after: 0, zone: 'crimson', title: 'Crimson zone', line: 'Mines, drifting from lane to lane.' },
  { after: 0, zone: 'void', title: 'Void zone', line: 'Three lanes, a bit of everything.' },
  { after: 0, feature: 'pick', title: 'Your own three', line: 'Pick the zones yourself. Z on the mode screen.' },
];
