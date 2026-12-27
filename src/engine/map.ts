import type { Hex } from './types';

/**
 * The 74-hex board. Rows run from -5 to 5; x is measured in hex widths, so
 * odd rows sit on half steps. Depth comes from the distance to a 4-hex core.
 */
const CORE: [number, number][] = [[0.5, 0], [-0.5, 0], [0, 1], [0, -1]];

/** Starting tile of each corner, in clockwise seating order. */
export const CORNERS: [number, number][] = [[-3, -3], [3, -3], [3, 3], [-3, 3]];

export function hexDist(ax: number, ar: number, bx: number, br: number): number {
  const dr = Math.abs(ar - br);
  return dr + Math.max(0, Math.abs(ax - bx) - dr / 2);
}

export function buildMap(): Hex[] {
  const hexes: Hex[] = [];
  for (let r = -5; r <= 5; r++) {
    for (let i = -9; i <= 9; i++) {
      if (Math.abs(i + r) % 2 !== 1) continue;
      const x = i / 2;
      const d = Math.min(...CORE.map(([a, b]) => hexDist(x, r, a, b)));
      if (d > 4) continue;
      if (Math.abs(r) === 5 && Math.abs(x) === 2) continue;
      if (r === 0 && Math.abs(x) === 4.5) continue;
      const tier = d === 4 && (x === 0 || Math.abs(r) === 1) ? 2 : 5 - d;
      const start = CORNERS.findIndex(([a, b]) => a === x && b === r);
      hexes.push({
        id: hexes.length, x, r, tier,
        ruin: d === 2 && (r === 0 || x === 0),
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
