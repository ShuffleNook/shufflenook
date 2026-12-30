// Mahjong solitaire rules. Nothing here touches the page, so it runs in tests and could run on a server.
import { random } from '../shared/random.ts';
import { LAYOUTS, NEIGHBORS, type LayoutName } from './layouts.ts';
import { matches, type Tile } from './tiles.ts';

/** Take two matching tiles by their places, or shuffle what's left */
export type Move = 'shuffle' | [a: number, b: number];
export interface Position {
  layout: LayoutName;
  number: number;
  /** The tile at each place in the layout, or null once it's gone */
  tiles: (Tile | null)[];
  shuffles: number;
}

const COUNT = 144;
/** Tries at an order before giving up. No deal comes close: `npm run check-deals` goes through all of them. */
export const ATTEMPTS = 200;

/** Nothing on top, and nothing against its left side or its right side */
export function isFree({ layout, tiles }: Pick<Position, 'layout' | 'tiles'>, place: number) {
  if (tiles[place] === null || tiles[place] === undefined) return false;
  const { above, left, right } = NEIGHBORS[layout][place], there = (i: number) => tiles[i] !== null;
  return !above.some(there) && !(left.some(there) && right.some(there));
}

const freePlaces = (pos: Pick<Position, 'layout' | 'tiles'>) => pos.tiles.flatMap((_, i) => (isFree(pos, i) ? [i] : []));

function shuffled<T>(list: T[], next: () => number) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Puts pairs of tiles on the given places so that they can all be cleared. It clears the table first,
 * taking two free places at a time, and gives each two a matching pair. Null if it can't be done,
 * such as when the only two places left are one on top of the other.
 */
function fill(layout: LayoutName, places: number[], pairs: [Tile, Tile][], next: () => number) {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const table: (Tile | null)[] = Array(COUNT).fill(null), tiles = table.slice();
    for (const i of places) table[i] = 0;
    const order: Move[] = [];
    for (const pair of shuffled(pairs, next)) {
      const free = shuffled(freePlaces({ layout, tiles: table }), next);
      if (free.length < 2) break;
      const [a, b] = free;
      [tiles[a], tiles[b]] = pair;
      table[a] = table[b] = null;
      order.push([a, b]);
    }
    if (order.length === pairs.length) return { tiles, order, attempt };
  }
  return null;
}

/** The deal for a number, with one way to win it. Changing this breaks shared deals and saved games. */
export function dealWithAnswer(number: number, layout: LayoutName) {
  const next = random(number);
  // The flowers and the seasons are in a different order in each deal, so any two can end up as a pair
  const tiles = Array.from({ length: 34 * 4 }, (_, i) => i).concat(shuffled([136, 137, 138, 139], next), shuffled([140, 141, 142, 143], next));
  const pairs = Array.from({ length: COUNT / 2 }, (_, i): [Tile, Tile] => [tiles[i * 2], tiles[i * 2 + 1]]);
  const { tiles: placed, order, attempt } = fill(layout, LAYOUTS[layout].map((_, i) => i), pairs, next)!;
  return { pos: { layout, number, tiles: placed, shuffles: 0 } as Position, answer: order, attempt };
}
export const deal = (number: number, layout: LayoutName) => dealWithAnswer(number, layout).pos;

/** Moves the tiles left to new places that can all be cleared, or null if no order would do. */
function shuffle(pos: Position): Position | null {
  const places = pos.tiles.flatMap((t, i) => (t === null ? [] : [i]));
  if (!places.length) return null;
  const left = places.map((i) => pos.tiles[i]!).sort((a, b) => a - b);
  const pairs = Array.from({ length: left.length / 2 }, (_, i): [Tile, Tile] => [left[i * 2], left[i * 2 + 1]]);
  const shuffles = pos.shuffles + 1;
  const filled = fill(pos.layout, places, pairs, random(pos.number + shuffles * 1_000_003));
  return filled && { ...pos, tiles: filled.tiles, shuffles };
}

export const tilesLeft = ({ tiles }: Position) => tiles.reduce<number>((n, t) => n + (t === null ? 0 : 1), 0);
export const isWon = (pos: Position) => tilesLeft(pos) === 0;

/** Every pair that can be taken now */
export function openPairs(pos: Position): [number, number][] {
  const free = freePlaces(pos);
  return free.flatMap((a, n) => free.slice(n + 1).filter((b) => matches(pos.tiles[a]!, pos.tiles[b]!)).map((b): [number, number] => [a, b]));
}

export const isStuck = (pos: Position) => !isWon(pos) && !openPairs(pos).length;

/** The position after a move, or null if it breaks the rules. Shuffling is only for when no pairs are left. */
export function play(pos: Position, move: Move): Position | null {
  if (move === 'shuffle') return isStuck(pos) ? shuffle(pos) : null;
  const [a, b] = move;
  if (!isFree(pos, a) || !isFree(pos, b) || !matches(pos.tiles[a]!, pos.tiles[b]!)) return null;
  const tiles = pos.tiles.slice();
  tiles[a] = tiles[b] = null;
  return { ...pos, tiles };
}

export function replay(start: Position, moves: Move[]): Position | null {
  let pos: Position | null = start;
  for (const move of moves) if (!(pos = play(pos, move))) return null;
  return pos;
}

/**
 * A good pair to take, using only tiles the player can see. It likes pairs that finish off a kind,
 * since they can't block anything, then pairs that free other tiles or bring down the tallest parts.
 */
export function hint(pos: Position): [number, number] | null {
  const places = LAYOUTS[pos.layout];
  const seen = freePlaces(pos);
  let best: [number, number] | null = null, top = -Infinity;
  for (const pair of openPairs(pos)) {
    const kin = seen.filter((i) => i !== pair[0] && i !== pair[1] && matches(pos.tiles[i]!, pos.tiles[pair[0]]!)).length;
    const after = play(pos, pair)!;
    const freed = freePlaces(after).length - seen.length + 2;
    // How much each tile is holding down, and how long its row is
    const weight = pair.reduce((n, i) => {
      const { x, y, z } = places[i];
      const under = places.filter((p, k) => pos.tiles[k] !== null && p.z < z && Math.abs(p.x - x) < 2 && Math.abs(p.y - y) < 2).length;
      const row = places.filter((p, k) => pos.tiles[k] !== null && p.z === z && Math.abs(p.y - y) < 2).length;
      return n + under * 4 + row * 0.5;
    }, 0);
    // The numbers were chosen by playing hundreds of deals with different values
    const worth = (kin === 2 ? 50 : kin === 1 ? -10 : 0) + freed * 3 + weight;
    if (worth > top) { top = worth; best = pair; }
  }
  return best;
}
