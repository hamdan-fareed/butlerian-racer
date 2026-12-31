/**
 * Hand-designed pieces of course. One string per row, one character per lane:
 *   #  block        T  tall block      L  low block (can be hopped, never has to be)
 *   o  line of orbs >  boost pad       .  open track
 *   A  low block with an arc of orbs over it, for those who hop
 *   P  column that rises and falls
 *   G  track that crumbles away (can be hopped, never has to be)   C  the same with an arc of orbs over it
 *   MM a mine drifting between these two lanes: both count as taken
 *   -  no track here (the void zone is three lanes wide)
 * Orb rows in neighbouring lanes join into one slanting line. Nitro cells are placed by course.ts.
 * Rules, checked by `npm test`: from any starting lane there must be a way through
 * moving at most one lane per row, without hopping.
 */
export const GREEN_SECTIONS: string[][] = [
  // Wide gate
  ['.....', '.....', '#...#', '..o..', '..o..', '..o..', '.....'],
  // Lone pillar, orbs reward passing close
  ['.....', '.....', '..T..', '.o...', '.o...', '.....', '...T.', '....o', '....o', '.....'],
  // Slalom
  ['.....', '.....', '##...', '...o.', '.....', '...LL', '.o...', '.....', '##...', '...o.', '.....'],
  // Steps, left to right
  ['.....', '.....', '#....', '.....', '.#...', 'o....', '..A..', '.o...', '...#.', '..o..', '.....'],
  // Steps, right to left
  ['.....', '.....', '....#', '.....', '...#.', '....o', '..A..', '...o.', '.#...', '..o..', '.....'],
  // Pad down the middle, then a choice
  ['.....', '..>..', '.....', '.....', '.....', '.....', '..T..', '.o.o.', '.o.o.', '.....'],
  // Low bar with an open side
  ['.....', '.....', 'LAL..', '.....', '.....', '...o.', '..o..', '.o...', '.....', '..LAL', '.....', 'o....', '.....'],
  // Split: two lanes left, one lane right
  ['.....', '.....', '..#..', '..#..', '..#.o', '..#.o', '..#.o', '.....', '.....'],
  // Pinball: single blocks, plenty of air
  ['.....', '.....', '.T...', '.....', '...T.', '..o..', '.....', 'T...T', '..o..', '.....'],
  // Outer lines
  ['.....', '.....', '.#A#.', 'o...o', 'o...o', 'o...o', '.....', '.....'],
  // Pad on the edge behind a block
  ['.....', '.....', '#..#.', '.....', '.....', '>....', '.....', '.....', '.....', '...T.', '.....'],
  // Breather
  ['.....', '.o...', '.o...', '..o..', '...o.', '...o.', '.....'],
];

/** Doors and corridors. Doors are two lanes wide and tall pieces are few, so the next row is always in view. */
export const BLUE_SECTIONS: string[][] = [
  // Door in the middle
  ['.....', '.....', '.....', '#...#', '..o..', '..o..', '..o..', '.....'],
  // Corridors, pick one of three
  ['.....', '.....', '.....', '.#.#.', '.....', '.#o#.', '..o..', '.....', '.....'],
  // Half walls, opposite sides
  ['.....', '.....', '##...', '...o.', '..o..', '.o...', '...A#', '.....', '.....'],
  // Off-centre doors
  ['.....', '.....', '.....', '#..A#', '.o...', '..o..', '...o.', '##..#', '.....', '.....'],
  // Pillar grid
  ['.....', '.....', '.T.T.', '.....', '.....', '.....', '#.#.#', '.....', '.....', '.....'],
  // Avenue
  ['.....', '.....', 'T...T', '..o..', '#.o.#', '..o..', 'T...T', '.....'],
  // Long divide
  ['.....', '.....', '..#..', '.o...', '.oL..', '.o...', '..#..', '.....', '.....'],
  // Low bar beside a wall
  ['.....', '.....', '.....', 'T.LAL', '.....', '.o...', '.o...', '..o..', '.....'],
  // Pad between two blocks
  ['.....', '..>..', '.....', '.....', '.....', '.....', '#...#', '..o..', '.....'],
  // Stepping across
  ['.....', '.....', '#....', '.....', '.....', '..A..', '.....', '.....', '....#', 'o....', 'o....', '.....'],
  // Breather
  ['.....', '...o.', '...o.', '..o..', '.o...', '.o...', '.....'],
];

/** Rising columns. There is always a way round; when a column is down there is also a way through. */
export const PINK_SECTIONS: string[][] = [
  // Outer pairs
  ['.....', '.....', 'P...P', '..o..', 'L...L', '..o..', 'P...P', '.....', '.....'],
  // Checkerboard
  ['.....', '.....', '.P.P.', '.....', '.....', 'P.A.P', '.....', '.....', '.P.P.', '.....', '.....'],
  // Wall with one sure door
  ['.....', '.....', '.....', 'PP.PP', '..o..', '..o..', '.....', '.....'],
  // Walls from both sides
  ['.....', '.....', 'PPP..', '...o.', '..o..', '.o...', '..PAP', '.....', '.....'],
  // Staircase
  ['.....', '.....', 'P....', '.....', '.P...', 'o....', '..A..', '.o...', '...P.', '..o..', '....P', '.....'],
  // Central file with orbs either side
  ['.....', '.....', '..P..', '.oP..', '..Po.', '.oP..', '..P..', '.....', '.....'],
  // Low bar, column on the open side
  ['.....', '.....', 'LAL..', '.....', '.....', '....P', '..o..', '.o...', '.....'],
  // Pad, then thread the pair
  ['.....', '>....', '.....', '.....', '.....', '.....', '..P.P', '...o.', '...o.', '.....'],
  // Two doors, far apart
  ['.....', '.....', '.....', 'P.PPP', '.o...', '..o..', '...o.', 'PPP.P', '.....', '.....'],
  // Breather
  ['.....', '.o...', '..o..', '...o.', '..o..', '.o...', '.....'],
];
/** The road falls away. Never all of it at once. */
export const ACID_SECTIONS: string[][] = [
  // First hole, dead centre
  ['.....', '.....', '..C..', 'o...o', 'o...o', '.....', '.....'],
  // Both shoulders go
  ['.....', '.....', 'G...G', 'G.o.G', '..o..', '..o..', '.....', '.....'],
  // Left half, right half
  ['.....', '.....', 'GGG..', '.....', '...o.', '..o..', '.o...', '..GGG', '.....', '.....'],
  // A long bite out of the middle
  ['.....', '.....', '..G..', '.oG..', '.oC..', '.oG..', '..G..', '.....', '.....'],
  // Stepping stones
  ['.....', '.....', 'G.G.G', '.....', '.....', '.G.G.', '..o..', '.....', 'G.C.G', '.....', '.....'],
  // Hole behind a slab
  ['.....', '.....', '#..G.', '.....', '.o...', '.o...', '.....', '.G..#', '.....', '.....'],
  // One sure plank
  ['.....', '.....', '.....', 'GG.GG', '..o..', '..o..', '.....', '.....'],
  // Slabs still standing at the sides
  ['.....', '.....', 'T...T', '.....', '.GCG.', 'o...o', 'o...o', '.....', '.....'],
  // Diagonal crack
  ['.....', '.....', 'G....', '.....', '.G...', 'o....', '..C..', '.o...', '...G.', '..o..', '....G', '.....'],
  // Pad, then thread the crack
  ['.....', '..>..', '.....', '.....', '.....', '.....', '.G.G.', '..o..', '..o..', '.....'],
  // Breather
  ['.....', '...o.', '..o..', '.o...', '..o..', '...o.', '.....'],
];

/** Drifting mines. The two lanes a mine uses are never the only way through. */
export const CRIMSON_SECTIONS: string[][] = [
  // One mine on the left
  ['.....', '.....', 'MM...', '...o.', '...o.', '.....', '.....', '.....'],
  // One each side, middle open
  ['.....', '.....', 'MM.MM', '..o..', '..o..', '..o..', '.....', '.....'],
  // Left, then right
  ['.....', '.....', 'MM...', '.....', '..o..', '.o...', '.....', '...MM', '.....', '.....'],
  // Mine in the middle
  ['.....', '.....', '.MM..', '.....', 'o...o', 'o...o', '.....', '..MM.', '.....', '.....'],
  // Between two pillars
  ['.....', '.....', '#...#', '.....', '..o..', '.....', '.MM..', '.....', '....o', '....o', '.....'],
  // Mine and a low bar
  ['.....', '.....', 'MM.LA', '.....', '.....', '..o..', '..o..', 'AL.MM', '.....', '.....'],
  // Pillar in the middle, mines after it
  ['.....', '.....', '..T..', '.o...', '.o...', '.....', '.....', '..#MM', '.....', '.....'],
  // Three in a row
  ['.....', '.....', 'MM...', '.....', '.....', '..MM.', '.o...', 'o....', '.....', '.MM..', '.....', '.....'],
  // Pad past a mine
  ['.....', '...>.', '.....', '.....', '.....', '.....', 'MM...', '..o..', '...o.', '.....'],
  // Low bar, open side guarded
  ['.....', '.....', 'LAL..', '.....', '.....', '..o..', '...MM', '.o...', '.....', '.....'],
  // Breather
  ['.....', '.o...', '.o...', '..o..', '...o.', '...o.', '.....'],
];

/** Three lanes and something from everywhere. */
export const VOID_SECTIONS: string[][] = [
  // Pillar in the middle
  ['-...-', '-...-', '-.T.-', '-o.o-', '-o.o-', '-...-', '-...-'],
  // Hole, then a rock
  ['-...-', '-...-', '-G..-', '-..o-', '-.o.-', '-...-', '-..#-', '-...-', '-...-'],
  // Columns either side
  ['-...-', '-...-', '-P.P-', '-.o.-', '-.o.-', '-...-', '-P.P-', '-...-', '-...-'],
  // Mine on one side
  ['-...-', '-...-', '-MM.-', '-...-', '-...-', '-.o.-', '-o..-', '-.MM-', '-...-', '-...-'],
  // Low bar with a hole beside it
  ['-...-', '-...-', '-AG.-', '-...-', '-..o-', '-.o.-', '-...-', '-.LA-', '-...-', '-...-'],
  // The middle falls away
  ['-...-', '-...-', '-.C.-', '-.G.-', '-o..-', '-o..-', '-...-', '-...-'],
  // Zigzag
  ['-...-', '-...-', '-#..-', '-...-', '-.o.-', '-..#-', '-...-', '-.o.-', '-#..-', '-...-', '-...-'],
  // Two doors
  ['-...-', '-...-', '-##.-', '-...-', '-..o-', '-.o.-', '-o..-', '-.GG-', '-...-', '-...-'],
  // Pad down the edge
  ['-...-', '->..-', '-...-', '-...-', '-...-', '-...-', '-.P.-', '-o.o-', '-o.o-', '-...-'],
  // Breather
  ['-...-', '-o..-', '-o..-', '-.o.-', '-..o-', '-..o-', '-...-'],
];
export const SECTIONS = { green: GREEN_SECTIONS, blue: BLUE_SECTIONS, pink: PINK_SECTIONS, acid: ACID_SECTIONS, crimson: CRIMSON_SECTIONS, void: VOID_SECTIONS };

export const LANES = 5;
export const solid = (c: string) => '#TLAPGCM-'.includes(c);

/** Lanes still reachable at the end of a section, starting from the given lanes. */
export function reachable(section: string[], from: number[]): number[] {
  let open = new Set(from);
  for (const row of section) {
    const next = new Set<number>();
    for (const l of open) for (const d of [-1, 0, 1]) {
      const k = l + d;
      // Moving sideways may not clip a block in the lane being left.
      if (k >= 0 && k < LANES && !solid(row[k])) next.add(k);
    }
    open = next;
  }
  return [...open].sort();
}
