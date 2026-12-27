import type { Hex } from './types';

/**
 * The 284-hex board: a round bowl. Rows run from -10 to 10; x is measured in
 * hex widths, so odd rows sit on half steps. Depth comes from the straight-line
 * distance to the center, and every ring around the Abyss is at least 2 hexes
 * thick. RINGS holds 4 times the squared radius where each tier ends, from the
 * Abyss outward.
 */
const RINGS = [3, 31, 91, 183, 309];
export const ROWS = 10;

/** Starting tile of each corner, in clockwise seating order. */
export const CORNERS: [number, number][] = [[-5.5, -6], [5.5, -6], [5.5, 6], [-5.5, 6]];
const RUINS: [number, number][] = [[-4.5, 0], [4.5, 0], [0, -5], [0, 5]];

export function hexDist(ax: number, ar: number, bx: number, br: number): number {
  const dr = Math.abs(ar - br);
  return dr + Math.max(0, Math.abs(ax - bx) - dr / 2);
}

export function buildMap(): Hex[] {
  const hexes: Hex[] = [];
  const is = (list: [number, number][], x: number, r: number) => list.findIndex(([a, b]) => a === x && b === r);
  for (let r = -ROWS; r <= ROWS; r++) {
    for (let i = -2 * ROWS; i <= 2 * ROWS; i++) {
      if (Math.abs(i + r) % 2 !== 1) continue;
      const ring = RINGS.findIndex(q => i * i + 3 * r * r <= q);
      if (ring < 0) continue;
      const x = i / 2, start = is(CORNERS, x, r);
      hexes.push({
        id: hexes.length, x, r, tier: 5 - ring,
        ruin: is(RUINS, x, r) >= 0,
        start: start < 0 ? null : start,
        nbrs: [], building: null, coral: false, anemone: false, cache: null, mark: null, stung: 0,
      });
    }
  }
  for (const h of hexes) h.nbrs = hexes.filter(o => hexDist(h.x, h.r, o.x, o.r) === 1).map(o => o.id);
  return hexes;
}

export const TIER_NAMES = ['', 'Shallows', 'Coral Reef', 'Sunlight Zone', 'Twilight Zone', 'The Abyss'];
export const TIER_SHORT = ['', 'Shallows', 'Reef', 'Sunlight', 'Twilight', 'Abyss'];
