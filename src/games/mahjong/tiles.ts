/**
 * A tile is a number from 0 to 143. There are four each of the first 34 kinds: dots 1 to 9,
 * bamboo 1 to 9, characters 1 to 9, the four winds and the three dragons. Then come four flowers
 * and four seasons.
 */
export type Tile = number;

/** 0 to 33, then 34 for any flower and 35 for any season. Tiles of the same kind match. */
export const kindOf = (t: Tile) => (t < 136 ? Math.floor(t / 4) : t < 140 ? 34 : 35);
export const matches = (a: Tile, b: Tile) => a !== b && kindOf(a) === kindOf(b);

const HONORS = ['East wind', 'South wind', 'West wind', 'North wind', 'Red dragon', 'Green dragon', 'White dragon'];
const FLOWERS = ['Plum', 'Orchid', 'Chrysanthemum', 'Bamboo'], SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

export function tileName(t: Tile) {
  if (t >= 140) return `${SEASONS[t - 140]}, a season`;
  if (t >= 136) return `${FLOWERS[t - 136]}, a flower`;
  const kind = kindOf(t);
  return kind < 27 ? `${(kind % 9) + 1} of ${['dots', 'bamboo', 'characters'][Math.floor(kind / 9)]}` : HONORS[kind - 27];
}
